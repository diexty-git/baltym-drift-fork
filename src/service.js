export { movingPanels } from './hinges.js';
export { workshopLight } from './workshop-light.js';
// Loaded only in the interactive garage. Door cards, returns and weather
// seals follow the die dimensions, including the rising rear arch cutout.
import { Color } from 'three';
import { luggage } from './luggage.js';
import { undercarriage } from './undercarriage.js';
import { piece, doorId, limits, doorLevels } from './coach-doors.js';
import { pressing } from './body.js';
import { mix, smooth, TAU } from './math.js';
import { skin, inset, frame, black, white, chrome, rubber, satin } from './panels.js';

const vinyl = 0x282e34,
  charcoal = 0x161c24,
  stitch = 0x59606c,
  leather = 0x343b43;
const red = 0xc52d1d,
  bronze = 0xbd9566,
  wood = 0x693922;
function sheet(batch, rows, color, shading) {
  const first = batch.col.length;
  skin(batch, rows, { tint: shading });
  const c = new Color(color);
  for (let i = first; i < batch.col.length; i += 3) {
    batch.col[i] *= c.r;
    batch.col[i + 1] *= c.g;
    batch.col[i + 2] *= c.b;
  }
}

function dash(b, street) {
  const { trim, metal } = piece(b, 0, 'Fascia and gauges');
  trim.box(0, 0.589, -0.567, 1.31, 0.526, 0.146, charcoal, [0.14, 0, 0], 0.019);
  trim.box(0, 0.786, -0.474, 1.346, 0.16, 0.383, vinyl, null, 0.033);
  trim.box(0.344, 0.768, -0.286, 0.488, 0.132, 0.032, b.classic ? wood : charcoal, null, 0.012);
  metal.box(0.345, 0.78, -0.266, 0.065, 0.016, 0.011, satin, null, 0.003);
  trim.box(-0.337, 0.873, -0.373, 0.486, 0.132, 0.221, black, null, 0.033);
  trim.box(-0.346, 0.85, -0.258, 0.46, 0.154, 0.041, b.classic ? wood : rubber, null, 0.014);
  for (const x of [-0.596, 0.599, -0.057, 0.061]) {
    trim.box(x, 0.797, -0.257, 0.082, 0.06, 0.055, black, null, 0.009);
    for (let i = 0; i < 5; i++) trim.box(x, 0.775 + 0.011 * i, -0.231, 0.074, 0.004, 0.009, stitch);
  }
  // Recessed analogue dials under a padded brow.
  for (const [x, r] of [
    [-0.405, 0.056],
    [-0.277, 0.056],
    [-0.511, 0.032],
    [-0.177, 0.032],
  ]) {
    const face = (u, v, d) => [x + u, 0.853 + v, -0.239 + d];
    trim.pipe(face(0, 0, -0.002), face(0, 0, 0.009), r, black, 24);
    metal.ring(face(0, 0, 0.009), [0, 0, 1], r, 0.0036, b.classic ? chrome : stitch, 24, 5);
    for (let i = 0; i <= 10; i++) {
      const a = -0.64 + i * 0.444;
      const tick = (t) => face(-t * r * Math.cos(a), t * r * Math.sin(a), 0.01);
      trim.pipe(tick(0.7), tick(0.91), 0.0016, i > 8 ? red : 0xe3dfc6, 4, 0.0016, true);
    }
    trim.pipe(face(0, 0, 0.013), face(-r * 0.63, -r * 0.27, 0.013), 0.002, 0xff651c, 4, 0.00084);
  }
  trim.box(0, 0.633, -0.266, 0.217, 0.272, 0.158, charcoal, [-0.119, 0, 0], 0.013);
  trim.box(0, 0.683, -0.181, 0.192, 0.062, 0.027, black, null, 0.005);
  trim.box(0, 0.686, -0.166, 0.089, 0.022, 0.005, 0x774021);
  for (const s of [-1, 1])
    metal.pipe([0.073 * s, 0.687, -0.171], [0.073 * s, 0.687, -0.149], 0.014, satin, 12);
  for (const z of [-0.133, 0.137]) trim.box(0, 0.41, z, 0.194, 0.166, 0.274, vinyl, null, 0.026);
  trim.box(0, 0.433, 0.248, 0.134, 0.07, 0.198, black, null, 0.017);
  // Accordion gaiter and long lever between the seat rails.
  for (let j = 0; j < 5; j++) {
    const r = 0.062 - j * 0.008;
    trim.pipe([0, 0.489 + 0.014 * j, -0.072], [0, 0.505 + 0.014 * j, -0.072], r, black, 12, r - 0.016);
  }
  metal.pipe([0, 0.554, -0.072], [0, 0.677, -0.014], 0.009, satin, 10);
  trim.pipe([0, 0.653, -0.024], [0, 0.69, -0.008], 0.026, b.classic ? wood : black, 15, 0.029);
  trim.pipe([0, 0.689, -0.008], [0, 0.697, -0.006], 0.019, satin, 12, 0.015);
  metal.pipe([0, 0.436, 0.235], [0, 0.505, 0.109], 0.012, satin, 8);
  trim.pipe([0, 0.491, 0.136], [0, 0.535, 0.046], 0.018, black, 10);
  for (let i = 0; i < 3; i++) {
    const x = -0.467 + 0.094 * i;
    metal.pipe([x, 0.67, -0.504], [x, 0.44, -0.39], 0.008, 0x505660, 6);
    trim.box(x, 0.429, -0.383, i === 2 ? 0.043 : 0.068, 0.079, 0.018, black, [-0.34, 0, 0], 0.008);
    for (let j = -1; j <= 1; j++) trim.box(x, 0.432 + j * 0.016, -0.371, 0.037, 0.004, 0.004, stitch);
  }
  // Tilted column, horn, separate wheel and stalks.
  const wheel = piece(b, 0, 'Steering wheel');
  const axis = [0, 0.325, 0.946],
    hub = [-0.343, 0.859, -0.095];
  wheel.trim.pipe([-0.343, 0.811, -0.27], hub, 0.034, black, 12, 0.048);
  const radius = street ? 0.178 : 0.153;
  wheel.trim.ring(hub, axis, radius, street ? 0.014 : 0.018, black, 42, 8);
  const point = (a, r, d = 0) => [
    hub[0] + r * Math.cos(a),
    hub[1] + r * Math.sin(a) * 0.946 + d * 0.325,
    hub[2] - r * Math.sin(a) * 0.325 + d * 0.946,
  ];
  for (const a of street ? [-0.257, Math.PI + 0.257] : [0, Math.PI, -Math.PI * 0.5]) {
    wheel.trim.pipe(point(a, 0.022), point(a, radius), 0.022, vinyl, 8, 0.013);
    wheel.metal.pipe(
      point(a, 0.044, 0.018),
      point(a, radius - 0.006, 0.01),
      0.006,
      street ? satin : 0x48505c,
      6
    );
  }
  if (!street) wheel.trim.pipe(point(1.51, radius), point(1.63, radius), 0.0186, 0xffc237, 9);
  wheel.trim.pipe(hub, point(0, 0, 0.048), 0.054, vinyl, 20, 0.043);
  wheel.metal.ring(point(0, 0, 0.048), axis, 0.035, 0.003, satin, 16, 4);
  wheel.trim.pipe(point(0, 0, 0.047), point(0, 0, 0.053), 0.02, b.classic ? red : rubber, 12);
  for (const s of [-1, 1]) {
    wheel.trim.pipe([-0.343, 0.828, -0.177], [-0.343 + s * 0.168, 0.842, -0.143], 0.006, charcoal, 7);
    wheel.trim.pipe([-0.343 + s * 0.141, 0.84, -0.151], [-0.343 + s * 0.179, 0.845, -0.141], 0.011, black, 7);
  }
}

