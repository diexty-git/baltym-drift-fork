import { Color } from 'three';
import { stampedSide, piece } from './coach-doors.js';
import { mix, clamp, smooth } from './math.js';
import { AXLES, SCREEN } from './dimensions.js';
import { sideUV } from './livery.js';
import { bead, frame, inset, skin, black, white, rubber, chrome, satin, amber, red } from './panels.js';

// Sections along each flank. The shoulder, belt crease and return under
// the sill have independent radii. On the estate the rear pressing rolls
// up into the slanted tailgate instead of meeting a boot lid.
export function pressing({ classic, wagon, size: d }) {
  const overhang = (z) => clamp((-0.672 - z) / (-0.672 - d.front));
  const trunk = (z) => clamp((z - 1.52) / (d.rear - 1.52));
  const height = (z) =>
    0.875 -
    (classic ? 0.073 : 0.086) * overhang(z) ** 2 -
    0.024 * overhang(z) ** 9 -
    (wagon ? 0.028 : 0.058) * trunk(z) ** 1.48 -
    0.019 * trunk(z) ** 11;
  const crease = (z) => (classic ? 0.721 : 0.733) - 0.044 * overhang(z) ** 2 - 0.014 * trunk(z) ** 2;
  function sideAt(sign, y, z, extra = 0) {
    const a = overhang(z),
      b = trunk(z),
      k = crease(z);
    const t = clamp((y - k) / (height(z) - k)),
      low = clamp((k - y) / 0.51);
    const edge = 0.012 * a ** 2 + 0.026 * a ** 21 + 0.017 * b ** 2 + 0.024 * b ** 18;
    const inward = (classic ? 0.042 : 0.039) * t ** 2.8 + 0.009 * t;
    // Shallow recessed channel above the black stone guard.
    const rocker = 0.0085 * smooth(0.376, 0.336, y) * smooth(0.301, 0.336, y);
    const swage = (classic ? 0.003 : 0.0075) * smooth(0.105, 0.026, k - y) * smooth(0, 0.022, k - y);
    const x =
      d.half -
      edge -
      0.009 * low -
      0.03 * low ** 3 -
      inward -
      rocker -
      swage -
      0.006 * smooth(k, k - 0.016, y) -
      0.004 * smooth(k, k + 0.017, y);
    const frontSlope = (0.117 * clamp((0.694 - y) / 0.51) + 0.009 * t ** 6) * a ** 10;
    const backSlope =
      (wagon ? 0.154 * clamp((y - 0.372) / 0.485) : 0.062 * clamp((0.624 - y) / 0.38) + 0.018 * t ** 4) *
      b ** 9;
    return [sign * (x + extra), y, z + frontSlope - backSlope];
  }
  return { height, crease, sideAt };
}

