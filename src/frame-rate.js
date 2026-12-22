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

// On a dense display, matching each antialiased drawing-buffer pixel to
// a whole number of display pixels can save an expensive full-screen
// resampling step. Never exceed the pixel budget or significantly increase
// work on a GPU-limited phone.
export function alignedRatio(physical, current, pixels, cap, low = false) {
  if (physical < 1.85 || (!low && current < 1.2)) return 0;
  // A slow scene must not turn the costly filter back on. At low quality
  // keep about one antialiased scene pixel per CSS pixel.
  const divisor = low ? Math.round(physical) : physical > 2.35 ? 2 : 1;
  const candidate = physical / divisor;
  return candidate >= current * 0.70 && candidate <= current * 1.1 && candidate * candidate * pixels <= cap
    ? candidate
    : 0;
}
