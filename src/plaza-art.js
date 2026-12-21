import { Batch, canvasMap, flat, matte } from './geometry.js';
import { BAYS, RINGS, SLALOM, GATE_Z, GATE_X, GATE_POSTS } from './plaza.js';
import { flexibleCones } from './slalom.js';
import { drift } from './snowbank.js';
import { random, TAU } from './math.js';
import { receiveLamps } from './lights.js';

const navy = 0x152239,
  grey = 0x445166,
  snow = 0xeff6ff,
  red = 0xf64412,
  cream = 0xffcf7a,
  teal = 0x26c9c2,
  ink = 0x1c2834;
const zone = ['БОЛЬШОЙ  ЛЁД', 'СТОЯНКА', 'ЗМЕЙКА', 'КАФЕ  •  ЧАЙ', 'ТЁПЛЫЙ БОКС', 'ОЗЕРО БАЛТЫМ'];
function atlas() {
  return canvasMap(1024, 1024, (g, w, h) => {
    for (const [i, text] of zone.entries()) {
      const y = i * 124;
      g.fillStyle = i === 1 ? '#1360ab' : i === 2 ? '#116768' : '#101e35';
      g.fillRect(0, y, w, 124);
      g.fillStyle = '#ff5819';
      g.fillRect(0, y, 9, 124);
      g.fillRect(w - 9, y, 9, 124);
      for (const s of [-1, 1]) {
        g.save();
        g.translate(w / 2 + s * 445, y);
        g.transform(1, 0, -0.32, 1, 0, 0);
        for (let k = 0; k < 3; k++) {
          g.fillStyle = k % 2 ? '#ff7545' : '#fa4211';
          g.fillRect(32 * k - 23, 9, 19, 106);
        }
        g.restore();
      }
      g.font = '88px "Russo One", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fafaff';
      g.fillText(text, 512, y + 68, 740);
    }
    g.clearRect(0, 744, w, 280);
    g.font = '94px "Russo One", sans-serif';
    g.fillStyle = '#e0f1fc';
    for (let i = 0; i < BAYS.length; i++)
      g.fillText(String(i + 1).padStart(2, '0'), ((i % 10) + 0.5) * 102, 817 + Math.floor(i / 10) * 134, 96);
  });
}
function tags(art) {
  const map = atlas();
  const labels = new Batch(flat({ map, alphaTest: 0.46 }));
  function text(idx, x, y, z, w, h, dir = 1, turn = 0) {
    const p = (u, v) => [x + Math.cos(turn) * u * dir * w, y + v * h, z + Math.sin(turn) * u * dir * w];
    const v = 1 - (idx * 124 + 2) / 1024,
      k = v - 120 / 1024;
    labels.quad(p(-0.5, -0.5), p(0.5, -0.5), p(0.5, 0.5), p(-0.5, 0.5), 0xffffff, [
      [0, k],
      [1, k],
      [1, v],
      [0, v],
    ]);
  }
  function number(i, p) {
    const x = ((i % 10) * 102) / 1024,
      y = 1 - (752 + Math.floor(i / 10) * 134) / 1024;
    const h = 0.116,
      w = 100 / 1024;
    labels.quad(p(-0.7, -3.06), p(0.7, -3.06), p(0.7, -4.4), p(-0.7, -4.4), 0xb6cede, [
      [x, y - h],
      [x + w, y - h],
      [x + w, y],
      [x, y],
    ]);
  }
  return { text, number, finish: () => labels.finish(art.root) };
}

