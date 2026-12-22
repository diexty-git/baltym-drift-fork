import * as T from 'three';
import { Batch, flat, canvasMap } from './geometry.js';
import { DEG, clamp, damp } from './math.js';
import { dashboardGlass } from './cabin-glass.js';

const colors = [0xffaa54, 0xa9eaff, 0x91f6c0];
export const lampTint = (i) => colors[i] ?? colors[0];
const black = 0x090c10;
const chrome = 0x868a90;
const axis = [0, 0, 1];

function face(g, x, y, r, i) {
  const tach = i === 0,
    speed = i === 1,
    small = i >= 2;
  g.save();
  g.translate(x, y);
  g.scale(r / 200, r / 200);
  const dial = g.createRadialGradient(0, 10, 31, 0, 0, 199);
  dial.addColorStop(0, '#191d23');
  dial.addColorStop(0.74, '#0b1016');
  dial.addColorStop(0.918, '#20272c');
  dial.addColorStop(1, '#020507');
  g.fillStyle = dial;
  g.beginPath();
  g.arc(0, 0, 200, 0, Math.PI * 2);
  g.fill();
  const count = small ? 12 : tach ? 40 : 36,
    minor = small ? 6 : tach ? 5 : 4;
  const range = small ? 164 : 248;
  g.shadowColor = '#feffe7';
  g.shadowBlur = small ? 6 : 5;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (tach) {
    g.beginPath();
    g.arc(0, 0, 174, ((6.4 / 8 - 0.5) * range - 90) * DEG, ((1 - 0.5) * range - 90) * DEG);
    g.lineWidth = 19;
    g.strokeStyle = '#ec2412';
    g.shadowColor = '#fe1c0b';
    g.stroke();
  }
  for (let j = 0; j <= count; j++) {
    const a = (j / count - 0.5) * range * DEG,
      mark = j % minor === 0,
      big = (tach && j >= 32) || (small && j > 10);
    g.save();
    g.rotate(a);
    g.shadowColor = big ? '#ee220b' : '#fff8d8';
    g.shadowBlur = mark ? 8 : 4;
    g.fillStyle = big ? '#ff3921' : mark ? '#fffff5' : '#d0d7d7';
    const width = small ? (mark ? 12 : 6) : mark ? 6 : 3;
    g.fillRect(-width / 2, -182, width, mark ? 25 : 13);
    if (mark) {
      g.translate(0, small ? -111 : -134);
      g.rotate(-a);
      g.font = small ? 'bold 42px Arial' : 'bold 29px Arial';
      const value = small
        ? [
            ['50', '90', '130'],
            ['0', '4', '8'],
          ][i - 2][j / 6]
        : speed
          ? j * 5
          : j * 2;
      g.fillText(String(value), 0, 0);
    }
    g.restore();
  }
  g.shadowColor = '#fffce7';
  g.fillStyle = '#dfebdd';
  g.font = small ? 'bold 31px Arial' : 'bold 19px Arial';
  g.fillText(['× 100   об/мин', 'км/ч', '°C', 'кгс/см²'][i], 0, small ? 60 : -46);
  if (!small) {
    g.font = 'bold 14px Arial';
    g.fillStyle = '#d8d6c9';
    g.fillText('ВАЗ', 0, 65);
    if (tach) {
      g.strokeStyle = '#ffa393';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(0, 113, 17, 0, Math.PI * 2);
      g.stroke();
      g.font = 'bold 25px Arial';
      g.fillText('P', 0, 114);
      g.fillStyle = '#9d9d90';
      g.font = 'bold 17px Arial';
      g.fillText('−    +', 0, 152);
    } else {
      g.fillStyle = '#03060c';
      g.shadowBlur = 0;
      g.fillRect(-82, 86, 164, 41);
    }
  }
  g.shadowBlur = 0;
  const gloss = g.createLinearGradient(0, -200, 0, 16);
  gloss.addColorStop(0, 'rgba(179,215,255,.24)');
  gloss.addColorStop(1, 'rgba(91,161,201,0)');
  g.fillStyle = gloss;
  g.beginPath();
  g.arc(0, 0, 185, 3.1, 6.5);
  g.fill();
  g.restore();
}
function atlas() {
  return canvasMap(1024, 768, (g) => {
    g.fillStyle = '#080b10';
    g.fillRect(0, 0, 1024, 768);
    face(g, 256, 256, 249, 0);
    face(g, 768, 256, 249, 1);
    face(g, 128, 640, 125, 2);
    face(g, 384, 640, 125, 3);
    // Engraved symbols and a segmented, backlit radio fascia.
    g.fillStyle = '#fdffe9';
    g.shadowBlur = 6;
    g.shadowColor = '#fff7d5';
    g.font = '600 31px Arial';
    g.textAlign = 'center';
    for (const [i, label] of ['◖≡', '❄', '△', '▤', '◉'].entries()) g.fillText(label, 563 + 101 * i, 563);
    g.font = 'bold 43px monospace';
    g.textAlign = 'left';
    g.fillText('БАЛТЫМ', 546, 640);
    g.fillText('96.6', 879, 640);
    g.font = 'bold 21px Arial';
    g.fillText('FM   1', 764, 639);
    g.fillStyle = '#afa997';
    g.fillRect(540, 658, 466, 2);
    for (let j = 0; j < 62; j++) g.fillRect(543 + j * 7.54, 664, 3, j % 6 === 0 ? 13 : 6);
    g.fillStyle = '#fdffe9';
    g.font = 'bold 20px Arial';
    g.fillText(' 1          2          3          4          5          6 ', 567, 721);
  });
}
const slice = (x, y, w, h) => [
  [x / 1024, 1 - (y + h) / 768],
  [(x + w) / 1024, 1 - (y + h) / 768],
  [(x + w) / 1024, 1 - y / 768],
  [x / 1024, 1 - y / 768],
];
const quad = (batch, x, y, z, w, h, uv, color = 0xffffff) =>
  batch.quad(
    [x - w / 2, y - h / 2, z],
    [x + w / 2, y - h / 2, z],
    [x + w / 2, y + h / 2, z],
    [x - w / 2, y + h / 2, z],
    color,
    uv
  );
