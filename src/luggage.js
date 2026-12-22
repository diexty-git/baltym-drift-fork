// This module is loaded with the engine bay. The road car uses the same
// outer surfaces, with stationary panels and a simpler luggage compartment.
import { piece } from './coach-doors.js';
import { TAU, mix, smooth, clamp } from './math.js';
import { skin, bead, frame, inset, black, white, chrome, rubber, satin } from './panels.js';

const felt = 0x25292e,
  edge = 0x171b21,
  steel = 0x606b75,
  mat = 0x34383c;
const tint = ([, y]) => 0.69 + 0.31 * smooth(0.24, 0.53, y);
const between = (a, b, t) => a.map((v, k) => mix(v, b[k], t));

// Cut the pressing at the closure line so the return and lock actually
// move with the lid. Tail lamps always remain in the stationary wings.
export function cutRear(b, rows) {
  const wagon = b.wagon,
    stop = wagon ? 0.423 : 0.721;
  let r = 1;
  while (r < rows.length - 1 && rows[r][0][1] < stop) r++;
  const strip = (h) =>
    rows[r - 1].map((a, i) => {
      const c = rows[r][i];
      return between(a, c, (h - a[1]) / (c[1] - a[1]));
    });
  const fixed = piece(b, 0, 'Rear apron');
  const lid = piece(b, 6, wagon ? 'Tailgate pressing' : 'Boot return');
  const below = [...rows.slice(0, r), strip(stop - 0.0018)];
  skin(fixed.paint, below, { tint });
  const upper = [strip(stop + 0.0018), ...rows.slice(r)];
  const cut = upper.map((row) => {
    const at = (x) => {
      let i = 1;
      while (i < row.length - 1 && row[i][0] < x) i++;
      const a = row[i - 1],
        c = row[i];
      return between(a, c, clamp((x - a[0]) / (c[0] - a[0])));
    };
    const half = wagon ? 0.558 + 0.145 * smooth(0.76, 0.83, row[0][1]) : 0.667;
    const wing = (s) =>
      [0, 0.11, 0.39, 0.67, 0.85, 0.956, 1].map((t) => at(s * mix(half + 0.002, row[row.length - 1][0], t)));
    const centre = [
      -1, -0.966, -0.853, -0.732, -0.686, -0.636, -0.581, -0.525, -0.411, 0, 0.411, 0.525, 0.581, 0.636,
      0.686, 0.732, 0.853, 0.966, 1,
    ].map((u) => at(u * (half - 0.002)));
    return [wing(-1), centre, wing(1)];
  });
  skin(
    lid.paint,
    cut.map((s) => s[1]),
    { tint }
  );
  const sink = (p, step) => [p[0], p[1], p[2] - step];
  const fold = (part, line, depth) => {
    skin(part.paint, [line, line.map((p) => sink(p, depth))], { tint: () => 0.41 });
  };
  fold(fixed, below[below.length - 1], 0.032);
  fold(lid, cut[0][1], 0.026);
  for (const i of [0, 2]) {
    const wing = cut.map((s) => s[i]);
    skin(fixed.paint, wing, { tint });
    const seam = wing.map((row) => row[0]);
    fold(fixed, seam, 0.036);
    fold(
      lid,
      cut.map((s) => s[1][i ? s[1].length - 1 : 0]),
      0.023
    );
    bead(
      fixed.trim,
      seam.map((p) => sink(p, 0.0039)),
      0.005,
      rubber,
      5
    );
  }
  bead(
    fixed.trim,
    below[below.length - 1].map((p) => sink(p, 0.004)),
    0.005,
    rubber,
    5
  );
}

