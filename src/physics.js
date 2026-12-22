import { strike } from './damage.js';
import { clamp, DEG, damp, mix, move, smooth, wrap } from './math.js';
import { steeringTarget } from './assist.js';
import { vehicleSpec } from './specs.js';

import { BASE } from './dimensions.js';

export const STEP = 1 / 120,
  WB = BASE,
  TRACK = 1.44;
const g = 9.81,
  wheelRadius = 0.298;
const ratios = [3.67, 2.1, 1.36, 1, 0.82].map((v) => v * 4.1);

function torqueAtRpm(engine, rpm) {
  const curve = engine.torqueCurve;
  if (rpm <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [upperRpm, upperTorque] = curve[i];
    if (rpm <= upperRpm) {
      const [lowerRpm, lowerTorque] = curve[i - 1];
      const t = (rpm - lowerRpm) / (upperRpm - lowerRpm);
      return lowerTorque + (upperTorque - lowerTorque) * t;
    }
  }
  return curve[curve.length - 1][1];
}
const sign = Math.sign,
  abs = Math.abs,
  sqrt = Math.sqrt;

// Normalised brush response. Peak grip falls gently as the studs start to plough.
function tire(s) {
  return (s / sqrt(1 + s * s)) * (0.875 + 0.125 / (1 + 0.155 * s * s));
}

