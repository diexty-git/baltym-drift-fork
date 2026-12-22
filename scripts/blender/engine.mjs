// Offline, original four-cylinder sound for the tracked shot. No samples,
// network access or browser audio capture. The crank follows the recorded RPM,
// independent of ground speed. All source and receiver positions are in metres.
import { readFile, writeFile } from 'node:fs/promises';
import { clamp, mix, random, smooth, TAU } from '../../src/math.js';

const root = 'qa/coachwork/';
const take = JSON.parse(await readFile(root + 'slide.json', 'utf8'));
const rate = 48000,
  pad = rate,
  samples = Math.round((take.frames * rate) / take.fps);
const rng = random(665);
const noise = () => rng() * 2 - 1;
const length = samples + pad;
const entry = take.records.findIndex((s) => s.frame === 1);

function resonance(hz, q = 1) {
  // Constant peak band-pass biquad.
  const theta = (TAU * hz) / rate,
    alpha = Math.sin(theta) / (2 * q);
  const a = (2 * Math.cos(theta)) / (1 + alpha),
    b = (alpha - 1) / (1 + alpha),
    g = alpha / (1 + alpha);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  return (input) => {
    const out = (input - x2) * g + a * y1 + b * y2;
    x2 = x1;
    x1 = input;
    y2 = y1;
    y1 = out;
    return out;
  };
}
function noiseBand(f, q) {
  const ring = resonance(f, q);
  const norm = Math.sqrt((q * rate) / (Math.PI * f));
  return () => ring(noise()) * norm;
}
function resonator(pairs) {
  const nodes = pairs.map(([hz, q, weight]) => [resonance(hz, q), weight]);
  return (x) => {
    let y = 0;
    for (let i = 0; i < nodes.length; i++) y += nodes[i][0](x) * nodes[i][1];
    return y;
  };
}
const sources = [
  [0, 0.96, 0.62],
  [0.22, -2.26, 0.22],
  [-0.712, -1.3, 0.07],
  [0.712, -1.3, 0.07],
  [-0.707, 1.124, 0.075],
  [0.707, 1.124, 0.075],
].map(([x, y, z]) => ({ x, y, z, data: new Float32Array(length) }));
const throat = resonator([
  [174, 3.4, 0.74],
  [340, 4.1, 1.4],
  [528, 4.6, 0.59],
  [865, 3.9, 0.44],
  [1448, 5, 0.41],
  [3256, 3.6, 0.22],
]);
const barrel = resonator([
  [92, 3.9, 1.17],
  [197, 3.2, 1.35],
  [279, 3.6, 0.72],
  [438, 5.2, 1.51],
  [701, 5.7, 0.94],
  [1420, 3.4, 0.53],
]);
const pipeNoise = noiseBand(216, 1.47),
  camNoise = noiseBand(2518, 2.5),
  flutter = noiseBand(19, 0.73);
const rubber = sources.slice(2).map(() => ({
  hiss: noiseBand(4540, 1.35),
  grit: noiseBand(1255, 0.77),
  ice: noiseBand(695, 2.3),
  rumble: noiseBand(156, 1.58),
  detail: noiseBand(9601, 1.53),
  studs: resonance(5463, 5.1),
  texture: noiseBand(12, 1.07),
}));
const air = [noiseBand(221, 0.57), noiseBand(234, 0.62)],
  wind = [noiseBand(693, 1.2), noiseBand(645, 1.9)];
const amps = [1, 0.83, 0.94, 0.81];
const ignition = [0.009, -0.013, 0.017, -0.018];
let cycle = 0,
  pulse = 0,
  pressure = 1,
  shake = 0;