function floor(b, form) {
  const { trim, metal, paint } = piece(b, 0, 'Boot floor');
  const wagon = b.wagon;
  const end = wagon ? 2.178 : 2.21;
  const front = wagon ? 1.044 : 1.16;
  // Notch the boot around both tyre envelopes. Keep the wide part behind
  // the axle and connect the two sides with the continuous carpet.
  trim.box(0, 0.31, (front + end) / 2, 1.132, 0.135, end - front, edge);
  trim.box(0, 0.378, (front + end) / 2, 1.156, 0.018, end - front - 0.018, felt, null, 0.008);
  for (const side of [-1, 1])
    trim.box(0.608 * side, 0.34, (1.629 + end) / 2, 0.092, 0.077, end - 1.629, edge);
  trim.box(0, wagon ? 0.369 : 0.58, front, 1.159, wagon ? 0.09 : 0.497, 0.056, edge, null, 0.012);
  if (!wagon) {
    trim.box(0, 0.68, 1.536, 1.228, 0.327, 0.045, mat, [-0.13, 0, 0], 0.01);
    trim.box(0, 0.817, 1.599, 1.306, 0.041, 0.119, black, null, 0.011);
  }
  for (let i = -12; i <= 12; i++) {
    const length = wagon && Math.abs(i) < 9 ? 1.04 : 0.526;
    trim.box(0.045 * i, 0.389, end - 0.04 - length / 2, 0.012, 0.0065, length, mat);
  }
  for (const s of [-1, 1]) {
    const side = [0.323, 0.339, 0.369, 0.464, 0.56, 0.653, 0.707];
    const bulge = [
      [1.031, 0.548],
      [1.129, 0.68],
      [1.257, 0.704],
      [1.364, 0.704],
      [1.462, 0.682],
      [1.537, 0.59],
      [1.625, 0.476],
      [1.673, 0.396],
    ];
    skin(
      trim,
      bulge.map(([z, h]) =>
        side.map((u, i) => [
          s * (u + Math.max(0.527 - u, 0) * smooth(1.423, 1.686, z)),
          mix(0.375, h, [0, 0.81, 0.964, 1, 1, 0.955, 0.8][i]),
          z,
        ])
      ),
      { tint: (_p, i) => [0.0025, 0.009, 0.026, 0.043, 0.035, 0.021, 0.01][i] }
    );
    const sidewall = [
      [0.257, 0.625],
      [0.37, 0.625],
      [0.411, 0.625],
      [0.463, 0.619],
      [0.504, 0.613],
      [0.533, 0.62],
      [0.674, 0.654],
      [0.749, 0.635],
      [0.797, 0.641],
      [0.852, 0.731],
    ];
    skin(
      trim,
      [front, 1.682, end - 0.072, end].map((z, i) =>
        sidewall.map(([y, x]) => [
          s * (x - 0.015 * (i === 3) - (i === 0 ? 0.11 * (1 - smooth(0.56, 0.7, y)) : 0)),
          y - (0.902 - form.height(z)) * smooth(0.59, 0.854, y),
          z,
        ])
      ),
      {
        tint: (_p, i, j) =>
          [0.004, 0.011, 0.018, 0.012, 0.014, 0.02, 0.015, 0.012, 0.018, 0.003][i] * (j === 3 ? 0.64 : 1),
      }
    );
    trim.box(0.653 * s, 0.716, 1.144, 0.198, 0.18, 0.364, edge, null, 0.018);
    trim.box(0.642 * s, 0.561, wagon ? 2.1 : 2.114, 0.21, 0.317, 0.13, edge, null, 0.012);
    if (wagon) {
      const brace = piece(b, 0, 'Rear seat catches');
      brace.trim.box(s * 0.279, 0.61, 1.018, 0.544, 0.362, 0.033, mat, [0.189, 0, 0], 0.015);
      for (let k = 0; k < 5; k++)
        brace.trim.box(s * (0.073 + 0.103 * k), 0.634, 1.045, 0.009, 0.244, 0.009, edge, [0.189, 0, 0]);
      brace.metal.box(s * 0.384, 0.47, 1.016, 0.12, 0.053, 0.023, steel, null, 0.006);
      brace.trim.box(s * 0.362, 0.754, 1.092, 0.107, 0.043, 0.023, black, [0.189, 0, 0], 0.006);
      brace.metal.box(s * 0.362, 0.759, 1.106, 0.059, 0.013, 0.009, satin);
    }
    const z = wagon ? 2.149 : 2.191;
    const lamp = [s * (wagon ? 0.622 : 0.536), 0.564, z];
    trim.box(...lamp, wagon ? 0.13 : 0.194, 0.174, 0.061, edge, null, 0.018);
    for (const d of [-1, 1])
      metal.pipe(
        [lamp[0] + d * 0.069, 0.582, z - 0.035],
        [lamp[0] + d * 0.069, 0.582, z - 0.028],
        0.006,
        satin,
        6
      );
    trim.box(s * 0.622, 0.557, 1.823, 0.036, 0.139, 0.218, edge, [0, 0, -s * 0.21], 0.005);
    for (const h of [0.509, 0.533, 0.557, 0.581, 0.605])
      trim.box(s * (0.604 + 0.21 * (h - 0.557)), h, 1.823, 0.013, 0.009, 0.191, black);
    const mount = s * 0.555;
    trim.box(mount, 0.409, 1.929, 0.051, 0.028, 0.084, rubber, null, 0.008);
    metal.ring([mount, 0.428, 1.929], [1, 0, 0], 0.021, 0.003, steel, 12, 4);
  }
  if (!wagon) {
    trim.box(0, 0.551, 2.22, 1.323, 0.342, 0.039, edge, null, 0.011);
    for (const s of [-1, 1]) {
      trim.box(s * 0.508, 0.613, 2.182, 0.247, 0.142, 0.05, rubber, null, 0.019);
      for (let k = 0; k < 3; k++)
        trim.pipe(
          [s * (0.436 + 0.072 * k), 0.613, 2.145],
          [s * (0.436 + 0.072 * k), 0.613, 2.163],
          0.022,
          black,
          12
        );
    }
  }
  const h = wagon ? 0.408 : 0.71,
    z = wagon ? 2.202 : b.size.rear - 0.023;
  paint.box(0, h - 0.027, z, wagon ? 1.148 : 1.321, 0.046, 0.083, 0xacb6bc, null, 0.009);
  trim.box(0, h - 0.004, z - 0.003, wagon ? 1.127 : 1.284, 0.02, 0.053, rubber, null, 0.009);
  trim.box(0, h + 0.001, z, 0.122, 0.014, 0.059, black, null, 0.004);
  bead(
    metal,
    [
      [-0.026, h, z],
      [-0.021, h + 0.02, z],
      [0.021, h + 0.02, z],
      [0.026, h, z],
    ],
    0.004,
    satin,
    7
  );
  for (const s of [-1, 1]) metal.pipe([s * 0.048, h + 0.007, z], [s * 0.048, h + 0.011, z], 0.005, satin, 6);
}