// Sample the lip of the arch as stamped steel. The rear door follows the
// flatter top of the back wheel opening. Drift clearance is kept inboard.
function arch(b, form, sign, rear) {
  const { paint, trim, metal, classic, low, cfg } = piece(
    b,
    0,
    (rear ? 'Rear' : 'Front') + ' arch · ' + (sign > 0 ? 'R' : 'L')
  );
  const { sideAt } = form,
    zc = AXLES[+rear],
    top = rear ? 0.658 : 0.694;
  const half = [
    [0.406, 0.224],
    [0.385, 0.258],
    [0.369, 0.319],
    [0.346, 0.402],
    [0.318, top - 0.153],
    [0.285, top - 0.099],
    [0.244, top - 0.059],
    [0.199, top - 0.033],
    [0.139, top - 0.014],
    [0.078, top - 0.004],
  ];
  if (classic) for (let i = 4; i < half.length; i++) half[i][1] += 0.012 * (1 - (i - 4) / 6);
  const shape = [...half.map(([z, y]) => [-z, y]), [0, top], ...half.slice().reverse()];
  function edge(t, offset) {
    return shape.map(([z, y]) =>
      sideAt(
        sign,
        y - t * clamp((y - 0.28) / 0.337) * 0.031,
        zc + z * (1 - 0.085 * t),
        offset + smooth(0.26, 0.52, y) * 0.005 * t
      )
    );
  }
  const a = edge(0, 0),
    c = edge(1, 0.019);
  skin(paint, low ? [a, c] : [a, edge(0.37, 0.012), edge(0.78, 0.018), c]);
  const lip = edge(1.13, 0.018);
  skin(classic ? metal : paint, [c, lip], { tint: () => (classic ? 0.64 : 0.77) });
  const inside = edge(1.16, 0.004);
  // The arch liner on the service body sits directly below the stamped
  // tub. A high, flat return here cuts through the reservoir brackets.
  const deep = b.workshop && !rear;
  const lining = inside.map(([, y, z]) => [
    sign * 0.526,
    y + smooth(0.32, 0.45, y) * (deep ? 0.005 : 0.09),
    z,
  ]);
  const well = [lip, inside, lining];
  if (deep)
    well.push(lining.map(([x, y, z]) => [x - sign * 0.003, y - 0.013 - 0.153 * smooth(0.26, 0.58, y), z]));
  skin(trim, well, { tint: (_p, _i, j) => [0.009, 0.004, 0.002, 0.003][j] });
  if (!low && classic) {
    if (b.coachbuilt)
      skin(metal, [edge(0.84, 0.021), edge(0.982, 0.024), edge(1.08, 0.021)], {
        tint: (_p, _i, j) => [0.39, 0.94, 0.49][j],
      });
    else bead(metal, c, 0.004, chrome, 4);
  }
  const flap = cfg.vinyl === 0 ? 0x9f251c : 0x141921;
  const at = zc + 0.38;
  if (low) trim.box(sign * 0.706, 0.18, at, 0.205, 0.207, 0.013, flap, [0.11, 0, 0]);
  else {
    // Short return at the steel clamp, radiused lower corners and a
    // rearward set in the rubber, with a subtle rolled edge at the foot.
    const rows = [
      [0.279, 0.088],
      [0.245, 0.101],
      [0.188, 0.103],
      [0.111, 0.103],
      [0.09, 0.101],
      [0.081, 0.095],
      [0.078, 0.084],
    ];
    const dot = (u, y, depth = 0) => [
      sign * (0.706 + u),
      y,
      at + 0.11 * (y - 0.18) + 0.034 * smooth(0.207, 0.078, y) + depth - 0.006 * (u / 0.102) ** 2,
    ];
    const face = (depth) => rows.map(([y, w]) => [-w, -0.049, 0, 0.049, w].map((u) => dot(u, y, depth)));
    const front = face(-0.005),
      back = face(0.005);
    const tint = new Color(flap);
    const first = trim.col.length;
    for (const grid of [front, back])
      skin(trim, grid, {
        tint: (_p, i, j) => [0.37, 0.54, 0.94, 1, 0.91, 0.81, 0.61][j] * (i === 0 || i === 4 ? 0.8 : 1),
      });
    const edge = (face) => [
      ...face[0],
      ...face.slice(1).map((row) => row[4]),
      ...face[face.length - 1].slice(0, 4).reverse(),
      ...face
        .slice(0, -1)
        .reverse()
        .map((row) => row[0]),
    ];
    skin(trim, [edge(front), edge(back)], { tint: () => 0.44 });
    for (let p = first; p < trim.col.length; p += 3) {
      trim.col[p] *= tint.r;
      trim.col[p + 1] *= tint.g;
      trim.col[p + 2] *= tint.b;
    }
    for (const u of [-0.052, 0, 0.052])
      skin(
        trim,
        [
          [0.203, 0.003],
          [0.142, 0.004],
          [0.098, 0.002],
        ].map(([y, w]) => [dot(u - w, y, 0.004), dot(u, y, 0.009), dot(u + w, y, 0.004)]),
        { tint: () => (cfg.vinyl === 0 ? 0.032 : 0.008) }
      );
    trim.box(sign * 0.706, 0.245, at + 0.008, 0.201, 0.026, 0.012, rubber);
    for (const u of [0.639, 0.771])
      metal.pipe([sign * u, 0.242, at + 0.01], [sign * u, 0.242, at + 0.018], 0.006, satin, 6);
  }
  return shape.map(([z, y]) => [zc + z, y]);
}

