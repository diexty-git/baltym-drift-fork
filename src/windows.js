import { glazedSide, piece } from './coach-doors.js';
import { mix, clamp } from './math.js';
import { SCREEN, SIDE_GLASS, mirrorMount } from './dimensions.js';
import { skin, bead, inset, frame, white, black, rubber, chrome } from './panels.js';
import { portion } from './livery.js';
import { racer } from './racer.js';

function roofPanel({ paint, trim, metal, wagon, classic, size: d, low, coachbuilt }) {
  const rear = d.roof;
  const xs = [
    -0.674, -0.663, -0.647, -0.61, -0.545, -0.423, -0.286, -0.143, 0, 0.143, 0.286, 0.423, 0.545, 0.61, 0.647,
    0.663, 0.674,
  ];
  const zs = [
    -0.341,
    -0.314,
    -0.272,
    -0.196,
    -0.085,
    0.132,
    0.41,
    0.71,
    rear - 0.281,
    rear - 0.152,
    rear - 0.063,
    rear - 0.012,
    rear + 0.019,
  ];
  const crown = (x, z) => {
    const a = Math.abs(x / 0.674);
    const edge = clamp((-0.005 - z) / 0.336) ** 3 + clamp((z - rear + 0.364) / 0.383) ** 3;
    return 1.405 - 0.021 * a ** 2 - 0.028 * a ** 6 - 0.034 * a ** 27 - 0.066 * edge * (1 - 0.59 * a ** 6);
  };
  const point = (x, z) => [x, crown(x, z), z];
  skin(
    paint,
    zs.map((z) => xs.map((x) => point(x, z)))
  );
  // Join the roof crown to the rails and roll its front and back lips.
  for (const z of [zs[0], zs[zs.length - 1]]) {
    const rim = xs.map((x) => point(x, z));
    skin(paint, [
      rim,
      rim.map(([x, y, z]) => [x, y - 0.017, z + Math.sign(z) * 0.009]),
      rim.map(([x, y, z]) => [x * 0.977, 1.293, z - Math.sign(z) * 0.019]),
    ]);
  }
  for (const s of [-1, 1]) {
    const gutter = zs.map((z) => point(0.674 * s, z));
    skin(paint, [gutter, gutter.map(([x, y, z]) => [x + s * 0.004, coachbuilt && !low ? 1.299 : 1.286, z])]);
    const edge = gutter
      .slice(1, -1)
      .map(([x, , z]) => [x + 0.008 * s, 1.315 - 0.011 * ((z - 0.44) / 1.5) ** 2, z]);
    bead(trim, edge, 0.009, black, 5);
    bead(
      classic ? metal : paint,
      edge.map(([x, y, z]) => [x + 0.006 * s, y + 0.006, z]),
      0.0065,
      classic ? chrome : white,
      5
    );
  }
  trim.box(0, 1.319, (rear - 0.265) / 2, 1.241, 0.046, rear + 0.164, 0x12171e, null, low ? 0 : 0.017);
  if (wagon) {
    // Longitudinal stiffening ribs in the estate roof.
    for (const x of [-0.44, -0.22, 0, 0.22, 0.44]) {
      const steps = [-0.09, -0.045, 0.34, 1, rear - 0.296, rear - 0.18];
      skin(
        paint,
        steps.map((z, j) =>
          [-0.014, -0.009, 0.009, 0.014].map((dx, i) => [
            x + dx,
            crown(x + dx, z) + (i === 0 || i === 3 ? -0.004 : j === 0 || j === 5 ? 0.003 : 0.008),
            z,
          ])
        )
      );
    }
  }
}

// The side return meets both windscreen surrounds. Use the same mounting
// edge on the two stampings so a bright sky can't show through the posts.
function postEdge(d, back, wagon) {
  if (!back)
    return [
      [0.864, -0.732],
      [1.32, -0.344],
    ];
  return wagon
    ? [
        [0.826, d.rearFoot + 0.044],
        [1.319, d.roof + 0.024],
      ]
    : [
        [0.856, 1.663],
        [1.322, 1.259],
      ];
}
const flank = (s, y, z, extra = 0) => [s * (0.762 - (y - 0.89) * 0.213 + extra), y, z];

