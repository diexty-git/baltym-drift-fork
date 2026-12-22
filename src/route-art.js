import { meetingGround } from './plaza-art.js';
import * as T from 'three';
import { castSun } from './sun-shadow.js';
import { sectorCull } from './visibility.js';
import { floodlights } from './floodlights.js';
import { flexibleCones } from './slalom.js';
import { lakeCamps } from './ice-camp.js';
import { receiveLamps } from './lights.js';
import { Batch, canvasMap, matte, flat } from './geometry.js';
import { random, TAU, clamp, smooth } from './math.js';
import { bankMaterial, drift, SnowPack } from './snowbank.js';
import { servicePark } from './start-area.js';
import { logo } from './livery.js';
import { WEATHER } from './sky.js';

const navy = 0x142033,
  dark = 0x263241,
  red = 0xfa3d17,
  snow = 0xe2ebf1,
  black = 0x161d24,
  amber = 0xfaa333;
function word(g, txt, x, y, size, w, c = '#f8fafc') {
  g.font = size + 'px "Russo One", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = c;
  g.save();
  g.translate(x, y);
  g.transform(1, 0, -0.16, 1, 0, 0);
  g.fillText(txt, 0, 0, w);
  g.restore();
}
function flagTexture() {
  return canvasMap(1024, 512, (g) => {
    for (let j = 0; j < 2; j++) {
      g.save();
      g.translate(0, j * 256);
      g.fillStyle = j ? '#ff451a' : '#142033';
      g.fillRect(0, 0, 1024, 256);
      g.fillStyle = j ? '#cb230a' : '#293649';
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.moveTo(45 * i, 256);
        g.lineTo(124 + 45 * i, 0);
        g.lineTo(155 + 45 * i, 0);
        g.lineTo(30 + 45 * i, 256);
        g.fill();
      }
      word(g, j ? 'ДРИФТ' : 'БАЛТЫМ', 601, 139, 182, 747);
      g.restore();
    }
  });
}
function gateTexture() {
  return canvasMap(2048, 256, (g) => {
    g.fillStyle = '#111d2e';
    g.fillRect(0, 0, 2048, 256);
    g.fillStyle = '#ff491e';
    g.fillRect(0, 232, 2048, 24);
    for (let j = 0; j < 6; j++)
      for (let i = 0; i < 7; i++) {
        g.fillStyle = (i + j) % 2 ? '#fffdf5' : '#111d2e';
        for (const x of [0, 1775]) g.fillRect(x + i * 39, j * 39, 39, 39);
      }
    logo(g, 362, 63, 2.38, '#ff4514');
    word(g, 'БАЛТЫМ', 944, 134, 171, 589);
    word(g, 'ДРИФТ', 1482, 134, 173, 454, '#ff5125');
  });
}
function setup(maps, theme, drivable = false) {
  maps.flags ??= flagTexture();
  maps.flags.userData.shared = true;
  maps.gate ??= gateTexture();
  maps.gate.userData.shared = true;
  const root = new T.Group();
  root.userData.lamps = [];
  const markers = [];
  const plain = new Batch(matte()),
    lit = new Batch(flat()),
    flags = new Batch(matte({ map: maps.flags })),
    banner = new Batch(matte({ map: maps.gate, side: T.FrontSide, transparent: true, depthWrite: false })),
    hills = new Batch(bankMaterial(maps));
  flags.mat.onBeforeCompile = (shader) => {
    shader.uniforms.clock = maps.ice.clock;
    shader.vertexShader =
      'uniform float clock;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      float freeEdge=clamp((fract((1.-uv.y)*2.)-.01)/.98,0.,1.);
      float gust=clock*3.06+dot(position.xz,vec2(.29,.16))-uv.x*5.;
      float curl=sin(gust)+.35*sin(gust*2.16+uv.x*12.);
      transformed+=vec3(.036*curl,.012*sin(gust),.086*curl)*freeEdge*freeEdge;`
      );
  };
  for (const batch of [plain, flags, banner]) receiveLamps(batch.mat, maps.ice);
  const shadows = new Batch(flat({ transparent: true, opacity: 0.27, depthWrite: false, map: maps.contact }));
  const wx = WEATHER[theme],
    night = theme >= 3;
  shadows.mat.forceSinglePass = true;
  function shade(x, z, w, l, y = 0.009) {
    const a = w * 0.5,
      b = l * 0.5;
    shadows.quad([x - a, y, z - b], [x + a, y, z - b], [x + a, y, z + b], [x - a, y, z + b], 0x36475b);
  }
  function cone(x, z, k = 1) {
    if (drivable) {
      markers.push({ x, z, scale: k });
      return;
    }
    plain.box(x, 0.045 * k, z, k * 0.35, 0.067 * k, k * 0.35, black);
    for (let i = 0; i < 3; i++) {
      plain.pipe(
        [x, (0.068 + 0.141 * i) * k, z],
        [x, (0.209 + 0.141 * i) * k, z],
        (0.144 - i * 0.04) * k,
        i === 1 ? 0xfffdfa : red,
        7,
        (0.104 - i * 0.04) * k
      );
    }
    shade(x, z, 1 * k, 0.75 * k);
  }
  function tires(x, z, k = 1) {
    for (let i = 0; i < 3; i++) {
      const r = k * (0.346 - 0.009 * i);
      const x0 = x + Math.sin(i * 6) * 0.1;
      plain.pipe(
        [x0, k * (i * 0.193), z],
        [x0, k * (i * 0.193 + 0.18), z],
        r,
        i === 1 ? 0x382d2c : 0x212730,
        12
      );
      plain.pipe(
        [x0, k * (i * 0.193 + 0.18), z],
        [x0, k * (i * 0.193 + 0.193), z],
        r * 0.91,
        i === 2 ? snow : 0x14171d,
        12
      );
    }
    plain.pipe([x, 0.58 * k, z], [x, 0.586 * k, z], 0.182 * k, black, 12);
    shade(x, z, 1.72 * k, 1.42 * k);
  }
  function stake(x, z, h = 1, c = red) {
    plain.box(x, h * 0.5, z, 0.055, h, 0.055, 0x596474);
    lit.box(x, h * 0.84, z, 0.092, h * 0.32, 0.093, c);
    lit.box(x, h * 0.827, z, 0.094, h * 0.056, 0.095, 0xffffed);
  }
  function flag(x, z, angle, k = 1, style = 1) {
    plain.pipe([x, 0.05, z], [x, 4.51 * k, z], 0.031 * k, dark, 6);
    const f = (u, v) => {
      const l = k * (u * 0.879 + Math.sin(v * 4.91 + 0.39) * v * 0.094);
      return [
        x + l * Math.cos(angle) + u * 0.09 * Math.sin(v * 8),
        (0.77 + 3.7 * v - u * u * 0.245 * v) * k,
        z + l * Math.sin(angle) + Math.cos(v * 4.43) * u * k * 0.13,
      ];
    };
    const uv = (u, v) => [v * 0.992 + 0.004, 1 - (style + u * 0.98 + 0.01) * 0.5];
    for (let i = 0; i < 8; i++) {
      const a = i / 8,
        b = (i + 1) / 8;
      flags.quad(f(0, a), f(1, a), f(1, b), f(0, b), 0xffffff, [uv(0, a), uv(1, a), uv(1, b), uv(0, b)]);
    }
    shade(x, z, 1.44, 0.88);
  }
  function lamp(x, z, h = 7.8) {
    const cool = night && x < 0;
    root.userData.lamps.push({ x, z, h, cool });
    plain.pipe([x, 0, z], [x, h, z], 0.088, dark, 7, 0.045);
    plain.box(x, h + 0.1, z, 1.64, 0.31, 0.34, black);
    plain.box(x, h + 0.276, z, 1.67, 0.054, 0.38, snow);
    for (const a of [-1, 1]) {
      lit.box(x + a * 0.412, h - 0.04, z, 0.717, 0.222, 0.368, cool ? 0xe0eeff : night ? 0xfff9e1 : 0xffebbf);
      plain.pipe([x, h - 0.83, z], [x + a * 0.62, h, z], 0.026, dark, 5);
    }
    plain.box(x, 0.6, z, 0.47, 1.2, 0.47, red);
    plain.box(x, 1.025, z, 0.48, 0.106, 0.48, 0xfefefe);
  }
  const finish = () => {
    if (markers.length) root.userData.bend = flexibleCones({ root, shade, plain }, maps, markers);
    for (const b of [plain, lit, flags, banner]) {
      const mesh = castSun(b.finish(root));
      if (drivable) sectorCull(mesh);
    }
    const bank = hills.finish(root);
    if (drivable) root.userData.snow = new SnowPack(bank.geometry);
    else bank.geometry.attributes.uv.array.fill(0);
    sectorCull(bank, 18, hills.opticalIndices);
    shadows.finish(root, { renderOrder: 1 });
    if (!drivable || theme !== 1) floodlights(root, root.userData.lamps, maps.ice);
    return root;
  };
  return {
    root,
    plain,
    lit,
    flags,
    banner,
    shade,
    cone,
    flag,
    tires,
    stake,
    lamp,
    hills,
    markers,
    finish,
    wx,
  };
}

export function course(t, maps, theme = t.theme) {
  const art = setup(maps, theme, true);
  if (t.arena) return meetingGround(t, art, maps);
  const { plain, lit, banner, shade, cone, flag, stake, tires, lamp, hills } = art;
  const rand = random(136 + t.id);
  const at = (s, side, d = 0) => t.at(s, side * (t.half + d));
  for (let side of [-1, 1]) {
    const row = [];
    for (let i = 0; i <= t.n * 2; i++) {
      const s = i * t.ds * 0.5,
        p = at(s, side);
      row.push({ ...p, rx: side * Math.cos(p.yaw), rz: side * Math.sin(p.yaw), s });
    }
    drift(hills, row, rand, 1.1);
    for (let i = 0; i < Math.ceil(t.length / 10); i++) {
      const s = (i * t.length) / Math.ceil(t.length / 10);
      if (s < 6 || s > t.length - 5) continue;
      const p = at(s, side, i % 4 === 1 ? -0.56 : 0.22);
      if (i % 4 === 1) cone(p.x, p.z, 1.22);
      else stake(p.x, p.z, 1.24, side < 0 ? 0xff4818 : 0x2377be);
    }
    for (let i = 0; i < t.gates; i++) {
      const s = i * t.spacing;
      if (i > 0) {
        const p = at(s, side, 0.6);
        flag(p.x, p.z, p.yaw + (side === 1 ? 0 : Math.PI), 0.775, (i + 1) % 2);
      }
      if (i % 2 === 0 || theme >= 3) {
        const a = at(s - 6, side, 3);
        lamp(a.x, a.z, 6.86 + rand() * 2.4);
      }
    }
  }
  // Flags and striped snow poles mark the clipping zone. Chevrons face entry.
  for (const cp of t.clips) {
    const side = cp.side,
      s = cp.s;
    for (let i = -3; i <= 3; i++) {
      const a = at(s + i * 2, side, -0.29);
      stake(a.x, a.z, 1.23, 0xffb21a);
      if (i < 3) {
        const b = at(s + (i + 1) * 2, side, -0.29);
        lit.quad(
          [a.x, 0.23, a.z],
          [b.x, 0.23, b.z],
          [b.x, 0.45, b.z],
          [a.x, 0.45, a.z],
          i % 2 ? 0xff7821 : 0xffce4c
        );
      }
    }
    for (let j = -1; j <= 1; j++) {
      const p = at(s + j * 4.1, side, 1);
      const angle = p.yaw + side * 1.04;
      const point = (x, y, d = 0.03) => [
        p.x + Math.cos(angle) * x - d * Math.sin(angle),
        y,
        p.z + Math.sin(angle) * x + Math.cos(angle) * d,
      ];
      plain.box(p.x, 0.8, p.z, 0.085, 1.65, 0.081, navy);
      plain.quad(
        point(-1.55, 0.92, 0),
        point(1.55, 0.92, 0),
        point(1.55, 2.32, 0),
        point(-1.55, 2.32, 0),
        navy
      );
      for (let i = -1; i <= 1; i++) {
        const a = (x, y) => point(i * 0.97 - x * side, y);
        lit.quad(a(-0.43, 1.06), a(-0.04, 1.06), a(0.45, 1.62), a(0.06, 1.62), 0xff6124);
        lit.quad(a(-0.43, 2.18), a(-0.04, 2.18), a(0.45, 1.62), a(0.06, 1.62), 0xff6124);
      }
    }
  }
  servicePark(t, art);
  lakeCamps(t, art, theme);
  // Starting gantry. Clear opening exceeds the usable route width.
  const gate = t.at(0),
    x = gate.x,
    z = gate.z,
    r = t.half + 0.6;
  const v = (d, y, along = 0) => [
    x + Math.cos(gate.yaw) * d + Math.sin(gate.yaw) * along,
    y,
    z + Math.sin(gate.yaw) * d - Math.cos(gate.yaw) * along,
  ];
  for (let side of [-1, 1]) {
    const p = v(side * r, 0);
    plain.box(p[0], 2.955, p[2], 0.72, 5.91, 0.79, navy);
    plain.box(p[0], 1.125, p[2], 0.87, 2.25, 0.91, red);
    plain.box(p[0], 2.024, p[2], 0.88, 0.123, 0.94, snow);
    for (let i = 0; i < 4; i++) {
      const p = at(-4.8 - i * 4.63, side, 1.02);
      flag(p.x, p.z, p.yaw + Math.PI * (side < 0 ? 1 : 0), 1.05, i % 2);
      const q = at(4 + i * 4, side, -0.46);
      cone(q.x, q.z, 1.2);
    }
    const q = at(-2, side, -0.14);
    tires(q.x, q.z, 1.28);
  }
  // Keep the beam, green lamps and faces in a single draw. As a chase or
  // overhead camera passes the gate, fade just the header above the track.
  // Its two posts, finish line and the rear-view mirror are unaffected.
  const fx = Math.sin(gate.yaw),
    fz = -Math.cos(gate.yaw);
  banner.mat.onBeforeRender = (_r, _scene, cam) => {
    const eye = cam.position;
    const gap = Math.abs((eye.x - x) * fx + (eye.z - z) * fz);
    const height = smooth(1.9, 3.16, eye.y);
    banner.mat.opacity = 1 - height * (1 - smooth(5.5, 11.8, gap));
  };
  const box = (...args) => {
    const start = banner.uv.length;
    banner.box(...args);
    // Sample the middle of the white square in the first chequered row.
    for (let i = start; i < banner.uv.length; i += 2) {
      banner.uv[i] = 58 / 2048;
      banner.uv[i + 1] = 1 - 19 / 256;
    }
  };
  box(x, 5.915, z, 2 * r + 0.72, 1.52, 0.74, navy, [0, -gate.yaw, 0]);
  for (let side of [-1, 1]) {
    const p = (d, h) => v(d, h, -0.398 * side);
    banner.quad(p(-6 * side, 5.18), p(6 * side, 5.18), p(6 * side, 6.642), p(-6 * side, 6.642), 0xffffff);
    for (const d of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const q = p(d * (6.56 + i * 0.63), 5.946);
        box(...q, 0.31, 0.314, 0.04, 0x83ffaf, [0, -gate.yaw, 0]);
      }
    }
  }
  const count = Math.ceil(t.width / 0.58);
  for (let i = 0; i < count; i++)
    for (let j = 0; j < 2; j++) {
      const a = (i / count - 0.5) * t.width,
        b = ((i + 1) / count - 0.5) * t.width;
      const p = (d, k) => v(d, 0.014, k * 0.56);
      plain.quad(p(a, j), p(b, j), p(b, j + 1), p(a, j + 1), (i + j) % 2 ? 0xd5dfe8 : 0x334458);
    }
  return art.finish();
}

export function paddock(maps) {
  const art = setup(maps, 0);
  const { plain, lit, cone, tires, flag, stake, lamp, hills } = art,
    rnd = random(17);
  // An open oval practice pad with the lake and birch forest beyond.
  const row = [];
  for (let j = 0; j <= 246; j++) {
    const a = (TAU * j) / 246,
      r = 22 + 6 * Math.cos(4 * a - 0.8) + 5 * Math.cos(a);
    row.push({ s: j, rx: Math.cos(a), rz: Math.sin(a), x: r * Math.cos(a), z: r * Math.sin(a) });
  }
  drift(hills, row, rnd, 1.08, 1.18);
  for (const [j, idx] of [
    8, 10, 12, 22, 27, 30, 38, 40, 43, 46, 49, 51, 54, 57, 60, 65, 69, 71, 74, 77, 81, 83, 87, 100, 124, 145,
    151, 155, 160, 176, 179, 182, 189, 197, 209, 221, 225, 231, 235,
  ].entries()) {
    const p = row[idx],
      x = p.x - p.rx * 1.64,
      z = p.z - p.rz * 1.64;
    if ([30, 40, 43].includes(idx)) continue;
    if (j % 7 === 0) tires(x, z, 1.35);
    else if (j % 4 === 1) flag(x, z, 2.68, 1.05, j % 3 === 0 ? 0 : 1);
    else cone(x, z, 1.28);
  }
  for (let i = 0; i < 2; i++) {
    flag(18 + i * 2.71, 6.2 + i * 2.75, 2.78, 0.94 - i * 0.12, 1 - (i % 2));
    flag(-1.3 - i * 2.5, 12.7 + i * 1.06, 2.38, 1 - i * 0.06, 1 - (i % 2));
  }
  lamp(22, 1, 7.8);
  lamp(-11.4, 12, 7.1);
  for (let d of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const x = d * (11.8 - 0.81 * i),
        z = -6.6 + i * 0.89;
      cone(x, z, 0.91 + rnd() * 0.19);
    }
  }
  return art.finish();
}
