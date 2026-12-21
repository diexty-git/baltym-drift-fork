import { DEG, clamp, mod, smooth, wrap } from './math.js';
import { pacePartner, clearance, moderate } from './tandem.js';
import { cornerPressure } from './assist.js';
import { Car, STEP } from './physics.js';

// Contact with snow banks is physical. Other drivers run as ghosts to avoid
// displacing a car based on a delayed network packet.
export class Run {
  constructor(track, config = {}, slot = 0, mode = 'solo', lead = false) {
    this.track = track;
    this.mode = mode;
    this.car = new Car(config);
    this.slot = slot;
    this.lead = mode === 'pair' && lead;
    const s = -11 + (mode === 'pair' && !this.lead ? -6 : mode === 'online' ? -5 * Math.floor(slot / 2) : 0);
    const x = mode === 'online' ? (slot % 2 ? 1.75 : -1.75) : 0;
    this.car.reset(track.at(s, x));
    this.near = track.nearest(this.car.x, this.car.z);
    this.distance = s;
    this.bestProgress = 0;
    this.check = 0;
    this.score = 0;
    this.pending = 0;
    this.combo = 1;
    this.idle = 0;
    this.chain = 0;
    this.angle = 0;
    this.maxAngle = 0;
    this.topSpeed = 0;
    this.driftTime = 0;
    this.pairTime = 0;
    this.bestChain = 0;
    this.transitions = 0;
    this.direction = 0;
    this.onEdge = false;
    this.wrong = false;
    this.pair = 0;
    this.partner = null;
    this.clips = new Set();
    this.done = false;
    this.started = false;
    this.time = 0;
    this.toasts = [];
    this.resetCount = 0;
    this.bendTick = 0;
    this.bendLimit = Infinity;
    this.crashed = false;
    this.lastCrash = -10;
  }
  get fraction() {
    return clamp(this.bestProgress / this.track.length);
  }
  get total() {
    return Math.floor(this.score + this.pending);
  }
  get stars() {
    return this.track.goals.filter((g) => this.total >= g).length;
  }
  get reward() {
    return Math.floor(this.score / 10) + (this.done ? 350 + this.stars * 100 : 0);
  }
  toast(label, kind = 'info', seconds = 1.35) {
    this.toasts = [{ label, kind, until: this.time + seconds }];
  }
  bank(keep = 1, silent = false) {
    const add = Math.floor(this.pending * keep);
    if (add > 25 && !silent) this.toast('Серия  +' + add, 'good');
    this.score += add;
    this.bestChain = Math.max(this.bestChain, add);
    this.pending = 0;
    this.combo = 1;
    this.chain = 0;
    this.direction = 0;
    this.idle = 0;
  }
  recover() {
    if (!this.started || this.done) return;
    this.bank(0.5, true);
    this.resetCount++;
    this.distance = Math.max(0, this.bestProgress - 3);
    this.bendTick = 0;
    this.car.reset(this.track.at(this.distance), 3);
    this.near = this.track.nearest(this.car.x, this.car.z);
    this.wrong = false;
    this.crashed = false;
    this.time += 2;
    this.toast('Возврат на трассу', 'info');
  }
  step(input, assist = 2, rivals = [], dt = STEP) {
    if (this.done) return;
    if (!this.started && (input.gas > 0 || input.brake > 0)) this.started = true;
    if (!this.started) return;
    const c = this.car,
      t = this.track;
    this.time += dt;
    if (this.toasts[0]?.until < this.time) this.toasts.shift();
    const actual =
      assist === 2
        ? moderate(c, input, this.lead ? [] : rivals, dt, this.mode === 'online', cornerPressure(this, input))
        : input;
    c.step(actual, dt, assist);
    const n = t.nearest(c.x, c.z, this.near.index);
    const hit = c.bank(n, t.half, dt),
      delta = t.delta(n.s, this.near.s);
    this.near = n;
    if (Math.abs(delta) < 1.3) this.distance += delta;
    const previous = this.bestProgress;
    this.bestProgress = Math.max(previous, this.distance);
    const forward = c.vx * n.rz - c.vz * n.rx;
    this.wrong = forward < -2.5;
    this.onEdge = hit > 0;
    this.angle = Math.abs(c.beta) / DEG;
    this.topSpeed = Math.max(this.topSpeed, c.speed);
    const spinout = this.angle > 80 || c.u < -1;
    if ((hit > 0.25 || spinout) && !this.crashed && this.time - this.lastCrash > 0.85) {
      if (this.pending > 20) this.toast(spinout ? 'Разворот' : 'Касание сугроба', 'bad');
      this.bank(0.45, true);
      this.lastCrash = this.time;
    }
    this.crashed = hit > 0.25 || spinout;
    // Credit only new, forward progress. Reversing and donuts cannot farm a lap.
    const advance = clamp(this.bestProgress - previous, 0, c.speed * dt * 1.6);
    this.drifting =
      this.angle > 8.5 &&
      this.angle < 78 &&
      c.u > 1.8 &&
      c.speed > 4.6 &&
      advance > 0.001 &&
      !this.onEdge &&
      forward > 1.8;
    this.pair = 0;
    this.partner = null;
    if (this.drifting) {
      for (const o of rivals) {
        const gap = Math.hypot(c.x - o.x, c.z - o.z);
        if (
          gap > 1.62 &&
          gap < 16 &&
          clearance(c, o) > 0 &&
          Math.abs(wrap(o.yaw - c.yaw)) < 0.63 &&
          Math.abs(o.beta) > 7 * DEG &&
          o.beta * c.beta > 0 &&
          o.speed > 4
        ) {
          const bonus = 1 - smooth(4, 16, gap);
          if (bonus > this.pair) {
            this.pair = bonus;
            this.partner = o;
          }
        }
      }
      if (this.pair > 0) this.pairTime += dt;
      this.driftTime += dt;
      this.chain += dt;
      const dir = Math.sign(c.beta);
      if (this.direction && dir !== this.direction && this.chain > 0.6) {
        this.transitions++;
        this.pending += 90 * this.combo;
        this.toast('Перекладка  +' + Math.floor(90 * this.combo), 'good');
      }
      this.direction = dir;
      this.maxAngle = Math.max(this.maxAngle, this.angle);
      this.idle = 0;
      this.combo = 1 + Math.min(4, Math.floor(this.chain / 2.3)) * 0.5;
      const factor = (0.38 + Math.min(this.angle, 58) / 36) * (0.52 + Math.min(c.speed, 28) / 27);
      this.pending += advance * 6.9 * factor * this.combo * (1 + this.pair);
      for (const clip of t.clips) {
        if (Math.abs(n.s - clip.s) < 6 && n.offset * clip.side > t.half - 4.9 && !this.clips.has(clip)) {
          this.clips.add(clip);
          this.pending += 250;
          this.toast('Клиппинг  +250', 'good');
        }
      }
    } else if (this.pending > 0) {
      this.idle += dt;
      if (this.idle > 1.65) this.bank();
    }
    if (this.distance >= (this.check + 1) * t.spacing - 0.03 && this.check < t.gates && forward > 0) {
      this.check++;
      if (this.check === t.gates) {
        this.done = true;
        this.bank(1, true);
        this.toasts = [];
      }
    }
  }
}