export function furnish(b) {
  const street = b.cfg.vinyl === 2;
  const form = pressing(b),
    levels = doorLevels(form.crease(0));
  for (const s of [-1, 1]) {
    for (const rear of [false, true]) {
      aperture(b, s, rear, levels);
      innerDoor(b, form, s, rear, levels);
    }
    frontSeat(b, s, street);
  }
  undercarriage(b);
  luggage(b, form, street);
  bench(b, street);
  dash(b, street);
  const { trim, metal } = piece(b, 0, 'Interior trim');
  trim.box(0, 1.235, -0.196, 0.22, 0.067, 0.028, rubber, null, 0.009);
  metal.box(0, 1.235, -0.18, 0.2, 0.052, 0.006, 0x8596a4);
  trim.pipe([0, 1.235, -0.196], [0, 1.327, -0.178], 0.012, black, 8);
  for (const s of [-1, 1]) {
    trim.box(0.357 * s, 0.332, 0.056, 0.537, 0.011, 1.09, black, null, 0.005);
    for (let j = 0; j < 10; j++)
      trim.box(0.356 * s, 0.339, -0.407 + 0.027 * j, 0.465, 0.005, 0.007, 0x212a34);
    trim.box(0.675 * s, 0.584, 0.347, 0.084, 0.574, 0.079, vinyl, null, 0.018);
    trim.box(0.697 * s, 0.577, -0.56, 0.099, 0.603, 0.122, charcoal, null, 0.011);
    trim.box(0.643 * s, 0.572, 1.142, 0.139, 0.568, 0.35, black, [0.458, 0, 0], 0.021);
    const post = (a, z, t, w) => trim.pipe([0.698 * s, 0.855, a], [0.618 * s, 1.296, z], t, vinyl, 8, w);
    post(0.345, 0.345, 0.038, 0.028);
    post(-0.572, -0.264, 0.028, 0.023);
    post(1.239, b.wagon ? 1.087 : 1.054, 0.032, 0.026);
    trim.box(0.326 * s, 1.282, -0.21, 0.507, 0.018, 0.156, vinyl, [-0.13, 0, 0], 0.008);
    trim.box(0.626 * s, 1.284, 0.072, 0.029, 0.03, 0.223, leather, null, 0.012);
  }
}

