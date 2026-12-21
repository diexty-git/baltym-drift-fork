import { PLAZA } from './plaza.js';
// Only the curve maths belongs in the startup bundle. Both renderers
// sample the exact same centreline, including in a mixed online session.
import { CatmullRomCurve3 } from 'three/src/extras/curves/CatmullRomCurve3.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { mod, mix, wrap, clamp } from './math.js';

export const ROUTES = [
  {
    name: 'Первый лёд',
    grade: 'Лёгкая',
    width: 23,
    goals: [1100, 2700, 4600],
    theme: 0,
    tip: 'Широкие дуги для первого заноса. Отпусти газ перед долгим правым поворотом.',
    points: [
      [0, 0],
      [0, -35],
      [14, -74],
      [48, -96],
      [93, -97],
      [138, -82],
      [165, -50],
      [168, -10],
      [152, 30],
      [126, 73],
      [87, 98],
      [42, 92],
      [12, 68],
      [1, 37],
    ],
  },
  {
    name: 'Змейка',
    grade: 'Средняя',
    width: 21,
    goals: [1800, 4100, 6700],
    theme: 1,
    tip: 'Чередуй стороны плавно. Входи в следующий поворот до того, как кузов выпрямится.',
    points: [
      [0, 0],
      [0, -48],
      [21, -92],
      [62, -103],
      [94, -82],
      [105, -38],
      [131, -12],
      [164, -24],
      [181, -64],
      [217, -82],
      [253, -69],
      [270, -31],
      [260, 16],
      [213, 58],
      [172, 95],
      [125, 96],
      [87, 66],
      [52, 75],
      [15, 63],
      [0, 33],
    ],
  },
  {
    name: 'Северная петля',
    grade: 'Быстрая',
    width: 22,
    goals: [2100, 4900, 8100],
    theme: 2,
    tip: 'Разгон вдоль берега и затяжные виражи. Тормози до входа в шпильку.',
    points: [
      [0, 0],
      [0, -76],
      [21, -133],
      [78, -163],
      [145, -147],
      [214, -109],
      [263, -56],
      [258, -2],
      [225, 24],
      [176, 5],
      [142, -44],
      [96, -51],
      [70, -15],
      [92, 30],
      [161, 61],
      [199, 106],
      [183, 159],
      [128, 174],
      [86, 147],
      [52, 102],
      [10, 70],
      [0, 38],
    ],
  },
  {
    name: 'Чёрный мыс',
    grade: 'Сложная',
    width: 18,
    goals: [2600, 5400, 9000],
    theme: 3,
    tip: 'Серия тесных шпилек. Используй короткий рывок ручника и дозируй газ.',
    points: [
      [0, 0],
      [0, -43],
      [-10, -85],
      [7, -118],
      [49, -115],
      [68, -76],
      [52, -26],
      [65, 5],
      [94, 2],
      [119, -46],
      [124, -119],
      [150, -153],
      [197, -150],
      [220, -119],
      [205, -73],
      [170, -26],
      [169, 8],
      [197, 37],
      [199, 77],
      [167, 97],
      [129, 75],
      [99, 65],
      [61, 95],
      [20, 92],
      [-6, 62],
      [0, 32],
    ],
  },
];

export class Track {
  constructor(id = 0) {
    Object.assign(this, ROUTES[id]);
    this.id = id;
    this.half = this.width / 2;
    const curve = new CatmullRomCurve3(
      this.points.map(([x, z]) => new Vector3(x, 0, z)),
      true,
      'centripetal'
    );
    curve.arcLengthDivisions = 2048;
    this.length = curve.getLength();
    this.n = Math.ceil(this.length / 1.6);
    this.ds = this.length / this.n;
    this.path = curve
      .getSpacedPoints(this.n)
      .slice(0, -1)
      .map((v) => ({ x: v.x, z: v.z }));
    this.bounds = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
    const b = this.bounds;
    for (let i = 0; i < this.n; i++) {
      const p = this.path[i],
        a = this.path[mod(i - 1, this.n)],
        c = this.path[(i + 1) % this.n];
      p.yaw = Math.atan2(c.x - a.x, a.z - c.z);
      p.dx = c.x - p.x;
      p.dz = c.z - p.z;
      p.d2 = p.dx ** 2 + p.dz ** 2;
      b.minX = Math.min(p.x, b.minX);
      b.minZ = Math.min(p.z, b.minZ);
      b.maxX = Math.max(p.x, b.maxX);
      b.maxZ = Math.max(p.z, b.maxZ);
    }
    this.cx = (b.maxX + b.minX) / 2;
    this.cz = (b.maxZ + b.minZ) / 2;
    this.gates = Math.round(this.length / 75);
    this.spacing = this.length / this.gates;
    this.clips = [];
    for (let i = 0; i < this.n; i++) {
      const curv = wrap(this.path[(i + 5) % this.n].yaw - this.path[mod(i - 5, this.n)].yaw) / (10 * this.ds);
      this.path[i].curv = curv;
    }
    // Separate outside clipping zones on the tightest bends.
    const candidates = this.path
      .map((p, i) => ({ s: i * this.ds, k: p.curv }))
      .sort((a, b) => Math.abs(b.k) - Math.abs(a.k));
    for (const c of candidates) {
      if (Math.abs(c.k) < 0.014 || c.s < 44 || c.s > this.length - 36) continue;
      if (this.clips.every((other) => Math.abs(other.s - c.s) > 89))
        this.clips.push({ ...c, side: -Math.sign(c.k) });
    }
    this.clips.sort((a, b) => a.s - b.s);
  }
  at(s, offset = 0) {
    const t = mod(s / this.ds, this.n),
      i = Math.floor(t),
      a = this.path[i],
      b = this.path[(i + 1) % this.n];
    const yaw = a.yaw + wrap(b.yaw - a.yaw) * (t - i);
    return {
      x: a.x + a.dx * (t - i) + Math.cos(yaw) * offset,
      z: a.z + a.dz * (t - i) + Math.sin(yaw) * offset,
      yaw,
      k: mix(a.curv, b.curv, t - i),
    };
  }
  nearest(x, z, hint = -1) {
    let best = Infinity,
      index = 0,
      f = 0;
    const scan = (start, size) => {
      for (let j = 0; j < size; j++) {
        const i = (start + j) % this.n,
          p = this.path[i],
          dx = x - p.x,
          dz = z - p.z;
        const q = clamp((dx * p.dx + dz * p.dz) / p.d2);
        const d2 = (dx - p.dx * q) ** 2 + (dz - p.dz * q) ** 2;
        if (d2 < best) {
          best = d2;
          index = i;
          f = q;
        }
      }
    };
    if (hint >= 0) scan(hint - 12 + this.n, 25);
    if (best > (this.half + 6) ** 2) scan(0, this.n);
    const s = (index + f) * this.ds,
      pt = this.at(s),
      rx = Math.cos(pt.yaw),
      rz = Math.sin(pt.yaw);
    return { s, index, rx, rz, offset: (x - pt.x) * rx + (z - pt.z) * rz, ...pt };
  }
  delta(s, last) {
    return mod(s - last + this.length / 2, this.length) - this.length / 2;
  }
}
export const TRACKS = ROUTES.map((r, i) => new Track(i));
// Competitive track selection stays independent of the free-drive venue.
export const PLACES = [...TRACKS, PLAZA];
