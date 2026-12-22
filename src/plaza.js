import { strike } from './damage.js';
import { mod, clamp } from './math.js';
import { clearance } from './contact.js';

export const PLAZA_SIZE = 20;
export const VOICES = 4;
export const LOT_ID = 4;
export const RINGS = [
  { x: -116, z: -1, r: 32 },
  { x: 116, z: -1, r: 32 },
];
export const SLALOM = Array.from({ length: 9 }, (_, i) => ({ x: (i - 4) * 22, z: -89 + (i % 2 ? 6 : -6) }));

// Two fans of parking bays: new friends appear beside the organiser, with
// the driving direction pointing away from the gathering and onto the lake.
export function bay(slot) {
  const i = Math.floor(slot / 2),
    side = slot % 2 ? 1 : -1;
  // Leave the two gantry supports in the gaps between parking groups.
  // Aim only slightly inward so a straight launch stays clear all the
  // way across the lake, even when all 20 drivers leave at once.
  const x = side * (3.05 + i * 4.1 + (i >= 3 ? 4.5 : 0) + (i >= 6 ? 3.5 : 0));
  return { x, z: 122 - x * x * 0.0039, yaw: -Math.atan(0.002 * x) };
}
export const BAYS = Array.from({ length: PLAZA_SIZE }, (_, i) => bay(i));
// Reserve the second row for cases where someone is visiting another bay.
export const PARKING = [...BAYS, ...BAYS.map((p) => ({ ...p, z: p.z + 7.5 }))];
export function parkingSpot(slot, spec, others = []) {
  const spots = PARKING.map(
    (p, i) => PARKING[((i + slot) % PLAZA_SIZE) + (i >= PLAZA_SIZE ? PLAZA_SIZE : 0)]
  );
  let best = spots[0],
    space = -Infinity;
  for (const spot of spots) {
    const probe = { ...spot, vx: 0, vz: 0, spec };
    let gap = Infinity;
    for (const c of others) {
      if (c.stale || c.finished || Math.hypot(c.x - spot.x, c.z - spot.z) > 32) continue;
      for (const dt of [0, 0.2, 0.4, 0.6]) gap = Math.min(gap, clearance(probe, c, dt));
    }
    if (gap >= 1.25) return spot;
    if (gap > space) {
      best = spot;
      space = gap;
    }
  }
  return best;
}
export function areaName(x, z) {
  if (Math.abs(x) < 57 && z > 101) return 'Стоянка';
  if (z < -69 && Math.abs(x) < 106) return 'Змейка';
  for (const p of RINGS)
    if (Math.hypot(x - p.x, z - p.z) < 46) return p.x < 0 ? 'Западный круг' : 'Восточный круг';
  return 'Свободный лёд';
}

// This is a filled, rounded rectangle. Distance measures penetration of
// its outer bank only. There is no inner wall, centreline or mandatory gate.
const X = 200,
  Z = 140,
  R = 44,
  A = X - R,
  B = Z - R;