function flanks(b, form, sign) {
  const { paint, trim, decals, metal, classic, cfg, size: d, low } = b;
  const { height, crease, sideAt } = form;
  const points = [
    [d.front, 0.267],
    [d.front + 0.025, 0.247],
    [d.front + 0.084, 0.232],
    ...arch(b, form, sign, false),
    ...[-0.677, -0.57, -0.3, 0.05, 0.333, 0.58, 0.76, 0.844].map((z) => [z, 0.224]),
    ...arch(b, form, sign, true),
    [1.79, 0.236],
    [1.939, 0.231],
    [d.rear - 0.187, 0.237],
    [d.rear - 0.078, 0.246],
    [d.rear - 0.027, 0.261],
    [d.rear, 0.285],
  ];
  if (b.coachbuilt && !low) return stampedSide(b, form, sign, points);
  const rows = (
    low
      ? [0, 0.123, 0.203, 0.349, 0.69, 1]
      : [0, 0.053, 0.139, 0.157, 0.199, 0.225, 0.266, 0.42, 0.67, 0.88, 0.965, 1]
  ).map((t) => points.map(([z, y]) => sideAt(sign, mix(y, crease(z), t), z)));
  const shoulder = (low ? [0, 0.29, 0.81, 1] : [0, 0.087, 0.29, 0.548, 0.787, 0.93, 1]).map((t) =>
    points.map(([z]) => sideAt(sign, mix(crease(z), height(z), t), z))
  );
  function skinWithVinyl(panel) {
    const tint = ([, y]) => mix(0.42, 1, smooth(0.21, 0.487, y));
    const vinyl = cfg.vinyl !== 2;
    const uv = ([, y, z]) => sideUV(sign, z, y);
    if (b.printOnSteel && vinyl) {
      // Mark only the two door skins in UV space. The coat shader samples
      // the original player atlas beneath the clear coat on these faces.
      skin(paint, panel, {
        tint,
        uv: (p) => {
          const [u, v] = uv(p);
          return [2 + u, v];
        },
      });
    } else {
      skin(paint, panel, { tint });
      if (vinyl) skin(decals, panel, { uv });
    }
  }
  skinWithVinyl(rows);
  skinWithVinyl(shoulder);
  // The lower door is pressed inwards at the sill. Inside surfaces keep the
  // running gear dark when the camera is very close to the road.
  const ends = [rows[0].slice(0, 4), rows[0].slice(23, 33), rows[0].slice(-7)];
  for (const edge of ends)
    skin(trim, [edge, edge.map(([, y, z]) => [sign * 0.526, y + 0.008, z])], { tint: () => 0.012 });
  trim.box(0.759 * sign, 0.218, 0.083, 0.053, 0.028, 1.616, black);
  metal.box(0.782 * sign, 0.244, 0.084, 0.013, classic ? 0.021 : 0.009, 1.616, classic ? chrome : satin);
  if (classic) {
    const lengths = [
      [d.front + 0.101, -1.435, -1.28, -1.075, -0.825, -0.571],
      [-0.557, 0.31, 0.338],
      [0.354, 1.213],
    ];
    if (sign > 0) lengths.push([1.231, 1.54, 1.77, 1.806], [1.826, 1.959], [1.982, 2.015, d.rear - 0.084]);
    else lengths.push([1.231, 1.54, 1.77, 2.015, d.rear - 0.084]);
    for (const zs of lengths) {
      const strip = zs.map((z) => sideAt(sign, crease(z), z, 0.005));
      bead(trim, strip, 0.012, black, 5);
      bead(
        metal,
        strip.map(([x, y, z]) => [x + sign * 0.011, y + 0.002, z]),
        0.0085,
        chrome,
        6
      );
    }
  }
  const seam = (a, r = 0.0037) =>
    bead(
      trim,
      a.map(([z, y]) => sideAt(sign, y, z, 0.002)),
      r,
      0x1e1b20,
      4
    );
  const down = (z, at) => [
    [z, 0.881],
    [z, 0.834],
    [z, 0.773],
    [z, crease(z)],
    [z, 0.719],
    [z, 0.686],
    [z, 0.617],
    [at, 0.484],
    [at, 0.405],
    [at, 0.362],
    [at, 0.344],
    [at, 0.335],
    [at, 0.323],
    [at, 0.305],
    [at, 0.276],
    [at, 0.259],
  ];
  seam([...down(-0.567, -0.589), [-0.575, 0.251], [-0.546, 0.249], [0.814, 0.249]]);
  seam(down(0.346, 0.346));
  seam([
    [1.245, 0.879],
    [1.245, 0.843],
    [1.24, 0.784],
    [1.231, 0.737],
    [1.228, 0.719],
    [1.223, 0.693],
    [1.202, 0.67],
    [1.146, 0.655],
    [1.08, 0.633],
    [1.031, 0.604],
    [0.978, 0.553],
    [0.927, 0.467],
    [0.891, 0.368],
    [0.886, 0.346],
    [0.88, 0.324],
    [0.868, 0.296],
    [0.849, 0.264],
    [0.814, 0.249],
  ]);
  // Flush handles, recessed finger cups and a lock only on the front door.
  if (!b.coachbuilt)
    for (const z of [0.222, 1.101]) {
      const loc = (u, v, t) => sideAt(sign, 0.802 + v, z + u, t);
      inset(trim, loc, 0.165, 0.058, 0.009, black, 0.006);
      frame(
        classic ? metal : trim,
        loc,
        0.172,
        0.063,
        0.011,
        0.006,
        0.006,
        classic ? chrome : 0x313638,
        2,
        0.003
      );
      frame(metal, loc, 0.156, 0.051, 0.006, 0.004, -0.001, classic ? chrome : satin, 2, 0.01);
      metal.box(
        sign * (classic ? 0.811 : 0.816),
        0.816,
        z,
        0.019,
        0.018,
        0.139,
        classic ? chrome : satin,
        null,
        low ? 0 : 0.004
      );
      if (!low) {
        trim.box(sign * (classic ? 0.818 : 0.823), 0.81, z, 0.008, 0.006, 0.133, rubber);
        metal.box(sign * 0.81, 0.79, z, 0.005, 0.004, 0.091, satin);
      }
    }
  const cap = (z, y, r) => {
    const p = sideAt(sign, y, z, 0.006);
    metal.pipe([p[0] - sign * 0.01, y, z], [p[0] + sign * 0.003, y, z], r, chrome, low ? 8 : 14);
    if (!low) trim.box(p[0] + sign * 0.004, y, z, 0.002, r * 1.18, 0.0033, black);
  };
  if (!b.coachbuilt) cap(0.268, classic ? 0.762 : 0.703, 0.011);
  const signal = (x, y, t) => sideAt(sign, 0.642 + y, -1.515 + x, t);
  inset(trim, signal, classic ? 0.121 : 0.113, 0.046, 0.008, black, 0.004, 2);
  inset(metal, signal, 0.106, 0.036, 0.007, classic ? chrome : satin, 0.007, 2);
  inset(b.emissive, signal, 0.092, 0.028, 0.006, amber, 0.011, 2);
  if (sign > 0) {
    const z = b.wagon ? 1.829 : 1.894,
      y = b.wagon ? 0.718 : 0.724;
    const lid = (u, v, t) => sideAt(sign, y + v, z + u, t);
    for (const s of [-1, 1]) {
      const rim = [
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
        [0.061, -0.056],
      ];
      bead(
        trim,
        rim.map(([u, v]) => lid(s * u, s * v, 0.002)),
        0.0026,
        black,
        4
      );
    }
    trim.box(...lid(-0.065, -0.025, 0.009), 0.004, 0.017, 0.004, rubber);
  }
  if (!b.coachbuilt && !low && !b.wagon) {
    const z = 2.046;
    const lens = (u, v, t) => sideAt(sign, 0.653 + v, z + u, t);
    inset(metal, lens, 0.095, 0.034, 0.007, chrome, 0.004, 2);
    inset(trim, lens, 0.086, 0.024, 0.004, red, 0.007, 2);
  }
  return {
    ridge: shoulder[shoulder.length - 1],
    front: [...rows, ...shoulder.slice(1)].map((row) => row[0]),
    rear: [...rows, ...shoulder.slice(1)].map((row) => row[row.length - 1]),
  };
}