// A pressed spare rim and belted tyre. Continuous tread grooves, a dish,
// wheel studs and a retaining nut share the existing trim/metal materials.
function spare(b, street) {
  const { trim, metal } = piece(b, 0, 'Spare wheel');
  const x = -0.194,
    z = b.wagon ? 1.826 : 1.874,
    mid = 0.48;
  const at = (h, u = 0, v = 0) => [x + u, mid + h, z + v];
  const profile = [
    [0.151, -0.079, 0.005],
    [0.215, -0.084, 0.011],
    [0.248, -0.083, 0.015],
    [0.267, -0.069, 0.008],
    [0.278, -0.055, 0.011],
    [0.278, -0.033, 0.013],
    [0.271, -0.029, 0.003],
    [0.278, -0.024, 0.012],
    [0.278, -0.005, 0.012],
    [0.272, 0, 0.002],
    [0.278, 0.005, 0.012],
    [0.278, 0.024, 0.012],
    [0.271, 0.029, 0.003],
    [0.278, 0.033, 0.013],
    [0.277, 0.055, 0.011],
    [0.264, 0.073, 0.019],
    [0.245, 0.081, 0.026],
    [0.236, 0.082, 0.021],
    [0.231, 0.084, 0.033],
    [0.221, 0.085, 0.025],
    [0.193, 0.078, 0.016],
    [0.16, 0.071, 0.007],
    [0.151, 0.061, 0.004],
  ];
  skin(
    trim,
    profile.map(([r, h]) =>
      Array.from({ length: 33 }, (_, i) => at(h, r * Math.cos((i * TAU) / 32), r * Math.sin((i * TAU) / 32)))
    ),
    { tint: (_p, i, j) => profile[j][2] * (i % 2 ? 0.96 : 1) }
  );
  trim.pipe(at(-0.073), at(0.056), 0.158, steel, 32);
  trim.pipe(at(0.054), at(0.059), 0.147, black, 32, 0.136);
  metal.ring(at(0.062), [0, 1, 0], 0.153, 0.007, satin, 32, 5);
  trim.pipe(at(0.054), at(0.075), 0.119, street ? 0x777e85 : 0x464d53, 28, 0.093);
  trim.pipe(at(0.074), at(0.086), 0.087, steel, 24, 0.063);
  for (let i = 0; i < 12; i++) {
    const u = 0.107 * Math.cos((i * TAU) / 12),
      v = 0.107 * Math.sin((i * TAU) / 12);
    trim.pipe(at(0.063, u, v), at(0.076, u, v), 0.0135, black, 8, 0.011);
  }
  for (const s of [-1, 1]) {
    for (const t of [-1, 1])
      trim.pipe(at(0.081, s * 0.034, t * 0.034), at(0.087, s * 0.034, t * 0.034), 0.009, black, 8);
    metal.box(x + s * 0.295, 0.398, z, 0.029, 0.014, 0.064, steel, null, 0.004);
  }
  const strap = (s) =>
    [
      [-0.298, -0.075],
      [-0.276, 0.048],
      [-0.245, 0.089],
      [-0.221, 0.093],
      [-0.078, 0.09],
      [0.078, 0.09],
      [0.221, 0.093],
      [0.245, 0.089],
      [0.276, 0.048],
      [0.298, -0.075],
    ].map(([u, h]) => at(h, u, s * 0.025));
  const first = trim.col.length;
  skin(trim, [strap(-1), strap(1)]);
  for (let i = first; i < trim.col.length; i += 3) {
    trim.col[i] = street ? 0.026 : 0.748;
    trim.col[i + 1] = street ? 0.036 : 0.073;
    trim.col[i + 2] = street ? 0.045 : 0.021;
  }
  trim.pipe(at(0.087), at(0.097), 0.033, rubber, 14);
  metal.pipe(at(0.097), at(0.11), 0.014, satin, 6);
  metal.box(x - 0.16, mid + 0.095, z, 0.041, 0.009, 0.057, steel, null, 0.004);
  metal.box(x - 0.16, mid + 0.1, z, 0.021, 0.009, 0.033, satin);
}

