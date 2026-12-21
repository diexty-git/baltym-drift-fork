import { clamp, damp, DEG, mix, smooth } from './math.js';

// Store the side and magnitude of an established slide. The signed value is a
// fraction of the assist to relax, not a torque or a change to the car's yaw.
function transfer(car, beta, speed, turn, dt) {
  const side = Math.sign(beta);
  const angle = Math.abs(beta) / DEG;
  const courseRate = (car.ay * Math.cos(beta) + car.ax * Math.sin(beta)) / Math.max(4.2, speed);
  const growth = (side * (car.r - courseRate)) / DEG;
  const load =
    smooth(8, 23, angle + clamp(growth * 0.145, 0, 9)) * smooth(6, 12, angle) * smooth(4.2, 8.7, speed);
  if (side * car.turn > 0.44 && side * turn > 0.25 && load > 0.05) {
    if (car.swingLoad * side <= 0) car.swingLoad = 0;
    car.flick = damp(car.flick, 0, 14, dt);
    car.swingLoad = damp(car.swingLoad, side * load, load > Math.abs(car.swingLoad) ? 12 : 3, dt);
  } else if (car.swingLoad) {
    const initial = Math.sign(car.swingLoad);
    const crossed = initial * beta < 1.2 * DEG;
    const caught = crossed && initial * car.r > -0.034;
    const settled = load < 0.1 && Math.abs(car.r) < 0.23 && angle < 9;
    // Brief opposite input adds follow-through. Recover damping at the first
    // turning point so a single release cannot start a perpetual pendulum.
    if (initial * turn < -0.25 && initial * beta > 3 * DEG)
      car.flick = damp(car.flick, Math.abs(turn), 8, dt);
    car.swingLoad = damp(car.swingLoad, 0, caught ? 2.1 : settled ? 7 : 0.05, dt);
    if (Math.abs(car.swingLoad) < 0.001) car.swingLoad = car.flick = 0;
  }
  const free = 1 - smooth(0.05, 0.65, Math.abs(car.turn));
  const onGas = 0.72 + 0.28 * Math.pow(car.throttle, 0.88);
  return clamp(Math.abs(car.swingLoad) * 1.08) * Math.pow(free, 1.26) * onGas;
}

// Let the driven wheels lose torque immediately on a lift. Release the
// cornering target more slowly, so a dab of gas can still recover the slide.
function storedSlip(car, beta, speed, turn, dt, mode) {
  const direction = Math.sign(beta),
    power = car.throttle;
  const loaded = smooth(7, 20, Math.abs(beta) / DEG) * smooth(4.2, 8, speed);
  const sustaining = smooth(0.08, 0.62, turn * direction) * loaded;
  // Wide lock needs more time to recover rear wheel speed. Apply the
  // extra margin only at the beginning of a lift, never on a long coast.
  const wide =
    smooth(43, 53, car.spec.lock) * smooth(35, 51, Math.abs(beta) / DEG) * smooth(0.54, 0.88, car.charge);
  car.charge = damp(
    car.charge,
    power,
    power >= car.charge ? 13 : mix(12, 2.05 - 1.06 * wide, sustaining),
    dt
  );
  const hold = mode === 2 ? 1 : 0.76;
  const opposed = car.anchor * turn < -0.02;
  if (car.hand > 0.15 && loaded > 0.25 && direction * turn > -0.15 && !opposed) {
    if (!car.hang) car.anchor = beta;
    else car.anchor = damp(car.anchor, beta, 3.8, dt);
    car.hang = 0.44 * hold;
  } else car.hang = Math.max(0, car.hang - dt);
  if (opposed || car.anchor * beta < 0 || speed < 4.2 || car.brake > 0.6) car.hang = 0;
  if (!car.hang) car.anchor = 0;
  return mix(power, Math.max(power, car.charge), sustaining * hold * (0.91 + 0.064 * wide));
}

