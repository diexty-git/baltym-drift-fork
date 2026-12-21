import { clamp, smooth } from './math.js';

// Derive the sound from physics. Microphones and the music player are never
// routed into the engine bus. Camera right is the first column of matrixWorld.
export function enginePosition(own, other, rightX, rightZ, inside = false) {
  const dx = other.x - own.x,
    dz = other.z - own.z;
  const d = Math.hypot(dx, dz);
  if (d >= 72 || other.stale || other.finished) return;
  const norm = 1 / Math.max(1, d);
  const pan = clamp((dx * rightX + dz * rightZ) * norm, -1, 1) * (inside ? 0.54 : 0.94);
  const speed = ((own.vx - other.vx) * dx + (own.vz - other.vz) * dz) * norm;
  const pitch = 330 / (330 - clamp(speed, -48, 48));
  const gas = clamp(other.throttle || 0);
  const rpm = clamp(other.rpm || 945, 850, 7600);
  const drive = smooth(1, 9, other.speed || 0);
  const slip = clamp(Math.abs(other.beta) * 1.2 + (other.hand || 0) * 0.78 + (other.spin || 0) * 0.48);
  const level = ((inside ? 0.61 : 1) * (1 - smooth(39, 72, d))) / Math.sqrt(1 + (d * 0.112) ** 2);
  const motor = level * (0.013 + 0.013 * drive + 0.064 * gas);
  const tyre = level * drive * slip * 0.117;
  return {
    id: other.id,
    pan,
    hz: (rpm * pitch) / 30,
    motor,
    tyre,
    cutoff: (inside ? 385 : 740) + rpm * (inside ? 0.085 : 0.17) - Math.min(320, d * 8),
    importance: motor + tyre * 0.53,
  };
}

// A fixed three-source mix, regardless of room size. Prefer a car already
// audible over a slightly louder neighbour to prevent clicks and pan jitter.
export class NearbyEngines {
  constructor(ctx, wave, noise, master) {
    this.ctx = ctx;
    this.next = 0;
    this.channels = Array.from({ length: 3 }, (_, i) => {
      const pan = ctx.createStereoPanner?.() || ctx.createGain();
      pan.connect(master);
      const engine = ctx.createOscillator(),
        tone = ctx.createBiquadFilter(),
        level = ctx.createGain();
      level.gain.value = 0;
      engine.setPeriodicWave(wave);
      engine.frequency.value = 32;
      engine.connect(tone);
      tone.connect(level);
      level.connect(pan);
      tone.Q.value = 0.74;
      engine.start();
      const hiss = ctx.createBiquadFilter(),
        skid = ctx.createGain();
      hiss.type = 'bandpass';
      hiss.Q.value = 0.88;
      hiss.frequency.value = 1080 + i * 190;
      skid.gain.value = 0;
      noise.connect(hiss);
      hiss.connect(skid);
      skid.connect(pan);
      return { pan, engine, tone, level, skid, id: null, detune: 1 + (i - 1) * 0.006 };
    });
  }
  update(car, others, camera, inside) {
    const now = this.ctx.currentTime;
    if (now < this.next) return;
    this.next = now + 0.034;
    const m = camera?.matrixWorld.elements;
    const rightX = m?.[0] ?? Math.cos(car.yaw),
      rightZ = m?.[2] ?? Math.sin(car.yaw);
    const candidates = [];
    for (const other of others) {
      const q = enginePosition(car, other, rightX, rightZ, inside);
      if (!q) continue;
      if (this.channels.some((c) => c.id === q.id)) q.importance *= 1.28;
      candidates.push(q);
    }
    candidates.sort((a, b) => b.importance - a.importance);
    const voices = candidates.slice(0, 3);
    for (const ch of this.channels) ch.source = voices.find((q) => q.id === ch.id);
    for (const q of voices) {
      if (this.channels.some((c) => c.source === q)) continue;
      const free = this.channels.find((c) => !c.source);
      free.source = q;
    }
    for (const ch of this.channels) {
      const q = ch.source;
      if (!q && ch.id === null) continue;
      const switched = ch.id !== q?.id;
      ch.id = q?.id ?? null;
      if (q) {
        ch.pan.pan?.setTargetAtTime(q.pan, now, 0.087);
        ch.engine.frequency.setTargetAtTime(q.hz * ch.detune, now, switched ? 0.067 : 0.036);
        ch.tone.frequency.setTargetAtTime(q.cutoff, now, 0.092);
      }
      ch.level.gain.setTargetAtTime(q?.motor ?? 0, now, switched ? 0.103 : 0.061);
      ch.skid.gain.setTargetAtTime(q?.tyre ?? 0, now, 0.078);
    }
  }
}
