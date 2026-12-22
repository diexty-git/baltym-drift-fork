import { strike } from './damage.js';
import { clamp } from './math.js';

// Body dimensions include the bumper strips. The simulation origin is the
// centre of mass, while the bumper midpoint depends on axle load distribution.
const W = 0.845;
function hull(car, dt = 0) {
  const yaw = car.yaw + (car.r || 0) * dt,
    s = Math.sin(yaw),
    c = Math.cos(yaw);
  const mid = car.spec?.bodyOffset || 0;
  return {
    x: car.x - s * mid + (dt ? car.vx * dt : 0),
    z: car.z + c * mid + (dt ? car.vz * dt : 0),
    s,
    c,
    half: (car.spec?.bodyLength ?? 4.13) * 0.5,
  };
}
function extent(h, x, z) {
  return h.half * Math.abs(x * h.s - z * h.c) + W * Math.abs(x * h.c + z * h.s);
}

// The most separating of the four body axes gives a stable side of
// contact. Positive separation means the two rectangles are disjoint.
function axis(a, b) {
  let gap = -Infinity,
    nx = 0,
    nz = 0;
  const x = b.x - a.x,
    z = b.z - a.z;
  for (let i = 0; i < 4; i++) {
    const h = i < 2 ? a : b;
    const u = i % 2 ? h.c : h.s,
      v = i % 2 ? h.s : -h.c;
    const along = x * u + z * v;
    const delta = Math.abs(along) - extent(a, u, v) - extent(b, u, v);
    if (delta > gap) {
      gap = delta;
      const sign = along < 0 ? -1 : 1;
      nx = u * sign;
      nz = v * sign;
    }
  }
  return { gap, nx, nz };
}
export function clearance(a, b, dt = 0) {
  return axis(hull(a, dt), hull(b, dt)).gap;
}
function cornerDistance(a, b) {
  let best = Infinity;
  for (let i = 0; i < 4; i++) {
    const nose = i < 2 ? -a.half : a.half,
      side = i % 2 ? -W : W;
    const dx = a.x - b.x + a.s * nose + a.c * side,
      dz = a.z - b.z - a.c * nose + a.s * side;
    const u = Math.max(0, Math.abs(dx * b.s - dz * b.c) - b.half);
    const v = Math.max(0, Math.abs(dx * b.c + dz * b.s) - W);
    best = Math.min(best, u * u + v * v);
  }
  return best;
}
export function bodyGap(a, b) {
  const A = hull(a),
    B = hull(b);
  return axis(A, B).gap > 0 ? Math.sqrt(Math.min(cornerDistance(A, B), cornerDistance(B, A))) : 0;
}
function pointSpeed(car, rx, rz, x, z) {
  return car.vx * x + car.vz * z + (rx * z - rz * x) * (car.r || 0);
}
function impulse(car, x, z, rx, rz, closing) {
  const mass = car.spec.mass;
  car.vx += x / mass;
  car.vz += z / mass;
  car.r = clamp(car.r + ((rx * z - rz * x) * 0.68) / car.spec.inertia, -3.4, 3.4);
  const s = Math.sin(car.yaw),
    c = Math.cos(car.yaw);
  car.u = s * car.vx - c * car.vz;
  car.v = c * car.vx + s * car.vz;
  car.speed = Math.hypot(car.vx, car.vz);
  car.beta = Math.atan2(-car.v, Math.max(0.5, Math.abs(car.u)));
  if (car.rollV === undefined) return;
  car.rollV += clamp((x * c + z * s) / mass, -4, 4) * 0.066;
  car.pitchV += clamp((x * s - z * c) / mass, -4, 4) * 0.043;
  car.impact = Math.max(car.impact, clamp(closing * 0.116));
  car.nudge = Math.max(car.nudge || 0, clamp(closing * 0.25));
}

