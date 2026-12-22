import * as T from 'three';
import { mirrorMount } from './dimensions.js';
import { Batch, flat, canvasMap } from './geometry.js';
import { clamp, damp, TAU } from './math.js';
import { cluster } from './instruments.js';
import { steering } from './steering.js';
import { interiorFinish } from './trim.js';
import { mirrorSurface } from './cabin-glass.js';

const leather = 0x272d36,
  edge = 0x3d4249,
  panel = 0x151b22,
  black = 0x070b10,
  steel = 0xb6bdc3;
const Z = [0, 0, 1];
function vent(b, x, y, z, w = 0.127, h = 0.061, round = false) {
  if (round) {
    const r = h * 0.62;
    b.pipe([x, y, z - 0.01], [x, y, z + 0.004], r, black, 28);
    b.ring([x, y, z + 0.005], Z, r, 0.005, 0x525657, 26, 5);
    for (let i = -3; i <= 3; i++) {
      const yy = i * r * 0.25;
      b.box(x, y + yy, z + 0.006, Math.sqrt(r * r - yy * yy) * 1.93, 0.003, 0.005, edge, [-0.12, 0, 0]);
    }
    b.box(x, y, z + 0.012, 0.004, r * 1.92, 0.006, edge);
    return;
  }
  b.box(x, y, z - 0.012, w, h, 0.036, edge, null, 0.007);
  b.box(x, y, z + 0.006, w - 0.009, h - 0.009, 0.008, black);
  for (let j = -2; j <= 2; j++)
    b.box(x, y + j * h * 0.154, z + 0.012, w - 0.012, 0.003, 0.009, 0x4f5358, [-0.25, 0, 0]);
  for (const u of [-0.31, -0.13, 0.13, 0.31])
    b.box(x + u * w, y, z + 0.012, 0.002, h - 0.014, 0.006, leather);
  b.box(x - 0.013, y, z + 0.018, 0.02, 0.006, 0.012, 0xb2b1af, null, 0.002);
}
function dash(b, grain, cfg) {
  const classic = cfg.model === 1;
  // The vinyl crash pad, recessed binnacle and a separate glovebox.
  b.box(0, 0.748, -0.457, 1.458, 0.127, 0.389, panel, null, 0.026);
  // Carpet, rubber mats, heater and three ribbed pedals below the column.
  for (const s of [-1, 1]) {
    b.box(s * 0.392, 0.386, -0.08, 0.535, 0.021, 0.986, 0x141923);
    b.box(s * 0.398, 0.4, -0.274, 0.481, 0.013, 0.523, 0x0f161f);
    for (let j = 0; j < 21; j++)
      b.box(s * 0.398 + (j - 10) * 0.021, 0.408, -0.273, 0.006, 0.006, 0.467, 0x242831);
  }
  b.box(0, 0.512, -0.56, 1.39, 0.307, 0.118, panel);
  for (const [x, w, h] of [
    [-0.493, 0.065, 0.063],
    [-0.35, 0.069, 0.068],
    [-0.209, 0.047, 0.106],
  ]) {
    b.pipe([x, 0.69, -0.47], [x, 0.482, -0.433], 0.009, steel, 8);
    b.box(x, 0.472, -0.431, w, h, 0.021, 0x34383e, [-0.42, 0, 0], 0.008);
    for (let j = -2; j <= 2; j++)
      b.box(x, 0.48 + j * 0.01, -0.415 - j * 0.005, w - 0.01, 0.004, 0.004, black, [-0.42, 0, 0]);
  }
  b.box(0, 0.866, -0.491, 1.468, 0.081, 0.312, leather, null, 0.02);
  for (const [x, width] of [
    [0.336, 0.792],
    [-0.666, 0.124],
  ]) {
    b.box(x, 0.863, -0.345, width, 0.084, 0.195, leather, null, 0.016);
    b.box(x, 0.847, -0.262, width, 0.017, 0.051, edge, null, 0.006);
  }
  b.box(-0.328, 0.895, -0.443, 0.535, 0.202, 0.267, panel, null, 0.027);
  b.box(-0.328, 0.977, -0.384, 0.52, 0.04, 0.213, leather, [0.037, 0, 0], 0.016);
  b.box(-0.329, 0.756, -0.307, 0.554, 0.134, 0.187, 0x10141b, null, 0.024);
  b.box(-0.329, 0.729, -0.242, 0.193, 0.129, 0.122, leather, null, 0.021);
  b.pipe([-0.329, 0.791, -0.281], [-0.329, 0.865, -0.136], 0.045, panel, 22);
  for (const side of [-1, 1]) {
    b.pipe([-0.33, 0.832, -0.167], [-0.33 + side * 0.166, 0.841, -0.174], 0.008, 0x292d32);
    b.pipe(
      [-0.33 + side * 0.14, 0.841, -0.174],
      [-0.33 + side * 0.185, 0.844, -0.164],
      0.012,
      panel,
      12,
      0.014
    );
    b.pipe([-0.33 + side * 0.161, 0.843, -0.17], [-0.33 + side * 0.164, 0.843, -0.169], 0.0127, 0xc2c6c9, 12);
    for (let j = -6; j <= 6; j++) {
      const x = side * 0.357 + j * 0.031;
      b.box(x, 0.908, -0.561, 0.023, 0.003, 0.059, black, [-0.07, -0.08 * side, 0]);
      b.box(x, 0.909, -0.56, 0.022, 0.002, 0.003, edge);
    }
    b.box(side * 0.564, 0.73, -0.255, 0.017, 0.038, 0.024, black);
    b.pipe([side * 0.564, 0.737, -0.241], [side * 0.564, 0.737, -0.236], 0.004, steel, 6);
  }
  b.pipe([-0.589, 0.996, -0.304], [-0.069, 0.996, -0.304], 0.002, edge, 5);
  b.box(0.416, 0.777, -0.249, 0.382, 0.128, 0.053, black, null, 0.014);
  b.box(0.416, 0.777, -0.221, 0.368, 0.116, 0.015, leather, null, 0.006);
  b.box(0.416, 0.749, -0.212, 0.349, 0.007, 0.008, 0x4a5054);
  b.box(0.416, 0.804, -0.209, 0.055, 0.02, 0.01, panel);
  b.pipe([0.416, 0.804, -0.205], [0.416, 0.804, -0.198], 0.009, steel, 12);
  b.box(0.416, 0.804, -0.197, 0.002, 0.009, 0.002, black);
  b.box(0.42, 0.622, -0.231, 0.429, 0.022, 0.125, leather, [-0.21, 0, 0], 0.007);
  b.box(0.42, 0.634, -0.172, 0.427, 0.026, 0.014, edge);
  if (classic) {
    grain.box(0.406, 0.788, -0.207, 0.365, 0.111, 0.006, 0x784328);

    b.pipe([0.204, 0.717, -0.199], [0.607, 0.717, -0.199], 0.003, steel, 5);
    b.pipe([0.204, 0.847, -0.199], [0.607, 0.847, -0.199], 0.003, steel, 5);
  }
  vent(b, -0.65, 0.837, -0.249, 0.103, 0.068, classic);
  vent(b, 0.656, 0.837, -0.249, 0.103, 0.068, classic);
  for (const x of [-0.002, 0.119]) vent(b, x, 0.898, -0.251, 0.113, 0.064, classic);
  // Separate clock beside the central vents.
  b.pipe([0.24, 0.886, -0.261], [0.24, 0.886, -0.234], 0.034, black, 30);
  b.ring([0.24, 0.886, -0.233], Z, 0.033, 0.002, 0x8b9296, 32);
  for (let i = 0; i < 12; i++) {
    const t = (i * TAU) / 12;
    b.box(0.24 + 0.027 * Math.sin(t), 0.886 + 0.027 * Math.cos(t), -0.232, 0.002, 0.004, 0.001, steel, [
      0,
      0,
      -t,
    ]);
  }
}