// The bonnet and boot continue the top edge of both wings. A shallow
// longitudinal press line catches moving reflections down either side.
function deck(b, form, front) {
  const { paint, metal, trim, classic, low, size: d } = b;
  const outer = front ? d.front : d.rear,
    inner = front ? SCREEN.z + 0.025 : d.rearFoot - 0.043;
  const dz = front ? 1 : -1;
  const zs = (
    low
      ? [0, 0.048, 0.164, 0.51, 0.85, 1]
      : [0, 0.018, 0.048, 0.098, 0.164, 0.29, 0.51, 0.68, 0.81, 0.896, 0.969, 1]
  ).map((t) => mix(outer, inner, t));
  const columns = low
    ? [-1, -0.94, -0.823, -0.61, 0, 0.61, 0.823, 0.94, 1]
    : [
        -1, -0.978, -0.952, -0.94, -0.928, -0.902, -0.827, -0.816, -0.796, -0.65, -0.4, -0.19, 0, 0.19, 0.4,
        0.65, 0.796, 0.816, 0.827, 0.902, 0.928, 0.94, 0.952, 0.978, 1,
      ];
  function vertex(u, z, offset = 0) {
    const y = form.height(z);
    const [x, , endZ] = form.sideAt(1, y, z);
    const p = Math.abs(u);
    const t = clamp((z - outer) / (inner - outer));
    const crown = (classic ? 0.023 : 0.017) * (1 - p ** 2);
    const ribs =
      (front ? (classic ? 0.011 : 0.008) : 0.006) *
      smooth(0.009, 0.13, t) *
      smooth(1, 0.85, t) *
      smooth(0.84, 0.794, p) *
      smooth(0.42, 0.799, p);
    const lip = (1 - t) ** 22;
    return [u * x, y + crown + ribs + offset + lip * 0.002, endZ - dz * 0.014 * (1 - u * u) * lip];
  }
  // The same boundary is sampled by the Blender press tool. The wing and
  // valance must not change when dropping back to the lightweight bonnet.
  if (b.coachbuilt && !low) return columns.map((x) => vertex(x, outer));
  skin(
    paint,
    zs.map((z) => columns.map((x) => vertex(x, z)))
  );
  for (const side of [-1, 1]) {
    const edge = zs.map((z) => vertex(0.94 * side, z, 0.001));
    bead(trim, edge, 0.0029, 0x261f22, 4);
    if (front) {
      // Vent slots follow the bonnet slope. In the cabin they sit behind
      // the wiper pivots, ahead of the demisting ducts.
      const count = classic ? 19 : 16;
      for (let j = 0; j < count; j++) {
        const x = side * (0.145 + j * 0.0128);
        const slot = (y, z) => vertex(x / 0.763, inner - z, y);
        trim.quad(
          slot(0.002, 0.082),
          slot(0.002, 0.151),
          slot(0.002, 0.151).map((p, i) => (i === 0 ? p + 0.0064 : p)),
          slot(0.002, 0.082).map((p, i) => (i === 0 ? p + 0.0064 : p)),
          black
        );
      }
      if (!low) {
        const [x, y, z] = vertex(0.353 * side, -0.767, 0.002);
        trim.box(x, y, z, 0.021, 0.008, 0.014, rubber);
        if (b.cfg.vinyl !== 2) {
          const [u, v, w] = vertex(0.873 * side, outer + 0.144);
          metal.pipe([u, v, w], [u, v + 0.009, w], 0.019, chrome, 12);
          trim.box(u, v + 0.012, w, 0.01, 0.006, 0.05, rubber, [0, side * 0.28, 0]);
        }
      }
    }
  }
  if (!front || classic) {
    const line = columns
      .filter((x) => Math.abs(x) <= 0.94)
      .map((x) => vertex(x, inner - dz * (front ? 0.055 : 0.087), 0.002));
    bead(trim, line, 0.0025, black, 4);
  }
  return columns.map((x) => vertex(x, outer));
}

