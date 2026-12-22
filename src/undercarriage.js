// The detailed suspension and hub carriers are only exposed when the
// body comes apart. These batches are part of the lazy showroom chunk.
import { Color } from 'three';
import { piece } from './coach-doors.js';
import { AXLES, TRACK } from './dimensions.js';
import { TAU, mix } from './math.js';
import { skin, bead, rubber, charcoal, satin, chrome } from './panels.js';

const forging = 0x414751,
  bolt = 0x929497,
  iron = 0x333942;
const axis = [1, 0, 0];
function spring({ trim, metal }, x, z, start, stop, tone) {
  const path = [];
  // Closed end turns, deliberately tighter against the seats.
  for (let i = 0; i <= 52; i++) {
    const t = i / 52,
      angle = t * TAU * 5.25;
    const y = mix(start + 0.009, stop - 0.009, t - 0.078 * Math.sin(t * TAU));
    path.push(
      Array.from({ length: 7 }, (_, j) => {
        const a = (-TAU * j) / 6,
          r = 0.059 + 0.0082 * Math.cos(a);
        return [x + r * Math.cos(angle), y + 0.0082 * Math.sin(a), z + r * Math.sin(angle)];
      })
    );
  }
  const base = trim.col.length,
    c = new Color(tone);
  skin(trim, path, { tint: (_v, i) => 0.49 + 0.4 * Math.sin((-TAU * i) / 6) + 0.1 });
  for (let i = base; i < trim.col.length; i += 3) {
    trim.col[i] *= c.r;
    trim.col[i + 1] *= c.g;
    trim.col[i + 2] *= c.b;
  }
  const at = (y) => [x, y, z];
  for (const y of [start, stop]) {
    trim.pipe(at(y - 0.008), at(y + 0.008), 0.073, iron, 16);
    metal.ring(at(y), [0, 1, 0], 0.073, 0.003, forging, 16, 4);
  }
  trim.pipe(at(start), at(mix(start, stop, 0.56)), 0.022, 0x202226, 10);
  metal.pipe(at(mix(start, stop, 0.53)), at(stop), 0.011, chrome, 9);
}

function pressedHub(b, s, index) {
  // The narrow steel wheel has a recessed centre. Leave the drum on
  // the axle and the pressed dish on the tyre.
  const { trim, metal } = piece(b, 0, (index ? 'Rear drum' : 'Front disc') + ' · ' + (s < 0 ? 'L' : 'R'));
  const pos = (d = 0, y = 0, z = 0) => [s * (TRACK[index] + d), 0.299 + y, AXLES[index] + z];
  if (index) {
    trim.pipe(pos(-0.071), pos(0.012), 0.128, 0x52545b, 26);
    for (const x of [-0.049, -0.027, -0.005]) trim.ring(pos(x), axis, 0.129, 0.003, 0x30343d, 22, 4);
    trim.pipe(pos(0.011), pos(0.016), 0.107, 0x45494f, 26, 0.093);
  } else {
    trim.pipe(pos(-0.035), pos(-0.012), 0.128, 0x9ca5b0, 30);
    metal.ring(pos(-0.011), axis, 0.118, 0.002, satin, 24, 4);
    trim.box(...pos(-0.023, 0, 0.115), 0.074, 0.129, 0.062, 0x454f5c, null, 0.013);
    for (const y of [-0.038, 0.038]) metal.pipe(pos(0.011, y, 0.113), pos(0.019, y, 0.113), 0.009, bolt, 6);
  }
  trim.pipe(pos(-0.046), pos(0.023), 0.073, forging, 20);
  metal.pipe(pos(0.017), pos(0.035), 0.032, satin, 14, 0.024);
  for (let i = 0; i < 4; i++) {
    const t = (TAU * i) / 4 + 0.76;
    const pin = (d) => pos(d, 0.049 * Math.cos(t), 0.049 * Math.sin(t));
    metal.pipe(pin(0.02), pin(0.039), 0.0075, bolt, 8, 0.005);
  }
}

function front(b, s) {
  const o = piece(b, 0, 'Front suspension · ' + (s < 0 ? 'L' : 'R'));
  const { metal, trim } = o,
    z = AXLES[0],
    p = (x, y, d = 0) => [s * x, y, z + d];
  const race = b.cfg.vinyl !== 2;
  spring(o, s * 0.462, z, 0.221, 0.541, race ? 0xeb4a1b : 0x788292);
  trim.pipe(p(0.552, 0.286), p(0.713, 0.302), 0.037, iron, 10, 0.048);
  trim.pipe(p(0.639, 0.218), p(0.578, 0.431), 0.021, forging, 8, 0.017);
  // Triangular wishbones and rubber bushings share the spindle.
  for (const upper of [false, true]) {
    const a = upper ? 0.397 : 0.318,
      h = upper ? 0.42 : 0.193;
    const knuckle = upper ? p(0.578, 0.42) : p(0.634, 0.215);
    for (const side of [-1, 1]) {
      const d = side * (upper ? 0.133 : 0.183);
      const pivot = p(a, h, d);
      trim.pipe(pivot, knuckle, upper ? 0.014 : 0.022, forging, 8, 0.015);
      trim.pipe(p(a, h, d - 0.028), p(a, h, d + 0.028), 0.031, rubber, 9);
      metal.pipe(p(a, h, d - 0.032), p(a, h, d + 0.032), 0.011, bolt, 7);
    }
    trim.pipe(knuckle, [knuckle[0], knuckle[1] + 0.036, z], 0.028, iron, 9, 0.015);
    metal.pipe(p(a, h, -0.16), p(a, h, 0.16), 0.012, satin, 9);
  }
  trim.box(...p(0.471, 0.199), 0.178, 0.024, 0.149, forging, null, 0.009);
  trim.pipe(p(0.446, 0.54), p(0.452, 0.648), 0.081, iron, 12, 0.061);
  metal.pipe(p(0.17, 0.272, 0.094), p(0.59, 0.28, 0.123), 0.012, bolt, 8);
  trim.pipe(p(0.585, 0.282, 0.124), p(0.619, 0.31), 0.019, iron, 9);
  bead(trim, [p(0.52, 0.579, 0.164), p(0.608, 0.449, 0.132), p(0.636, 0.32, 0.129)], 0.005, rubber);
}

