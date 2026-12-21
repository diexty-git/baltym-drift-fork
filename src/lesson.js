import { Run } from './session.js';
import { STEP } from './physics.js';
import { DEG } from './math.js';

// Start mid-lap on a wide S-bend. Every movement comes from the player's
// inputs and the usual driving assists. The lesson only measures the run.
export class Lesson extends Run {
  constructor(track, config) {
    super(track, config, 0, 'practice');
    this.distance = this.bestProgress = 629;
    this.check = Math.floor(this.distance / track.spacing);
    this.car.reset(track.at(this.distance), 12.5);
    this.car.gear = 2;
    this.near = track.nearest(this.car.x, this.car.z);
    this.entry = 0;
    this.exit = 0;
    this.releasedAt = 0;
    this.crossedAt = 0;
    this.countered = false;
    this.lifted = false;
    this.success = false;
  }
  get cue() {
    if (!this.started) return 'ready';
    if (this.success) return 'caught';
    if (this.releasedAt) return 'swing';
    return this.entry >= 26 ? 'release' : 'build';
  }
  step(input, _assist, _rivals, dt = STEP) {
    if (this.done || (!this.started && !(input.gas > 0.5 && input.steer > 0.6))) return;
    super.step(input, 2, [], dt);
    const angle = this.car.beta / DEG;
    this.entry = Math.max(this.entry, angle);
    if (this.entry >= 22 && input.steer < 0.2 && !this.releasedAt) this.releasedAt = this.time;
    if (this.releasedAt) {
      if (input.steer < -0.24) this.countered = true;
      if (!input.gas) this.lifted = true;
      this.exit = Math.max(this.exit, -angle);
      if (this.exit >= 10 && !this.crossedAt) this.crossedAt = this.time;
      this.success = this.exit >= 10 && !this.onEdge;
    }
    this.done = this.onEdge || this.time >= 5 || (this.crossedAt > 0 && this.time - this.crossedAt >= 0.79);
  }
}