// The tray and lid have a rubber join, two over-centre catches and
// a folding handle. All hardware is sized in metres.
function tools(b, street) {
  const { trim, metal } = piece(b, 0, 'Tool case');
  const x = 0.33,
    z = b.wagon ? 1.857 : 1.916;
  const enamel = street ? 0x526657 : 0xbb301b;
  trim.box(x, 0.446, z, 0.396, 0.104, 0.269, enamel, null, 0.014);
  trim.box(x, 0.498, z, 0.398, 0.012, 0.271, rubber, null, 0.005);
  trim.box(x, 0.524, z, 0.395, 0.049, 0.268, enamel, null, 0.015);
  trim.box(x, 0.548, z, 0.312, 0.005, 0.174, street ? 0x41594f : 0x8c281a, null, 0.002);
  for (const s of [-1, 1]) {
    const c = x + s * 0.135;
    metal.box(c, 0.5, z + 0.134, 0.046, 0.055, 0.013, steel, null, 0.005);
    trim.box(c, 0.505, z + 0.141, 0.029, 0.039, 0.008, black);
    metal.box(c, 0.508, z + 0.147, 0.019, 0.028, 0.009, satin, [-0.25, 0, 0]);
    metal.pipe([c - 0.02, 0.493, z + 0.15], [c + 0.02, 0.493, z + 0.15], 0.005, satin, 8);
    metal.box(x + s * 0.072, 0.553, z, 0.03, 0.008, 0.041, satin, null, 0.003);
    trim.box(x + s * 0.071, 0.562, z + 0.019, 0.015, 0.018, 0.048, rubber, [0.17, 0, 0], 0.005);
    for (let k = 0; k < 2; k++) trim.box(x, 0.551, z + s * (0.088 + 0.013 * k), 0.268, 0.007, 0.005, enamel);
  }
  trim.box(x, 0.572, z + 0.039, 0.143, 0.019, 0.024, black, null, 0.008);
  const wrench = piece(b, 0, 'Wheel brace');
  const front = z - 0.21;
  wrench.metal.pipe([x - 0.163, 0.42, front], [x + 0.163, 0.42, front], 0.011, steel, 10);
  for (const s of [-1, 1]) {
    const a = [x + s * 0.188, 0.416, front];
    wrench.metal.pipe([x + s * 0.144, 0.419, front], a, 0.018, satin, 8, 0.021);
    wrench.trim.pipe(a, [x + s * 0.19, 0.416, front], 0.013, black, 6);
    wrench.trim.box(x + s * 0.082, 0.409, front, 0.023, 0.041, 0.042, rubber, null, 0.006);
  }
  if (!b.wagon) return;
  // Folded tow strap at the front of the longer estate floor.
  const sling = piece(b, 0, 'Recovery strap');
  sling.trim.pipe([0.183, 0.39, 1.36], [0.183, 0.475, 1.36], 0.119, 0xbd5922, 24);
  for (let i = 0; i < 7; i++)
    sling.trim.ring([0.183, 0.475, 1.36], [0, 1, 0], 0.03 + 0.014 * i, 0.004, 0xe67b31, 24, 4);
  sling.trim.pipe([0.183, 0.474, 1.36], [0.183, 0.477, 1.36], 0.028, black, 14);
  sling.trim.box(0.183, 0.452, 1.36, 0.035, 0.069, 0.251, edge, null, 0.007);
  for (const s of [-1, 1])
    sling.metal.ring([0.011, 0.407, 1.357 + s * 0.054], [0, 1, 0], 0.036, 0.008, satin, 12, 5);
}