// Round both ends into the wings. The centre of the tail panel steps
// inward for the number and lamp housings. The top row welds to the lid.
function valance(b, edge, front, top) {
  const { paint, classic, wagon } = b,
    right = front ? edge.front : edge.rear;
  const us = b.low
    ? [-1, -0.975, -0.92, -0.49, -0.419, 0, 0.419, 0.49, 0.92, 0.975, 1]
    : [
        -1, -0.992, -0.975, -0.946, -0.89, -0.61, -0.517, -0.49, -0.468, -0.438, -0.37, 0, 0.37, 0.438, 0.468,
        0.49, 0.517, 0.61, 0.89, 0.946, 0.975, 0.992, 1,
      ];
  const rows = right.map(([x, y, z], j) => {
    const lip = smooth(0.18, 0.41, y);
    return us.map((u) => {
      const corner = 0.025 * (1 - Math.abs(u) ** 13);
      const recess =
        (front ? 0 : classic ? 0.024 : wagon ? 0.018 : 0.022) *
        smooth(0.513, 0.389, Math.abs(u)) *
        smooth(0.435, 0.522, y) *
        smooth(0.799, 0.72, y);
      // Pull the support panel back behind the optical carrier. In a
      // grazing view no body colour should show through the cooling slots.
      const support = front
        ? 0.024 * smooth(0.45, 0.53, y) * smooth(0.766, 0.724, y) * smooth(0.997, 0.896, Math.abs(u))
        : 0;
      const offset = corner * (0.59 + 0.41 * lip) - recess - support;
      return [x * u, y, z + (front ? -offset : offset)];
    });
  });
  // Tuck the front apron under the bumper.
  for (let j = 0; j < rows.length; j++) {
    const t = j / (rows.length - 1);
    for (const p of rows[j]) {
      p[1] -= Math.max(0, 1 - t * 3) * 0.022 * (1 - Math.abs(p[0]) ** 4);
    }
  }
  if (top) {
    const n = top.length;
    rows[rows.length - 1] = us.map((u) => {
      const x = u * top[n - 1][0];
      let j = 0;
      while (j + 1 < n && top[j + 1][0] <= x) j++;
      const l = top[j],
        r = top[j + 1] || l;
      return l.map((v, k) => mix(v, r[k], (x - l[0]) / (r[0] - l[0] || 1)));
    });
  }
  if (front && b.coachbuilt && !b.low) {
    // Tuck the apron behind the rolling nose of the forward-hinged bonnet.
    const edge = rows[rows.length - 1];
    for (const p of edge) {
      const fit = smooth(0.72, 0.697, Math.abs(p[0]));
      p[1] -= 0.022 * fit;
      p[2] += 0.021 * fit;
    }
    skin(b.trim, [edge, edge.map(([x, y, z]) => [x, y + 0.006, z + 0.016])], { tint: () => 0.004 });
  }
  if (!front && b.cutRear) b.cutRear(b, rows);
  else skin(paint, rows, { tint: ([x, y]) => 0.69 + 0.31 * smooth(0.24, 0.53, y) });
  skin(paint, [rows[0], rows[0].map(([x, y, z]) => [x * 0.91, y + 0.003, z + (front ? 0.1 : -0.15)])], {
    tint: () => 0.34,
  });
}