const span = 2 * A + 2 * B + Math.PI * R;
const edge = (s) => {
  s = mod(s, span * 2);
  const side = s >= span ? -1 : 1;
  s %= span;
  let x, z, yaw;
  if (s < 2 * A) {
    x = -A + s;
    z = -Z;
    yaw = Math.PI / 2;
  } else if (s < 2 * A + (Math.PI * R) / 2) {
    const q = (s - 2 * A) / R;
    x = A + R * Math.sin(q);
    z = -B - R * Math.cos(q);
    yaw = Math.PI / 2 + q;
  } else if (s < span - (Math.PI * R) / 2) {
    x = X;
    z = -B + s - 2 * A - (Math.PI * R) / 2;
    yaw = Math.PI;
  } else {
    const q = Math.PI / 2 - (span - s) / R;
    x = A + R * Math.cos(q);
    z = B + R * Math.sin(q);
    yaw = Math.PI + q;
  }
  return {
    x: x * side,
    z: z * side,
    rx: Math.sin(yaw - Math.PI / 2) * side,
    rz: -Math.cos(yaw - Math.PI / 2) * side,
    yaw: yaw + (side < 0 ? Math.PI : 0),
  };
};
function nearest(x, z) {
  const dx = x - clamp(x, -A, A),
    dz = z - clamp(z, -B, B),
    d = Math.hypot(dx, dz);
  let rx, rz, sd;
  if (d > 0) {
    rx = dx / d;
    rz = dz / d;
    sd = d - R;
  } else if (X - Math.abs(x) < Z - Math.abs(z)) {
    rx = x < 0 ? -1 : 1;
    rz = 0;
    sd = Math.abs(x) - X;
  } else {
    rx = 0;
    rz = z < 0 ? -1 : 1;
    sd = Math.abs(z) - Z;
  }
  return {
    x: x - sd * rx,
    z: z - sd * rz,
    rx,
    rz,
    offset: Z + sd,
    yaw: Math.atan2(-rz, -rx),
    s: 0,
    index: 0,
    k: 0,
  };
}
const count = Math.ceil((2 * span) / 1.65);
export const PLAZA = {
  id: LOT_ID,
  arena: true,
  name: 'Большой лёд',
  width: X * 2,
  depth: Z * 2,
  half: Z,
  radius: R,
  cx: 0,
  cz: 0,
  bounds: { minX: -X, minZ: -Z, maxX: X, maxZ: Z },
  spacing: 44,
  theme: 2,
  goals: [],
  clips: [],
  length: span * 2,
  n: count,
  ds: (span * 2) / count,
  path: Array.from({ length: count }, (_, i) => edge((i * 2 * span) / count)),
  nearest,
  edge,
  spawn: bay,
  parkingSpot,
  at(s, offset = 0) {
    const a = edge(s);
    return { ...a, x: a.x + offset * a.rx, z: a.z + offset * a.rz, k: 0 };
  },
  delta(s, t) {
    return mod(s - t + span, 2 * span) - span;
  },
};

export const GATE_Z = 96;
export const GATE_X = 13;
export const GATE_POSTS = [-1, 1].flatMap((s) => [
  { x: s * GATE_X, z: GATE_Z, r: 0.82 },
  { x: s * 52, z: GATE_Z + 2, r: 0.83 },
]);
export const ISLANDS = [...GATE_POSTS, ...RINGS.map((p) => ({ x: p.x, z: p.z, r: 1.37 }))];

// Nearest point on a turned car against the tyre stacks protecting the supports.
// The hit transfers yaw at the actual contact point instead of reversing the car.
export function pressPost(c) {
  let depth = 0;
  for (const pole of ISLANDS) {
    const dx = pole.x - c.x,
      dz = pole.z - c.z;
    if (Math.abs(dx) > 4.2 || Math.abs(dz) > 4.2) continue;
    const s = Math.sin(c.yaw),
      k = Math.cos(c.yaw);
    const u = dx * s - dz * k + c.spec.bodyOffset,
      v = dx * k + dz * s;
    const h = c.spec.bodyLength * 0.5 - 0.09,
      side = 0.746;
    let a = u - clamp(u, -h, h),
      b = v - clamp(v, -side, side);
    let d = Math.hypot(a, b);
    const pen = pole.r + 0.09 - d;
    if (pen <= 0) continue;
    if (d < 0.0001) {
      a = 0;
      b = v < 0 ? -1 : 1;
      d = 1;
    }
    const nx = (a * s + b * k) / d,
      nz = (-a * k + b * s) / d;
    c.x -= nx * pen;
    c.z -= nz * pen;
    const lever = dx * nz - dz * nx;
    const speed = c.vx * nx + c.vz * nz + c.r * lever;
    if (speed > 0) {
      const rot = (0.63 * c.spec.mass) / c.spec.inertia;
      const impulse = (speed * 1.12) / (1 + lever * lever * rot);
      c.vx -= nx * impulse;
      c.vz -= nz * impulse;
      c.r = clamp(c.r - impulse * rot * lever, -3.4, 3.4);
      c.impact = Math.max(c.impact, clamp(speed / 8));
      strike(c, speed, v, u);
      c.scrape = Math.max(c.scrape || 0, clamp(Math.abs(c.vx * nz - c.vz * nx) * 0.15));
    }
    depth = Math.max(depth, pen, speed * 0.052);
  }
  return depth;
}