function rear(b, s) {
  const o = piece(b, 0, 'Rear suspension · ' + (s < 0 ? 'L' : 'R'));
  const { metal, trim } = o,
    z = AXLES[1],
    p = (x, y, d = 0) => [s * x, y, z + d];
  spring(o, s * 0.441, z, 0.348, 0.612, b.cfg.vinyl !== 2 ? 0xd83f19 : 0x87929f);
  trim.pipe(p(0.098, 0.299), p(0.687, 0.299), 0.042, iron, 12, 0.038);
  trim.pipe(p(0.487, 0.269, 0.029), p(0.598, 0.623, 0.161), 0.024, 0x222732, 10, 0.017);
  metal.pipe(p(0.526, 0.402, 0.081), p(0.601, 0.621, 0.159), 0.013, satin, 8);
  for (const [x, h, length] of [
    [0.528, 0.244, 0.563],
    [0.286, 0.371, 0.359],
  ]) {
    trim.pipe(p(x, h), p(x * 0.905, 0.269, -length), 0.016, forging, 8);
    trim.pipe(p(x - 0.026, h), p(x + 0.026, h), 0.029, rubber, 9);
    metal.pipe(p(x - 0.031, h), p(x + 0.031, h), 0.012, bolt, 7);
    trim.pipe(p(x, h), p(x, 0.301), 0.021, iron, 8);
  }
}

export function undercarriage(b) {
  const { trim, metal } = piece(b, 0, 'Transmission');
  const z = AXLES[1];
  trim.box(0, 0.206, AXLES[0], 0.69, 0.115, 0.233, iron, null, 0.024);
  trim.pipe([0, 0.278, -0.951], [0, 0.248, -0.446], 0.157, forging, 16, 0.087);
  trim.pipe([0, 0.248, -0.446], [0, 0.24, -0.302], 0.084, iron, 12, 0.049);
  trim.pipe([0, 0.24, -0.302], [0, 0.259, 0.466], 0.031, charcoal, 10);
  trim.pipe([0, 0.259, 0.466], [0, 0.299, z - 0.11], 0.036, iron, 12);
  for (const t of [-0.408, -0.295, 0.47, z - 0.151]) {
    const y = t < 0 ? 0.245 : t < 1 ? 0.261 : 0.292;
    metal.ring([0, y, t], [0, 0, 1], t < -0.4 ? 0.086 : 0.048, 0.007, 0x676f7a, 12, 5);
  }
  trim.pipe([0, 0.299, z - 0.19], [0, 0.299, z + 0.079], 0.054, forging, 16, 0.121);
  trim.pipe([0, 0.299, z + 0.076], [0, 0.299, z + 0.129], 0.118, charcoal, 16, 0.073);
  metal.ring([0, 0.299, z + 0.075], [0, 0, 1], 0.12, 0.005, 0x505964, 16, 5);
  trim.pipe([-0.546, 0.298, z + 0.103], [0.531, 0.441, z + 0.11], 0.016, iron, 8);
  for (const s of [-1, 1]) {
    front(b, s);
    rear(b, s);
    if (b.cfg.wheels === 4) for (const i of [0, 1]) pressedHub(b, s, i);
  }
  const exhaust = piece(b, 0, 'Exhaust');
  const x = b.size.pipe;
  bead(
    exhaust.metal,
    [
      [0.195, 0.345, -1.071],
      [0.229, 0.196, -0.697],
      [0.208, 0.166, -0.116],
      [0.208, 0.165, 0.558],
      [0.231, 0.198, 0.92],
      [x, 0.397, z - 0.01],
      [x, 0.219, 1.749],
    ],
    0.027,
    0x767d88,
    9
  );
  exhaust.trim.pipe([0.208, 0.166, -0.117], [0.208, 0.166, 0.505], 0.051, 0x494b52, 12);
  for (const a of [-0.108, 0.492])
    exhaust.metal.ring([0.208, 0.166, a], [0, 0, 1], 0.051, 0.003, satin, 12, 4);
}