function sedan(b, form) {
  const { paint, trim, metal } = piece(b, 6, 'Boot inner skin');
  const { trim: rubberLip, paint: rail, metal: hinge } = piece(b, 0, 'Boot gutters');
  const back = b.size.rear;
  const base = b.size.rearFoot + 0.038;
  const surface = (x, z, lift = 0) => [
    x,
    form.height(z) + (b.classic ? 0.023 : 0.017) * (1 - (x / 0.74) ** 2) - 0.026 + lift,
    z,
  ];
  const ribs = [
    -0.584, -0.568, -0.548, -0.38, -0.321, -0.29, -0.266, -0.076, -0.051, 0, 0.051, 0.076, 0.266, 0.29, 0.321,
    0.38, 0.548, 0.568, 0.584,
  ];
  const zs = [
    base + 0.018,
    base + 0.034,
    base + 0.053,
    base + 0.058,
    base + 0.091,
    base + 0.234,
    base + 0.365,
    back - 0.121,
    back - 0.086,
    back - 0.078,
    back - 0.046,
    back - 0.022,
  ];
  skin(
    paint,
    zs.map((z, j) =>
      ribs.map((x, i) => {
        const step = Math.min(j, zs.length - 1 - j);
        const brace = [0, 1, 5, 8, 10, 13, 17, 18].includes(i);
        return surface(x, z, brace || step < 2 ? -0.006 : step === 2 ? 0.002 : 0.011);
      })
    ),
    { tint: (_p, i, j) => (i === 0 || i === 18 || j === 0 || j === 11 ? 0.38 : 0.675) }
  );
  trim.box(0, 0.754, back - 0.013, 1.179, 0.043, 0.035, edge, null, 0.01);
  paint.box(0, 0.766, back - 0.037, 0.176, 0.059, 0.021, 0x919597, null, 0.009);
  metal.box(0, 0.742, back - 0.047, 0.056, 0.029, 0.021, steel, null, 0.006);
  for (const s of [-1, 1]) {
    const x = s * 0.621;
    const run = (q, h) => zs.map((z) => surface(x + s * q, z, h));
    skin(
      rail,
      [run(-0.043, -0.009), run(-0.037, -0.005), run(-0.03, -0.024), run(0.059, -0.022), run(0.074, 0.009)],
      { tint: (_p, i, j) => [0.76, 0.68, 0.36, 0.37, 0.91][j] }
    );
    bead(rubberLip, run(-0.034, -0.001), 0.009, rubber, 8);
    for (const z of [base + 0.194, base + 0.34, base + 0.463])
      trim.pipe(surface(s * 0.48, z, -0.019), surface(s * 0.48, z, 0.016), 0.021, black, 9);
    // Pressed diagonal braces around two recessed panels. A rolled edge
    // gives these low-contrast faces a clean highlight in the close view.
    for (const [x0, x1, z0, z1] of [
      [0.073, 0.415, 0.102, 0.462],
      [0.093, 0.39, 0.47, 0.175],
    ]) {
      const points = [0, 0.055, 0.125, 0.34, 0.54, 0.76, 0.94, 1];
      skin(
        paint,
        [
          [0.015, 0],
          [0.011, -0.009],
          [-0.01, -0.009],
          [-0.015, 0],
        ].map(([x, h]) =>
          points.map((t) => surface(s * (mix(x0, x1, t) + x), base + mix(z0, z1, t), h - 0.006))
        ),
        { tint: (_v, i, j) => [0.41, 0.78, 0.87, 0.39][j] }
      );
    }
    const joint = s * 0.48;
    hinge.pipe([joint - 0.057, 0.881, base - 0.002], [joint + 0.057, 0.881, base - 0.002], 0.017, steel, 12);
    metal.pipe([joint - 0.023, 0.881, base - 0.002], [joint + 0.023, 0.881, base - 0.002], 0.02, satin, 12);
    const arm = [
      [base, 0.881],
      [base - 0.041, 0.781],
      [base + 0.063, 0.741],
      [base + 0.165, 0.791],
      [base + 0.18, 0.839],
    ];
    const band = (d, y) => arm.map(([z, h]) => [joint + d, h + y, z]);
    skin(
      paint,
      [
        band(-0.012, -0.012),
        band(0.012, -0.012),
        band(0.012, 0.012),
        band(-0.012, 0.012),
        band(-0.012, -0.012),
      ],
      { tint: (_p, i, j) => [0.43, 0.83, 0.94, 0.7, 0.46][j] }
    );
    paint.box(joint, 0.843, base + 0.19, 0.057, 0.014, 0.095, white, [0.066, 0, 0], 0.004);
    for (const d of [0.165, 0.213])
      metal.pipe([joint, 0.832, base + d], [joint, 0.842, base + d], 0.007, satin, 6);
  }
}

