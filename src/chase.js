import { clamp, smooth, wrap } from './math.js';

// Fade out the counter-look near a stop and through reverse. A sideways
// slide can pass through zero forward speed without flipping the view.
export function lookSlip(car) {
  return car.beta * smooth(1.45, 6.8, car.speed) * smooth(-3.4, 2.1, car.u);
}

// Exact critically damped response to a linearly moving angular target.
// Store the velocity of the boom through a transition. Sampling the target
// as a ramp instead of a series of steps keeps the same lead on 30–144 Hz.
export class Chase {
  turn(angle, dt, high, reset) {
    if (reset || this.target === undefined) {
      this.target = this.yaw = angle;
      this.velocity = 0;
      return angle;
    }
    if (!(dt > 0)) return this.yaw;
    const omega = high ? 14.5 : 20;
    const travel = wrap(angle - this.target);
    const rate = travel / dt;
    const drag = (2 * rate) / omega;
    const delta = wrap(this.yaw - this.target) + drag;
    const tangent = this.velocity - rate + omega * delta;
    const decay = Math.exp(-omega * dt);
    const response = delta + dt * tangent;
    this.yaw = wrap(angle - drag + response * decay);
    this.velocity = rate + (tangent - omega * response) * decay;
    this.target = angle;
    return this.yaw;
  }
  sample(car, high, dt, first) {
    const target = car.yaw - 0.78 * lookSlip(car);
    const distance = clamp(car.speed / 32);
    this.speed =
      first || this.speed === undefined
        ? distance
        : distance + (this.speed - distance) * Math.exp(-dt * 6.15);
    const angle = this.turn(target, dt, high, first);
    return angle + (high ? 0.055 : 0.012) * clamp(this.velocity, -1.4, 1.4);
  }
}
