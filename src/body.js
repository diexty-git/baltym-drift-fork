import { sideUV, portion } from './livery.js';
import { mix, clamp, TAU } from './math.js';

const black = 0x10161e,
  rubber = 0x20252c,
  silver = 0xc2c9cd,
  gray = 0x525e68;
const tinted = 0x364456,
  amber = 0xfb8219,
  lampRed = 0x991918;
const width = 0.819;
const front = -1.89,
  rear = 2.13;
const pane = (batch, verts, color, uv) => batch.face(verts, color, uv);
const rect = (batch, x, y, z, w, h, tint, uv) => {
  const a = z < 0 ? -1 : 1;
  batch.quad(
    [x - (w * a) / 2, y - h / 2, z],
    [x + (w * a) / 2, y - h / 2, z],
    [x + (w * a) / 2, y + h / 2, z],
    [x - (w * a) / 2, y + h / 2, z],
    tint,
    uv
  );
};

export function shell({ paint, trim, decals, metal, low, classic, wagon, cfg, wheelZ }) {
  const fenders = [-1.128, 1.296];
  const points = [
    [front, 0.192],
    [-1.8, 0.145],
  ];
  const r = 0.366;
  for (const zc of fenders) {
    points.push([zc - r - 0.018, 0.15]);
    for (let i = 0; i <= 18; i++) {
      const a = (i * Math.PI) / 18;
      points.push([zc - r * Math.cos(a), 0.315 + r * 0.956 * Math.sin(a)]);
    }
    points.push([zc + r + 0.018, 0.15]);
  }
  points.push([2.02, 0.15], [rear, 0.225]);
  const belt = (z) =>
    z < -0.68 ? 0.85 + (z + 0.68) * 0.038 : z > 1.5 ? 0.88 - (z - 1.5) * 0.035 : 0.85 + (z + 0.68) * 0.0138;
  for (const side of [-1, 1]) {
    const panel = (u, v, w, t, shade = 0xffffff) => {
      paint.quad(u, v, w, t, shade);
      const pts = [u, v, w, t].map(([x, y, z]) => [x + side * 0.0014, y, z]);
      decals.face(
        pts,
        0xffffff,
        pts.map((p) => sideUV(side, p[2], p[1]))
      );
    };
    const lowAt = ([z, y]) => [(0.788 + clamp(y * 1.9) * 0.031) * side, y, z];
    const at = (z, i) => {
      const h = belt(z);
      const [x, y] = [
        [width, h - 0.12],
        [0.826, h - 0.108],
        [0.822, h - 0.073],
        [0.796, h - 0.014],
        [0.767, h],
      ][i];
      return [x * side, y, z];
    };
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        z1 = a[0],
        z2 = b[0];
      panel(lowAt(a), lowAt(b), at(z2, 0), at(z1, 0));
      for (let k = 0; k < 4; k++) panel(at(z1, k), at(z2, k), at(z2, k + 1), at(z1, k + 1));
      if (classic) metal.pipe(at(z1, 1), at(z2, 1), 0.008, silver, 4);
    }
    // Widened bolt-on arches. Leave the wheel opening free for counter-steer.
    for (const z of fenders) {
      for (let j = 0; j < 18; j++) {
        function rim(i, offset, x) {
          const a = (i * Math.PI) / 18;
          return [x * side, 0.315 + (r * 0.956 + offset) * Math.sin(a), z - (r + offset) * Math.cos(a)];
        }
        const arch = classic ? metal : trim;
        arch.quad(
          rim(j, 0.036, 0.824),
          rim(j + 1, 0.036, 0.824),
          rim(j + 1, 0.008, 0.883),
          rim(j, 0.008, 0.883),
          classic ? silver : 0x282c34
        );
        trim.quad(
          rim(j, 0.008, 0.883),
          rim(j + 1, 0.008, 0.883),
          rim(j + 1, -0.007, 0.879),
          rim(j, -0.007, 0.879),
          black
        );
        trim.quad(
          rim(j, -0.007, 0.879),
          rim(j + 1, -0.007, 0.879),
          rim(j + 1, -0.015, 0.58),
          rim(j, -0.015, 0.58),
          0x090d12
        );
        if (!low && j % 3 === 0) {
          const [x, y, z1] = rim(j + 0.5, 0.018, 0.864);
          metal.pipe([x, y, z1], [x + side * 0.006, y, z1], 0.006, silver, 6);
        }
      }
      for (const dir of [-1, 1]) {
        trim.box(side * 0.844, 0.238, z + dir * (r + 0.021), 0.061, 0.17, 0.033, black, [dir * 0.143, 0, 0]);
      }
      trim.box(
        side * 0.756,
        0.162,
        z + 0.391,
        0.22,
        0.204,
        0.017,
        cfg.vinyl === 0 ? 0xaf2516 : black,
        [0.096, 0, 0]
      );
    }
    // Sill extension, door seams and flush handles
    trim.box(0.81 * side, 0.146, 0.08, 0.105, 0.072, 1.65, black);
    paint.box(0.823 * side, 0.19, 0.08, 0.057, 0.039, 1.62, 0xffffff);
    const seam = (y, z, Y, Z) => trim.pipe([0.826 * side, y, z], [0.826 * side, Y, Z], 0.0037, 0x2c1b23, 4);
    seam(0.8, -0.664, 0.2, -0.697);
    seam(0.2, -0.697, 0.202, 0.823);
    seam(0.804, 0.255, 0.205, 0.277);
    seam(0.794, 1.175, 0.688, 1.148);
    seam(0.688, 1.148, 0.567, 0.987);
    for (const z of [0.133, 1.018]) {
      trim.box(0.832 * side, 0.715, z, 0.015, 0.049, 0.149, black);
      metal.box(0.841 * side, 0.727, z, 0.017, 0.018, 0.139, classic ? silver : gray);
    }
    trim.box(0.829 * side, 0.662, 0.135, 0.018, 0.019, 0.02, silver);
    trim.box(0.829 * side, 0.676, -1.57, 0.021, 0.044, 0.113, black);
    metal.box(0.842 * side, 0.68, -1.57, 0.012, 0.031, 0.092, amber);
    if (wagon) trim.box(0.814 * side, 0.669, 1.866, 0.011, 0.117, 0.153, black);
  }
  trim.box(0, 0.183, 0.067, 1.22, 0.145, 3.91, 0x101317);
  // Separate the engine bay and luggage well. Leave a usable footwell so
  // the wheel, door pockets and tunnel do not intersect the exterior shell.
  for (const [z, l] of [
    [-1.286, 1.16],
    [1.639, 0.81],
  ])
    trim.box(0, 0.461, z, 1.216, 0.515, l, black);
  trim.box(0, 0.419, 0.074, 0.271, 0.223, 1.982, black);
  trim.box(0, 0.308, 0.298, 1.573, 0.141, 2.046, black);
  for (const z of [-1.714, 1.904]) trim.box(0, 0.448, z, 1.58, 0.38, 0.373, black);
  for (const [z1, z2] of [
    [front, -0.682],
    [1.477, rear],
  ]) {
    const q = (z, x) => [x, belt(z) + 0.019 * (1 - (x / 0.767) ** 2), z];
    const xs = [-0.767, -0.705, -0.665, -0.58, -0.365, 0, 0.365, 0.58, 0.665, 0.705, 0.767];
    const zs = [z1, mix(z1, z2, 0.33), mix(z1, z2, 0.67), z2];
    crownedPanel(paint, xs, zs, (i, j) => {
      const v = q(zs[j], xs[i]);
      v[1] += Math.sin((j * Math.PI) / 3) * 0.0035 * (1 - (xs[i] / 0.767) ** 2);
      return v;
    });
    for (const side of [-1, 1]) {
      trim.pipe(q(z1, 0.695 * side), q(z2, 0.695 * side), 0.0036, black, 4);
      if (z1 < 0) paint.pipe(q(z1 + 0.06, 0.645 * side), q(z2 - 0.055, 0.645 * side), 0.009, 0xffffff, 5);
    }
  }
  // The base of the cabin and the two end panels.
  trim.box(0, 0.302, 0.412, 1.552, 0.134, 2.198, black);
  trim.box(0, 0.675, 1.201, 1.353, 0.274, 0.544, 0x12161b);
  paint.box(0, 0.505, -1.858, 1.605, 0.596, 0.067, 0xffffff, null, 0.029);
  paint.box(0, 0.516, 2.09, 1.604, 0.689, 0.081, 0xffffff, null, 0.026);
  for (let i = 0; i < 11; i++) {
    for (const d of [-1, 1]) {
      trim.box(d * (0.175 + i * 0.029), 0.866, -0.748, 0.013, 0.008, 0.09, black, [-0.04, 0, 0]);
    }
  }
  if (!low)
    for (const side of [-1, 1]) {
      const x = side * 0.561;
      metal.pipe([x, 0.826, -1.717], [x, 0.842, -1.717], 0.022, silver, 10);
      trim.box(x, 0.845, -1.717, 0.013, 0.006, 0.058, black);
    }
  if (cfg.wing === 0 && !wagon) {
    paint.box(0, 0.898, 2.08, 1.584, 0.079, 0.123, 0xffffff, [0.22, 0, 0], 0.02);
    trim.box(0, 0.939, 2.09, 1.592, 0.021, 0.146, rubber, [0.22, 0, 0]);
  }
  if (wagon && cfg.wing === 0) trim.box(0, 1.386, 1.99, 1.375, 0.056, 0.235, rubber, [-0.11, 0, 0]);
  if (cfg.wing === 2) {
    const base = wagon ? 1.33 : 0.87,
      z = wagon ? 1.89 : 2;
    for (let side of [-1, 1]) {
      trim.box(side * 0.504, base + 0.092, z, 0.027, 0.23, 0.132, rubber, [0.29, 0, 0]);
      trim.box(side * 0.826, base + 0.22, z + 0.028, 0.021, 0.131, 0.319, black, [-0.19, 0, 0]);
    }
    trim.box(0, base + 0.214, z + 0.03, 1.655, 0.04, 0.241, rubber, [0.19, 0, 0]);
    paint.box(0, base + 0.247, z + 0.145, 1.654, 0.022, 0.02, 0xffffff);
  }
}