function frontSeat(b, s, street) {
  const { trim, metal } = piece(b, 0, s < 0 ? 'Driver seat' : 'Passenger seat');
  const x = 0.343 * s,
    cover = !street ? 0x212b39 : b.classic ? 0x5d3f35 : 0x374251;
  const insert = !street ? 0x384352 : b.classic ? 0x805c45 : 0x556171;
  for (const a of [-1, 1]) {
    const l = x + 0.153 * a;
    trim.box(l, 0.371, -0.022, 0.044, 0.087, 0.413, black, null, 0.009);
    metal.box(l, 0.411, -0.025, 0.032, 0.011, 0.382, satin);
    metal.box(l, 0.338, 0.105, 0.056, 0.024, 0.135, 0x586068);
  }
  const cushion = [
    [-0.259, 0.424],
    [-0.27, 0.467],
    [-0.264, 0.488],
    [-0.239, 0.505],
    [-0.174, 0.507],
    [-0.043, 0.49],
    [0.093, 0.484],
    [0.181, 0.462],
    [0.19, 0.419],
  ];
  const support = [
    [-0.228, -0.075],
    [-0.232, -0.032],
    [-0.211, 0.016],
    [-0.184, 0.036],
    [-0.169, 0.036],
    [-0.14, 0.003],
    [-0.129, 0],
    [0, -0.004],
    [0.129, 0],
    [0.14, 0.003],
    [0.169, 0.036],
    [0.184, 0.036],
    [0.211, 0.016],
    [0.232, -0.032],
    [0.228, -0.075],
  ];
  const bottom = cushion.map(([z, y], j) =>
    support.map(([u, v]) => [x + u, y + v * (j === 0 || j === 8 ? 0.42 : 1), z])
  );
  sheet(trim, bottom, cover);
  for (const k of [0, 14])
    trim.face(
      bottom.map((r) => r[k]),
      cover
    );
  sheet(trim, [bottom[0], bottom[bottom.length - 1]], charcoal);
  const back = [
    [0.423, 0.134, 0.213],
    [0.51, 0.128, 0.225],
    [0.605, 0.129, 0.235],
    [0.779, 0.158, 0.234],
    [0.902, 0.18, 0.22],
    [0.968, 0.195, 0.206],
    [1.004, 0.211, 0.185],
    [1.016, 0.224, 0.163],
    [1.009, 0.254, 0.164],
    [0.966, 0.291, 0.183],
    [0.694, 0.244, 0.206],
    [0.431, 0.221, 0.199],
  ];
  const backrest = back.map(([y, z, width], i) =>
    support.map(([u, v]) => [x + (u * width) / 0.232, y, z - v * (i < 7 ? (street ? 0.61 : 1.25) : -0.37)])
  );
  sheet(trim, backrest, cover);
  for (const k of [0, 14])
    trim.face(
      backrest.map((r) => r[k]),
      charcoal
    );
  sheet(trim, [backrest[0], backrest[backrest.length - 1]], charcoal);
  const base = (y) => 0.12 + Math.max(0, y - 0.57) * 0.184;
  // Sculpted horizontal pleats on stock seats, vertical stitching and
  // contrasting shoulder webbing on the bucket seats.
  const row = (y, d) =>
    [-1, -0.83, 0, 0.83, 1].map((u) => [x + 0.133 * u, y, base(y) - d + 0.004 * (1 - u * u)]);
  for (let i = 0; i < 8; i++) {
    const y = 0.527 + i * 0.055;
    sheet(
      trim,
      [row(y, 0.006), row(y + 0.006, 0.013), row(y + 0.046, 0.014), row(y + 0.053, 0.008)],
      insert,
      (_p, _i, j) => [0.42, 0.94, 0.87, 0.5][j]
    );
  }
  for (let i = 0; i < 6; i++) {
    const z = -0.222 + i * 0.054;
    const roll = (dz, h) => [-0.136, 0.136].map((u) => [x + u, 0.505 - 0.07 * (z + 0.19) + h, z + dz]);
    sheet(trim, [roll(0, 0), roll(0.007, 0.007), roll(0.046, 0.006), roll(0.051, 0.001)], insert);
  }
  for (const a of [-1, 1]) {
    metal.pipe([x + a * 0.072, 0.99, 0.228], [x + a * 0.072, 1.087, 0.235], 0.007, satin, 8);
    if (!street) {
      sheet(
        trim,
        [
          [0.55, 0.036],
          [0.759, 0.07],
          [0.936, 0.088],
          [1.008, 0.092],
          [1.022, 0.099],
          [1.013, 0.114],
          [0.546, 0.142],
        ].map(([h, u], i) =>
          [-0.024, 0.024].map((dx) => [
            x + a * u + dx,
            h,
            i < 4 ? base(h) - 0.024 : i === 4 ? 0.22 : i === 5 ? 0.276 : 0.31,
          ])
        ),
        red
      );
      metal.box(x + a * 0.08, 0.839, 0.148, 0.052, 0.042, 0.012, satin);
      trim.box(x + a * 0.08, 0.839, 0.156, 0.036, 0.023, 0.007, black);
    }
  }
  trim.box(x, 1.126, 0.237, 0.273, 0.175, 0.125, cover, [0.1, 0, 0], 0.043);
  trim.box(x, 1.122, 0.188, 0.201, 0.112, 0.032, insert, [0.1, 0, 0], 0.016);
  trim.box(x - 0.254 * s, 0.474, 0.113, 0.045, 0.07, 0.053, black, [0.33, 0, 0], 0.007);
  trim.box(x - 0.254 * s, 0.507, 0.122, 0.036, 0.013, 0.035, red, [0.33, 0, 0], 0.004);
  trim.pipe([x + s * 0.187, 0.495, 0.139], [x + s * 0.236, 0.495, 0.139], 0.04, rubber, 14);
  metal.pipe([x + s * 0.234, 0.495, 0.139], [x + s * 0.239, 0.495, 0.139], 0.019, satin, 10);
}