// Both stays move in parallel planes. The two cylinders share one batch
// and the two chrome rods another. Ball centres also drive Blender.
export const stays = {
  lower: [0, 0.804, 1.972],
  upper: [0, 1.16, 1.85],
  barrels: 'Tailgate strut housings',
  rods: 'Tailgate strut rods',
};
function springs(b) {
  const { lower, upper, barrels, rods } = stays;
  const housing = piece(b, 0, barrels).trim;
  const slide = piece(b, 0, rods).metal;
  const frame = piece(b, 0, 'Tailgate reveal');
  const door = piece(b, 6, 'Tailgate inner skin');
  const length = Math.hypot(upper[1] - lower[1], upper[2] - lower[2]);
  for (const side of [-1, 1]) {
    const x = side * 0.61;
    const at = (d) => [x, mix(lower[1], upper[1], d / length), mix(lower[2], upper[2], d / length)];
    const [p, q] = [at(0), at(length)];
    housing.pipe(at(0.008), at(0.043), 0.008, edge, 9);
    housing.pipe(at(0.027), at(0.307), 0.0135, 0x30363b, 12);
    housing.pipe(at(0.289), at(0.31), 0.015, black, 12);
    housing.pipe(at(0.029), at(0.039), 0.014, steel, 12);
    housing.pipe(at(0.108), at(0.124), 0.0139, 0xa7b7b8, 12);
    slide.pipe(at(length - 0.307), at(length - 0.008), 0.0057, chrome, 10);
    for (const [which, anchor, span] of [
      [frame, p, 0.067],
      [door, q, 0.035],
    ]) {
      const [, y, z] = anchor;
      which.trim.pipe([x - side * 0.009, y, z], [x + side * 0.012, y, z], 0.014, rubber, 10);
      which.metal.pipe([x - side * 0.014, y, z], [x + side * span, y, z], 0.0075, satin, 8);
      which.metal.box(x + side * (span - 0.005), y, z, 0.015, 0.048, 0.035, steel, [0.26, 0, 0], 0.005);
    }
  }
}