// The coach uses only pedals and steering. Curvature ahead determines its braking
// point and the actual velocity vector feeds the steering loop during drift.
export class Coach {
  constructor(track, offset = 1.45, setup = {}) {
    this.track = track;
    this.offset = offset;
    this.car = new Car({
      model: 1,
      tires: setup.tires >= 2 ? 3 : 2,
      rack: Math.round((setup.rack || 0) * 0.55),
      engine: Math.max(1, setup.engine || 0),
      springs: setup.springs,
    });
    this.reset(-11);
  }
  reset(s, speed = 0) {
    this.car.reset(this.track.at(s, this.offset), speed);
    this.dist = s;
    this.near = this.track.nearest(this.car.x, this.car.z);
    this.steer = 0;
    this.gas = 0;
    this.brake = 0;
    this.hand = 0;
    this.counter = 0;
    this.stalled = 0;
  }
  plan(pace, cap = Infinity) {
    const c = this.car,
      t = this.track,
      n = this.near,
      s = n.s,
      v = c.speed;
    let speed = Math.min(19 * pace, cap);
    if (cap < 0.28 && v < 2) {
      this.steer = 0;
      this.gas = 0;
      this.brake = v > 0.49 ? 1 : 0;
      return;
    }
    for (let d = 0; d <= 72; d += 4) {
      const k = Math.abs(t.at(s + d).k);
      speed = Math.min(
        speed,
        Math.sqrt((4.5 * pace * pace) / Math.max(0.001, k) + Math.max(0, d - v * 0.45) * 7.5)
      );
    }
    this.desiredSpeed = speed;
    const look = clamp(v * 1.42, 10, 32),
      aim = t.at(s + look, this.offset);
    const dir = c.yaw - c.beta;
    const error = wrap(Math.atan2(aim.x - c.x, c.z - aim.z) - dir);
    const future = wrap(t.at(s + look * 0.75).yaw - n.yaw) / (0.75 * look);
    const k = (2 * Math.sin(error)) / look;
    this.steer = clamp(((k * 0.84 + future * 0.16) * Math.max(32, v * v)) / 4.65, -1, 1);
    const drift = clamp(Math.abs(this.steer) * 1.35);
    const bias = 0.17 + 0.83 * drift;
    this.gas = clamp(
      Math.max(
        0.99 * smooth(0.14, 0.51, drift) * (1 - smooth(1.8, 4.8, v - speed)),
        bias + (speed - v) * 0.71
      )
    );
    this.brake = clamp((v - speed + 0.2) * 0.31);
    this.gas *= 1 - smooth(0.2, 2.8, v - cap);
  }
  tandem(run, dt = STEP) {
    const gap = this.dist - run.distance,
      speed = run.car.speed;
    if (gap < -55 || this.stalled > 2.2) {
      this.reset(run.distance - 16, Math.min(12, speed));
    }
    this.stalled = this.car.speed < 0.43 && speed > 6 && gap < 0 ? this.stalled + dt : 0;
    if (this.counter++ % 4 === 0) pacePartner(this, run, dt * 4);
    this.advance(dt, run.lead ? moderate(this.car, this, [run.car], dt) : this);
  }
  step(pace = 1, dt = STEP, cap = Infinity) {
    if (this.counter++ % 6 === 0) this.plan(pace, cap);
    this.advance(dt);
  }
  advance(dt, input = this) {
    this.car.step(input, dt, 2);
    const n = this.track.nearest(this.car.x, this.car.z, this.near.index);
    this.car.bank(n, this.track.half, dt);
    this.dist += this.track.delta(n.s, this.near.s);
    this.near = n;
  }
}
