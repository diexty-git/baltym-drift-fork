// The same drawing is sampled for the welded race batches, the five
// pivots in the showroom and the separate pressings in the Blender jig.
// Game coordinates are right, up, rear. A gap is a real break in the sheet.
import { clamp, mix, smooth } from './math.js';
import { sideUV, portion } from './livery.js';
import { skin, white, black, rubber, chrome, satin, amber, inset } from './panels.js';

export const doorId = (s, rear) => 2 + Number(s > 0) + 2 * Number(rear);
export const piece = (b, joint, name) => b.piece?.(joint, name) ?? b;
const sideName = (s) => (s < 0 ? 'L' : 'R');
const split = 0.346,
  gap = 0.00335;
const front = (y) => -0.567 - 0.022 * smooth(0.63, 0.48, y);
// The back door wraps around the arch. Sample the SAME edge for the
// quarter, outer pressing, door card and weatherstrip of the aperture.
const cut = [
  [0.224, 0.812],
  [0.251, 0.812],
  [0.264, 0.847],
  [0.296, 0.867],
  [0.368, 0.888],
  [0.467, 0.926],
  [0.553, 0.975],
  [0.604, 1.026],
  [0.633, 1.077],
  [0.655, 1.142],
  [0.669, 1.2],
  [0.693, 1.223],
  [0.737, 1.231],
  [0.784, 1.24],
  [0.844, 1.245],
  [0.882, 1.245],
];
function along(points, y) {
  let i = 1;
  while (i < points.length - 1 && y > points[i][0]) i++;
  const [a, z] = points[i - 1],
    [b, w] = points[i];
  return mix(z, w, clamp((y - a) / (b - a)));
}
const aft = (y) => along(cut, y);
export const limits = (rear, y) => (rear ? [split + gap, aft(y) - gap] : [front(y) + gap, split - gap]);
const corner = (s, p, d) => [p[0] + s * d, p[1], p[2]];
const rowPath = (rows, i) => rows.map((r) => r[i < 0 ? r.length + i : i]);
function printSkin(b, o, s, rows, columns) {
  const tint = ([, y]) => mix(0.41, 1, smooth(0.205, 0.484, y));
  const uv = ([, y, z]) => sideUV(s, z, y);
  const vinyl = b.cfg.vinyl !== 2;
  if (b.printOnSteel && vinyl)
    skin(o.paint, rows, {
      tint,
      columns,
      uv: (p) => {
        const [u, v] = uv(p);
        return [2 + u, v];
      },
    });
  else {
    skin(o.paint, rows, { tint, columns });
    if (vinyl) skin(o.decals, rows, { uv, columns });
  }
}

// Fold the skin back behind the cutline. The shadow line remains on the
// fixed inner sill even with open doors. Recess depth is independent of paint.
function fold(o, s, path, inset = 0.013) {
  skin(o.paint, [path, path.map((p) => corner(s, p, -inset))], { tint: (_p, _i, j) => (j ? 0.22 : 0.74) });
}
function belt(b, o, form, s, zs) {
  if (!b.classic) return;
  const strip = (batch, profile, shade) => {
    skin(
      batch,
      profile.map(([d, v]) => zs.map((z) => form.sideAt(s, form.crease(z) + v, z, d))),
      {
        tint: (_p, _i, j) => shade[j],
      }
    );
  };
  strip(
    o.trim,
    [
      [-0.001, -0.014],
      [0.009, -0.012],
      [0.01, 0.011],
      [-0.001, 0.014],
    ],
    [0.004, 0.01, 0.016, 0.006]
  );
  strip(
    o.metal,
    [
      [0.007, -0.009],
      [0.016, -0.006],
      [0.018, 0.004],
      [0.008, 0.008],
    ],
    [0.14, 0.55, 0.95, 0.36]
  );
}