function doorway(b, trim, side, classic) {
  const x = side * 0.719;
  const insert = classic ? 0x62341f : 0x3a414b;
  // Inner door card. The handle sits proud of its recess, over the crank.
  b.box(x, 0.63, -0.14, 0.065, 0.477, 0.963, leather, null, 0.02);
  b.box(x, 0.854, -0.121, 0.089, 0.049, 0.932, 0x151b21, null, 0.015);
  b.box(x, 0.889, -0.092, 0.069, 0.026, 0.821, 0x303841, null, 0.011);
  b.box(x, 0.881, -0.115, 0.048, 0.009, 0.869, black);
  b.box(x - side * 0.041, 0.704, -0.134, 0.015, 0.181, 0.883, panel, null, 0.006);
  trim.box(side * 0.667, 0.816, -0.14, 0.009, 0.036, 0.871, insert);
  for (const y of [0.785, 0.847])
    b.pipe([side * 0.66, y, -0.573], [side * 0.66, y, 0.297], 0.0031, 0x9ba2ac, 6);
  for (let j = 0; j < 21; j++) {
    b.box(side * 0.676, 0.692, -0.54 + j * 0.041, 0.005, 0.114, 0.003, edge);
    b.box(side * 0.679, 0.53, -0.54 + j * 0.041, 0.004, 0.075, 0.003, edge);
  }
  b.box(side * 0.656, 0.652, -0.032, 0.066, 0.049, 0.324, edge, null, 0.015);
  for (const z of [-0.15, 0.092]) {
    b.pipe([side * 0.666, 0.668, z], [side * 0.607, 0.73, z + 0.026], 0.018, 0x2e3339, 9);
    b.pipe([side * 0.607, 0.728, z + 0.026], [side * 0.604, 0.728, z + 0.026], 0.007, 0x959ba6, 6);
  }
  b.box(side * 0.61, 0.734, -0.006, 0.037, 0.032, 0.268, leather, null, 0.014);
  b.box(side * 0.662, 0.742, -0.285, 0.02, 0.069, 0.139, black, null, 0.009);
  b.pipe([side * 0.651, 0.728, -0.336], [side * 0.628, 0.754, -0.245], 0.008, steel, 9);
  b.pipe([side * 0.655, 0.722, -0.333], [side * 0.646, 0.727, -0.334], 0.016, 0x777d84, 10);
  b.pipe([side * 0.684, 0.663, -0.347], [side * 0.65, 0.663, -0.347], 0.028, 0x42474c, 16);
  b.pipe([side * 0.651, 0.663, -0.347], [side * 0.638, 0.597, -0.289], 0.009, classic ? steel : edge, 8);
  b.pipe([side * 0.638, 0.597, -0.289], [side * 0.603, 0.597, -0.289], 0.016, 0x30353c, 14);
  b.pipe([side * 0.712, 0.876, 0.164], [side * 0.712, 0.927, 0.164], 0.006, steel, 7);
  b.pipe([side * 0.712, 0.909, 0.164], [side * 0.712, 0.929, 0.164], 0.01, black, 9);
  // Rounded A-pillar linings and rear door trim.
  const p = (y, z, d = 0) => [side * (0.735 - (y - 0.89) * 0.213 + d), y, z];
  b.quad(p(0.856, -0.716), p(0.856, -0.541), p(1.33, -0.181), p(1.33, -0.319), panel);
  b.pipe(p(0.896, -0.545), p(1.307, -0.201), 0.015, black, 8);
  b.pipe(p(0.897, -0.556), p(0.897, 0.315), 0.014, black, 8);
  b.box(side * 0.711, 0.65, 0.776, 0.062, 0.515, 0.96, panel, null, 0.022);
  b.box(side * 0.682, 0.858, 0.753, 0.046, 0.089, 0.912, leather, null, 0.008);
  trim.box(side * 0.651, 0.818, 0.748, 0.014, 0.031, 0.899, insert);
  b.pipe([side * 0.648, 0.787, 0.307], [side * 0.648, 0.787, 1.192], 0.002, steel, 6);
  b.box(side * 0.638, 0.698, 0.716, 0.054, 0.06, 0.352, edge, null, 0.014);
  b.box(side * 0.663, 0.715, 0.477, 0.026, 0.065, 0.139, black, null, 0.012);
  b.pipe([side * 0.652, 0.704, 0.442], [side * 0.631, 0.725, 0.514], 0.007, steel, 8);
  b.box(side * 0.648, 1.281, 0.735, 0.06, 0.066, 0.936, leather, null, 0.012);
  b.pipe([side * 0.554, 0.432, 0.307], [side * 0.554, 1.276, 0.307], 0.032, panel, 14);
  b.pipe([side * 0.553, 1.009, 0.307], [side * 0.553, 1.024, 0.307], 0.033, black, 14);
  b.pipe([side * 0.554, 1.271, 0.313], [side * 0.212, 1.095, 0.534], 0.036, leather, 12);
  // Cabin-side weather seals hide the painted exterior frame.
  b.pipe([side * 0.703, 0.879, -0.688], [side * 0.605, 1.321, -0.279], 0.031, 0x171c24, 12, 0.023);
  b.pipe([side * 0.711, 0.884, -0.659], [side * 0.612, 1.329, -0.252], 0.013, edge, 9);
  b.pipe([side * 0.625, 1.296, -0.309], [side * 0.626, 1.298, 0.374], 0.042, leather, 10);
  b.box(side * 0.684, 1.076, 0.332, 0.056, 0.443, 0.124, panel, [0, 0, 0.21 * side], 0.015);
  b.box(side * 0.602, 1.265, 0.066, 0.042, 0.099, 0.301, 0x1a2025, null, 0.011);
  b.pipe([side * 0.584, 1.234, -0.016], [side * 0.584, 1.234, 0.138], 0.013, edge, 10);
  for (const z of [-0.016, 0.138])
    b.pipe([side * 0.584, 1.234, z], [side * 0.625, 1.271, z], 0.012, panel, 9);
}
function passenger(b) {
  const cloth = 0x242b35,
    cushion = 0x121821,
    strap = 0xc5361c;
  const x = 0.345;
  b.box(x, 0.838, 0.214, 0.435, 0.511, 0.132, cushion, [0.2, 0, 0], 0.045);
  b.box(x, 0.86, 0.153, 0.315, 0.419, 0.1, cloth, [0.2, 0, 0], 0.032);
  b.box(x, 1.143, 0.257, 0.239, 0.196, 0.144, cushion, [0.2, 0, 0], 0.043);
  b.box(x, 1.143, 0.192, 0.17, 0.143, 0.026, cloth, [0.2, 0, 0], 0.011);
  for (let j = 0; j < 9; j++)
    b.box(x, 0.692 + j * 0.032, 0.065 + j * 0.0065, 0.239, 0.006, 0.009, leather, [0.2, 0, 0], 0.002);
  for (const side of [-1, 1]) {
    const u = x + side * 0.173;
    b.box(u, 0.844, 0.106, 0.09, 0.384, 0.158, cushion, [0.2, 0.18 * side, 0], 0.037);
    b.box(u, 0.648, 0.042, 0.098, 0.107, 0.367, cushion, [0, 0, 0], 0.036);
    b.pipe([u, 0.694, -0.119], [u, 0.697, 0.171], 0.003, edge, 6);
    b.pipe([u, 0.696, -0.002], [u, 1.013, 0.066], 0.003, edge, 6);
    b.box(x + side * 0.091, 1.02, 0.125, 0.095, 0.042, 0.022, black, [0.21, 0, 0], 0.011);
    const at = (dx, y, z) => [x + side * dx, y, z];
    b.quad(
      at(0.064, 1.026, 0.112),
      at(0.11, 1.026, 0.112),
      at(0.135, 0.71, 0.042),
      at(0.083, 0.71, 0.042),
      strap
    );
    b.quad(
      at(0.083, 0.71, 0.042),
      at(0.135, 0.71, 0.042),
      at(0.095, 0.641, -0.052),
      at(0.047, 0.641, -0.052),
      strap
    );
    b.box(x + side * 0.1, 0.878, 0.079, 0.05, 0.044, 0.009, black, [0.2, 0, side * 0.083], 0.003);
    b.box(x + side * 0.1, 0.878, 0.072, 0.044, 0.022, 0.006, edge, [0.2, 0, side * 0.083]);
    b.box(x + side * 0.1, 0.878, 0.068, 0.032, 0.009, 0.003, steel, [0.2, 0, side * 0.083]);
  }
  b.box(x, 0.644, -0.05, 0.106, 0.034, 0.055, black, null, 0.012);
  b.pipe([x, 0.635, -0.046], [x, 0.666, -0.053], 0.029, 0xd84224, 16);
}
function mirrors(cab, b, maps, classic) {
  const x = -0.077,
    y = 1.258,
    z = -0.171;
  b.box(x, y, z - 0.012, 0.213, 0.068, 0.023, black, null, 0.01);
  b.pipe([x, y + 0.024, z - 0.017], [x, 1.348, -0.142], 0.008, black, 9);
  b.box(x, 1.316, -0.144, 0.059, 0.038, 0.04, leather, null, 0.007);
  b.box(x - 0.028, y - 0.037, z - 0.005, 0.019, 0.008, 0.012, 0x212933);
  const edges = new Batch(mirrorSurface(maps));
  edges.quad(
    [x - 0.099, y - 0.027, z],
    [x + 0.099, y - 0.027, z],
    [x + 0.099, y + 0.027, z],
    [x - 0.099, y + 0.027, z],
    0xffffff,
    [
      [0.988, 0.03],
      [0.012, 0.03],
      [0.012, 0.97],
      [0.988, 0.97],
    ]
  );
  for (const side of [-1, 1]) {
    const m = mirrorMount(classic, side);
    const corner = (a, h) => [
      m.x - side * 0.008 + a * Math.cos(m.angle),
      m.y + 0.001 + h,
      m.z + 0.041 + h * 0.034 - a * Math.sin(m.angle),
    ];
    const left = side < 0 ? 0.988 : 0.49,
      right = side < 0 ? 0.51 : 0.012;
    edges.quad(
      corner(-0.059, -0.032),
      corner(0.059, -0.032),
      corner(0.059, 0.032),
      corner(-0.059, 0.032),
      0xffffff,
      [
        [left, 0.06],
        [right, 0.06],
        [right, 0.94],
        [left, 0.94],
      ]
    );
  }
  edges.finish(cab);
}
function cabinTag(cab, material, cfg) {
  const root = new T.Group();
  cab.add(root);
  // Hang it from the passenger end of the mirror, clear of a close leader.
  root.position.set(0.001, 1.224, -0.176);
  root.scale.setScalar(0.76);
  const lanyard = new Batch(material);
  lanyard.pipe([0, 0, 0], [0, -0.05, 0], 0.001, 0x302422, 5);
  lanyard.ring([0, -0.054, 0], Z, 0.005, 0.001, 0x95979b, 12, 4);
  lanyard.box(0, -0.084, 0, 0.036, 0.054, 0.005, black, null, 0.004);
  lanyard.finish(root);
  const face = new Batch(
    flat({
      map: canvasMap(128, 192, (g) => {
        g.fillStyle = '#182738';
        g.fillRect(0, 0, 128, 192);
        g.strokeStyle = '#ae5623';
        g.lineWidth = 7;
        g.strokeRect(0, 0, 128, 192);
        g.fillStyle = '#ff6d2b';
        for (let i = 0; i < 3; i++) g.fillRect(21 + 30 * i, 14, 25, 16);
        g.fillStyle = '#fff7d4';
        g.textAlign = 'center';
        g.font = 'italic bold 70px Arial';
        g.fillText(String(cfg.number).padStart(2, '0'), 64, 109, 108);
        g.font = 'bold 19px Arial';
        g.fillText('УРАЛ', 64, 145);
      }),
      color: 0x8e8d8b,
    })
  );
  face.quad([-0.017, -0.109, 0.003], [0.017, -0.109, 0.003], [0.017, -0.059, 0.003], [-0.017, -0.059, 0.003]);
  face.finish(root);
  let tilt = 0,
    v = 0,
    fore = 0,
    w = 0;
  return (s, dt, reset, moving) => {
    if (reset) {
      tilt = v = fore = w = 0;
    }
    const n = Math.max(1, Math.ceil(dt * 120)),
      step = dt / n;
    for (let i = 0; i < n; i++) {
      v += step * (58 * (clamp(-s.roll * 9, -0.59, 0.59) - tilt) - 4.3 * v);
      w += step * (58 * (clamp(-s.pitch * 11, -0.5, 0.5) - fore) - 4.5 * w);
      tilt += step * v;
      fore += step * w;
    }
    root.rotation.set(moving ? fore : 0, tilt * 0.4, moving ? tilt : 0);
  };
}
export function makeCockpit(body, maps, cfg) {
  const cab = new T.Group();
  body.add(cab);
  const finish = interiorFinish(maps);
  const material = finish.material();
  const vinyl = new Batch(material),
    insert = new Batch(finish.material(cfg.model === 1 ? 1 : 0));
  dash(vinyl, insert, cfg);
  passenger(vinyl);
  for (const side of [-1, 1]) doorway(vinyl, insert, side, cfg.model === 1);
  mirrors(cab, vinyl, maps, cfg.model === 1);
  vinyl.box(0, 1.337, 0.277, 1.306, 0.065, 1.105, 0x20242c);
  vinyl.box(0, 1.314, -0.273, 1.256, 0.057, 0.058, leather, [-0.1, 0, 0], 0.014);
  vinyl.pipe([-0.617, 1.283, -0.289], [0.617, 1.283, -0.289], 0.009, black, 8);
  for (const side of [-1, 1]) {
    vinyl.box(side * 0.352, 1.309, -0.083, 0.419, 0.026, 0.155, leather, [0.16, 0, 0], 0.011);
    vinyl.box(side * 0.352, 1.293, -0.117, 0.217, 0.006, 0.072, black);
    vinyl.box(side * 0.333, 0.55, 0.185, 0.415, 0.144, 0.48, black, null, 0.039);
    vinyl.box(side * 0.35, 0.593, 0.112, 0.293, 0.084, 0.413, panel, null, 0.031);
  }
  vinyl.box(0, 0.536, 0.118, 0.256, 0.155, 0.668, 0x151920, null, 0.02);
  vinyl.box(0, 0.621, 0.016, 0.189, 0.038, 0.179, 0x252d32, null, 0.012);
  const lever = new Batch(material);
  lever.pipe([0, 0, 0], [0, 0.132, 0.032], 0.009, steel, 10);
  for (let i = 0; i < 5; i++) {
    const y = i * 0.012;
    lever.pipe(
      [0, y, y * 0.21],
      [0, y + 0.016, (y + 0.016) * 0.21],
      0.067 - 0.009 * i,
      leather,
      15,
      0.053 - 0.01 * i
    );
  }
  lever.pipe([0, 0.118, 0.028], [0, 0.148, 0.039], 0.026, black, 16, 0.032);
  lever.pipe([0, 0.148, 0.039], [0, 0.164, 0.042], 0.032, 0x42494e, 16, 0.023);
  lever.pipe([0, 0.164, 0.042], [0, 0.165, 0.043], 0.018, 0x13171c, 16);
  const gear = lever.finish(cab);
  gear.position.set(-0.005, 0.644, -0.016);
  const gateMap = canvasMap(128, 128, (g) => {
    g.fillStyle = '#20242b';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = g.strokeStyle = '#fff5d3';
    g.lineWidth = 5;
    g.textAlign = 'center';
    g.font = 'bold 28px Arial';
    for (let i = 0; i < 3; i++) {
      const x = 30 + 34 * i;
      g.fillText(1 + 2 * i, x, 40);
      g.fillText(i === 2 ? 'R' : 2 + 2 * i, x, 109);
      g.fillRect(x - 2, 46, 5, 38);
    }
    g.fillRect(30, 62, 68, 5);
  });
  const cap = new T.Mesh(
    new T.CircleGeometry(0.0161, 32),
    new T.MeshBasicMaterial({ map: gateMap, color: 0x93918a })
  );
  cap.rotation.x = -Math.PI / 2;
  cap.position.set(0, 0.1657, 0.043);
  gear.add(cap);
  const hand = new Batch(material);
  hand.pipe([0, 0, 0], [0, 0.13, -0.081], 0.011, steel, 10);
  hand.pipe([0, 0.088, -0.055], [0, 0.205, -0.128], 0.017, leather, 14);
  hand.pipe([0, 0.189, -0.119], [0, 0.201, -0.127], 0.018, 0xc03922, 14);
  hand.pipe([0, 0.205, -0.128], [0, 0.214, -0.134], 0.009, steel, 14);
  const handbrake = hand.finish(cab);
  handbrake.position.set(-0.11, 0.562, 0.132);
  vinyl.finish(cab);
  insert.finish(cab);
  const gauges = cluster(cab, finish.material, cfg, maps),
    wheel = steering(cab, material, cfg, gear, handbrake),
    tag = cabinTag(cab, material, cfg);
  cab.traverse((o) => {
    // Put opaque interior surfaces in front of the exterior during depth
    // testing. Dial decals and thin warning lights do not cast solid shadows.
    if (o.isGroup) o.renderOrder = -2;
    if (o.isMesh && !o.material.isMeshBasicMaterial && !o.material.transparent) o.layers.enable(3);
  });
  let prev = false,
    side = 0,
    along = 0;
  return {
    group: cab,
    update(state, enabled, world, dt) {
      cab.visible = enabled;
      const first = !prev || world?.first;
      prev = enabled;
      if (!enabled) return;
      finish.update(state, world);
      gauges(state, world, dt, first);
      tag(state, dt, first, world.opts.motion !== false);
      const g = state.gear;
      const slot = g < 0 ? -0.22 : g < 3 ? 0.15 : g < 5 ? 0 : -0.15,
        direction = g % 2 === 0 || g < 0 ? 0.22 : -0.22;
      side = first ? slot : damp(side, slot, 15, dt);
      along = first ? direction : damp(along, direction, 14, dt);
      gear.rotation.set(along, 0, side);
      handbrake.rotation.x = state.hand * 0.53;
      wheel(state, world, dt, first);
    },
  };
}