// All 20 lenses use one mesh. Change the per-vertex colour only when
// the timed sequence advances. The covers and support plates stay static.
function startingLights(art) {
  const { plain, root } = art;
  const face = new Batch(flat({ toneMapped: false }));
  const lenses = [];
  for (const x of [0, -13, 13, -51.4, 51.4]) {
    const outside = Math.abs(x) > 25;
    const y = outside ? 4.52 : 5.28,
      z = GATE_Z + (outside ? 2 : 0) + 0.4;
    if (x === 0) for (const s of [-1, 1]) plain.box(s * 1.24, 5.79, z - 0.22, 0.125, 0.72, 0.12, grey);
    plain.box(x, y, z, 3.98, 1.02, 0.29, ink, null, 0.094);
    plain.box(x, y + 0.53, z, 4.04, 0.084, 0.58, snow);
    for (let k = 0; k < 4; k++) {
      const u = x + 0.94 * (k - 1.5);
      plain.pipe([u, y, z + 0.135], [u, y, z + 0.29], 0.414, 0x060d14, 18);
      plain.pipe([u, y, z + 0.29], [u, y, z + 0.33], 0.378, grey, 18);
      const start = face.p.length / 3;
      face.pipe([u, y, z + 0.325], [u, y, z + 0.348], 0.334, ink, 20);
      const inner = face.p.length / 3;
      face.pipe([u, y, z + 0.347], [u, y, z + 0.366], 0.25, grey, 16);
      lenses.push({ start, inner, end: face.p.length / 3, k });
    }
  }
  const colour = face.finish(root).geometry.attributes.color;
  let previous = -1;
  root.userData.signal = (phase) => {
    if (phase === previous) return;
    previous = phase;
    for (const { start, inner, end, k } of lenses) {
      for (let i = start; i < end; i++) {
        const hot = i >= inner;
        if (k >= phase) colour.setXYZ(i, 0.019, 0.025, hot ? 0.06 : 0.034);
        else if (phase === 5) colour.setXYZ(i, hot ? 0.31 : 0.003, 1, hot ? 0.6 : 0.28);
        else colour.setXYZ(i, 1, hot ? 0.13 : 0.012, hot ? 0.04 : 0.001);
      }
    }
    colour.needsUpdate = true;
  };
  root.userData.signal(0);
}
function decoratePit(art, signs) {
  const { plain, lit, shade, tires, flag, lamp } = art;
  // Tubular steel portal, broad centre gap and two open side entrances.
  for (const p of GATE_POSTS) {
    const x = p.x,
      z = p.z;
    shade(x, z, 3.8, 3);
    const high = Math.abs(x) === GATE_X;
    tires(x, z, high ? 2.15 : 1.85);
    flag(x, z, x < 0 ? 0.31 : 2.85, high ? 1.08 : 1.37, x < 0 ? 0 : 1);
    if (!high) {
      lamp(x, z, 8.8);
      continue;
    }
    for (const s of [-1, 1]) plain.pipe([x + 0.28 * s, 0.6, z], [x + 0.28 * s, 6.61, z], 0.085, navy, 7);
    for (let j = 0; j < 8; j++)
      plain.pipe(
        [x + (j % 2 ? 0.28 : -0.28), 1.32 + 0.63 * j, z],
        [x - (j % 2 ? 0.28 : -0.28), 1.95 + 0.63 * j, z],
        0.052,
        grey,
        6
      );
    for (let j = 0; j < 3; j++) lit.box(x, 2.04 + 0.38 * j, z, 0.73, 0.194, 0.742, j % 2 ? snow : red);
    for (const d of [-1, 1]) {
      plain.pipe([x, 5.25, z], [x - Math.sign(x) * 2.84, 6.45, z + d * 0.295], 0.081, grey);
      lit.box(x, 6.18, z + 0.38 * d, 0.833, 0.206, 0.257, cream);
    }
  }
  for (const s of [-1, 1]) {
    plain.pipe([-13.48, 6.54, GATE_Z + s * 0.28], [13.48, 6.54, GATE_Z + s * 0.28], 0.126, grey);
    plain.pipe([-13.48, 7.48, GATE_Z + s * 0.28], [13.48, 7.48, GATE_Z + s * 0.28], 0.093, grey);
    for (let i = 0; i < 26; i++) {
      plain.pipe(
        [-13 + i, 6.58 + 0.9 * (i % 2), GATE_Z + s * 0.28],
        [-12 + i, 7.48 - 0.9 * (i % 2), GATE_Z + s * 0.28],
        0.048,
        grey,
        5
      );
    }
    signs.text(s > 0 ? 0 : 1, 0, 6.95, GATE_Z + s * 0.425, 15.9, 2.07, s);
    for (const k of [-1, 1])
      for (let j = 0; j < 4; j++)
        lit.box(k * (8.58 + 0.55 * j), 6.49, GATE_Z + s * 0.318, 0.34, 0.18, 0.18, s > 0 ? teal : cream);
  }
  plain.box(0, 6.95, GATE_Z, 16.03, 2.142, 0.8, navy);
  plain.box(0, 8.04, GATE_Z, 16.06, 0.115, 0.858, snow);
  // Strings of incandescent bulbs sag between the masts, clear of the cars.
  const string = (x, z, X, Z, y) => {
    const pieces = Math.ceil(Math.hypot(X - x, Z - z) / 1.06);
    const pt = (t) => [x + (X - x) * t, y - 4 * t * (1 - t) * 1.02, z + (Z - z) * t];
    for (let j = 0; j < pieces; j++) {
      const a = pt(j / pieces),
        b = pt((j + 1) / pieces);
      plain.pipe(a, b, 0.021, ink, 4);
      plain.box(a[0], a[1] - 0.077, a[2], 0.056, 0.15, 0.056, ink);
      lit.pipe(
        [a[0], a[1] - 0.092, a[2]],
        [a[0], a[1] - 0.276, a[2]],
        0.078,
        j % 7 ? cream : 0xff7644,
        6,
        0.064
      );
    }
  };
  for (const s of [-1, 1]) string(13 * s, GATE_Z, 52 * s, GATE_Z + 2, 6.41);
  for (let i = -3; i <= 3; i++) {
    const x = i * 22;
    lamp(x, 141, 8.83);
    if (i < 3) string(x, 141, x + 22, 141, 6.8);
    if (Math.abs(i) < 3) {
      flag(x - 2, 140.69, 0.16, 1.35, i % 2 ? 1 : 0);
      flag(x + 2, 140.69, 3.05, 1.35, i % 2 ? 0 : 1);
    }
  }
  for (const side of [-1, 1]) {
    const x = side * 11,
      z = 146;
    // Heated service cabin and the tea counter face the parking bays.
    plain.box(x, 1.79, z, 16.6, 3.72, 6.55, side < 0 ? 0x76473a : 0x313d55);
    plain.box(x, 3.67, z, 17.39, 0.27, 7.45, ink);
    plain.box(x, 3.9, z, 17.48, 0.257, 7.46, snow, null, 0.105);
    for (let i = -2; i <= 2; i++) {
      const u = x + 3.17 * i;
      if (side > 0) {
        plain.box(u, 1.34, z - 3.32, 2.94, 2.94, 0.088, 0x697489);
        for (let j = 0; j < 6; j++) plain.box(u, 0.266 + 0.423 * j, z - 3.386, 2.94, 0.032, 0.04, grey);
      }
      plain.box(u, 1.97, z - 3.434, 2.8, 1.3, 0.058, ink);
      for (let j = -1; j <= 1; j++)
        lit.box(u + 0.886 * j, 1.97, z - 3.481, 0.82, 1.06, 0.066, j ? 0xffcd74 : 0xffe7a3);
      lit.box(u, 3.33, z - 3.8, 2.68, 0.078, 0.228, cream);
    }
    plain.box(x, 4.63, z - 2.33, 10.08, 1.38, 0.44, navy);
    signs.text(side < 0 ? 3 : 4, x, 4.63, z - 2.573, 10, 1.29, -1);
    for (let i = 0; i < 3; i++) {
      const u = side * (28 + i * 9),
        v = 147;
      plain.box(u, 1.046, v, 5, 0.173, 2.19, navy);
      lit.box(u, 1.27, v - 1.02, 4.8, 0.22, 0.19, side > 0 ? teal : red);
      plain.box(u, 2.587, v, 6.37, 0.237, 4.21, side > 0 ? navy : red);
      plain.box(u, 2.751, v, 6.37, 0.112, 4.21, snow);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) plain.box(u + sx * 2.7, 1.25, v + 1.73 * sz, 0.065, 2.51, 0.076, ink);
    }
  }
}