function outerDoor(b, form, s, rear, ys) {
  const id = doorId(s, rear);
  const o = piece(b, id, (rear ? 'Rear' : 'Front') + ' door · ' + sideName(s));
  const center = rear ? 1.101 : 0.222;
  // Crown of each door dies away into rolled edges and a concave hand cup.
  // Place support loops on either side of each bend instead of drawing seams.
  const rows = ys.map((y) => {
    const [a, c] = limits(rear, y);
    const shoulder = smooth(0.7, 0.757, y);
    const zs = [
      a,
      a + 0.0048,
      a + 0.024,
      mix(a, c, 0.34),
      mix(a, c, 0.56),
      ...[-0.106, -0.079, -0.043, 0, 0.044, 0.079, 0.102].map((d, i) =>
        mix(mix(a, c, 0.64 + i * 0.05), center + d, shoulder)
      ),
      c - 0.013,
      c - 0.0048,
      c,
    ];
    return zs.map((z, i) => {
      const u = (z - a) / (c - a);
      const crown = 0.0058 * 4 * u * (1 - u) * smooth(0.251, 0.46, y) * smooth(0.875, 0.715, y);
      const cup = 0.0116 * smooth(1, 0.62, Math.hypot((z - center) / 0.105, (y - 0.802) / 0.052));
      const roll = i === 0 || i === zs.length - 1 ? 0.0036 : i === 1 || i === zs.length - 2 ? 0.0006 : 0;
      return form.sideAt(s, y, z, crown - cup - roll - 0.004 * smooth(0.272, 0.252, y));
    });
  });
  // The fine loops supporting the handle terminate above the belt crease.
  // Carry only the curvature of the panel through the uninterrupted lower half.
  printSkin(b, o, s, rows, (j) => (ys[j] < 0.751 ? [0, 1, 2, 4, 12, 13, 14] : null));
  for (const path of [rowPath(rows, 0), rowPath(rows, -1), rows[0]]) fold(o, s, path);
  const [a, c] = limits(rear, form.crease(0.1));
  belt(b, o, form, s, [a + 0.004, mix(a, c, 0.52), c - 0.004]);
  // Steel rolls inward from the upper shoulder to the glass scraper.
  const top = rows[rows.length - 1];
  skin(o.paint, [
    top,
    top.map(([x, y, z]) => [x - s * 0.008, y + 0.009, z]),
    top.map(([, y, z]) => [s * 0.745, y + 0.011, z]),
  ]);
}
function wing(b, o, form, s, points) {
  const { sideAt, crease, height } = form;
  const rows = [0, 0.139, 0.157, 0.225, 0.266, 0.52, 0.88, 0.965, 1].map((t) =>
    points.map(([z, y]) => sideAt(s, mix(y, crease(z), t), z))
  );
  const shoulder = [0, 0.095, 0.38, 0.683, 0.904, 1].map((t) =>
    points.map(([z]) => sideAt(s, mix(crease(z), height(z), t), z))
  );
  printSkin(b, o, s, rows);
  printSkin(b, o, s, shoulder);
  return [...rows, ...shoulder.slice(1)];
}