function runningGear({ trim, metal, low, size: d, workshop }) {
  // An open footwell, dark inner arches and visible axle/muffler in low views.
  if (workshop) {
    trim.box(0, 0.243, 0.283, 0.903, 0.088, 1.912, black);
    for (const side of [-1, 1]) trim.box(side * 0.367, 0.285, -1.074, 0.086, 0.094, 0.971, 0x1d232b);
  } else trim.box(0, 0.237, 0.221, 1.127, 0.121, 3.55, black);
  if (!workshop) trim.box(0, 0.46, -1.118, 1.196, 0.539, 0.965, black);
  if (!workshop) trim.box(0, 0.485, 1.696, 1.187, 0.48, 0.857, black);
  trim.box(
    0,
    workshop ? 0.34 : 0.408,
    workshop ? 0.21 : 0.074,
    workshop ? 0.158 : 0.271,
    workshop ? 0.15 : 0.223,
    workshop ? 1.57 : 1.982,
    black
  );
  trim.box(
    0,
    workshop ? 0.271 : 0.308,
    0.298,
    workshop ? 1.332 : 1.474,
    workshop ? 0.115 : 0.141,
    2.028,
    black
  );
  if (!workshop) trim.box(0, 0.658, 1.209, 1.361, 0.296, 0.556, 0x14181b);
  if (!workshop) trim.box(0, 0.393, 1.894, 1.505, 0.297, 0.321, black);
  if (!workshop)
    for (const z of AXLES) {
      trim.pipe([-0.694, 0.297, z], [0.694, 0.297, z], 0.038, 0x303741, 9);
      trim.box(0, 0.265, z, 0.275, 0.201, 0.169, black, null, low ? 0 : 0.042);
      if (!low)
        for (const s of [-1, 1]) {
          trim.pipe([s * 0.365, 0.195, z + 0.036], [s * 0.683, 0.192, z], 0.024, rubber, 7);
          metal.pipe([s * 0.544, 0.226, z], [s * 0.57, 0.563, z], 0.024, satin, 7);
        }
    }
}