function windshields(b) {
  for (const back of [false, true]) {
    const {
      paint,
      trim,
      metal,
      decals,
      glass,
      wagon,
      classic,
      low,
      cfg,
      size: d,
    } = piece(b, back && b.wagon ? 6 : 0, back ? 'Rear screen' : 'Windscreen');
    const sign = back ? 1 : -1,
      foot = back ? d.rearFoot : SCREEN.z,
      header = back ? d.roof : SCREEN.z + SCREEN.run;
    const y0 = back ? (wagon ? 0.864 : 0.895) : SCREEN.y,
      y1 = back ? 1.303 : SCREEN.y + SCREEN.rise;
    const half = back ? (wagon ? 0.632 : 0.691) : SCREEN.half,
      top = back ? (wagon ? 0.559 : 0.602) : SCREEN.upper;
    const pt = (u, v, t = 0) => [
      mix(half, top, v) * u,
      mix(y0, y1, v) + 0.4 * t,
      mix(foot, header, v) + sign * t,
    ];
    const band = (u0, u1, t0 = 1, t1 = 1, l = 0) => [
      pt(-sign * t0, u0, l),
      pt(sign * t0, u0, l),
      pt(sign * t1, u1, l),
      pt(-sign * t1, u1, l),
    ];
    const base = band(0, 1);
    glass.face(base, white);
    for (let i = 0; i < 4; i++) {
      const p = base[i],
        q = base[(i + 1) % 4];
      trim.pipe(p, q, 0.019, black, low ? 6 : 9, 0.019, true);
      const edge = ([x, y, z]) => [x, y + 0.006, z + sign * 0.017];
      if (classic || !low)
        (classic ? metal : trim).pipe(
          edge(p),
          edge(q),
          classic ? 0.005 : 0.003,
          classic ? chrome : 0x30363d,
          5,
          classic ? 0.005 : 0.003,
          true
        );
    }
    const split = back && wagon && b.workshop;
    const pillar = split ? piece(b, 0, 'Tailgate reveal').paint : paint;
    // Steel surround behind the rubber seals, joining the pillars.
    for (const s of [-1, 1]) {
      const q = back && wagon ? 0.751 : 0.761;
      const out = [
        [q * s, y0 - 0.023, foot + sign * 0.006],
        [0.669 * s, 1.305, header + sign * 0.034],
      ];
      const stile = split
        ? [
            [s * 0.708, 0.841, foot + 0.006],
            [s * 0.613, 1.305, header + 0.034],
          ]
        : out;
      paint.quad(pt(s, -0.029, -0.009), pt(s, 1.031, -0.009), stile[1], stile[0], white);
      if (split) pillar.quad(stile[0], stile[1], out[1], out[0], white);
      const [a, c] = postEdge(d, back, wagon).map(([y, z]) => flank(s, y, z));
      pillar.quad(a, c, out[1], out[0], white);
      const heel = [s * 0.696, y0 - 0.043, foot + sign * 0.001];
      pillar.tri(a, out[0], heel, white);
      pillar.tri(out[0], heel, pt(s, 0, -0.009), white);
      pillar.tri(a, heel, flank(s, y0 - 0.041, foot - sign * 0.081), white);
      if (!low)
        for (const [v, w] of [
          [0, 0.039],
          [1, 0.94],
        ])
          trim.tri(pt(s, v, 0.016), pt(s * 0.936, v, 0.016), pt(s, w, 0.016), black);
    }
    paint.face(band(-0.096, 0.016, 1.07, 1.025, -0.014), white);
    paint.face(band(0.964, 1.052, 1.037, 1.062, -0.012), white);
    if (cfg.vinyl !== 2)
      decals.face(
        band(0.819, 0.966, 0.968, 0.955, 0.005),
        white,
        portion(579, back ? 907 : 772, 1455, back ? 112 : 115)
      );
    if (back) {
      if (!low) {
        for (let i = 0; i < 10; i++) {
          const height = 0.121 + i * 0.066;
          trim.pipe(pt(-0.929, height, 0.0018), pt(0.929, height, 0.0018), 0.00092, 0x735248, 3);
        }
        for (const s of [-1, 1])
          trim.pipe(pt(0.928 * s, 0.121, 0.002), pt(0.928 * s, 0.714, 0.002), 0.0023, 0x5e4842, 4);
      }
      if (wagon) {
        if (split) paint.face(band(-0.122, 0.012, 1.034, 1.105, -0.009), white);
        else paint.face(band(-0.122, 0.012, 1.164, 1.163, -0.009), white);
        trim.pipe(pt(-0.04, -0.025, 0.038), pt(0.419, 0.157, 0.043), 0.009, rubber, 7);
        trim.pipe(pt(0.071, 0.132, 0.027), pt(0.801, 0.163, 0.027), 0.0095, black, 6);
        trim.pipe(pt(-0.04, -0.025, 0.038), pt(-0.04, -0.024, 0.007), 0.019, black, 9);
        for (const s of [-1, 1]) {
          const seam = (u, v) => pt(s * u, v, 0.009);
          bead(
            trim,
            [seam(1.126, -0.031), seam(1.114, 0.11), seam(1.109, 0.93), seam(1.057, 1.038)],
            0.0037,
            rubber,
            4
          );
          trim.box(0.435 * s, 1.322, header + 0.009, 0.072, 0.028, 0.061, rubber, [-0.62, 0, 0]);
          paint.box(0.435 * s, 1.331, header + 0.013, 0.061, 0.024, 0.062, white, [-0.62, 0, 0]);
        }
      }
    } else if (low) {
      for (const x of [-0.612, 0.15]) {
        trim.pipe(pt(x, 0.039, 0.011), pt(x + 0.396, 0.104, 0.024), 0.006, rubber, 5);
        trim.pipe(pt(x + 0.102, 0.098, 0.019), pt(x + 0.744, 0.132, 0.019), 0.008, black, 5);
      }
    }
  }
}

