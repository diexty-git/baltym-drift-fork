import { NearbyEngines } from './nearby-audio.js';
import { clamp } from './math.js';

// Four ignition pulses every two crank revolutions. Oscillator pitch is driven
// by shaft RPM, not ground speed, so a slipping rear axle is audible.
export class MotorAudio {
  constructor(settings) {
    this.options = settings;
  }
  unlock() {
    if (this.unavailable) return;
    try {
      this.startAudio();
    } catch {
      // Some app webviews expose the API but refuse to create a context.
      this.unavailable = true;
      this.ctx?.close?.()?.catch?.(() => {});
      this.ctx = null;
    }
  }
  startAudio() {
    if (!this.options.sound) return;
    if (this.ctx) {
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      return;
    }
    const API = window.AudioContext || window.webkitAudioContext;
    if (!API) return;
    const ctx = (this.ctx = new API());
    const gain = (v, to) => {
      const n = ctx.createGain();
      n.gain.value = v;
      n.connect(to);
      return n;
    };
    const filter = (type, f, q, to) => {
      const n = ctx.createBiquadFilter();
      n.type = type;
      n.frequency.value = f;
      n.Q.value = q;
      n.connect(to);
      return n;
    };
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 9;
    comp.ratio.value = 4;
    this.output = comp;
    comp.connect(ctx.destination);
    this.master = gain(0, comp);
    this.tone = filter('lowpass', 600, 1.15, this.master);
    this.engine = gain(0, this.tone);
    const overtones = [
      0, 0.82, 0.43, 0.29, 0.35, 0.22, 0.07, 0.2, 0.16, 0.16, 0.1, 0.083, 0.1, 0.03, 0.03, 0.05, 0.044, 0.035,
      0.025, 0.024, 0.014,
    ];
    const wave = ctx.createPeriodicWave(
      Float32Array.from(overtones),
      Float32Array.from(overtones, (k, j) => Math.sin(j * 2.95) * k * 0.71)
    );
    this.tones = [1, 0.502, 1.997].map((factor, i) => {
      const o = ctx.createOscillator();
      o.setPeriodicWave(wave);
      o.frequency.value = 32 * factor;
      o.connect(gain([0.72, 0.43, 0.14][i], this.engine));
      o.start();
      return { o, factor };
    });
    const length = ctx.sampleRate * 2,
      buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    this.exhaust = gain(0, this.master);
    this.wind = gain(0, this.master);
    this.ice = gain(0, this.master);
    this.slide = gain(0, this.master);
    this.skid = filter('bandpass', 1740, 0.82, this.slide);
    src.connect(filter('bandpass', 133, 1.84, this.exhaust));
    src.connect(filter('lowpass', 625, 0.64, this.wind));
    src.connect(filter('highpass', 5300, 0.5, this.ice));
    src.connect(this.skid);
    // Both passes share the motor position used by the 3D arms.
    this.rubber = gain(0, this.master);
    this.brush = filter('bandpass', 620, 1.6, this.rubber);
    src.connect(this.brush);
    this.clack = gain(0, this.master);
    src.connect(filter('bandpass', 249, 3, this.clack));
    this.lastSweep = 0;
    src.start();
    this.mixNearby = () => new NearbyEngines(ctx, wave, src, this.master);
    this.hit = gain(0, this.master);
    src.connect(filter('lowpass', 272, 0.74, this.hit));
    this.scrape = gain(0, this.master);
    this.metal = gain(0, this.master);
    src.connect(filter('bandpass', 1540, 0.91, this.scrape));
    src.connect(filter('bandpass', 326, 3.1, this.metal));
    src.connect(filter('bandpass', 925, 5.8, this.metal));
    this.previousNudge = 0;
    this.lastKnock = -1;
    this.lastImpact = -1;
    this.gear = 1;
    ctx.resume().catch(() => {});
  }
  // Only the engine/effects submix reaches a clip. Never request an input device.
  tap() {
    if (!this.options.sound || !this.output || !this.ctx?.createMediaStreamDestination) return null;
    try {
      const tap = this.ctx.createMediaStreamDestination();
      this.output.connect(tap);
      return tap;
    } catch {
      return null;
    }
  }
  closeTap(tap) {
    try {
      this.output.disconnect(tap);
    } catch {}
    for (const t of tap.stream.getTracks()) t.stop();
  }
  ping(hz = 730, count = 1) {
    if (!this.ctx || !this.options.sound) return;
    const ctx = this.ctx;
    for (let i = 0; i < count; i++) {
      const start = ctx.currentTime + i * 0.062,
        o = ctx.createOscillator(),
        g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = hz * (1 + i * 0.24);
      o.connect(g);
      g.connect(ctx.destination);
      g.gain.setValueAtTime((0.033 * this.options.volume) / 100, start);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.138);
      o.start(start);
      o.stop(start + 0.16);
    }
  }
  mute() {
    if (this.ctx) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
  }
  update(c, enabled, wiper = null, others = [], camera = null, radio = false) {
    if (!this.ctx) return;
    if (!enabled || !this.options.sound) {
      this.mute();
      return;
    }
    const now = this.ctx.currentTime;
    const tune = (param, to, lag = 0.042) => param.setTargetAtTime(to, now, lag);
    const gas = c.throttle;
    tune(this.master.gain, (this.options.volume * (radio ? 0.49 : 1)) / 100, 0.08);
    if (others.length) this.nearby ??= this.mixNearby();
    this.nearby?.update(c, others, camera, !!wiper);
    const freq = c.rpm / 30 + 0.59 * Math.sin(now * 14) + 0.24 * Math.sin(now * 36);
    for (const { o, factor } of this.tones) tune(o.frequency, freq * factor, 0.028);
    tune(this.engine.gain, (0.112 + 0.166 * gas + 0.033 * c.spin) * (c.shift > 0 ? 0.46 : 1));
    tune(this.tone.frequency, (337 + gas * 457 + c.rpm * 0.21) * (wiper ? 0.68 : 1));
    tune(this.exhaust.gain, (0.19 + 0.25 * gas) * (wiper ? 0.63 : 1));
    tune(this.wind.gain, clamp(c.speed / 32) * (wiper ? 0.137 : 0.29), 0.12);
    const velocity = wiper?.velocity || 0,
      sweep = clamp(Math.abs(velocity) * 0.21);
    if (sweep || this.lastSweep) {
      tune(this.brush.frequency, 370 + 439 * sweep + velocity * 34, 0.045);
      tune(this.rubber.gain, sweep ** 0.71 * (velocity > 0 ? 0.071 : 0.055), 0.023);
      if (wiper && this.lastSweep !== Math.sign(velocity)) {
        this.clack.gain.cancelScheduledValues(now);
        this.clack.gain.setValueAtTime(velocity === 0 ? 0.093 : 0.049, now);
        tune(this.clack.gain, 0, 0.025);
      }
      this.lastSweep = Math.sign(velocity);
    }
    const drift = clamp(Math.abs(c.beta) * 1.2 + c.hand * 0.77 + c.off * 0.8 + c.spin * 0.49);
    tune(this.ice.gain, (0.015 + 0.058 * drift) * clamp(c.speed / 16) * (wiper ? 0.58 : 1));
    tune(this.slide.gain, (0.024 + 0.238 * drift) * clamp(c.speed / 7) * (wiper ? 0.71 : 1));
    tune(this.skid.frequency, 710 + drift * 810 + c.speed * 15 + Math.sin(now * 27) * 84);
    // Tyre noise follows slip. Metal noise follows relative motion at a
    // contact, so coasting alongside a partner is quiet until the cars rub.
    tune(this.scrape.gain, c.scrape * 0.117, 0.036);
    if (c.nudge > this.previousNudge + 0.075 && now - this.lastKnock > 0.33) {
      this.metal.gain.cancelScheduledValues(now);
      this.metal.gain.setValueAtTime(0.097 + 0.32 * c.nudge, now);
      tune(this.metal.gain, 0, 0.051);
      this.lastKnock = now;
    }
    this.previousNudge = c.nudge;
    if ((c.impact > 0.35 && now - this.lastImpact > 0.53) || this.gear !== c.gear) {
      this.hit.gain.cancelScheduledValues(now);
      this.hit.gain.setValueAtTime(c.impact > 0.35 ? 0.85 : 0.32, now);
      tune(this.hit.gain, 0, 0.086);
      this.gear = c.gear;
      this.lastImpact = now;
    }
  }
}
