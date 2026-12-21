import { Batch, matte } from './geometry.js';
import { receiveLamps } from './lights.js';
import { castSun } from './sun-shadow.js';
import { clamp } from './math.js';
import { SLALOM } from './plaza.js';

// Nine soft bollards share one draw call. The foot stays bolted to the ice.
// Contact rotates the upper cone away from the bumper. The damped spring
// flexes back a little past centre after the rear tyres clear the base.
export function flexibleCones(art, maps) {
  const b = new Batch(receiveLamps(matte(), maps.ice));
  const cones = SLALOM.map(({ x, z }) => {
    const start = b.p.length / 3;
    art.shade(x, z, 1.4, 1.2);
    art.plain.box(x, 0.051, z, 0.595, 0.086, 0.595, 0x181e29);
    for (let i = 0; i < 4; i++) {
      const r = 0.211 - i * 0.046;
      b.pipe(
        [x, 0.086 + i * 0.188, z],
        [x, 0.274 + i * 0.188, z],
        r,
        i % 2 ? 0xff4211 : 0xfff6e7,
        10,
        r - 0.046
      );
    }
    return { x, z, start, end: b.p.length / 3, lean: 0, velocity: 0, dx: 0, dz: 1 };
  });
  const mesh = castSun(b.finish(art.root));
  const { position, normal } = mesh.geometry.attributes;
  const pos = position.array.slice(),
    norm = normal.array.slice();
  mesh.geometry.boundingSphere.radius += 1;
  function contact(q, c) {
    const x = q.x - c.x,
      z = q.z - c.z;
    if (Math.abs(x) > 3 || Math.abs(z) > 3) return false;
    const s = Math.sin(c.yaw),
      co = Math.cos(c.yaw);
    const a = x * s - z * co + (c.spec?.bodyOffset || 0),
      side = x * co + z * s;
    if (Math.abs(a) > (c.spec?.bodyLength || 4.14) * 0.5 + 0.13 || Math.abs(side) > 0.98) return false;
    if (q.lean < 0.15) {
      const speed = Math.hypot(c.vx, c.vz);
      q.dx = speed > 0.4 ? c.vx / speed : s;
      q.dz = speed > 0.4 ? c.vz / speed : -co;
      q.velocity = Math.max(q.velocity, Math.min(31, 9 + speed));
    }
    return true;
  }
  function bend(q, attr, src, i, isPoint) {
    let x = src[i * 3],
      y = src[i * 3 + 1],
      z = src[i * 3 + 2];
    if (isPoint) {
      x -= q.x;
      y -= 0.086;
      z -= q.z;
    }
    const f = x * q.dx + z * q.dz;
    const si = Math.sin(q.lean),
      co = Math.cos(q.lean);
    const shift = f * (co - 1) + y * si;
    x += shift * q.dx;
    z += shift * q.dz;
    y = y * co - f * si;
    if (isPoint) {
      x += q.x;
      y = Math.max(0.024, y + 0.086);
      z += q.z;
    }
    attr.setXYZ(i, x, y, z);
  }
  return (dt, driver, others, cut) => {
    let changed = false;
    for (const q of cones) {
      const prev = q.lean;
      const pressed = contact(q, driver) || others.some((c) => contact(q, c));
      if (cut) {
        q.lean = pressed ? 1.48 : 0;
        q.velocity = 0;
      }
      if (!pressed && !prev && q.lean === 0) continue;
      const target = pressed ? 1.48 : 0;
      const steps = Math.ceil(dt * 120);
      for (let step = 0; step < steps; step++) {
        const h = dt / steps;
        q.velocity += ((target - q.lean) * (pressed ? 1150 : 138) - q.velocity * (pressed ? 46 : 11)) * h;
        q.lean = clamp(q.lean + q.velocity * h, -0.38, 1.52);
      }
      if (!pressed && Math.abs(q.lean) < 0.003 && Math.abs(q.velocity) < 0.025) q.lean = q.velocity = 0;
      if (prev === q.lean) continue;
      changed = true;
      for (let i = q.start; i < q.end; i++) {
        bend(q, position, pos, i, true);
        bend(q, normal, norm, i, false);
      }
    }
    if (changed) position.needsUpdate = normal.needsUpdate = true;
  };
}