function silencer({ trim, metal, low, size: d }) {
  const { pipe: x, tail: z } = d;
  trim.pipe([x, 0.235, 1.681], [x, 0.231, z - 0.258], 0.081, 0x485058, 14);
  metal.pipe([x, 0.229, z - 0.319], [x, 0.211, z - 0.019], 0.034, 0x79828a, 16, 0.036, true);
  metal.ring([x, 0.211, z - 0.019], [0, 0, 1], 0.035, 0.0031, chrome, low ? 12 : 22, 4);
  trim.pipe([x, 0.218, z - 0.15], [x, 0.211, z - 0.026], 0.033, 0x0a0b0f, 16);
}

function spoilers(b, form) {
  const { cfg, wagon, paint, trim, size: d } = b;
  if (cfg.wing === 1) return;
  const z = wagon ? d.roof : d.rear - 0.089,
    base = wagon ? 1.348 : form.height(z) + 0.002;
  if (!cfg.wing) {
    const edge = [-0.711, -0.675, -0.555, -0.282, 0, 0.282, 0.555, 0.675, 0.711];
    const wing = (y, u) =>
      edge.map((x) => [
        x * (wagon ? 0.905 : 1),
        base + y - 0.023 * (x / 0.711) ** 4,
        z + u - 0.036 * (x / 0.711) ** 4,
      ]);
    const rows = [
      wing(0.008, -0.086),
      wing(0.018, -0.052),
      wing(0.067, 0.046),
      wing(0.069, 0.078),
      wing(-0.041, 0.069),
      wing(0.008, -0.086),
    ];
    skin(wagon ? trim : paint, rows, { tint: () => (wagon ? 0.021 : 1) });
    skin(trim, [wing(0.058, 0.034), wing(0.075, 0.052), wing(0.071, 0.083), wing(0.052, 0.082)], {
      tint: () => 0.016,
    });
    for (const i of [0, edge.length - 1])
      (wagon ? trim : paint).face(
        rows.slice(0, -1).map((r) => r[i]),
        wagon ? black : white
      );
    return;
  }
  for (const side of [-1, 1]) {
    trim.box(side * 0.49, base + 0.126, z - 0.021, 0.022, 0.274, 0.104, rubber, [0.29, 0, 0]);
    trim.box(side * 0.49, base + 0.007, z - 0.067, 0.08, 0.038, 0.171, black);
    trim.box(side * 0.809, base + 0.244, z + 0.028, 0.018, 0.116, 0.272, black, [-0.19, 0, 0]);
  }
  trim.box(0, base + 0.242, z + 0.03, 1.618, 0.04, 0.241, rubber, [0.18, 0, 0], 0.013);
  paint.box(0, base + 0.272, z + 0.143, 1.616, 0.018, 0.019, white);
}

export function shell(b) {
  const form = pressing(b);
  flanks(b, form, -1);
  const right = flanks(b, form, 1);
  valance(piece(b, 0, 'Front apron'), right, true, deck(b, form, true));
  valance(piece(b, 0, 'Rear apron'), right, false, b.wagon ? null : deck(b, form, false));
  runningGear(piece(b, 0, 'Running gear'));
  silencer(piece(b, 0, 'Silencer'));
  spoilers(piece(b, 6, 'Rear spoiler'), form);
}