function sides(b, s) {
  const { paint, trim, metal, glass, decals, classic, wagon, low, size: d, cfg } = b;
  const x = (y, z, extra = 0) => flank(s, y, z, extra);
  const panel = (mat, u, v, w, t, y = 0.872, h = 1.315, ex = 0, k = white) =>
    mat.quad(x(y, u, ex), x(y, v, ex), x(h, w, ex), x(h, t, ex), k);
  const line = (mat, a, c, r, k, ex = 0.005) => mat.pipe(x(...a, ex), x(...c, ex), r, k, low ? 4 : 6);
  const end = d.roof,
    foot = d.rearFoot;
  // Window pillars. The fixed estate quarterlight has its own D-pillar.
  const post = (back, u, v) => {
    const [[y, z], [h, a]] = postEdge(d, back, wagon);
    panel(paint, z, u, v, a, y, h);
  };
  post(false, -0.548, -0.182);
  panel(paint, 0.289, 0.393, 0.388, 0.292, 0.861, 1.32, 0.002);
  panel(paint, -0.716, foot, end + 0.018, -0.276, 0.855, 0.902, -0.0025);
  panel(paint, -0.237, end + 0.027, end + 0.021, -0.321, 1.272, 1.321, -0.0025);
  if (wagon) {
    panel(paint, 1.196, 1.31, 1.16, 1.023);
    post(true, foot - 0.143, end - 0.188);
  } else post(true, 1.238, 0.94);
  const win = (shape) => {
    // Roll the ends of the steel window frames around the weatherstrip.
    // A shallow raised rubber profile wraps the pane in one continuous strip.
    const rim = [];
    for (let i = 0; i < shape.length; i++) {
      const p = shape[i],
        q = shape[(i + 1) % shape.length];
      const prev = shape[(i + shape.length - 1) % shape.length];
      const dist = ([y, z]) => Math.hypot(p[0] - y, p[1] - z);
      const r = Math.min(
        dist(prev) * 0.44,
        dist(q) * 0.44,
        p[0] < 1 ? 0.018 : i === 3 && shape === SIDE_GLASS ? 0.089 : 0.047
      );
      const edge = (c) => c.map((v, j) => mix(p[j], v, r / dist(c)));
      const l = edge(prev),
        h = edge(q);
      let first;
      const steps = low ? 1 : 3;
      for (let j = 0; j <= steps; j++) {
        const t = j / steps;
        const pt = p.map((v, k) => mix(mix(l[k], v, t), mix(v, h[k], t), t));
        if (j) paint.tri(x(...p, 0.004), x(...first, 0.004), x(...pt, 0.004), white);
        rim.push(pt);
        first = pt;
      }
    }
    glass.face(
      rim.map(([y, z]) => x(y, z, -0.0055)),
      white
    );
    const normals = rim.map(([y, z], i) => {
      const perp = ([a, b], dir) => {
        const k = dir / Math.hypot(a - y, b - z);
        return [(b - z) * k, (y - a) * k];
      };
      const u = perp(rim[(i + rim.length - 1) % rim.length], -1),
        v = perp(rim[(i + 1) % rim.length], 1);
      const den = Math.max(0.71, 1 + u[0] * v[0] + u[1] * v[1]);
      return [(u[0] + v[0]) / den, (u[1] + v[1]) / den];
    });
    const ring = (off, raise) =>
      rim.map(([y, z], i) => x(y + normals[i][0] * off, z + normals[i][1] * off, raise));
    const surround = (mat, shape, color) => {
      const rows = shape.map(([a, b]) => ring(a, b));
      for (let i = 0; i < rim.length; i++) {
        const j = (i + 1) % rim.length;
        for (let k = 1; k < rows.length; k++)
          mat.quad(rows[k - 1][i], rows[k - 1][j], rows[k][j], rows[k][i], color);
      }
    };
    surround(
      trim,
      low
        ? [
            [-0.015, 0.004],
            [0.015, 0.004],
          ]
        : [
            [-0.015, -0.007],
            [-0.012, 0.013],
            [0.005, 0.016],
            [0.015, 0.002],
          ],
      black
    );
    if (classic)
      surround(
        metal,
        [
          [-0.006, 0.016],
          [0.002, 0.02],
          [0.005, 0.016],
        ],
        chrome
      );
  };
  win(SIDE_GLASS);
  win([
    [0.899, 0.378],
    [0.899, wagon ? 1.218 : 1.238],
    [1.235, wagon ? 1.075 : 1.022],
    [1.269, wagon ? 1.042 : 0.991],
    [1.284, 0.93],
    [1.283, 0.378],
  ]);
  if (wagon)
    win([
      [0.895, 1.292],
      [0.887, foot - 0.138],
      [1.229, end - 0.095],
      [1.264, end - 0.142],
      [1.276, end - 0.239],
      [1.279, 1.134],
    ]);
  const bar = (a, h, c) => {
    line(trim, [0.899, a], [h, c], 0.009, black, 0.008);
    if (classic) line(metal, [0.899, a], [h, c], 0.0046, chrome, 0.017);
  };
  if (classic) bar(-0.224, 1.274, -0.218);
  else panel(trim, -0.552, -0.422, -0.428, -0.451, 0.902, 1.009, 0.007, black);
  if (!wagon) bar(0.933, 1.277, 0.926);
  line(trim, [0.87, -0.586], [0.87, 1.257], 0.01, black, 0.022);
  line(classic ? metal : paint, [0.878, -0.591], [0.878, 1.265], 0.0055, classic ? chrome : white, 0.031);
  if (!wagon && !b.coachbuilt) {
    const loc = (a, c, t) => x(0.961 + c, 1.358 + a - c * 0.73, t);
    inset(trim, loc, 0.176, 0.084, 0.012, black, 0.005);
    frame(
      classic ? metal : trim,
      loc,
      0.19,
      0.092,
      0.016,
      0.006,
      0.002,
      classic ? chrome : 0x25282b,
      2,
      0.007
    );
    for (let j = 0; j < 4; j++) {
      const y = -0.024 + 0.016 * j;
      trim.pipe(loc(-0.08, y, 0.014), loc(0.08, y, 0.014), 0.0054, 0x464a50, 4);
    }
  } else if (wagon) {
    line(trim, [0.858, 1.267], [0.851, foot - 0.037], 0.008, rubber, 0.012);
    line(trim, [0.876, 1.247], [1.295, 1.099], 0.0039, black, 0.024);
  }
  line(trim, [0.875, 0.346], [1.305, 0.346], 0.0037, black, 0.011);
  if (!low && cfg.vinyl !== 2) {
    const number = [
      [1.089, 0.416],
      [1.089, 0.721],
      [1.237, 0.721],
      [1.237, 0.416],
    ].map(([y, z]) => x(y, z, -0.002));
    decals.face(
      s < 0 ? number : [number[1], number[0], number[3], number[2]],
      white,
      portion(16, 903, 236, 117)
    );
  }
  if (b.coachbuilt) return;
  const { x: cx, y, z, angle } = mirrorMount(classic, s);
  trim.pipe(x(0.906, z + 0.009), [cx, 0.945, z], 0.015, rubber, 6);
  const rotation = [0.034, angle, 0];
  (classic ? metal : trim).box(
    cx,
    y,
    z,
    0.144,
    0.087,
    classic ? 0.051 : 0.067,
    classic ? chrome : black,
    rotation,
    0.015
  );
  trim.box(cx - s * 0.005, y, z + 0.03, 0.134, 0.079, 0.012, black, rotation);
  metal.box(cx - s * 0.008, y + 0.001, z + 0.037, 0.12, 0.068, 0.005, 0xb1bfca, rotation);
}

