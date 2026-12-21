// A voluntary start signal for the meeting, independent of the race timer.
// Convert wall-clock time once, then use the monotonic rendering clock.
export const LIGHT_DELAY = 4250;
const HOLD = 1650;
export class Departure {
  constructor() {
    this.green = -Infinity;
    this.next = -Infinity;
  }
  arm(now, until = LIGHT_DELAY) {
    if (!Number.isFinite(until) || until < -200 || until > LIGHT_DELAY + 600 || now < this.next) return false;
    this.green = now + until;
    this.next = now + 14500;
    return true;
  }
  receive(deadline, offset, now, wallClock) {
    if (!Number.isSafeInteger(deadline) || deadline <= 0) return false;
    return this.arm(now, offset == null ? LIGHT_DELAY : deadline - wallClock - offset);
  }
  phase(now) {
    const t = this.green - now;
    if (t <= -HOLD) return 0;
    if (t <= 0) return 5;
    return Math.max(1, 5 - Math.ceil(t / 1000));
  }
}