const channels = [new Float32Array(samples), new Float32Array(samples)];
const reflections = new Float32Array(length);
const local = (array, idx) => {
  const n = Math.floor(idx);
  return array[n] + (array[n + 1] - array[n]) * (idx - n);
};
let peak = 1e-9;
for (let i = 0; i < length; i++) {
  const t = (i - pad) / rate;
  const pos = entry + t * take.fps,
    k = Math.floor(pos),
    frac = pos - k;
  const a = take.records[k],
    b = take.records[k + 1],
    get = (id) => mix(a[id], b[id], frac);
  const rpm = get('rpm'),
    speed = get('speed'),
    gas = get('throttle');
  const scrub = clamp(Math.abs(get('slip')) * 1.022 + get('spin') * 0.463);
  const puff = flutter();
  // A four-stroke inline four fires twice for each crank revolution.
  cycle += (rpm / (30 * rate)) * (1 + 0.0091 * puff + 0.0021 * shake);
  if (cycle >= 1) {
    cycle -= 1;
    pulse = (pulse + 1) % 4;
    pressure = amps[pulse] * (0.89 + 0.141 * noise()) * (0.45 + 0.55 * gas);
    shake = noise();
  }
  const phase = (1 + cycle - ignition[pulse]) % 1;
  const fire = pressure * (Math.exp(-phase * 15.6) - 0.35 * Math.exp(-((phase - 0.133) ** 2) * 113));
  const growl = Math.sin((cycle + pulse) * Math.PI + 0.58);
  const pump = Math.sin((cycle + pulse) * Math.PI * 0.5);
  const inlet = throat(fire * 0.95 + (0.022 + 0.048 * gas) * camNoise() * (0.24 + fire));
  const gasNoise = pipeNoise();
  const bang = barrel(fire + 0.084 * gasNoise * (0.59 + 0.41 * pressure));
  const motor = (inlet * 2.61 + 0.085 * growl + 0.062 * pump + 0.016 * gasNoise) * (0.59 + 0.41 * gas);
  const duct = bang * 2.19 + 0.165 * growl + 0.102 * pump + 0.038 * gasNoise;
  // Delayed pressure waves at the collector, silencer and open end.
  const echo = reflections[i - 577] || 0;
  reflections[i] = duct - 0.346 * echo;
  sources[0].data[i] = Math.tanh(motor * 0.96) * 0.77;
  sources[1].data[i] = Math.tanh((duct + 0.223 * echo) * 0.89) * 0.79;
  for (let j = 0; j < 4; j++) {
    const n = rubber[j],
      rear = j < 2;
    const spin = rear ? get('spin') : 0;
    const rush = ((0.256 + 0.664 * scrub + 0.221 * spin) * speed) / 15;
    const pebbles = n.studs(rng() < 0.018 * (1 + spin) ? noise() * 1.82 : 0);
    const grind =
      0.116 * n.grit() +
      0.081 * n.ice() +
      0.066 * n.hiss() +
      0.12 * n.rumble() +
      0.029 * n.detail() +
      0.571 * pebbles;
    sources[j + 2].data[i] = grind * rush * (rear ? 1 : 0.57) * clamp(1 + 0.29 * n.texture(), 0.47, 1.51);
  }
  if (i < pad) continue;
  const shot = a.camera;
  const arc = mix(shot.arc, b.camera.arc, frac),
    r = mix(shot.distance, b.camera.distance, frac);
  const h = mix(shot.height, b.camera.height, frac);
  for (let ch = 0; ch < 2; ch++) {
    const side = ch === 0 ? -1 : 1;
    const cx = -r * Math.sin(arc) - side * 0.092 * Math.cos(arc);
    const cy = r * Math.cos(arc) - side * 0.092 * Math.sin(arc);
    let v = 0;
    for (let j = 0; j < sources.length; j++) {
      const s = sources[j];
      const dx = s.x - cx,
        dy = s.y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy + (s.z - h) ** 2);
      const mirror = Math.sqrt(dx * dx + dy * dy + (s.z + h) ** 2);
      const direct = local(s.data, i - (dist * rate) / 329);
      const reflection = local(s.data, i - (mirror * rate) / 329);
      const tone = j === 0 ? 0.567 + 0.304 * Math.cos(arc) : j === 1 ? 0.581 - 0.344 * Math.cos(arc) : 1;
      v += ((direct + 0.353 * reflection) * 7.9 * tone) / dist;
    }
    const out = channels[ch];
    const f = i - pad;
    // Very quiet reflections from the far bank and air at the lens.
    v += 0.091 * (out[f - (ch ? 13021 : 14234)] || 0) + 0.038 * (out[f - (ch ? 21567 : 19319)] || 0);
    v += 0.031 * air[ch]() + 0.019 * wind[ch]();
    out[f] = Math.tanh(v * 0.751) * smooth(0, 0.056, t) * smooth(samples / rate, samples / rate - 0.32, t);
    peak = Math.max(peak, Math.abs(out[f]));
  }
}
const file = Buffer.alloc(44 + samples * 4);
file.write('RIFF', 0);
file.writeUInt32LE(file.length - 8, 4);
file.write('WAVEfmt ', 8);
file.writeUInt32LE(16, 16);
file.writeUInt16LE(1, 20);
file.writeUInt16LE(2, 22);
file.writeUInt32LE(rate, 24);
file.writeUInt32LE(rate * 4, 28);
file.writeUInt16LE(4, 32);
file.writeUInt16LE(16, 34);
file.write('data', 36);
file.writeUInt32LE(samples * 4, 40);
for (let i = 0; i < samples; i++)
  for (let ch = 0; ch < 2; ch++) {
    const x = channels[ch][i];
    if (!Number.isFinite(x)) throw new Error('Invalid PCM sample');
    file.writeInt16LE(Math.round((x * 14925) / peak), 44 + i * 4 + ch * 2);
  }
await writeFile(root + 'engine.wav', file);
console.log(samples, 'samples per channel at', rate, 'Hz');
