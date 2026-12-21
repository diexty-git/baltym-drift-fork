import { Car, STEP } from './physics.js';
import { BAYS, PLAZA, pressPost } from './plaza.js';
import { cleanConfig } from './specs.js';
import { collide, clearance } from './contact.js';
import { clamp, damp, wrap, mix, smooth } from './math.js';

const slots = [2, 1, 4, 3, 5],
  configs = [
    [1, 2, 96, 1],
    [2, 5, 74, 0],
    [0, 4, 33, 3],
    [1, 6, 44, 0],
    [0, 3, 72, 2],
  ];
const direction = (car) => car.yaw - car.beta,
  MARKERS = 144;
// Distance sampling keeps the lead car's line through stops and hairpins.
// Only the last 30 m are needed for formation, plus room for steering look-ahead.
class Trail {
  constructor() {
    this.dots = Array.from({ length: MARKERS }, () => ({}));
  }
  reset(car) {
    this.cursor = 0;
    this.distance = 0;
    this.x = car.x;
    this.z = car.z;
    this.write(car);
  }
  write(car) {
    const dot = this.dots[this.cursor];
    dot.s = this.distance;
    dot.x = car.x;
    dot.z = car.z;
    dot.yaw = direction(car);
    dot.turn = car.turn;
  }
  add(car) {
    this.distance += Math.hypot(car.x - this.x, car.z - this.z);
    this.x = car.x;
    this.z = car.z;
    if (this.distance - this.dots[this.cursor].s > 0.39) {
      this.cursor = (this.cursor + 1) % MARKERS;
      this.write(car);
    }
  }
  at(back) {
    const d = this.distance - back;
    let q = this.dots[this.cursor],
      idx = this.cursor;
    for (let j = 0; j < MARKERS - 1 && q.s > d && q.s > 0; j++) {
      idx = idx === 0 ? MARKERS - 1 : idx - 1;
      q = this.dots[idx];
    }
    return q;
  }
}
export class Convoy {
  constructor(leader, cfg = {}) {
    this.trail = new Trail();
    cfg = cleanConfig(cfg);
    // The heavier estate rolls into its slide later than the two sedans.
    this.turnLead = [3.75, 4, 3][cfg.model] * smooth(0.72, 0.82, leader.spec.mu);
    this.fleet = configs.map(([model, paint, number, vinyl], i) => {
      if (i === 0 && cfg.model === 2 && cfg.tires >= 2) model = 2;
      const spec = cleanConfig({
        model,
        paint: paint === cfg.paint ? 1 : paint,
        number: number === cfg.number ? 88 : number,
        vinyl,
        wheels: i % 4,
        lights: i % 3,
        engine: cfg.engine + 1,
        springs: cfg.springs,
        tires: cfg.tires + 2,
        rack: cfg.rack,
      });
      const car = new Car(spec);
      car.id = 'wing' + i;
      return { car, cfg: spec, slot: slots[i], i };
    });
    this.cars = this.fleet.map((q) => q.car);
    this.reset(leader);
  }
  reset(car) {
    this.trail.reset(car);
    this.timer = this.stepId = 0;
    this.started = false;
    for (const driver of this.fleet) {
      driver.car.reset(BAYS[driver.slot]);
      driver.car.parked = true;
      driver.steer = driver.gas = driver.brake = driver.hand = 0;
      driver.departed = false;
    }
  }
  plan(driver, leader, dt) {
    const car = driver.car,
      i = driver.i,
      v = car.speed,
      lead = this.trail;
    if (!driver.departed) {
      if (this.timer < 0.585 - 1.93 * (leader.spec.mu - 0.674) + i * 0.4) return;
      driver.departed = true;
    }
    // Pull in as the leading car rotates. Error is measured along the actual
    // velocity vector, so counter-steering does not cut across the inside car.
    const lock = smooth(45, 61, leader.spec.lock);
    const slip = smooth(0.16, 0.61, Math.abs(leader.beta)) * smooth(4, 10, leader.speed);
    // A car at wide lock scrubs off speed until the whole group is on a
    // much smaller circle. Make room for the tail and keep steering at low speed.
    const tight =
      (1 - smooth(8, 13, leader.speed)) *
      smooth(4, 7, leader.speed) *
      smooth(40, 55, leader.spec.lock) *
      smooth(45, 88, lead.distance);
    const gap = 5.2 + 1.6 * tight - (1.6 + 0.86 * lock) * slip + i * 6.0;
    const q = lead.at(gap);
    const s = Math.sin(q.yaw),
      k = Math.cos(q.yaw);
    const x = q.x - car.x,
      z = q.z - car.z;
    const along = x * s - z * k + lead.distance - q.s - gap;
    const side = x * k + z * s;
    // On studded tyres the nearest chaser starts rotating before reaching the
    // same point as the leader. Waiting for that point leaves it outside the bend.
    const cue = i === 0 ? this.turnLead * (1 - tight) : 0;
    const ahead = lead.at(Math.max(0, gap + along * mix(0.45, 1.3, tight) - cue));
    const err = wrap(ahead.yaw - direction(car));
    const d = Math.hypot(x, z);

    const cruise = (0.7 - 0.08 * lock + 0.38 * tight) * ahead.turn;

    // If a slide breaks up the group, follow a point ahead on the trail.
    // Rejoin under tyre power without snapping to the new position.
    const missed = smooth(12, 25, d) * smooth(gap + 3, gap + 18, lead.distance);
    const target = lead.at(Math.max(0, gap - 12));
    const pursuit = wrap(Math.atan2(target.x - car.x, car.z - target.z) - direction(car));
    const steer = mix(
      clamp(cruise + err * mix(4.46, 3, tight) + side * 0.083, -1, 1),
      clamp(pursuit * 2.6, -1, 1),
      missed
    );
    const low = mix(smooth(3, 10, v), smooth(1.5, 6, v), tight);
    driver.steer = damp(driver.steer, steer * (0.14 + low * 0.86), 14, dt);
    const accel = clamp(leader.ax * Math.cos(leader.beta) - leader.ay * Math.sin(leader.beta), -6, 3.6);
    const coast = clamp(leader.speed - v, -4, 4);
    const catchUp = Math.min(leader.speed + d * 0.46, 29 - 22 * smooth(0.48, 1.63, Math.abs(pursuit)));
    const demand = mix(accel + clamp(1.55 * along, -8, 6) + 3 * coast + 0.35, 2 * (catchUp - v), missed);
    const drift = smooth(0.1, 0.7, Math.abs(driver.steer));
    const base = 0.14 + 0.83 * drift;
    driver.gas = clamp(base + Math.max(0, demand) * 0.36) * (1 - smooth(2, 5, -demand));
    driver.brake = clamp((base * 3.25 - drift * 1.84 - demand) * 0.17);
    if (
      leader.throttle > 0.6 &&
      leader.speed > 0.22 &&
      leader.gear > 0 &&
      leader.speed > v - 0.7 &&
      v < 9 + 7.4 * smooth(0.722, 0.82, leader.spec.mu) &&
      lead.distance < gap + 31
    ) {
      driver.gas = 1;
      driver.brake = 0;
    }

    this.slowForTraffic(driver, leader, along, demand);
  }
  slowForTraffic(driver, leader, along, demand) {
    const car = driver.car,
      v = car.speed;
    // Predict the bumper clearance through a turn, including neighbours.
    let risk = 0;
    if (v > 0.16)
      for (let j = -1; j < this.cars.length; j++) {
        const b = j < 0 ? leader : this.cars[j];
        if (b === car) continue;
        const dx = b.x - car.x,
          dz = b.z - car.z;
        if (dx * dx + dz * dz > 225 || dx * car.vx + dz * car.vz < 0.7 * v) continue;
        const closing = ((car.vx - b.vx) * dx + (car.vz - b.vz) * dz) / Math.max(1, Math.hypot(dx, dz));
        if (closing < 0.05 && !b.parked) continue;
        const ahead = clearance(car, b, clamp(0.29 + 0.05 * closing, 0.29, 0.65));
        const margin = b.parked ? 0.65 : 0.08;
        const force = clamp((margin - ahead) * 1.7) * smooth(0.05, 1.1, closing);
        risk = Math.max(risk, force);
      }
    if (leader.brake > 0.14 && leader.throttle < 0.2 && along < 1.3)
      risk = Math.max(risk, smooth(-1.15, 0.15, v - leader.speed) * leader.brake);
    driver.gas *= 1 - risk;
    driver.brake = Math.max(driver.brake, risk);
    const stop = leader.parked || leader.gear < 0 || (leader.speed < 0.48 && leader.throttle < 0.13);
    if (stop) {
      driver.gas = 0;
      driver.brake = 1;
    }
    driver.hand = 0;
    // Releasing the foot brake below walking pace avoids the automatic reverse gear.
    if (v < 1.24 && (driver.brake > 0.25 || (demand < 0.01 && driver.gas < 0.14))) {
      driver.brake = driver.gas = 0;
      driver.hand = 1;
    }
    car.parked = !driver.gas && v < 0.13 && Math.abs(car.r) < 0.08;
  }
  step(leader, input, dt = STEP) {
    if (!this.started && (input.gas > 0.02 || (leader.gear > 0 && leader.speed > 1))) this.started = true;
    if (!this.started) return;
    this.timer += dt;
    this.trail.add(leader);
    // 30 Hz driver decisions and the same 120 Hz physics as the player.
    const update = this.stepId++ % 4 === 0;
    for (const driver of this.fleet) {
      if (update) this.plan(driver, leader, dt * 4);
      const car = driver.car;
      if (!car.parked || driver.gas || car.speed > 0 || car.r || car.brake || car.throttle > 0.01) {
        // Brake lights are an immediate cue. Waiting for the next 30 Hz plan
        // can use up the last few centimetres behind an emergency stop.
        if (input.brake > 0.28 && input.gas < 0.08 && car.speed > 1.35 && car.speed > leader.speed - 1.15) {
          driver.brake = Math.max(driver.brake, input.brake);
          driver.hand = input.hand || 0;
          driver.gas = 0;
        }
        car.step(driver, dt, 2);
        car.bank(PLAZA.nearest(car.x, car.z), PLAZA.half, dt);
        pressPost(car);
      }
    }
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      for (let j = 0; j < i; j++) collide(car, this.cars[j]);
      if (leader.parked) collide(car, leader, true);
    }
  }
}