export function cabin(b) {
  const { driver, trim, wagon, low, cfg } = b;
  roofPanel(piece(b, 0, 'Roof'));
  windshields(piece(b, 0, 'Windshields'));
  for (const side of [-1, 1]) {
    if (b.coachbuilt && !low) glazedSide(b, side);
    else sides(b, side);
    if (b.workshop) continue;
    const cage = cfg.vinyl === 2 ? 0x393e46 : 0xa7acb3;
    trim.pipe([side * 0.559, 0.45, 0.305], [side * 0.554, 1.285, 0.307], 0.023, cage);
    trim.pipe([side * 0.554, 1.285, 0.307], [-side * 0.482, 0.707, wagon ? 1.79 : 1.117], 0.026, cage);
    trim.pipe([side * 0.554, 1.307, 0.307], [side * 0.605, 1.324, -0.237], 0.019, 0x171d25);
    driver.box(side * 0.345, 0.853, 0.187, 0.44, 0.477, 0.149, black, [0.204, 0, 0], low ? 0 : 0.049);
    driver.box(side * 0.345, 1.128, 0.231, 0.239, 0.216, 0.139, black, [0.018, 0, 0], low ? 0 : 0.045);
    for (const off of [-0.087, 0.087])
      driver.box(side * 0.345 + off, 0.915, 0.117, 0.042, 0.284, 0.018, 0xda3020, [0.204, 0, off * 0.76]);
  }
  if (b.workshop) return;
  driver.box(0, 0.832, -0.437, 1.421, 0.081, 0.4, black);
  trim.box(0, 0.831, 1.259, 1.457, 0.076, 0.698, black);
  driver.box(0, 1.238, -0.192, 0.22, 0.064, 0.026, rubber);
  driver.pipe([0, 1.24, -0.192], [0, 1.343, -0.162], 0.014, black);
  racer(driver, low);
}
