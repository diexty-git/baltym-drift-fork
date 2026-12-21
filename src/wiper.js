import { TAU, clamp } from './math.js';

import { SCREEN } from './dimensions.js';

// Widths and radii in metres on the actual sloped windscreen. The blade
// geometry and the swept arcs in the shader use these same dimensions.
export const PANE = Math.hypot(SCREEN.rise, SCREEN.run);
export const PIVOT_Y = 0.025;
export const BLADES = [
  [-0.442, 0.082, 0.54],
  [0.109, 0.076, 0.544],
];
export const PARK = 0.054,
  SWEEP = 1.828,
  STROKE = 1.14;
export class WiperMotor {
  constructor() {
    this.reset();
  }
  reset() {
    this.override = false;
    this.phase = -1;
    this.age = 3.4;
    this.angle = PARK;
    this.velocity = 0;
    this.passes = 0;
  }
  start(override = false) {
    if (this.phase >= 0) return false;
    this.override = override;
    this.phase = 0;
    return true;
  }
  step(dt, auto = true, flakes = 0.5) {
    if (!(dt > 0)) return;
    this.age += dt;
    if (this.phase < 0 && auto && this.age > 12.8 - 8.35 * clamp(flakes)) this.start();
    if (this.phase < 0) return;
    this.phase += dt / STROKE;
    if (this.phase >= 1) {
      this.override = false;
      this.passes++;
      this.phase = -1;
      this.age = 0;
      this.angle = PARK;
      this.velocity = 0;
      return;
    }
    this.seek(this.phase, this.age);
  }
  seek(phase, age) {
    this.age = Math.max(0, age);
    this.phase = phase < 0 || phase >= 1 ? -1 : phase;
    if (this.phase < 0) {
      this.angle = PARK;
      this.velocity = 0;
      return;
    }
    this.angle = PARK + SWEEP * (0.5 - 0.5 * Math.cos(TAU * this.phase));
    this.velocity = ((SWEEP * Math.PI) / STROKE) * Math.sin(TAU * this.phase);
  }
}