export const doorLevels = (k) => [
  0.252,
  0.258,
  0.264,
  0.276,
  0.296,
  0.306,
  0.323,
  0.336,
  0.346,
  0.365,
  0.384,
  0.467,
  0.553,
  0.604,
  0.633,
  0.655,
  0.669,
  0.693,
  k - 0.016,
  k,
  k + 0.013,
  0.753,
  0.768,
  0.788,
  0.809,
  0.828,
  0.844,
  0.86,
  0.875,
];
export function stampedSide(b, form, s, points) {
  const { classic, size: d } = b,
    suffix = ' · ' + sideName(s);
  const nose = piece(b, 0, 'Front wing' + suffix),
    tail = piece(b, 0, 'Rear quarter' + suffix);
  const sill = piece(b, 0, 'Sill' + suffix),
    k = form.crease(0);
  const ys = doorLevels(k);
  const fwing = wing(b, nose, form, s, points.slice(0, 24));
  const rwing = wing(b, tail, form, s, points.slice(42));
  const loc = (z, y, h = 0) => form.sideAt(s, y, z, h);
  // Bridge from the exact arch vertices to the door reveals.
  const sample = (path, y) => {
    let i = 1;
    while (i < path.length - 1 && path[i][1] < y) i++;
    const a = path[i - 1],
      c = path[i],
      t = clamp((y - a[1]) / (c[1] - a[1]));
    return a.map((v, j) => mix(v, c[j], t));
  };
  const fedge = rowPath(fwing, -1),
    redge = rowPath(rwing, 0);
  const boundary = (ys, path) =>
    [...new Set([...ys, ...path.map((p) => p[1])])]
      .sort((a, b) => a - b)
      .filter((y, i, a) => !i || y - a[i - 1] > 0.00031);
  const frontRows = boundary([0.224, 0.246, ...ys], fedge).map((y) => {
    const z = front(y) - gap;
    return [sample(fedge, y), loc(z - 0.019, y), loc(z - 0.0048, y, -0.0005), loc(z, y, -0.0036)];
  });
  printSkin(b, nose, s, frontRows);
  fold(nose, s, rowPath(frontRows, -1));
  const arch = points.slice(32, 43).map(([z, y]) => [y, z]);
  const levels = boundary([0.224, 0.246, ...ys, ...arch.map(([h]) => h)], redge);
  const arc = points.slice(32, 43).map(([z, y]) => loc(z, y));
  const rearRows = levels.map((y) => {
    const z = aft(y) + gap,
      end = along(arch, y);
    return [
      loc(z, y, -0.0036),
      loc(z + 0.0048, y, -0.0005),
      loc(mix(z, end, 0.47), y),
      y < redge[0][1] ? sample(arc, y) : sample(redge, y),
    ];
  });
  printSkin(b, tail, s, rearRows);
  fold(tail, s, rowPath(rearRows, 0));
  outerDoor(b, form, s, false, ys);
  outerDoor(b, form, s, true, ys);
  const edges = [
    fwing[0].slice(0, 4),
    [
      frontRows[0][0],
      frontRows[0][frontRows[0].length - 1],
      rearRows[0][0],
      rearRows[0][rearRows[0].length - 1],
    ],
    rwing[0].slice(-7),
  ];
  for (const edge of edges)
    skin(sill.trim, [edge, edge.map(([, y, z]) => [s * 0.526, y + 0.008, z])], { tint: () => 0.012 });
  const sillRows = [0.224, 0.237, 0.244, 0.247].map((y) => [loc(front(y) - gap, y), loc(aft(y) + gap, y)]);
  skin(sill.paint, sillRows, { tint: () => 0.54 });
  sill.trim.box(0.759 * s, 0.218, 0.083, 0.053, 0.028, 1.616, black);
  sill.metal.box(
    0.782 * s,
    classic ? 0.238 : 0.244,
    0.084,
    0.013,
    classic ? 0.021 : 0.009,
    1.616,
    classic ? chrome : satin
  );
  // Discontinuous dark return inside each real opening. Its depth keeps it
  // visible at an oblique angle, even on a white car under the midday sun.
  const rails = [0.246, ...ys];
  for (const edge of [front, () => split, aft]) {
    skin(
      sill.trim,
      [-0.012, 0.012].map((dz) => rails.map((y) => loc(edge(y) + dz, y, -0.009))),
      { tint: () => 0.004 }
    );
  }
  skin(
    sill.trim,
    [0.238, 0.27].map((y) => [loc(front(y), y, -0.008), loc(aft(y), y, -0.008)]),
    { tint: () => 0.004 }
  );
  belt(b, nose, form, s, [d.front + 0.101, -1.435, -1.28, -1.075, -0.825, -0.576]);
  const lengths =
    s > 0
      ? [
          [1.238, 1.54, 1.77, 1.81],
          [1.822, 1.96],
          [1.978, 2.015, d.rear - 0.084],
        ]
      : [[1.238, 1.54, 1.77, 2.015, d.rear - 0.084]];
  for (const zs of lengths) belt(b, tail, form, s, zs);
  const signal = (u, v, t) => loc(-1.515 + u, 0.642 + v, t);
  inset(nose.trim, signal, classic ? 0.121 : 0.113, 0.046, 0.008, black, 0.004, 2);
  inset(nose.metal, signal, 0.106, 0.036, 0.007, classic ? chrome : satin, 0.007, 2);
  inset(nose.emissive, signal, 0.092, 0.028, 0.006, amber, 0.011, 2);
  if (s > 0) fuelDoor(b, form);
  return { front: rowPath(fwing, 0), rear: rowPath(rwing, -1) };
}

function fuelDoor(b, form) {
  const o = piece(b, 0, 'Fuel filler · R');
  const z = b.wagon ? 1.829 : 1.894,
    y = b.wagon ? 0.718 : 0.724;
  const loc = (u, v, t) => form.sideAt(1, y + v, z + u, t);
  const chain = [
    [-0.061, 0.056],
    [0.061, 0.056],
    [0.072, 0.052],
    [0.076, 0.042],
    [0.076, 0.021],
    [0.076, 0.01],
    [0.076, 0],
    [0.076, -0.014],
    [0.076, -0.042],
    [0.073, -0.052],
  ];
  const rim = chain.concat(
    chain.map(([u, v]) => [-u, -v]),
    [chain[0]]
  );
  const row = (k, d) => rim.map(([u, v]) => loc(u * k, v * k, d));
  skin(o.trim, [row(1.04, 0.0025), row(0.936, 0.0036)], { tint: () => 0.005 });
  skin(o.paint, [row(0.961, 0.003), row(0.917, 0.0054)]);
  const rs = [0.049, 0.038, 0.024, 0.012, 0.001, -0.012, -0.023, -0.039, -0.049].map((v) =>
    [-1, 0, 1].map((i) => loc(i * (Math.abs(v) > 0.045 ? 0.06 : 0.069), v, 0.005))
  );
  printSkin(b, o, 1, rs);
  o.trim.box(...loc(-0.064, -0.021, 0.008), 0.005, 0.02, 0.006, rubber);
}