// Share each vertex between neighbouring curved strips so that the
// reflection of the sky travels across the stamped sheet metal continuously.
// Adjacent seams, window frames and panel gaps keep their sharp edges.
function crownedPanel(batch, xs, zs, point) {
  const base = batch.p.length / 3,
    w = xs.length;
  const slope = (a, b, axis) => (b[1] - a[1]) / (b[axis] - a[axis]);
  for (let j = 0; j < zs.length; j++)
    for (let i = 0; i < w; i++) {
      const here = point(i, j);
      const dx = slope(point(Math.max(0, i - 1), j), point(Math.min(w - 1, i + 1), j), 0);
      const dz = slope(point(i, Math.max(0, j - 1)), point(i, Math.min(zs.length - 1, j + 1)), 2);
      const mag = Math.hypot(dx, 1, dz);
      batch.p.push(...here);
      batch.n.push(-dx / mag, 1 / mag, -dz / mag);
      batch.col.push(1, 1, 1);
      batch.uv.push(i / (w - 1), j / (zs.length - 1));
      if (i && j) {
        const a = base + (j - 1) * w + i - 1;
        batch.idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
      }
    }
}
export function cabin({ paint, trim, driver, decals, metal, glass, classic, wagon, low, cfg }) {
  const end = wagon ? 1.92 : 1.047;
  const sillY = 0.854;
  const a0 = -0.685,
    a1 = -0.168,
    b0 = wagon ? 2.115 : 1.539,
    b1 = end;
  const sideX = (y) => 0.765 - (y - sillY) * 0.229;
  const roofY = 1.345;
  const shade = 0xffffff;
  // Gently crowned roof with rolled edges and rain gutters.
  const xs = [-0.671, -0.647, -0.6, -0.42, 0, 0.42, 0.6, 0.647, 0.671];
  const zs = [a1 - 0.033, a1 + 0.041, 0.142, end - 0.196, end - 0.041, end + 0.024];
  const pt = (i, j) => [
    xs[i],
    1.412 -
      [0.063, 0.036, 0.017, 0.005, 0, 0.005, 0.017, 0.036, 0.063][i] -
      [0.042, 0.015, 0, 0, 0.008, 0.041][j],
    zs[j],
  ];
  crownedPanel(paint, xs, zs, pt);
  paint.box(0, 1.339, (end + a1) * 0.5, 1.308, 0.058, end - a1 + 0.016, shade, null, 0.025);
  for (const side of [-1, 1]) {
    const xyz = (y, z, d = 0) => [side * (sideX(y) + d), y, z];
    const sideQuad = (batch, coordinates, color = shade, d = 0, uv) => {
      const p = coordinates.map(([y, z]) => xyz(y, z, d));
      batch.face(p, color, uv);
    };
    const panel = (z1, z2, z3, z4, y1 = sillY, y2 = 1.335) => [
      [y1, z1],
      [y1, z2],
      [y2, z3],
      [y2, z4],
    ];
    const rearCorner = wagon ? 1.88 : 1.032;
    sideQuad(paint, panel(a0 - 0.034, a0 + 0.101, a1 + 0.1, a1 - 0.039, 0.84, 1.343));
    sideQuad(
      paint,
      panel(b0 - (wagon ? 0.142 : 0.356), b0 + 0.009, end + 0.034, rearCorner - 0.112, 0.848, 1.341)
    );
    sideQuad(paint, panel(a0 + 0.046, b0, end, a1, 0.836, 0.91));
    sideQuad(paint, panel(a1 - 0.071, end + 0.071, end, a1, 1.265, 1.352));
    if (wagon) sideQuad(paint, panel(1.13, 1.225, 1.214, 1.141, 0.85, 1.342));
    else sideQuad(paint, panel(1.107, 1.293, 1.038, 0.957, 0.849, 1.324));
    sideQuad(paint, panel(0.199, 0.307, 0.305, 0.202, 0.85, 1.335), shade, 0.004);
    const line = (batch, a, b, r, tint, d = 0.014) =>
      batch.pipe(xyz(...a, d), xyz(...b, d), r, tint, low ? 4 : 6);
    const window = (shape) => {
      sideQuad(glass, shape, shade, 0.012);
      for (let i = 0; i < 4; i++) {
        const a = shape[i],
          b = shape[(i + 1) % 4];
        line(trim, a, b, 0.017, black, 0.016);
        if (classic) line(metal, a, b, 0.005, silver, 0.033);
      }
    };
    window(panel(-0.601, 0.208, 0.213, -0.143, 0.886, 1.302));
    window(panel(0.302, 1.118, wagon ? 1.13 : 0.947, 0.292, 0.886, 1.302));
    if (wagon) window(panel(1.21, 1.997, 1.835, 1.212, 0.898, 1.296));
    line(trim, [0.89, classic ? -0.385 : -0.494], [classic ? 1.105 : 1, -0.398], 0.012, black);
    if (!classic)
      sideQuad(
        trim,
        [
          [0.897, -0.592],
          [0.897, -0.447],
          [1.01, -0.442],
          [1.01, -0.469],
        ],
        black,
        0.021
      );
    line(trim, [0.894, 0.904], [1.293, 0.87], 0.01, black);
    line(trim, [0.857, -0.65], [0.882, b0 - 0.02], 0.011, black, 0.027);
    line(paint, [1.346, a1 - 0.042], [1.346, end + 0.043], 0.016, shade, 0.022);
    line(
      classic ? metal : trim,
      [1.331, a1 - 0.04],
      [1.331, end + 0.052],
      0.007,
      classic ? silver : 0x353b42,
      0.044
    );
    // Square mirrors, rollover cage and four-point seats.
    trim.pipe(xyz(0.929, -0.49), [side * 0.901, 0.962, -0.549], 0.024, black);
    trim.box(side * 0.915, 0.996, -0.545, 0.178, 0.107, 0.084, black, [0, -side * 0.19, 0], 0.021);
    metal.box(side * 0.917, 0.998, -0.504, 0.154, 0.085, 0.015, silver, [0, -side * 0.19, 0]);
    const cage = cfg.vinyl === 2 ? 0x444e5a : 0xa7acb3;
    trim.pipe([side * 0.559, 0.45, 0.305], [side * 0.554, 1.285, 0.307], 0.023, cage);
    trim.pipe([side * 0.554, 1.285, 0.307], [-side * 0.482, 0.707, wagon ? 1.79 : 1.005], 0.026, cage);
    trim.pipe([side * 0.554, 1.307, 0.307], [side * 0.605, 1.324, -0.13], 0.019, 0x171d25);
    driver.box(side * 0.345, 0.853, 0.187, 0.44, 0.477, 0.149, black, [0.204, 0, 0], 0.049);
    driver.box(side * 0.345, 1.128, 0.231, 0.239, 0.216, 0.139, black, [0.018, 0, 0], 0.045);
    for (const off of [-0.087, 0.087])
      driver.box(side * 0.345 + off, 0.915, 0.117, 0.042, 0.284, 0.018, 0xdd321a, [0.204, 0, off * 0.76]);
    if (!low) {
      const number = panel(0.39, 0.766, 0.766, 0.39, 1.092, 1.276);
      sideQuad(
        decals,
        side < 0 ? number : [number[1], number[0], number[3], number[2]],
        shade,
        0.026,
        portion(25, 903, 246, 117)
      );
    }
    if (!wagon) {
      for (let i = 0; i < 4; i++) {
        const z = 1.122 + i * 0.031;
        line(trim, [1.053, z + 0.049], [1.149, z - 0.015], 0.007, black, 0.019);
      }
    }
  }
  for (const back of [false, true]) {
    const dir = back ? 1 : -1,
      z0 = back ? b0 : a0,
      z1 = back ? b1 : a1;
    const bot = back ? 0.875 : 0.847,
      top = 1.347;
    const point = (s, k, d = 0) => [
      s * mix(0.749, 0.644, k),
      mix(bot, top, k) + d * 0.45,
      mix(z0, z1, k) + dir * d,
    ];
    const strip = (k1, k2, w1 = 1, w2 = 1, d = 0) => [
      point(-dir * w1, k1, d),
      point(dir * w1, k1, d),
      point(dir * w2, k2, d),
      point(-dir * w2, k2, d),
    ];
    const glassPts = strip(0, 1);
    glass.face(glassPts, shade);
    for (let j = 0; j < 4; j++) {
      const a = glassPts[j],
        b = glassPts[(j + 1) % 4];
      trim.pipe(a, b, 0.022, black, 6);
      if (classic)
        metal.pipe([a[0], a[1], a[2] + dir * 0.018], [b[0], b[1], b[2] + dir * 0.018], 0.006, silver, 5);
    }
    if (cfg.vinyl !== 2)
      decals.face(
        strip(0.801, 0.977, 0.975, 0.971, 0.007),
        shade,
        portion(579, back ? 907 : 772, 1455, back ? 112 : 115)
      );
    if (back) {
      if (!low)
        for (let j = 0; j < 10; j++) {
          const k = 0.12 + j * 0.067;
          trim.pipe(point(-0.92, k, 0.0015), point(0.92, k, 0.0015), 0.0014, 0x553a34, 3);
        }
      if (wagon) trim.pipe(point(-0.25, 0.084, 0.029), point(0.644, 0.105, 0.024), 0.011, black);
    } else if (low) {
      for (let j of [-0.5, 0.39]) {
        trim.pipe(point(j, 0.021, 0.024), point(j + 0.338, 0.14, 0.018), 0.006, black);
        trim.pipe(point(j - 0.09, 0.126, 0.021), point(j + 0.625, 0.144, 0.021), 0.009, black, 5);
      }
    }
  }
  driver.box(0, 0.832, -0.437, 1.421, 0.081, 0.4, black);
  trim.box(0, 0.832, 1.156, 1.454, 0.073, 0.602, black);
  driver.box(0, 1.238, -0.183, 0.22, 0.064, 0.026, rubber);
  driver.pipe([0, 1.24, -0.179], [0, 1.343, -0.142], 0.014, black);
  if (!low) {
    driver.ring([-0.348, 0.93, -0.225], [0, 0.38, 1], 0.148, 0.014, black);
    driver.pipe([-0.348, 0.93, -0.225], [-0.348, 0.782, -0.576], 0.035, black);
    // Driver in a white rally helmet with a dark visor.
    driver.pipe([-0.336, 1.004, -0.049], [-0.336, 1.201, -0.056], 0.115, 0xd0d6d7, 12, 0.102);
    driver.pipe([-0.336, 1.2, -0.056], [-0.336, 1.235, -0.05], 0.102, 0xd0d6d7, 12, 0.061);
    driver.box(-0.339, 1.131, -0.135, 0.186, 0.067, 0.088, black, null, 0.027);
  }
  if (wagon)
    for (const x of [-0.53, 0.53]) {
      trim.box(x, 1.414, 0.901, 0.037, 0.052, 1.772, black);
      for (const z of [0.213, 1.596]) trim.box(0, 1.454, z, 1.246, 0.047, 0.054, rubber);
    }
}

