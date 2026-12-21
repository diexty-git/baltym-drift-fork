import { DEG, clamp, smooth, wrap } from './math.js';
import { pacePartner, bodyGap, moderate } from './tandem.js';
import { collide, recoverySpot } from './contact.js';
import { cornerPressure } from './assist.js';
import { lapLimit } from './rules.js';
import { pressPost } from './plaza.js';
import { Car, STEP } from './physics.js';

export class Run {
  constructor(track, config = {}, slot = 0, mode = 'solo', lead = false, laps = 1) {
    this.track = track;
    this.mode = mode;
    this.car = new Car(config);
    this.slot = slot;
    this.lead = mode === 'pair' && lead;
    const s = -11 + (mode === 'pair' && !this.lead ? -6 : mode === 'online' ? -5 * Math.floor(slot / 2) : 0);
    const x = mode === 'online' ? (slot % 2 ? 1.75 : -1.75) : 0;
    this.car.reset(track.arena ? track.spawn(slot) : track.at(s, x));
    if (track.arena) this.car.parked = true;
    this.near = track.nearest(this.car.x, this.car.z);
    this.distance = track.arena ? 0 : s;
    this.bestProgress = 0;
    this.check = 0;
    this.lapLimit = track.arena ? 0 : lapLimit(laps);
    this.completed = 0;
    this.lastLap = null;
    this.lapStart = 0;
    this.lapBase = 0;
    this.bestLapTime = Infinity;
    this.bestLapScore = 0;
    this.earned = 0;
    this.stopEarly = false;
    this.clipCount = 0;
    this.score = 0;
    this.pending = 0;
    this.combo = 1;
    this.idle = 0;
    this.chain = 0;
    this.angle = 0;
    this.maxAngle = 0;
    this.topSpeed = 0;
    this.driftTime = 0;
    this.metres = 0;
    this.pairTime = 0;
    this.pairBoost = 1;
    this.closeTime = 0;
    this.closeBest = 0;
    this.closeGrace = 0;
    this.pairGap = Infinity;
    this.following = null;
    this.bestBoost = 1;
    this.contact = null;
    this.lastTouch = -10;
    this.hardTouch = -10;
    this.touches = 0;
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
    this.drivingTime = 0;
    this.resetCount = 0;
    this.bendTick = 0;
    this.bendLimit = Infinity;
    this.crashed = false;
    this.lastCrash = -10;
  }
  get fraction() {
    if (this.track.arena) return 0;
    if (this.done && !this.stopEarly) return 1;
    return clamp(this.bestProgress / this.track.length - this.completed);
  }
  get total() {
    return Math.floor(this.score + this.pending);
  }
  get stars() {
    const score = this.stopEarly
      ? this.bestLapScore
      : this.completed
        ? Math.max(this.bestLapScore, this.total - this.lapBase)
        : this.total;
    return this.track.goals.filter((g) => score >= g).length;
  }
  get reward() {
    if (this.track.arena) return Math.floor(this.score / 10);
    const partial = Math.floor((this.score - this.lapBase) / 10);
    return (
      this.earned + partial + (this.done && !this.completed && !this.stopEarly ? 350 + this.stars * 100 : 0)
    );
  }
  bank(keep = 1) {
    const add = Math.floor(this.pending * keep);
    this.score += add;
    this.bestChain = Math.max(this.bestChain, add);
    this.pending = 0;
    this.combo = 1;
    this.chain = 0;
    this.direction = 0;
    this.idle = 0;
  }
  recover(rivals = []) {
    if (!this.started || this.done) return;
    this.bank(this.track.arena ? 1 : 0.5);
    this.resetCount++;
    this.closeTime = this.closeGrace = 0;
    this.following = null;
    if (this.track.arena) {
      this.car.reset(this.track.parkingSpot(this.slot, this.car.spec, rivals));
      this.car.parked = true;
      this.near = this.track.nearest(this.car.x, this.car.z);
      this.crashed = this.drifting = this.onEdge = false;
      this.angle = 0;
      this.partner = null;
      this.pairBoost = 1;
      this.pairGap = Infinity;
      this.pair = 0;
      return;
    }
    const { spot, s } = recoverySpot(this.track, Math.max(0, this.bestProgress - 3), this.car.spec, rivals);
    this.distance = s;
    this.bendTick = 0;
    this.car.reset(spot, 3);
    this.near = this.track.nearest(this.car.x, this.car.z);
    this.wrong = false;
    this.crashed = false;
    this.time += 2;
  }
  // Only synchronized forward drift earns the proximity bonus. A short
  // gap for a transition pauses the clock without awarding free points.
  updateTandem(rivals, dt) {
    const c = this.car;
    const blocked = this.time - this.hardTouch < 0.65 || this.crashed;
    this.pair = 0;
    this.partner = null;
    this.pairGap = Infinity;
    this.pairBoost = 1;
    if (this.drifting && !blocked)
      for (const o of rivals) {
        if (
          o.finished ||
          o.stale ||
          o.speed <= 4 ||
          o.gear < 0 ||
          o.u < 1.8 ||
          Math.abs(o.beta) < 7 * DEG ||
          Math.abs(o.beta) > 78 * DEG ||
          o.beta * c.beta <= 0
        )
          continue;
        const dist = Math.hypot(c.x - o.x, c.z - o.z);
        if (dist >= 16 || Math.abs(wrap(o.yaw - c.yaw)) > 0.63) continue;
        const gap = bodyGap(c, o);
        if (gap < this.pairGap) {
          this.pairGap = gap;
          this.pair = Math.max(1 - smooth(4, 16, dist), 1 - smooth(2, 4, gap));
          this.partner = o;
        }
      }
    if (this.pairGap <= 1.75) {
      if (this.following !== this.partner) this.closeTime = 0;
      this.following = this.partner;
      this.closeGrace = 1.1;
      this.closeTime += dt;
      this.closeBest = Math.max(this.closeTime, this.closeBest);
    } else {
      this.closeGrace -= dt;
      if (blocked || this.closeGrace <= 0) {
        this.closeTime = this.closeGrace = 0;
        this.following = null;
      }
    }
    if (!this.partner) return;
    this.pairTime += dt;
    const close = 1 - smooth(0.75, 2.35, this.pairGap);
    const length = this.partner === this.following ? clamp(this.closeTime / 4) : 0;
    this.pairBoost = 1 + this.pair + close * (2 + 4 * length);
    this.bestBoost = Math.max(this.bestBoost, this.pairBoost);
  }
  step(input, assist = 2, rivals = [], dt = STEP) {
    if (this.done) return;
    if (!this.started && (input.gas > 0 || input.brake > 0)) this.started = true;
    if (!this.started) return;
    const c = this.car,
      t = this.track;
    this.time += dt;
    if (t.arena) {
      if (input.gas > 0.02 || input.brake > 0.02 || c.speed > 0.21 || Math.abs(c.r) > 0.13) c.parked = false;
      else if (c.speed < 0.15 && Math.abs(c.r) < 0.08) c.parked = true;
    }
    const actual =
      assist === 2
        ? moderate(
            c,
            input,
            this.lead ? [] : rivals,
            dt,
            this.mode === 'online',
            t.arena ? 0 : cornerPressure(this, input)
          )
        : input;
    c.step(actual, dt, assist);
    if (t.arena && !c.parked) this.drivingTime += dt;
    this.metres += c.speed * dt;
    this.contact = null;
    // If another contact pushes us back into the previous neighbour,
    // settle the whole group before moving the camera or awarding points.
    const passes = c.parked ? 0 : rivals.length > 1 ? 5 : 1;
    for (let i = 0; i < passes; i++) {
      let hit = false;
      for (const other of rivals) {
        const bump = collide(c, other, this.mode === 'online' || (t.arena && other.parked));
        if (!bump) continue;
        hit = true;
        if (this.time - this.lastTouch > 0.36) this.touches++;
        this.lastTouch = this.time;
        if (!this.contact || bump.closing > this.contact.closing) this.contact = bump;
        if (bump.closing > 3.4 || bump.depth > 0.42) this.hardTouch = this.time;
      }
      if (!hit) break;
    }
    const n = t.nearest(c.x, c.z, this.near.index);
    const hit = Math.max(c.bank(n, t.half, dt), t.arena ? pressPost(c) : 0),
      delta = t.arena ? c.speed * dt : t.delta(n.s, this.near.s);
    this.near = n;
    if (Math.abs(delta) < 1.3) this.distance += delta;
    const previous = this.bestProgress;
    this.bestProgress = Math.max(previous, this.distance);
    const forward = t.arena ? c.u : c.vx * n.rz - c.vz * n.rx;
    this.wrong = !t.arena && forward < -2.5;
    this.onEdge = hit > 0;
    this.angle = Math.abs(c.beta) / DEG;
    this.topSpeed = Math.max(this.topSpeed, c.speed);
    const spinout = this.angle > 80 || c.u < -1;
    if ((hit > 0.25 || spinout) && !this.crashed && this.time - this.lastCrash > 0.85) {
      this.bank(0.45);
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
    this.updateTandem(rivals, dt);
    if (this.drifting) {
      this.driftTime += dt;
      this.chain += dt;
      const dir = Math.sign(c.beta);
      if (this.direction && dir !== this.direction && this.chain > 0.6) {
        this.transitions++;
        this.pending += 90 * this.combo;
      }
      this.direction = dir;
      this.maxAngle = Math.max(this.maxAngle, this.angle);
      this.idle = 0;
      this.combo = 1 + Math.min(4, Math.floor(this.chain / 2.3)) * 0.5;
      const factor = (0.38 + Math.min(this.angle, 58) / 36) * (0.52 + Math.min(c.speed, 28) / 27);
      const earned = advance * 6.9 * factor * this.combo;
      this.pending += earned * this.pairBoost;
      for (const clip of t.clips) {
        if (Math.abs(n.s - clip.s) < 6 && n.offset * clip.side > t.half - 4.9 && !this.clips.has(clip)) {
          this.clips.add(clip);
          this.clipCount++;
          this.pending += 250;
        }
      }
    } else if (this.pending > 0) {
      this.idle += dt;
      if (this.idle > 1.65) this.bank();
    }
    if (
      !t.arena &&
      this.distance >= this.completed * t.length + (this.check + 1) * t.spacing - 0.03 &&
      this.check < t.gates &&
      forward > 0
    ) {
      this.check++;
      if (this.check === t.gates) this.completeLap();
    }
  }
  // Each lap pays for itself, even in an open session. Keep only a summary
  // and let distance continue to grow so the coach never has to respawn.
  completeLap() {
    this.bank();
    const score = this.score - this.lapBase,
      time = this.time - this.lapStart;
    const stars = this.track.goals.filter((g) => score >= g).length;
    const credits = Math.floor(score / 10) + 350 + 100 * stars;
    this.completed++;
    this.lastLap = { score, time, stars, credits };
    this.bestLapTime = Math.min(this.bestLapTime, time);
    this.bestLapScore = Math.max(this.bestLapScore, score);
    this.lapBase = this.score;
    this.lapStart = this.time;
    this.earned += credits;
    if (this.lapLimit && this.completed >= this.lapLimit) this.done = true;
    else {
      this.check = 0;
      this.clips.clear();
    }
  }
  finishSession() {
    if (this.done) return;
    this.stopEarly = true;
    this.done = true;
    this.bank();
  }
}

// The coach uses only pedals and steering. Curvature ahead determines its braking
// point and the actual velocity vector feeds the steering loop during drift.
export class Coach {
  constructor(track, offset = 1.45, setup = {}, pursuing = false) {
    this.track = track;
    this.offset = offset;
    this.car = new Car({
      model: 1,
      tires: setup.tires >= 2 ? 3 : 2,
      // A shorter lock keeps pursuit corrections from turning into a deep slide.
      rack: Math.round((setup.rack || 0) * (pursuing ? 0.33 : 0.55)),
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