// Resolve one local contact. Both vehicles have mass and yaw inertia. A
// tangent impulse produces a small rub while keeping parallel slides intact.
// With a network pose the peer independently resolves its own half of the hit.
export function collide(a, b, remote = false) {
  if (!b || b.finished || b.stale || (a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 25) return null;
  const A = hull(a),
    B = hull(b);
  const { gap, nx, nz } = axis(A, B);
  if (gap >= 0) return null;
  const dx = B.x - A.x,
    dz = B.z - A.z;
  const tx = -nz,
    tz = nx;
  const u = dx * tx + dz * tz,
    rA = extent(A, tx, tz),
    rB = extent(B, tx, tz);
  const lo = Math.max(-rA, u - rB),
    hi = Math.min(rA, u + rB);
  // With broad contact along the doors the resultant load lies between
  // the two axles. Applying it at the centre of the long boot instead
  // would kick two parallel cars sideways on every rubbing contact.
  const load = ((a.x + b.x) * 0.5 - A.x) * tx + ((a.z + b.z) * 0.5 - A.z) * tz;
  const overlap = hi - lo;
  const door = clamp((overlap - 2.15) / 1.3);
  const tangent = (lo + hi) * 0.5 * (1 - door) + door * clamp(load, lo, hi);
  const normal = extent(A, nx, nz) + gap * 0.5;
  const x = A.x + nx * normal + tx * tangent,
    z = A.z + nz * normal + tz * tangent;
  const xA = x - a.x,
    zA = z - a.z,
    xB = x - b.x,
    zB = z - b.z;
  const fixed = remote && b.parked;
  const aMass = 1 / a.spec.mass,
    bMass = fixed ? 0 : 1 / (b.spec?.mass || 1050);
  const aRot = 0.68 / a.spec.inertia,
    bRot = fixed ? 0 : 0.68 / (b.spec?.inertia || 1300);
  const relative = (x, z) => pointSpeed(a, xA, zA, x, z) - pointSpeed(b, xB, zB, x, z);
  const effective = (x, z) => aMass + bMass + (xA * z - zA * x) ** 2 * aRot + (xB * z - zB * x) ** 2 * bRot;
  const closing = Math.max(0, relative(nx, nz));
  const depth = -gap;
  // For a late packet a large jump is almost always a return to the track.
  // Separate without firing a car out of an existing pile-up.
  const limit = remote ? 8 : 24;
  const j = ((1 + 0.085 * clamp(closing / 3)) * Math.min(limit, closing)) / effective(nx, nz);
  const shear = relative(tx, tz);
  const jt = clamp(shear / effective(tx, tz), -0.15 * j, 0.15 * j);
  const rub = clamp(Math.abs(shear) * 0.34);
  a.scrape = Math.max(a.scrape || 0, rub);
  if (!remote) b.scrape = Math.max(b.scrape || 0, rub);
  const jx = nx * j + tx * jt,
    jz = nz * j + tz * jt;
  const amount = depth + 0.002;
  const portion = fixed
    ? amount
    : remote
      ? Math.min(amount * 0.62, 0.095)
      : (amount * aMass) / (aMass + bMass);
  a.x -= nx * portion;
  a.z -= nz * portion;
  b.x += nx * (amount - portion);
  b.z += nz * (amount - portion);
  if (j > 0) {
    // Project the common contact patch onto each body's own axes before
    // separation. Ignore deep prediction corrections and parked victims.
    if (closing > 3.65 && (!remote || depth < 0.46)) {
      const ax = x - A.x,
        az = z - A.z;
      strike(a, closing, ax * A.c + az * A.s, ax * A.s - az * A.c);
      if (!remote) {
        const bx = x - B.x,
          bz = z - B.z;
        strike(b, closing, bx * B.c + bz * B.s, bx * B.s - bz * B.c);
      }
    }
    impulse(a, -jx, -jz, xA, zA, closing);
    if (b.spec && !fixed) impulse(b, jx, jz, xB, zB, closing);
    // Suppress replay of a bumper impulse. Sustained door rubs keep
    // following the other driver's live steering and lateral tyre force.
    if (
      remote &&
      Math.abs(nx * B.s - nz * B.c) > 0.55 &&
      j * bMass > 0.42 &&
      Number.isFinite(b.predictedTo) &&
      (b.hitAt === undefined || b.predictedTo - b.hitAt >= 280)
    )
      b.hitAt = b.predictedTo;
  }
  return { closing, depth, x, z };
}

// Recover behind the best checkpoint. Try multiple lanes and look a short
// distance ahead, so a fast follower is not surprised by a stationary car.
export function recoverySpot(track, distance, spec, others) {
  let best = null,
    room = -Infinity;
  for (const back of [0, 7, 14]) {
    for (const side of [0, 3, -3, 6, -6]) {
      const s = distance - back;
      const spot = track.at(s, side);
      const probe = { ...spot, spec, vx: 3 * Math.sin(spot.yaw), vz: -3 * Math.cos(spot.yaw) };
      let space = Infinity;
      for (const car of others) {
        if (car.stale || car.finished) continue;
        space = Math.min(
          space,
          clearance(probe, car),
          clearance(probe, car, 0.25),
          clearance(probe, car, 0.5)
        );
      }
      if (space >= 1.08) return { spot, s };
      if (space > room) {
        best = { spot, s };
        room = space;
      }
    }
  }
  return best;
}