const flank = (s, y, z, d = 0) => [s * (0.762 - (y - 0.89) * 0.213 + d), y, z];
// A window frame is a pierced steel ring with a raised gasket, a return
// behind the glass and a folded top, never a rectangle laid over the pane.
function soften(points, radii) {
  return points.flatMap(([y, z], i) => {
    const inset = ([h, a]) => {
      const t = radii[i] / Math.hypot(h - y, a - z);
      return [mix(y, h, t), mix(z, a, t)];
    };
    const [ay, az] = inset(points[(i + points.length - 1) % points.length]);
    const [by, bz] = inset(points[(i + 1) % points.length]);
    return [0, 0.333, 0.667, 1].map((t) => [
      y + (ay - y) * (1 - t) ** 2 + (by - y) * t * t,
      z + (az - z) * (1 - t) ** 2 + (bz - z) * t * t,
    ]);
  });
}
function opening(b, o, s, outer, pane, lead = false) {
  const rim = soften(pane, [0.019, 0.017, lead ? 0.038 : 0.058, lead ? 0.072 : 0.038]);
  const perimeter = soften(outer, [0.006, 0.006, 0.026, lead ? 0.048 : 0.022]);
  const normals = rim.map(([y, z], i) => {
    const perp = ([h, a], sign) => {
      const t = sign / Math.hypot(h - y, a - z);
      return [(a - z) * t, (y - h) * t];
    };
    const a = perp(rim[(i + rim.length - 1) % rim.length], -1),
      c = perp(rim[(i + 1) % rim.length], 1);
    const n = Math.max(0.76, 1 + a[0] * c[0] + a[1] * c[1]);
    return [(a[0] + c[0]) / n, (a[1] + c[1]) / n];
  });
  const loop = (points) => [...points, points[0]];
  const band = (offset, d) =>
    loop(rim.map(([y, z], i) => flank(s, y + normals[i][0] * offset, z + normals[i][1] * offset, d)));
  const rail = (d) => loop(perimeter.map(([y, z]) => flank(s, y, z, d)));
  // Positive offset runs inwards on this contour.
  const flange = rail(0.006);
  skin(o.paint, [rail(b.workshop ? -0.027 : -0.008), flange, band(-0.012, 0.009), band(-0.003, 0.003)]);
  skin(o.trim, [band(-0.015, 0.005), band(-0.011, 0.014), band(0.004, 0.015), band(0.011, -0.003)], {
    tint: (_p, _i, j) => [0.005, 0.018, 0.009, 0.003][j],
  });
  if (b.classic)
    skin(o.metal, [band(-0.009, 0.014), band(-0.004, 0.018), band(0, 0.014)], {
      tint: (_p, _i, j) => [0.22, 0.92, 0.42][j],
    });
  o.glass.face(
    rim.map(([y, z]) => flank(s, y, z, -0.003)),
    white
  );
  if (b.workshop) {
    skin(o.trim, [rail(-0.027), band(-0.014, -0.021), band(0.01, -0.01), band(0.011, -0.003)], {
      tint: (_p, _i, j) => [0.012, 0.019, 0.01, 0.004][j],
    });
    skin(o.trim, [rail(-0.028), rail(-0.032).map(([x, y, z]) => [x, y + 0.003, z])], { tint: () => 0.003 });
  }
}
function upper(b, s, rear) {
  const id = doorId(s, rear),
    suffix = (rear ? 'Rear' : 'Front') + ' · ' + sideName(s);
  const o = piece(b, id, 'Window ' + suffix);
  const [a, c] = limits(rear, 0.875);
  const outer = [
    [0.882, a],
    [0.882, c],
    [1.297, rear ? (b.wagon ? 1.095 : 1.051) : c],
    [1.297, rear ? a : -0.262],
  ];
  const pane = rear
    ? [
        [0.906, 0.381],
        [0.906, 1.202],
        [1.27, b.wagon ? 1.069 : 1.024],
        [1.277, 0.381],
      ]
    : [
        [0.905, -0.517],
        [0.905, 0.307],
        [1.277, 0.307],
        [1.271, -0.217],
      ];
  opening(b, o, s, outer, pane, !rear);
  const line = (m, z, h, start, stop, r, d, color) =>
    m.pipe(flank(s, start, z, d), flank(s, stop, h, d), r, color, 6, r, true);
  if ((rear && !b.wagon) || (!rear && b.classic)) {
    const z = rear ? 0.933 : -0.223;
    line(o.trim, z, z - 0.006, 0.901, 1.277, 0.009, 0.004, black);
    if (b.classic) line(o.metal, z, z - 0.006, 0.901, 1.277, 0.0047, 0.014, chrome);
    if (!rear) {
      o.metal.box(...flank(s, 0.95, z - 0.017, 0.007), 0.016, 0.014, 0.044, satin);
      o.trim.box(...flank(s, 0.95, z - 0.038, 0.011), 0.017, 0.016, 0.017, black);
    }
  } else if (!rear) {
    o.trim.quad(
      ...[
        [0.902, -0.531],
        [0.902, -0.419],
        [1.008, -0.419],
        [1.008, -0.442],
      ].map(([y, z]) => flank(s, y, z, 0.012)),
      black
    );
  }
  // Rubber scraper with a thin stainless return and squared ends.
  const scraper = (height, d) => [a + 0.006, c - 0.006].map((z) => flank(s, height, z, d));
  skin(o.trim, [scraper(0.874, 0.003), scraper(0.88, 0.023), scraper(0.891, 0.019), scraper(0.894, 0.001)], {
    tint: () => 0.007,
  });
  skin(b.classic ? o.metal : o.paint, [scraper(0.879, 0.022), scraper(0.883, 0.026), scraper(0.886, 0.018)], {
    tint: (_p, _i, j) => [0.45, 0.97, 0.76][j],
  });
  if (rear && b.cfg.vinyl !== 2) {
    const number = [
      [1.089, 0.416],
      [1.089, 0.721],
      [1.237, 0.721],
      [1.237, 0.416],
    ].map(([y, z]) => flank(s, y, z, 0.001));
    o.decals.face(
      s < 0 ? number : [number[1], number[0], number[3], number[2]],
      white,
      portion(16, 903, 236, 117)
    );
  }
}
export function glazedSide(b, s) {
  const o = piece(b, 0, 'Pillars · ' + sideName(s)),
    d = b.size;
  const x = (y, z, e = 0) => flank(s, y, z, e);
  const panel = (m, a, c, d, e, k = white, off = 0) =>
    m.quad(...[a, c, d, e].map(([y, z]) => x(y, z, off)), k);
  const l = b.wagon ? 1.095 : 1.051;
  // The fixed A, B and C posts become visible once either door swings out.
  panel(o.paint, [0.864, -0.732], [0.865, -0.587], [1.307, -0.266], [1.32, -0.344]);
  panel(
    piece(b, 0, 'Rain channel · ' + sideName(s)).paint,
    [1.298, -0.323],
    [1.298, d.roof + 0.021],
    [1.321, d.roof + 0.02],
    [1.321, -0.341],
    white,
    -0.004
  );
  panel(o.trim, [0.839, 0.313], [0.839, 0.375], [1.312, 0.374], [1.312, 0.314], black, -0.035);
  panel(o.trim, [0.858, -0.576], [0.858, -0.537], [1.303, -0.225], [1.303, -0.274], black, -0.028);
  panel(o.trim, [0.858, 1.215], [0.858, 1.26], [1.31, l + 0.009], [1.31, l - 0.036], black, -0.028);
  if (b.wagon) {
    const rear = d.rearFoot + 0.044,
      upper = d.roof + 0.024;
    opening(
      b,
      o,
      s,
      [
        [0.858, 1.269],
        [0.826, rear],
        [1.319, upper],
        [1.304, l + 0.011],
      ],
      [
        [0.897, 1.295],
        [0.891, rear - 0.149],
        [1.263, upper - 0.125],
        [1.271, 1.143],
      ]
    );
    o.trim.pipe(x(0.869, 1.27, 0.011), x(0.84, rear - 0.092, 0.011), 0.008, rubber, 6);
  } else panel(o.paint, [0.868, 1.263], [0.856, 1.663], [1.322, 1.259], [1.306, l + 0.008]);
  upper(b, s, false);
  upper(b, s, true);
}
