import { Batch, matte } from './geometry.js';
import { receiveLamps } from './lights.js';
import { castSun } from './sun-shadow.js';
import { clamp } from './math.js';
import { SLALOM } from './plaza.js';
import { DynamicDrawUsage } from 'three';

// The flexible markers share one draw call. The foot stays bolted to the ice.
// Contact rotates the upper cone away from the bumper. The damped spring
// flexes back a little past centre after the rear tyres clear the base.
export function flexibleCones(art, maps, markers = SLALOM) {
  const b = new Batch(receiveLamps(matte(), maps.ice));
  const cones = markers.map(({ x, z, scale }) => {
    const start = b.p.length / 3;
    const k = scale || 1;
    const base = scale ? 0.068 * k : 0.086;
    const height = scale ? 0.141 * k : 0.188;
    const radius = scale ? 0.144 * k : 0.211;
    const taper = scale ? 0.04 * k : 0.046;
    const width = scale ? 0.35 * k : 0.595;
    art.shade(x, z, width * 2.44, width * 2.15);
    art.plain.box(x, base * 0.56, z, width, base, width, 0x181e29);
    for (let i = 0; i < (scale ? 3 : 4); i++) {
      const r = radius - i * taper;
      b.pipe(
        [x, base + i * height, z],
        [x, base + (i + 1) * height, z],
        r,
        (i + (scale ? 1 : 0)) % 2 ? 0xff4211 : 0xfff6e7,
        scale ? 8 : 10,
        r - taper
      );
    }
    return { x, z, base, start, end: b.p.length / 3, lean: 0, velocity: 0, dx: 0, dz: 1 };
  });
  const mesh = castSun(b.finish(art.root));
  const { position, normal } = mesh.geometry.attributes;
  position.setUsage(DynamicDrawUsage);
  normal.setUsage(DynamicDrawUsage);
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
      y -= q.base;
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
      y = Math.max(0.024, y + q.base);
      z += q.z;
    }
    attr.setXYZ(i, x, y, z);
  }
  return (dt, driver, others, cut) => {
    let changed = false;
    for (const q of cones) {
      const prev = q.lean;
      let pressed = contact(q, driver);
      for (let i = 0; !pressed && i < others.length; i++) pressed = contact(q, others[i]);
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
      position.addUpdateRange(q.start * 3, (q.end - q.start) * 3);
      normal.addUpdateRange(q.start * 3, (q.end - q.start) * 3);
    }
    if (changed) position.needsUpdate = normal.needsUpdate = true;
  };
}