function bench(b, street) {
  const { trim, metal } = piece(b, 0, 'Rear cabin');
  if (!b.wagon) trim.box(0, 0.852, 1.284, 1.352, 0.062, 0.597, black, null, 0.019);
  const material = b.classic ? 0x65453a : leather;
  if (street) {
    trim.box(0, 0.435, 0.717, 1.239, 0.154, 0.459, material, [-0.06, 0, 0], 0.057);
    trim.box(0, 0.654, 0.953, 1.216, 0.452, 0.135, material, [0.189, 0, 0], 0.051);
    for (let i = -4; i <= 4; i++) {
      trim.box(
        0.121 * i,
        0.668,
        0.878,
        0.11,
        0.311,
        0.035,
        b.classic ? 0x78513e : 0x434b54,
        [0.189, 0, 0],
        0.011
      );
      trim.box(
        0.121 * i,
        0.509,
        0.701,
        0.11,
        0.302,
        0.033,
        b.classic ? 0x78513e : 0x434b54,
        [1.508, 0, 0],
        0.012
      );
    }
  } else {
    trim.box(0, 0.396, 0.744, 1.19, 0.057, 0.477, vinyl);
    for (let i = -4; i <= 4; i++) metal.box(0.121 * i, 0.426, 0.719, 0.019, 0.006, 0.392, 0x454c53);
    trim.pipe([-0.504, 0.507, 0.694], [-0.124, 0.507, 0.694], 0.059, red, 18);
    for (const u of [-0.437, -0.192]) metal.ring([u, 0.507, 0.694], [1, 0, 0], 0.061, 0.006, satin, 16, 4);
    metal.pipe([-0.124, 0.507, 0.694], [-0.079, 0.507, 0.694], 0.02, bronze, 8);
    trim.box(-0.089, 0.539, 0.694, 0.077, 0.014, 0.023, black, [0, 0, -0.26]);
    for (const k of [-1, 1]) {
      const z = b.wagon ? 1.665 : 1.235;
      const top = [k * 0.532, 1.264, 0.352];
      trim.pipe([k * 0.561, 0.347, 0.356], top, 0.022, satin, 9);
      trim.pipe(top, [-k * 0.478, 0.815, z + (k < 0 ? 0.061 : 0)], 0.023, satin, 9);
      trim.pipe(top, [k * 0.528, 1.266, -0.212], 0.019, vinyl, 9);
      trim.pipe([k * 0.528, 1.266, -0.212], [k * 0.591, 0.854, -0.59], 0.019, vinyl, 9);
      trim.pipe([k * 0.591, 0.854, -0.59], [k * 0.587, 0.333, -0.452], 0.019, vinyl, 9);
      trim.box(k * 0.551, 0.379, 0.356, 0.092, 0.04, 0.104, 0x64686e);
    }
    trim.pipe([-0.532, 1.264, 0.352], [0.532, 1.264, 0.352], 0.022, satin, 9);
  }
}