// SI units. Local forward is -Z, right is +X. Positive yaw steers right.
// No acceleration is applied by the steering aid. It only turns the front rack.
export class Car {
  constructor(config = {}) {
    this.spec = vehicleSpec(config);
    this.dents = 0;
    this.a = WB * (1 - this.spec.front);
    this.b = WB - this.a;
    this.reset({ x: 0, z: 0, yaw: 0 });
  }
  reset(p, speed = 0) {
    Object.assign(this, {
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      r: 0,
      steer: 0,
      turn: 0,
      swingLoad: 0,
      charge: 0,
      anchor: 0,
      hang: 0,
      flick: 0,
      slipFL: 0,
      slipFR: 0,
      slipRear: 0,
      vx: Math.sin(p.yaw) * speed,
      vz: -Math.cos(p.yaw) * speed,
      u: speed,
      v: 0,
      speed,
      beta: 0,
      ax: 0,
      ay: 0,
      wheel: speed,
      throttle: 0,
      brake: 0,
      hand: 0,
      slip: 0,
      spin: 0,
      gear: 1,
      rpm: 950,
      shift: 0,
      roll: 0,
      pitch: 0,
      rollV: 0,
      pitchV: 0,
      off: 0,
      snowDepth: 0,
      paceBrake: 0,
      guard: 0,
      impact: 0,
      damageDelay: 0,
      nudge: 0,
      scrape: 0,
      reverseDelay: 0,
      frontSpin: 0,
      rearSpin: 0,
      steerL: 0,
      steerR: 0,
    });
  }
  // steer in [-1,1], gas/brake/hand in [0,1]. Assist 0 = manual, 1 = sport, 2 = drift.
  step(input, dt = STEP, assist = 2, snow = this.snowDepth) {
    const c = this.spec,
      mass = c.mass,
      co = Math.cos(this.yaw),
      si = Math.sin(this.yaw);
    let u = this.vx * si - this.vz * co,
      v = this.vx * co + this.vz * si;
    const speed = Math.hypot(u, v),
      r = this.r,
      beta = Math.atan2(-v, Math.max(0.5, abs(u)));
    const turn = clamp(input.steer || 0, -1, 1),
      pedal = clamp(input.gas || 0),
      stop = clamp(input.brake || 0);
    this.hand = move(this.hand, clamp(input.hand || 0), dt * 10);
    this.turn = damp(this.turn, turn, abs(turn) > abs(this.turn) ? 6.3 : 8, dt);
    this.off = smooth(0.03, 2.25, snow);
    this.nudge = move(this.nudge, 0, dt * 2.9);
    this.scrape = move(this.scrape, 0, dt * 5);
    this.impact = move(this.impact, 0, dt * 2.5);
    if (this.damageDelay > 0) this.damageDelay -= dt;
    const hand = this.hand,
      off = this.off;
    // Hold brake at walking speed to select reverse. A pedal change brakes first.
    if (stop > 0.05 && pedal < 0.05 && speed < 1.15) this.reverseDelay += dt;
    else if (!stop || pedal) this.reverseDelay = 0;
    if (this.reverseDelay > 0.24 && speed < 1.15) this.gear = -1;
    if (this.gear < 0 && pedal > 0.01 && u > -0.55) this.gear = 1;
    const rev = this.gear < 0;
    this.brake = move(this.brake, rev ? pedal : stop, dt * 7.8);
    this.throttle = damp(this.throttle, rev ? stop : pedal, c.engine?.throttleResponse ?? 10 + c.hp / 55, dt);
    const t = this.throttle,
      brake = this.brake;
    const steerInput = this.turn,
      control = assist > 0 && !rev;
    const mu = c.mu * mix(1, 0.68, off);
    const weight = mass * g;
    // The spring load builds over the stroke. The immediate share models
    // unsprung transfer, the rest follows the pitch and roll springs.
    const fore = mix(this.ax, (this.pitch * 165 * c.stiffness) / 0.91, 0.28);
    const sideLoad = mix(this.ay, (this.roll * 157 * c.stiffness) / 1.19, 0.34);
    const frontShare = clamp(c.front - (fore * c.height) / (g * WB), 0.32, 0.72);
    const cross = clamp((sideLoad * c.height) / (g * TRACK), -0.28, 0.28);
    // Relax lateral tyre deflection over distance rather than frame count.
    const range = Math.max(4, abs(u)) * dt;
    const moving = smooth(2, 7, speed);
    const settleF = 1 - moving * Math.exp(-range / 0.37);
    const settleR = 1 - moving * Math.exp(-range / 0.49);
    const frontN = weight * frontShare,
      rearN = weight - frontN;
    let fx = 0,
      fy = 0,
      moment = 0;
    let wheelForce = 0;
    // Both rear tyres share one angular velocity (welded differential).
    const rv = v - this.b * r;
    this.slipRear += settleR * (rv - this.slipRear);
    for (let side = -1; side < 2; side += 2) {
      const arm = side * TRACK * 0.5,
        ru = u - arm * r;
      const normal = rearN * (0.5 - side * cross);
      const scale = 9.8 / Math.max(4, abs(ru));
      const sx = (this.wheel - ru) * scale,
        sy = -this.slipRear * scale;
      const slip = sqrt(sx * sx + sy * sy) + 1e-7;
      const f = ((normal * mu * tire(slip)) / slip) * (1 + 0.055 * side * cross * 2);
      const x = f * sx,
        y = f * sy;
      fx += x;
      fy += y;
      moment -= this.b * y + arm * x;
      wheelForce += x;
    }
    const driveSpeed = abs(this.wheel),
      shift = (this.shift = Math.max(0, this.shift - dt)),
      engine = c.engine,
      gearRatios = c.gearbox?.ratios ?? [3.67, 2.1, 1.36, 1, 0.82],
      finalDrive = c.gearbox?.finalDrive ?? 4.1;
    const rpmAt = (gear) =>
      (driveSpeed * gearRatios[gear - 1] * finalDrive * 60) / (wheelRadius * 2 * Math.PI);
    if (!rev && !shift && hand < 0.2) {
      if (
        this.gear < gearRatios.length &&
        rpmAt(this.gear) > (engine?.shiftUpRpm ?? 6940) &&
        driveSpeed < Math.max(14, speed * 1.55)
      ) {
        this.gear++;
        this.shift = 0.13;
      } else if (
        this.gear > 1 &&
        rpmAt(this.gear) < (engine?.shiftDownRpm ?? 2760) &&
        rpmAt(this.gear - 1) < (engine ? engine.revLimit + 150 : 6520)
      ) {
        this.gear--;
        this.shift = 0.09;
      }
    }
    const rpm = rpmAt(rev ? 1 : this.gear);
    this.rpm = damp(
      this.rpm,
      clamp(
        Math.max((engine?.idleRpm ?? 940) + 1550 * t, rpm, hand * t * 5200),
        engine?.idleRpm ?? 900,
        engine?.revLimit ?? 7440
      ),
      15,
      dt
    );
    const torque = engine
      ? torqueAtRpm(engine, this.rpm)
      : c.hp * 1.245 * (1 - 0.28 * ((this.rpm - 4400) / 3800) ** 2);
    let drive = engine
      ? (t * torque * gearRatios[rev ? 0 : this.gear - 1] * finalDrive * engine.efficiency) / wheelRadius
      : ((t * torque * gearRatios[rev ? 0 : this.gear - 1] * finalDrive * 0.9) / wheelRadius);
    drive *= this.shift ? 0.18 : 1;
    // A progressive throttle map keeps a phone's digital pedal usable on ice.
    // Torque is cut above the target wheel speed, never added above engine output.
    const slipAim =
      (0.13 + (0.045 + 0.04 * t) * abs(steerInput)) * Math.max(6, speed) +
      abs(rv) * (0.58 + 0.27 * abs(steerInput)) +
      0.45;
    const spinLimit = Math.max(0, rev ? -u : u) + slipAim * (control ? (assist === 2 ? 1 : 1.12) : 1.45);
    drive *= 1 - smooth(spinLimit * 0.93, spinLimit + 0.5, driveSpeed);
    drive *= engine
      ? 1 - smooth(engine.revLimit - 260, engine.revLimit + 90, this.rpm)
      : 1 - smooth(6950, 7530, rpm);
    if (rev) drive *= -0.69 * (1 - smooth(6, 10, -u));
    const dragTorque = (1 - t) * mix(110, 270, driveSpeed / 38);
    const inertiaEq = 44;
    this.wheel += (dt * (drive * (1 - hand) - wheelForce)) / inertiaEq;
    this.wheel = move(this.wheel, 0, ((dragTorque + brake * rearN * 0.73 + hand * 8500) * dt) / inertiaEq);
    this.slip = abs(this.wheel - u);
    this.spin = clamp(this.slip / Math.max(speed, 5));
    // Driver assistance: predict the required front slip angle from rear forces,
    // requested attitude and yaw error. A limited rack can still run out of lock.
    const fv = v + this.a * r,
      lock = c.lock * DEG;
    const target = steeringTarget(this, u, speed, beta, fv, frontN * mu, moment, mu, assist, turn, dt);
    this.steer = move(this.steer, clamp(target, -lock, lock), c.rackRate * DEG * dt);
    const leftRight = ((0.14 * TRACK) / WB) * Math.sin(this.steer) ** 2;
    this.steerL = this.steer - leftRight;
    this.steerR = this.steer + leftRight;
    for (let side = -1; side < 2; side += 2) {
      const arm = side * TRACK * 0.5,
        fu = u - r * arm;
      const a = side < 0 ? this.steerL : this.steerR;
      const s = Math.sin(a),
        q = Math.cos(a);
      const long = fu * q + fv * s,
        lat = fv * q - fu * s;
      const normal = frontN * (0.5 - side * cross),
        f = normal * mu * (1 + 0.01 * c.trim) * (1 + 0.055 * side * cross * 2);
      const relaxation =
        side < 0
          ? (this.slipFL += settleF * (lat - this.slipFL))
          : (this.slipFR += settleF * (lat - this.slipFR));
      const longitudinal = -brake * 0.93 * clamp(long * 2, -1, 1);
      const lateral = -tire((10.2 * relaxation) / Math.max(3.8, abs(long))) * sqrt(1 - longitudinal ** 2);
      const x = f * (q * longitudinal - s * lateral),
        y = f * (q * lateral + s * longitudinal);
      fx += x;
      fy += y;
      moment += this.a * y - arm * x;
    }
    const loss = (0.14 + 0.00052 * speed ** 2 + off * (2.8 + 0.026 * speed * speed)) / Math.max(1, speed);
    const ax = fx / mass - u * loss,
      ay = fy / mass - v * loss;
    this.ax = damp(this.ax, ax, c.stiffness * 8, dt);
    this.ay = damp(this.ay, ay, c.stiffness * 8, dt);
    this.vx += (ax * si + ay * co) * dt;
    this.vz += (-ax * co + ay * si) * dt;
    this.r = clamp(r + dt * (moment / c.inertia - (0.35 + off * 1.6) * r), -3.4, 3.4);
    if (speed < 0.24 && t < 0.04 && driveSpeed < 0.24) {
      this.vx = move(this.vx, 0, dt);
      this.vz = move(this.vz, 0, dt);
      this.r = move(this.r, 0, dt * 1.5);
    }
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.yaw = wrap(this.yaw + this.r * dt);
    this.u = u;
    this.v = v;
    this.beta = beta;
    this.speed = speed;
    this.frontSpin = wrap(
      this.frontSpin - (dt * (u * Math.cos(this.steer) + fv * Math.sin(this.steer))) / wheelRadius
    );
    this.rearSpin = wrap(this.rearSpin - (dt * this.wheel) / wheelRadius);
    // Sprung body response, separate from the unsprung wheels.
    const k = c.stiffness;
    this.rollV += dt * (1.19 * this.ay - 157 * k * this.roll - 15 * k * this.rollV);
    this.pitchV += dt * (0.91 * this.ax - 165 * k * this.pitch - 16 * k * this.pitchV);
    this.roll += this.rollV * dt;
    this.pitch += this.pitchV * dt;
  }
  bank(p, half, dt = STEP) {
    // Support point of a rounded rectangle against the bank normal. A tail
    // sweep can hit a snow wall even when both axles are still on the ice.
    const dir = sign(p.offset),
      nx = p.rx * dir,
      nz = p.rz * dir;
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    const longitudinal = nx * s - nz * c,
      lateral = nx * c + nz * s;
    const radius = 0.115,
      length = this.spec.bodyLength * 0.5 - radius,
      halfWidth = 0.81 - radius,
      offset = this.spec.bodyOffset;
    const extent = abs(longitudinal) * length - longitudinal * offset + abs(lateral) * halfWidth + radius;
    const depth = abs(p.offset) + extent - half;
    // Loose snow at the lip loads the tyres before the body hits the packed wall.
    const axle = abs(longitudinal) * (longitudinal > 0 ? this.a : this.b);
    this.snowDepth = Math.max(0, abs(p.offset) + axle + abs(lateral) * 0.79 + 0.38 - half);
    if (depth <= 0) return 0;
    // Blend the moment arm over a small angle to avoid sudden reversals when
    // both bumpers touch together. The snow deforms and dissipates energy.
    const arm =
      (length * clamp(longitudinal * 8, -1, 1) - offset) * lateral -
      halfWidth * clamp(lateral * 8, -1, 1) * longitudinal;
    const velocity = this.vx * nx + this.vz * nz;
    const contactSpeed = velocity + arm * this.r;
    const angular = ((arm * this.spec.mass) / this.spec.inertia) * 0.36;
    const kick = (Math.max(0, depth * 21 + contactSpeed * 5.7) * dt) / (1 + arm * angular);
    this.vx -= nx * kick;
    this.vz -= nz * kick;
    this.r = clamp(this.r - kick * angular, -3.4, 3.4);
    if (contactSpeed > 2.8 && depth > 0.16) this.impact = Math.max(this.impact, clamp(contactSpeed / 9));
    if (depth > 0.145 && contactSpeed > 6.2)
      strike(
        this,
        contactSpeed,
        halfWidth * clamp(lateral * 7, -1, 1),
        length * clamp(longitudinal * 8, -1, 1),
        true
      );
    const limit = 1.47;
    if (depth > limit) {
      this.x -= nx * (depth - limit);
      this.z -= nz * (depth - limit);
      const outgoing = Math.max(0, velocity - kick);
      this.vx -= nx * outgoing * 1.11;
      this.vz -= nz * outgoing * 1.11;
      if (outgoing > 0) this.r *= 0.75;
    }
    return depth;
  }
}