export function lamps({ paint, trim, metal, decals, emissive, brakes, reversing, classic, wagon, cfg, low }) {
  const chrome = classic ? silver : rubber,
    light = cfg.lights === 1 ? 0xe9faff : 0xffedb7;
  const sky = 0xb5bcc1,
    w = 0xffffff;
  // The recessed grille, painted valance and running lamps.
  trim.box(0, 0.642, -1.91, 1.578, 0.253, 0.05, black, null, 0.013);
  trim.box(0, 0.279, -1.89, 0.967, 0.106, 0.028, black);
  trim.box(0, 0.446, -1.955, 1.686, classic ? 0.092 : 0.116, 0.131, rubber, null, 0.024);
  metal.box(0, 0.46, -2.02, 1.611, classic ? 0.072 : 0.039, 0.009, silver);
  trim.box(0, 0.18, -1.917, 1.592, 0.087, 0.104, rubber);
  trim.box(0, 0.132, -1.929, 1.711, 0.03, 0.206, black);
  for (let i = 0; i < 6; i++) {
    metal.box(0, 0.562 + i * 0.033, -1.946, 0.764, 0.013, 0.02, classic ? silver : gray);
  }
  for (let i = 0; i < 10; i++) trim.box(-0.341 + i * 0.076, 0.645, -1.947, 0.008, 0.199, 0.013, 0x242b31);
  trim.box(0, 0.652, -1.967, 0.072, 0.119, 0.025, 0x0b0e12);
  metal.box(0, 0.655, -1.984, 0.064, 0.094, 0.008, silver);
  trim.box(0, 0.656, -1.99, 0.052, 0.079, 0.006, 0x922523);
  metal.box(0, 0.653, -1.995, 0.009, 0.054, 0.004, silver, [0, 0, 0.22]);
  trim.box(0, 0.349, -2.018, 0.565, 0.138, 0.026, black);
  rect(decals, 0, 0.351, -2.035, 0.53, 0.116, w, portion(0, 768, 560, 122));
  metal.ring([0.478, 0.261, -1.989], [0, 0, 1], 0.047, 0.009, 0xe52a13, 16, 5);
  if (!low) for (let i = 0; i < 3; i++) trim.box(0, 0.241 + i * 0.03, -1.912, 1, 0.006, 0.014, gray);
  for (const side of [-1, 1]) {
    trim.box(side * 0.813, 0.444, -1.796, 0.071, 0.109, 0.365, rubber);
    if (classic) {
      trim.box(side * 0.509, 0.44, -2.039, 0.071, 0.196, 0.09, black, null, 0.016);
      for (let j = 0; j < 2; j++) {
        const x = side * (0.488 + 0.189 * j);
        metal.pipe([x, 0.647, -1.922], [x, 0.647, -1.967], 0.093, silver, 24);
        trim.pipe([x, 0.647, -1.965], [x, 0.647, -1.973], 0.086, black, 24);
        emissive.pipe([x, 0.647, -1.97], [x, 0.647, -1.98], 0.078, j ? light : 0xd4cdaf, 24);
        emissive.pipe([x, 0.647, -1.979], [x, 0.647, -1.983], 0.049, w, 20);
      }
      metal.box(side * 0.554, 0.518, -1.95, 0.178, 0.036, 0.049, silver);
      emissive.box(side * 0.554, 0.518, -1.979, 0.162, 0.029, 0.021, amber);
    } else {
      metal.box(side * 0.583, 0.649, -1.944, 0.384, 0.186, 0.023, sky);
      emissive.box(side * 0.546, 0.651, -1.963, 0.296, 0.163, 0.025, light);
      emissive.box(side * 0.546, 0.659, -1.979, 0.237, 0.104, 0.014, 0xfffbea);
      emissive.box(side * 0.738, 0.651, -1.968, 0.073, 0.164, 0.03, amber);
      trim.box(side * 0.696, 0.651, -1.986, 0.01, 0.176, 0.021, black);
      if (!low)
        for (let i = 0; i < 21; i++) {
          const x = side * (0.406 + 0.0142 * i);
          metal.box(x, 0.651, -1.987, 0.0018, 0.152, 0.003, sky);
        }
    }
    if (cfg.lights === 2) {
      const x = side * 0.294;
      trim.pipe([x, 0.535, -1.95], [x, 0.535, -2.095], 0.12, black, 22);
      metal.pipe([x, 0.535, -2.094], [x, 0.535, -2.11], 0.108, silver, 22);
      emissive.pipe([x, 0.535, -2.108], [x, 0.535, -2.118], 0.097, 0xffe47b, 22);
    }
    if (classic) metal.box(0, 0.737, 2.143, 1.529, 0.021, 0.022, silver);
    // Separate segmented rear lamps, lit brake filaments and reversing lights.
    const cx = wagon ? 0.693 : 0.579;
    trim.box(
      side * cx,
      0.602,
      2.139,
      wagon ? 0.207 : 0.441,
      wagon ? 0.36 : 0.211,
      0.052,
      classic ? silver : black
    );
    if (wagon) {
      for (let i = 0; i < 3; i++) {
        const h = 0.495 + i * 0.112;
        (i === 1 ? brakes : i === 2 ? emissive : reversing).box(
          side * cx,
          h,
          2.171,
          0.184,
          0.098,
          0.023,
          i === 2 ? 0xf0791b : w
        );
      }
    } else {
      for (let j = 0; j < 3; j++) {
        const x = side * (0.443 + j * 0.135);
        (j === 0 ? reversing : j === 1 ? brakes : emissive).box(
          x,
          0.643,
          2.171,
          0.129,
          0.074,
          0.027,
          j === 2 ? 0xed6815 : w
        );
        brakes.box(x, 0.556, 2.17, 0.13, 0.078, 0.023, w);
        if (!low)
          for (let k = 0; k < 5; k++) {
            metal.box(x - 0.055 + k * 0.027, 0.6, 2.186, 0.002, 0.158, 0.003, lampRed);
          }
      }
    }
    trim.box(side * 0.819, 0.391, 2.022, 0.054, 0.104, 0.315, rubber);
    if (classic) trim.box(side * 0.531, 0.385, 2.239, 0.068, 0.183, 0.09, black);
    trim.box(side * 0.596, 0.298, 2.142, 0.163, 0.047, 0.039, lampRed);
  }
  trim.box(0, 0.392, 2.174, 1.69, 0.114, 0.121, rubber, null, 0.016);
  metal.box(0, 0.396, 2.236, 1.62, classic ? 0.072 : 0.035, 0.01, silver);
  trim.box(0, 0.591, 2.149, 0.592, 0.164, 0.028, black);
  rect(decals, 0, 0.597, 2.17, 0.535, 0.116, w, portion(0, 768, 560, 122));
  metal.box(0, 0.704, 2.155, 0.278, 0.037, 0.027, gray);
  metal.box(0.527, 0.796, 2.138, 0.242, 0.027, 0.019, silver);
  trim.box(0.526, 0.797, 2.149, 0.206, 0.012, 0.011, black);
  metal.pipe([-0.538, 0.204, 1.877], [-0.538, 0.21, 2.266], 0.058, silver, 18);
  trim.pipe([-0.538, 0.21, 2.255], [-0.538, 0.21, 2.269], 0.049, black, 18);
  if (!low) {
    for (const z of [-1.128, 1.296]) {
      trim.pipe([-0.764, 0.292, z], [0.764, 0.292, z], 0.05, gray);
      trim.box(0, 0.26, z, 0.32, 0.195, 0.222, black);
    }
  }
}
