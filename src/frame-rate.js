// A rolling window of actual requestAnimationFrame intervals, including slow
// frames. Rendering time excludes menus, waiting at the start and background
// tabs. No per-frame DOM updates, network requests or persistent writes.
export class FrameRate {
  constructor() {
    this.samples = new Float64Array(512);
    this.reset();
  }
  reset() {
    this.first = this.count = this.seconds = 0;
  }
  add(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    const a = this.samples;
    this.seconds += dt;
    while (this.count && (this.count === a.length || this.seconds - a[this.first] >= 3)) {
      this.seconds -= a[this.first];
      this.first = (this.first + 1) % a.length;
      this.count--;
    }
    a[(this.first + this.count) % a.length] = dt;
    this.count++;
  }
  get fps() {
    return this.seconds >= 0.8 ? Math.round(this.count / this.seconds) : 0;
  }
}
