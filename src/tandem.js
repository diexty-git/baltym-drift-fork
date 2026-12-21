import { clamp, damp, DEG, mix, wrap, smooth } from './math.js';

import { clearance } from './contact.js';
export { clearance, bodyGap } from './contact.js';

const tuning = {
  nose: 5.09,
  tail: 3.6,
  pressure: 0.5,
  zone: 0.32,
  short: 3.6,
  span: 4.34,
  turn: 1.35,
  bias: 0.72,
  offset: 1.3,
  mirror: 0.94,
  match: 0.585,
  fast: 0.72,
  slow: 0.19,
};
// Compare velocities in the rotating frame of the bend. An inside line
// requires fewer metres for the same arc, even at the same indicated speed.
export function pacePartner(bot, run, dt) {
  const p = run.car,
    c = bot.car,
    n = bot.near,
    v = c.speed;
  const chasing = run.lead,
    role = chasing ? -1 : 1;
  const gap = bot.dist - run.distance;
  const mid = bot.track.at((bot.dist + run.distance) * 0.5);
  const cos = Math.cos(mid.yaw),
    sin = Math.sin(mid.yaw);
  const dx = c.x - p.x,
    dz = c.z - p.z;
  const course = dx * sin - dz * cos,
    off = dx * cos + dz * sin;
  const close = 1 - smooth(12, 24, Math.abs(gap));
  const parallel = 1 - smooth(0.1, 0.55, Math.abs(wrap(c.yaw - p.yaw)));
  const sliding =
    c.beta * p.beta > 0 ? smooth(0.2, 0.54, Math.min(Math.abs(c.beta), Math.abs(p.beta))) * parallel : 0;
  const target = mix(tuning.nose, tuning.tail, clamp(sliding * tuning.turn)) - (chasing ? 0.36 : 0);
  const delta = role * target - mix(gap, course, close);
  const lateral = clamp(off, -5, 5) * mid.k * (v + p.speed) * 0.5;
  const dv = (p.vx - c.vx) * sin - (p.vz - c.vz) * cos - lateral * close * 0.88;
  const playerAccel = clamp(p.ax * Math.cos(p.beta) - p.ay * Math.sin(p.beta), -5, 3.45);
  // Don't copy a hard lift from the player when they are already too close.
  const weight = chasing ? 1 : 1 - smooth(0.1, 1.7, delta) * smooth(0.4, 3.2, -playerAccel);
  // Match the harder drive out of a turn on double studs. Keep the
  // lighter feed-forward term on the starter tyres.
  const grip = chasing ? smooth(0.674, 0.772, p.spec.mu) : 0;
  const acceleration = clamp(
    weight * 0.85 * playerAccel +
      1.48 * delta +
      2.55 * dv +
      (chasing ? mix(tuning.fast, 0.82, grip) : tuning.slow),
    -6,
    4
  );

  // Blend look-ahead steering with the player's slip and direction of travel.
  // Return to the racing line if the partner runs wide or turns around.
  const bias = clamp(p.beta / 0.46, -1, 1) * (chasing ? tuning.bias : -tuning.offset);
  const path = clamp(run.near.offset * (chasing ? 0.32 : 0.18) + bias, -3.7, 3.7);
  bot.offset = damp(bot.offset, path, 2.65, dt);
  const previousSteer = bot.steer;
  // Faster studs allow a higher corner speed. Without this margin a
  // fully upgraded leader pulls away from the coach on successive bends.
  bot.plan(clamp(1.072 + 0.11 * grip + 0.024 * delta, 0.92, 1.32));
  const travel = c.yaw - c.beta;
  const look = clamp(v * 1.3, 9, 30);
  const aim = bot.track.at(n.s + look, bot.offset);
  const err = wrap(Math.atan2(aim.x - c.x, c.z - aim.z) - travel);
  const command = (((2 * Math.sin(err)) / look) * Math.max(40, v * v)) / 4.6;
  const aimSteer = clamp(mix(bot.steer, command, 0.18), -1, 1);
  const travelError = wrap(travel - (p.yaw - p.beta) - mid.k * clamp(course, -7, 7));
  const adjust = -off * 0.075 - travelError * 1.9;
  // At wide lock slip peaks well after the driver has begun to unwind.
  // Follow the steering cue earlier to line up the next transition.
  const lag = 0.55 * (1 - smooth(43, 55, p.spec.lock));
  const match = chasing ? mix(p.turn, p.beta / 0.66, lag) * 0.82 + adjust : mix(p.turn, p.beta / 0.66, 0.22);
  const tracing =
    close *
    (1 - smooth(1.5, 5, Math.abs(off))) *
    (1 - smooth(0.23, 0.61, Math.abs(err))) *
    (1 - smooth(2, 6, Math.abs(n.offset)));
  const desire = mix(aimSteer, clamp(match, -1, 1), tracing * (chasing ? tuning.mirror : tuning.match));
  bot.steer = damp(previousSteer, desire, chasing ? 12 : 6.5, dt);

  // Keep torque at the rear wheels while trimming pace with the brakes.
  const drift = smooth(0.08, 0.63, Math.abs(bot.steer));
  const demand = Math.min(acceleration, (bot.desiredSpeed + 1.62 - v) * 2);
  const baseline = Math.max(0.135 + drift * 0.82, chasing ? 0.68 * p.throttle : 0);
  bot.gas = clamp(baseline + Math.max(demand, 0) * 0.36) * (1 - smooth(2, 5.1, -demand));
  bot.brake = clamp((baseline * 3.25 - drift * 1.84 - demand) * 0.17);
  if (v < 0.55 && demand <= 0) {
    bot.gas = bot.brake = 0;
  }
  if (p.speed < 0.68 && Math.abs(gap) > target - 0.3 && role * course >= 0) {
    bot.gas = 0;
    bot.brake = v > 0.42 ? 0.87 : 0;
  }
  if (p.throttle > 0.025 && p.gear > 0 && p.speed < 4 && role * gap > 0 && (gap < 6.6 || chasing)) {
    bot.gas = 1;
    bot.brake = 0;
  }
  // Brake lights precede the filtered acceleration estimate. React to them
  // while closing on a driver's bumper, especially when stopping on the ice.
  if (chasing && course < 0 && course > -7 && v > 0.5) {
    const cue =
      smooth(0.07, 0.46, p.brake - p.paceBrake) *
      (1 - smooth(0.84, 1, p.throttle)) *
      smooth(-1.4, -0.18, v - p.speed);
    bot.brake = Math.max(bot.brake, cue);
    bot.gas *= 1 - cue;
    if (p.speed < 1.9 && -course < 4.95 && p.throttle < 0.1 && v > p.speed - 0.15) {
      bot.gas = 0;
      bot.brake = Math.max(bot.brake, 0.82);
    }
  }
  // A nudge at full lock may leave the rear swinging faster than the front
  // wheels can catch it. Lift before the rack saturates to recover rear grip.
  const excess = Math.abs(c.beta) / DEG - c.spec.lock;
  if (v > 4.5 && excess > -1) {
    bot.gas *= 1 - 0.93 * smooth(-1, 6, excess);
  }
  // Ignore a leader who has already slid off our line. Closing on a car
  // several metres to the side should never apply the player's brakes.
  c.guard = 0;
  if (!chasing && course >= 0 && v >= 2.5 && close) {
    const space = Math.min(clearance(p, c), clearance(p, c, 0.45));
    const risk = 1 - smooth(0.5, 2.15, space);
    c.guard = clamp(((tuning.span - course) * 0.47 + dv * 0.53) * close) * risk;
  }
}