function markings(art, signs, maps) {
  const paint = new Batch(
    matte({
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  paint.mat.forceSinglePass = true;
  receiveLamps(paint.mat, maps.ice);
  function local(p) {
    const s = Math.sin(p.yaw),
      k = Math.cos(p.yaw);
    return (x, z) => [p.x + x * k - z * s, 0.011, p.z + x * s + z * k];
  }
  const dash = (p, x, z, w, l, t) => paint.quad(p(x, z), p(x + w, z), p(x + w, z + l), p(x, z + l), t);
  for (const [i, spot] of BAYS.entries()) {
    const p = local(spot);
    for (const s of [-1, 1]) {
      dash(p, s * 1.701 - 0.063, -2.77, 0.126, 5.78, snow);
      dash(p, s === 1 ? 0.8 : -1.77, -2.85, 0.97, 0.184, teal);
    }
    dash(p, -1.764, 2.76, 3.52, 0.164, snow);
    signs.number(i, p);
  }
  for (const x of [0, -32, 32]) {
    const p = local({ x, z: 95, yaw: 0 });
    for (let k = 0; k < 3; k++)
      for (const side of [-1, 1]) {
        const h = 6 + k * 2.41;
        paint.quad(
          p(0, h),
          p(2.71 * side, h + 1.43),
          p(2.71 * side, h + 2.17),
          p(0, h + 0.75),
          k === 0 ? red : snow
        );
      }
  }
  for (const s of [-1, 1])
    for (let j = 0; j < 5; j++)
      dash(local({ x: 0, z: 0, yaw: 0 }), s * (6 + 0.113) - 0.113, 40 + j * 9, 0.226, 3.7, snow);
  function arc(c, r, a, b, w, color) {
    const pt = (angle, radius) => [c.x + Math.cos(angle) * radius, 0.008, c.z + Math.sin(angle) * radius];
    paint.quad(pt(a, r), pt(a, r + w), pt(b, r + w), pt(b, r), color);
  }
  for (const ring of RINGS) {
    for (let i = 0; i < 128; i++) {
      const a = TAU / 128;
      for (const r of [ring.r - 8, ring.r + 8])
        arc(ring, r, i * a, (i + 0.77) * a, 0.265, i % 8 < 2 ? red : snow);
      if (i % 2 === 0) arc(ring, ring.r, i * a, (i + 1) * a, 0.21, snow);
      arc(ring, 4, i * a, (i + 1) * a, 0.87, i % 16 >= 8 ? red : snow);
    }
  }
  for (const spot of SLALOM)
    for (let i = 0; i < 24; i++)
      arc(spot, 1.04, (i * TAU) / 24, ((i + 1) * TAU) / 24, 0.215, i % 8 < 4 ? snow : teal);
  paint.finish(art.root, { renderOrder: 12 });
}

export function meetingGround(t, art, maps) {
  const rand = random(17012);
  const { plain, lit, flag, tires, stake, lamp, hills, shade, cone } = art;
  const signs = tags(art);
  const rim = [];
  for (let i = 0; i <= t.n * 2; i++) {
    const s = (i * t.ds) / 2;
    rim.push({ ...t.edge(s), s });
  }
  drift(hills, rim, rand, 1.25);
  const n = Math.ceil(t.length / 10);
  for (let i = 0; i < n; i++) {
    const a = t.at((t.length * i) / n, 0.34);
    stake(a.x, a.z, 1.56, i % 5 ? 0xe24a16 : 0x278bb8);
    if (i % 4 === 1) cone(a.x, a.z, 1.3);
    const p = t.at((t.length * i) / n, 1.95);
    if (p.z > 136 && Math.abs(p.x) < 82) continue;
    if (i % 5 === 0) lamp(p.x, p.z, 8.4);
    if (i % 7 === 1) flag(p.x, p.z, p.yaw - 1.35, 1.61, i % 2);
  }
  for (const ring of RINGS) {
    const { x, z } = ring;
    shade(x, z, 6, 6);
    for (let j = 0; j < 6; j++)
      tires(x + Math.cos((j * TAU) / 6) * 0.84, z + Math.sin((j * TAU) / 6) * 0.84, 1.26);
    lamp(x, z, 7.6);
    flag(x + 0.66, z, 0, 1.25, x < 0 ? 0 : 1);
    flag(x - 0.66, z, Math.PI, 1.25, x > 0 ? 0 : 1);
  }
  // Low flexible training cones define the slalom. They are not solid posts.
  art.root.userData.bend = flexibleCones(art, maps);
  for (const x of [-95, 0, 95]) {
    const z = -141;
    plain.box(x, 3.88, z, 14.2, 2.31, 0.34, navy);
    for (const s of [-1, 1]) plain.box(x + s * 5, 0.97, z, 0.28, 4.5, 0.28, grey);
    signs.text(x === 0 ? 2 : 5, x, 3.88, z + 0.197, 14, 2.19);
    lit.box(x, 2.667, z + 0.06, 14, 0.078, 0.13, teal);
  }
  markings(art, signs, maps);
  decoratePit(art, signs);
  startingLights(art);
  signs.finish();
  return art.finish();
}