function dial(parent, shell, labels, x, i) {
  const small = i >= 2;
  const r = small ? 0.039 : 0.071;
  shell.pipe([x, 0, -0.014], [x, 0, 0], r + 0.004, black, 40);
  shell.ring([x, 0, 0.001], axis, r, 0.0031, chrome, 48, 6);
  shell.ring([x, 0, 0.004], axis, r - 0.004, 0.0021, 0x1e242a, 48, 5);
  const f = r - 0.005;
  // A circular face with a shared texture atlas.
  const size = small ? 256 : 512;
  const cx = small ? (i - 2) * size + 128 : i * size + 256,
    cy = small ? 640 : 256;
  const pts = [],
    tex = [];
  for (let j = 0; j < 48; j++) {
    const x1 = Math.cos((j * Math.PI) / 24),
      y1 = Math.sin((j * Math.PI) / 24);
    pts.push([x + f * x1, f * y1, 0.003]);
    tex.push([(cx + x1 * size * 0.48) / 1024, 1 - (cy - y1 * size * 0.48) / 768]);
  }
  labels.face(pts, 0xffffff, tex);
  const needle = new Batch(flat());
  const w = small ? 0.0016 : 0.0021;
  needle.face(
    [
      [-w, -f * 0.29, 0.005],
      [w, -f * 0.29, 0.005],
      [w * 0.34, f * 0.892, 0.005],
      [-w * 0.34, f * 0.892, 0.005],
    ],
    0xff5824
  );
  needle.box(0, -f * 0.19, 0.006, w * 2.72, f * 0.18, 0.002, 0x968677);
  needle.pipe([0, 0, 0.006], [0, 0, 0.008], f * 0.116, 0x262933, 14);
  needle.pipe([0, 0, 0.008], [0, 0, 0.009], f * 0.071, 0x151921, 14);
  const arm = needle.finish(parent);
  arm.position.x = x;
  return (t) => {
    arm.rotation.z = (0.5 - clamp(t)) * (small ? 164 : 248) * DEG;
  };
}
// Five km drums and a contrasting tenths drum. The next drum only rolls
// when the lower digits reach nine. One texture, six moving UV windows.
function odometer(parent, labels) {
  const sheet = canvasMap(96, 11 * 64, (g) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 51px monospace';
    for (let i = 0; i < 2; i++) {
      g.fillStyle = i ? '#fffbe1' : '#151922';
      g.fillRect(i * 48, 0, 48, 11 * 64);
      g.fillStyle = i ? '#10151b' : '#fffbe1';
      for (let j = 0; j < 11; j++) g.fillText(j % 10, 24 + 48 * i, j * 64 + 32);
    }
  });
  const drums = new Batch(flat({ map: sheet }));
  for (let k = 0; k < 6; k++) {
    const x = 0.08 + (k - 2.5) * 0.00854;
    const u = k === 5 ? 0.5 : 0;
    quad(drums, x, -0.035, 0.00435, 0.00796, 0.0121, [
      [u + 0.017, 0.01],
      [u + 0.483, 0.01],
      [u + 0.483, 0.1],
      [u + 0.017, 0.1],
    ]);
  }
  const uv = drums.finish(parent).geometry.attributes.uv;
  let prior = -1;
  return (metres) => {
    drums.mat.color.copy(labels.mat.color);
    if (prior === metres) return;
    prior = metres;
    const n = Math.max(0, metres) / 100,
      advance = clamp(((n % 1) - 0.95) * 20);
    let whole = Math.floor(n) % 1000000,
      carry = true;
    for (let k = 5; k >= 0; k--) {
      const digit = whole % 10;
      const y = digit + (carry ? advance : 0);
      for (let j = 0; j < 4; j++) uv.setY(k * 4 + j, 1 - (y + (j < 2 ? 0.98 : 0.02)) / 11);
      carry = carry && digit === 9;
      whole = Math.floor(whole / 10);
    }
    uv.needsUpdate = true;
  };
}
export function cluster(parent, makeMaterial, cfg, maps) {
  const group = new T.Group();
  parent.add(group);
  group.position.set(-0.328, 0.902, -0.245);
  group.rotation.x = -0.247;
  const trim = new Batch(makeMaterial(cfg.model === 1 ? 1 : 0)),
    labels = new Batch(flat({ map: atlas() }));
  trim.box(0, 0, -0.025, 0.506, 0.179, 0.041, cfg.model === 1 ? 0x854824 : 0x090e15, null, 0.013);
  trim.box(0, 0.093, -0.068, 0.535, 0.021, 0.194, 0x20242c, [0.01, 0, 0], 0.009);
  trim.box(0, 0.081, 0.014, 0.508, 0.006, 0.014, 0x3c4249);
  for (const s of [-1, 1]) {
    trim.box(s * 0.252, -0.001, -0.051, 0.023, 0.188, 0.139, 0x171c24, null, 0.009);
    for (const v of [-0.067, 0.068])
      trim.pipe([s * 0.229, v, -0.008], [s * 0.229, v, 0.001], 0.003, chrome, 8);
  }
  const rpm = dial(group, trim, labels, -0.08, 0);
  const speed = dial(group, trim, labels, 0.08, 1);
  const temp = dial(group, trim, labels, -0.198, 2);
  const oil = dial(group, trim, labels, 0.198, 3);
  const odo = odometer(group, labels);
  const hand = new Batch(flat());
  hand.ring([-0.08, -0.037, 0.006], axis, 0.0064, 0.0015, 0xff2b09, 18, 5);
  hand.box(-0.08, -0.037, 0.006, 0.006, 0.007, 0.001, 0xff3514);
  const brake = hand.finish(group);
  const high = new Batch(flat());
  for (let i = 0; i < 3; i++) high.box(-0.01 + i * 0.01, 0.063, 0.004, 0.0056, 0.004, 0.002, 0xff4313);
  const warn = high.finish(group);
  const lights = new Batch(flat());
  lights.box(-0.008, -0.052, 0.005, 0.006, 0.0038, 0.001, 0x72ff91);
  lights.box(0.008, -0.052, 0.005, 0.006, 0.0038, 0.001, 0x66ceff);
  lights.finish(group);
  trim.finish(group);
  labels.finish(group);
  const glass = dashboardGlass(parent, group, labels.mat.color, maps);
  const screen = new Batch(labels.mat),
    buttons = new Batch(flat()),
    radio = new Batch(makeMaterial(0));
  const mid = new T.Group();
  parent.add(mid);
  mid.position.set(0.047, 0.796, -0.242);
  mid.rotation.x = -0.184;
  radio.box(0, -0.063, -0.051, 0.313, 0.253, 0.096, 0x161b23, null, 0.017);
  for (let j = 0; j < 5; j++) {
    const x = (j - 2) * 0.047;
    radio.box(x, 0.032, 0.002, 0.042, 0.033, 0.022, 0x080a0d, null, 0.005);
    quad(screen, x, 0.032, 0.014, 0.025, 0.017, slice(513 + j * 101, 513, 100, 65));
  }
  radio.box(0, -0.033, 0.003, 0.268, 0.072, 0.025, 0x2c3036, null, 0.007);
  radio.box(0, -0.033, 0.013, 0.259, 0.063, 0.014, 0x05080b, null, 0.004);
  quad(screen, 0.004, -0.024, 0.022, 0.172, 0.034, slice(526, 581, 493, 102));
  quad(screen, 0.002, -0.053, 0.022, 0.161, 0.013, slice(553, 691, 411, 43));
  for (const x of [-0.108, 0.109]) {
    radio.pipe([x, -0.029, 0.018], [x, -0.029, 0.037], 0.018, 0x424950, 24);
    radio.ring([x, -0.029, 0.037], axis, 0.015, 0.0017, 0x899098, 20, 5);
    radio.pipe([x, -0.029, 0.035], [x, -0.029, 0.04], 0.014, black, 20);
    buttons.box(x - 0.004, -0.02, 0.041, 0.002, 0.005, 0.001, 0xff8d35);
  }
  radio.box(0, -0.099, 0.002, 0.245, 0.045, 0.041, black);
  for (let j = 0; j < 2; j++) {
    radio.box(0, -0.09 - j * 0.019, 0.022, 0.197, 0.006, 0.006, 0x474e58);
    radio.box(-0.061 + 0.092 * j, -0.09 - j * 0.019, 0.029, 0.023, 0.012, 0.012, 0x252a35);
    buttons.box(-0.061 + 0.092 * j, -0.09 - j * 0.019, 0.035, 0.014, 0.002, 0.002, j ? 0xe3491f : 0x5ca1d2);
  }
  radio.finish(mid);
  screen.finish(mid);
  buttons.finish(mid);
  labels.mat.map.anisotropy = 4;
  const day = new T.Color(0xfff9ea),
    tint = new T.Color();
  let needleRpm = 0,
    pressure = 0,
    velocity = 0;
  return (state, world, dt, reset) => {
    const ease = (v, x, speed) => (reset || !dt ? x : damp(v, x, speed, dt));
    needleRpm = ease(needleRpm, state.rpm || 920, 19);
    velocity = ease(velocity, state.speed * 3.6, 25);
    pressure = ease(pressure, 0.24 + needleRpm * 0.000067, 6.2);
    rpm(needleRpm / 8000);
    speed(velocity / 180);
    temp(0.476 + 0.02 * (1 - Math.exp(-world.age / 22)) + 0.023 * state.throttle);
    oil(pressure);
    brake.visible = state.hand > 0.11;
    warn.visible = state.rpm > 6350;
    labels.mat.color.copy(day).lerp(tint.set(lampTint(world.opts.tint)), [0.38, 0.1, 0.68, 1, 0.88][world.theme]);
    if (world.theme === 3) labels.mat.color.multiplyScalar(1.29);
    glass(world);
    odo(state.mileage ?? world.metres ?? 0);
  };
}