function hatch(b) {
  springs(b);
  const { trim, paint, metal } = piece(b, 6, 'Tailgate inner skin');
  const fixed = piece(b, 0, 'Tailgate reveal');
  const loc = (x, h, d = 0) => [x, h, 2.201 - (h - 0.615) * 0.318 + d];
  const columns = [
    -0.544, -0.541, -0.529, -0.501, -0.46, -0.32, -0.29, -0.255, -0.13, 0, 0.13, 0.255, 0.29, 0.32, 0.46,
    0.501, 0.529, 0.541, 0.544,
  ];
  const stations = [
    [0.434, -0.022],
    [0.439, -0.041],
    [0.447, -0.055],
    [0.465, -0.058],
    [0.504, -0.068],
    [0.541, -0.076],
    [0.69, -0.076],
    [0.754, -0.068],
    [0.786, -0.055],
    [0.819, -0.041],
    [0.842, -0.047],
  ];
  skin(
    paint,
    stations.map(([h, d]) => columns.map((x, i) => loc(x, h, d + Math.max(0, Math.abs(x) - 0.5) * 0.63))),
    { tint: (_p, i, j) => (j < 2 ? 0.4 : j === 4 ? 0.63 : 0.84) }
  );
  const inner = (x, v, t = 0) => loc(x, 0.62 + v, -0.078 - t);
  inset(trim, inner, 0.939, 0.248, 0.023, 0x292d32, 0.002, 4);
  frame(trim, inner, 0.937, 0.25, 0.023, 0.009, 0.006, black, 4, 0.001);
  for (let i = -4; i <= 4; i++) trim.box(i * 0.086, 0.62, 2.113, 0.005, 0.159, 0.006, edge, [-0.31, 0, 0]);
  trim.box(0, 0.762, 2.087, 0.223, 0.041, 0.059, black, [-0.31, 0, 0], 0.012);
  metal.box(0, 0.44, 2.202, 0.074, 0.028, 0.038, steel, null, 0.006);
  trim.box(0, 0.436, 2.181, 0.028, 0.018, 0.013, black);
  for (const s of [-1, 1]) {
    const a = [s * 0.651, 0.854, 2.064],
      c = [s * 0.58, 1.291, 1.767];
    trim.pipe(a, c, 0.021, rubber, 10, 0.018);
    paint.pipe([s * 0.683, 0.823, 2.065], [s * 0.595, 1.294, 1.785], 0.028, white, 9, 0.019);
    const line = [
      [0.536, 0.412, 2.179],
      [0.549, 0.779, 2.064],
      [0.616, 0.828, 2.034],
      [0.681, 0.867, 2.005],
      [0.595, 1.253, 1.759],
      [0.574, 1.275, 1.744],
      [0.511, 1.286, 1.735],
      [0, 1.286, 1.735],
    ];
    const path = (d, q) =>
      line.map(([x, y, z], i) => [s * (x + d * (i < 5 ? 1 : 0)), y + (i >= 5 ? d : 0), z + q]);
    skin(
      fixed.paint,
      [path(0.086, -0.013), path(0.031, 0.011), path(0.02, 0.026), path(-0.004, 0.022), path(-0.005, -0.019)],
      { tint: (_p, i, j) => [0.36, 0.83, 0.94, 0.63, 0.29][j] }
    );
    bead(fixed.trim, path(0.006, 0.028), 0.012, rubber, 8);
    fixed.metal.pipe([0.435 * s - 0.041, 1.33, 1.795], [0.435 * s + 0.041, 1.33, 1.795], 0.009, steel, 12);
    for (const x of [0.398, 0.206])
      for (const v of [-0.106, 0.106]) {
        metal.pipe(inner(s * x, v, 0.002), inner(s * x, v, 0.009), 0.005, satin, 6);
      }
    trim.box(s * 0.425, 0.478, 2.186, 0.073, 0.021, 0.017, black, [-0.304, 0, 0], 0.005);
  }
  trim.pipe([-0.598, 0.853, 2.06], [0.598, 0.853, 2.06], 0.019, edge, 9);
}
export function luggage(b, form, street) {
  floor(b, form);
  spare(b, street);
  tools(b, street);
  if (b.wagon) hatch(b);
  else sedan(b, form);
}