function aperture(b, s, rear, ys) {
  const o = piece(b, 0, 'Door opening · ' + doorId(s, rear));
  const { paint, trim, metal } = o;
  // The pillar flange narrows between the two doors. A second, inboard
  // rubber seal sits on the flat land. Both remain attached to the shell.
  for (let side = 0; side < 2; side++) {
    const dir = side ? -1 : 1;
    const land = (y, d, z) => [s * d, y, limits(rear, y)[side] + dir * z];
    const levels = ys.filter((_, i) => i % 2 === 0);
    const rim = (d, dz) => levels.map((y) => land(y, d - 0.02 * smooth(0.82, 0.875, y), dz));
    sheet(
      paint,
      [
        rim(0.759, -0.01),
        rim(0.761, 0.007),
        rim(0.754, 0.016),
        rim(0.705, 0.021),
        rim(0.695, 0.034),
        rim(0.667, 0.036),
        rim(0.651, 0.018),
      ],
      white,
      (_p, _i, j) => [0.35, 0.64, 0.75, 0.48, 0.71, 0.81, 0.69][j]
    );
    sheet(trim, [rim(0.691, 0.036), rim(0.685, 0.046), rim(0.659, 0.047), rim(0.651, 0.038)], rubber);
    if (!side) {
      for (const h of [0.427, 0.742]) {
        const x = s * 0.746,
          z = limits(rear, h)[0] + 0.012;
        paint.box(x, h, z, 0.046, 0.049, 0.028, white, null, 0.004);
        metal.pipe([x, h - 0.032, z + 0.011], [x, h + 0.032, z + 0.011], 0.007, satin, 9);
        for (const k of [-1, 1])
          metal.pipe([x, h + k * 0.026, z + 0.011], [x, h + k * 0.032, z + 0.011], 0.009, chrome, 9);
      }
    } else {
      const x = s * 0.713,
        z = limits(rear, 0.656)[1] - 0.018;
      metal.box(x, 0.656, z, 0.061, 0.058, 0.014, satin, null, 0.005);
      metal.pipe([x, 0.656, z], [x, 0.656, z - 0.041], 0.008, chrome, 9);
      trim.pipe([x, 0.656, z - 0.014], [x, 0.656, z - 0.029], 0.012, black, 9);
    }
  }
  const [a, c] = limits(rear, 0.308);
  const edge = (y, x) => [
    [s * x, y, a - 0.005],
    [s * x, y, c + 0.004],
  ];
  sheet(
    paint,
    [
      edge(0.224, 0.754),
      edge(0.248, 0.761),
      edge(0.265, 0.753),
      edge(0.271, 0.724),
      edge(0.286, 0.698),
      edge(0.29, 0.668),
      edge(0.306, 0.661),
      edge(0.34, 0.662),
      edge(0.358, 0.625),
    ],
    white,
    ([, y]) => 0.36 + smooth(0.24, 0.31, y) * 0.42
  );
  trim.box(s * 0.682, 0.296, (a + c) / 2, 0.023, 0.021, c - a, rubber);
  const length = c - a - 0.076;
  metal.box(s * 0.73, 0.278, (a + c) / 2, 0.041, 0.009, length, satin, null, 0.003);
  for (let j = -1; j <= 1; j++)
    trim.box(s * (0.73 + 0.009 * j), 0.283, (a + c) / 2, 0.002, 0.002, length - 0.019, black);
}
function innerDoor(b, form, s, rear, ys) {
  const id = doorId(s, rear);
  const { paint, trim, metal } = piece(b, id, 'Door card · ' + id);
  const top = ys[ys.length - 1],
    low = ys[0];
  const left = (y, k) => limits(rear, y)[k];
  const edge = (k, y, dz, d) => [s * d, y, left(y, k) + dz * (k ? -1 : 1)];
  const inside = (y) => 0.704 + 0.011 * smooth(0.71, 0.864, y);
  const lip = (k, y) => form.sideAt(s, y, left(y, k), -0.0166 - 0.004 * smooth(0.272, 0.252, y));
  for (let k = 0; k < 2; k++) {
    const line = (d, z) => ys.map((y) => edge(k, y, z, d));
    const rim = ys.map((y) => lip(k, y));
    sheet(
      paint,
      [rim, line(0.748, 0.005), line(0.733, 0.018), line(0.729, 0.031), line(0.715, 0.04)],
      white,
      (_p, _i, j) => [0.51, 0.88, 0.68, 0.93, 0.87][j]
    );
    sheet(trim, [line(0.738, 0.014), line(0.737, 0.018), line(0.732, 0.023)], black);
  }
  for (const y of [low, top]) {
    const row = (d, z, offset) => [0, 1].map((k) => [edge(k, y, z, d)[0], y + offset, edge(k, y, z, d)[2]]);
    const rim = [0, 1].map((k) => lip(k, y));
    sheet(
      paint,
      [
        rim,
        row(0.746, 0.003, y === top ? -0.004 : 0.004),
        row(0.716, 0.019, y === top ? -0.018 : 0.019),
        row(0.702, 0.042, y === top ? -0.032 : 0.038),
      ],
      white
    );
  }
  const card = (y, k, w, d) => edge(k, y, w, inside(y) + d);
  const levels = [
    0.281, 0.286, 0.312, 0.354, 0.39, 0.444, 0.48, 0.517, 0.555, 0.608, 0.633, 0.659, 0.676, 0.722, 0.776,
    0.803, 0.839, 0.856, 0.862,
  ];
  const dark = b.classic ? 0x322c2c : charcoal;
  const outline = (y) => [
    card(y, 0, 0.033, 0.013),
    card(y, 0, 0.043, 0),
    card(y, 1, 0.043, 0),
    card(y, 1, 0.033, 0.013),
  ];
  sheet(trim, levels.map(outline), dark, (_p, i, j) => (i === 0 || i === 3 ? 0.39 : j < 2 ? 0.56 : 1));
  for (const h of [0.281, 0.862]) {
    const frame = outline(h);
    trim.quad(
      frame[0],
      [frame[1][0], h + (h === 0.281 ? 0.009 : -0.009), frame[1][2]],
      [frame[2][0], h + (h === 0.281 ? 0.009 : -0.009), frame[2][2]],
      frame[3],
      dark
    );
  }
  // Thermo-welded pleats, bright strip, padded waist roll with lock pin.
  const stripe = (h, d = 0.002) => [card(h, 0, 0.052, -d), card(h, 1, 0.052, -d)];
  for (let i = 0; i < 7; i++) {
    const h = 0.435 + 0.04 * i;
    sheet(
      trim,
      [stripe(h), stripe(h + 0.004, 0.006), stripe(h + 0.031, 0.006), stripe(h + 0.035)],
      b.classic ? 0x57433a : leather,
      (_p, _i, j) => [0.35, 0.81, 0.61, 0.4][j]
    );
  }
  for (const h of [0.408, 0.725]) {
    sheet(metal, [stripe(h), stripe(h + 0.004, 0.005), stripe(h + 0.007)], b.classic ? chrome : satin);
  }
  sheet(
    trim,
    [stripe(0.788), stripe(0.807, 0.018), stripe(0.853, 0.023), stripe(0.864, 0.017), stripe(0.875, -0.022)],
    vinyl
  );
  const pin = left(0.85, 1) - 0.073;
  metal.pipe([s * 0.726, 0.848, pin], [s * 0.726, 0.906, pin], 0.004, satin, 7);
  trim.pipe([s * 0.726, 0.879, pin], [s * 0.726, 0.909, pin], 0.008, black, 9, 0.009);
  // Inboard latch, chrome paddle and a two-piece manual window crank.
  const start = left(0.71, 0),
    end = left(0.71, 1),
    middle = mix(start, end, 0.52);
  const latch = (u, v, t) => [s * (0.697 - t), 0.764 + v, start + 0.172 + u];
  inset(trim, latch, 0.13, 0.049, 0.01, black, 0.002, 2);
  frame(metal, latch, 0.133, 0.052, 0.011, 0.003, 0.004, satin, 2, 0.002);
  metal.box(...latch(0.014, 0, 0.008), 0.014, 0.017, 0.072, chrome, [0, s * 0.08, 0], 0.003);
  const w = start + 0.171,
    h = 0.627;
  trim.pipe([s * 0.714, h, w], [s * 0.667, h, w], 0.028, black, 14, 0.023);
  metal.pipe([s * 0.682, h, w], [s * 0.664, h, w], 0.019, chrome, 12);
  trim.box(s * 0.657, h - 0.029, w + 0.039, 0.018, 0.021, 0.114, rubber, [0.636, 0, 0], 0.005);
  trim.pipe([s * 0.664, h - 0.057, w + 0.078], [s * 0.623, h - 0.057, w + 0.078], 0.014, vinyl, 10, 0.018);
  metal.pipe([s * 0.629, h - 0.057, w + 0.078], [s * 0.622, h - 0.057, w + 0.078], 0.01, chrome, 9);
  const arm = middle + 0.036;
  trim.box(s * 0.665, 0.594, arm, 0.081, 0.055, 0.296, black, [0.09, 0, 0], 0.014);
  trim.box(s * 0.66, 0.614, arm, 0.087, 0.033, 0.292, vinyl, [0.09, 0, 0], 0.012);
  trim.pipe([s * 0.654, 0.614, arm - 0.111], [s * 0.676, 0.735, arm - 0.145], 0.021, leather, 8);
  trim.box(s * 0.682, 0.732, arm - 0.145, 0.041, 0.048, 0.048, rubber, null, 0.007);
  for (const i of [-1, 1])
    metal.pipe([s * 0.63, 0.592, arm + 0.115 * i], [s * 0.622, 0.592, arm + 0.115 * i], 0.0045, satin, 7);
  if (!rear) {
    trim.box(s * 0.679, 0.358, middle, 0.057, 0.083, 0.561, black, null, 0.013);
    trim.box(s * 0.65, 0.395, middle, 0.012, 0.011, 0.544, leather, null, 0.004);
    const u = start + 0.15;
    trim.pipe([s * 0.708, 0.473, u], [s * 0.687, 0.473, u], 0.066, black, 18);
    trim.ring([s * 0.681, 0.473, u], [1, 0, 0], 0.061, 0.004, stitch, 18, 4);
    for (let i = -4; i <= 4; i++) {
      trim.box(s * 0.68, 0.473 + i * 0.011, u, 0.006, 0.004, 0.112 - 0.0029 * i * i, leather);
    }
  }
}