// Predict the space the tail will sweep through, not just the current gap.
export function approachPressure(a, b, online = false) {
  if (a.speed < 3.4 || b.speed < 2.5 || a.u < 2 || b.gear === -1 || a.hand > 0.3) return 0;
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 13 || dist < 0.4) return 0;
  const align = (a.vx * b.vx + a.vz * b.vz) / (a.speed * b.speed);
  if (align < 0.65) return 0;
  const ux = a.vx / a.speed,
    uz = a.vz / a.speed;
  if (dx * ux + dz * uz < 1.2) return 0;
  const delta = Math.abs(dz * ux - dx * uz);
  const closing = ((a.vx - b.vx) * dx + (a.vz - b.vz) * dz) / dist;
  const slip =
    smooth(0.25, 0.56, Math.min(Math.abs(a.beta), Math.abs(b.beta))) *
    (1 - smooth(0.07, 0.37, Math.abs(wrap(b.yaw - a.yaw))));
  const separation = Math.min(dist - mix(4.97, tuning.short, slip), clearance(a, b) - tuning.pressure);
  const correction = -separation * 0.48 + closing * 0.39 + Math.max(0, closing) ** 2 * 0.013;
  const line = 1 - smooth(1.42, online ? 2.45 : 3.68, delta);
  const forecast = clearance(a, b, online ? 0.26 : 0.71);
  const guard = (tuning.zone - forecast) * 0.87;
  const pressure = clamp(Math.max(correction * line, guard), 0, 0.9) * smooth(0.64, 0.92, align);
  // Delayed packets must not trigger a hard stop or prevent overtaking.
  if (online)
    return a.beta * b.beta > 0 ? Math.min(0.22, pressure) * smooth(0.12, 0.3, Math.abs(a.beta)) * line : 0;
  return pressure;
}

export function moderate(car, controls, rivals, dt, online = false, corner = 0) {
  let requested = Math.max(corner, online ? 0 : rivals[0]?.guard || 0);
  for (const other of rivals) requested = Math.max(requested, approachPressure(car, other, online));
  const pressure = (car.paceBrake = damp(car.paceBrake, requested, requested > car.paceBrake ? 16 : 8, dt));
  if (pressure < 0.015 || car.speed < 2.4 || car.u < 2 || controls.hand > 0.06) return controls;
  return {
    gas: (controls.gas || 0) * (1 - smooth(0.23, 0.74, pressure) * (requested === corner ? 0.52 : 1)),
    brake: Math.max(controls.brake || 0, pressure),
    steer: controls.steer,
    hand: controls.hand,
  };
}