// Compute only the rack request. The four contact patches, rack travel and
// rotational inertia determine how fast the car can actually change sides.
export function steeringTarget(
  car,
  u,
  speed,
  beta,
  frontVelocity,
  frontGrip,
  rearMoment,
  mu,
  mode,
  turn,
  dt
) {
  const spec = car.spec,
    steer = car.turn,
    t = car.throttle;
  const raw = (steer * spec.lock * DEG) / (1 + speed * (mode === 0 ? 0.055 : 0.115));
  if (mode === 0 || car.gear < 0 || u <= 1.5) {
    car.swingLoad = car.flick = 0;
    car.charge = car.throttle;
    car.anchor = car.hang = 0;
    return raw;
  }
  const response = smooth(2, 8, speed);
  const swing = transfer(car, beta, speed, turn, dt) * response;
  const opposite = (-Math.sign(car.swingLoad) * beta) / DEG;
  const widen = 1 + 0.32 * car.flick;
  const overshoot = smooth(6 * widen, 29 * widen, opposite);
  const driftDamping = mix(mix(1.05, 0.32, car.flick), 3.5, overshoot);
  const restoring = mix(4.3, 2.1, car.flick);
  const stiffness = mix(14.6, restoring, swing * smooth(-6, 6, opposite)) * mix(0.97, 1.08, spec.trim / 3);
  const damping = mix(6.18, driftDamping, swing);
  // At walking speed a high-lock build needs a smaller target angle to retain
  // enough forward tyre speed for counter-steer to catch it.
  const power = storedSlip(car, beta, speed, turn, dt, mode);
  const peak = 6 + (power + power * (1 - power) * 0.59) * (spec.lock - 10) + car.hand * 20 + 4 * car.brake;
  const safeSlip = 31 + 32 * smooth(4.4, 11.8, speed);
  let desired = (steer + steer * (1 - steer * steer) * 0.16) * Math.min(peak, safeSlip) * DEG * response;
  if (car.hang) {
    const hanging = smooth(0, 0.27, car.hang) * smooth(0, 8, Math.abs(car.anchor) / DEG);
    const sign = Math.sign(car.anchor);
    const aim = clamp(Math.abs(car.anchor) + 1.6 * DEG, 0, Math.min(53, safeSlip) * DEG);
    desired = mix(desired, sign * Math.max(aim, sign * desired), hanging);
  }
  const pathRate = ((steer * mu * 9.81) / Math.max(5, speed)) * (0.92 - 0.16 * t);
  const angularAcceleration = (desired - beta) * stiffness + (pathRate - car.r) * damping;
  const momentAim = angularAcceleration * spec.inertia;
  const requested = clamp((momentAim - rearMoment) / (car.a * frontGrip), -0.91, 0.91);
  const slipAngle = (requested / Math.sqrt(1 - requested * requested)) * 0.105;
  const counter = Math.atan2(frontVelocity, Math.max(3.8, Math.abs(u))) + slipAngle;
  const antiSpin = smooth(41, 56, Math.abs(beta) / DEG);
  const engagement =
    smooth(0.8, 2.6, u) * smooth(1.6, 5.5, speed) * (mode === 2 ? 1 : mix(0.91, 0.993, antiSpin));
  return mix(raw, counter, engagement);
}

// Look ahead at most 90 m at 20 Hz. v² = lateral acceleration / curvature.
// Add braking distance and tyre grip so an upgrade buys speed on corner entry.
// This pedal aid is enabled only in the most accessible driving mode.
export function cornerPressure(run, input) {
  const c = run.car,
    t = run.track,
    v = c.speed;
  if (v < 8 || c.u < 3 || c.hand > 0.1 || !input.gas) {
    run.bendTick = 0;
    return 0;
  }
  if (run.bendTick++ % 6 === 0) {
    let maxSpeed2 = Infinity;
    const grip = c.spec.mu / 0.674;
    const travel = Math.min(v * 3.5 + 10, 90);
    for (let d = 0; d < travel; d += 4) {
      const curve = Math.abs(t.path[(run.near.index + Math.round(d / t.ds)) % t.n].curv);
      const braking = Math.max(0, d - v * 0.48) * 6.82;
      maxSpeed2 = Math.min(maxSpeed2, (5.41 / Math.max(0.001, curve) + braking) * grip);
    }
    run.bendLimit = Math.sqrt(maxSpeed2);
  }
  return 0.56 * smooth(-0.2, 2.35, v - run.bendLimit) * smooth(8, 11, v);
}
