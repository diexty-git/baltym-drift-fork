import { BufferAttribute } from 'three';
import { dent, cleanDents } from './damage.js';

// Impacts are expressed in the sprung body's local metres. Keep the roof,
// wheel hubs, glass and steering geometry out of the deformation field.
// Each entry is centre, inverse falloff radii and peak displacement.
function fields(size, bits) {
  const tools = [];
  function add(index, x, y, z, w, h, l, dx, dy, dz) {
    const amount = dent(bits, index);
    if (!amount) return;
    const depth = 0.12 + (0.88 * amount) / 7;
    tools.push({
      beam: index <= 2 || index >= 7,
      side: index === 0 || index === 9 ? 0 : Math.sign(x),
      x,
      y,
      z,
      ix: 1 / w,
      iy: 1 / h,
      iz: 1 / l,
      dx: dx * depth,
      dy: dy * depth,
      dz: dz * depth,
      depth,
      lean: x < 0 ? -0.28 : 0.23,
    });
  }
  add(0, 0, 0.48, size.front, 0.94, 0.57, 0.68, 0, 0.018, 0.082);
  add(9, 0.02, 0.465, size.rear, 0.94, 0.563, 0.695, 0, 0.014, -0.081);
  for (const s of [-1, 1]) {
    const i = Number(s > 0);
    add(1 + i, s * 0.708, 0.562, size.front, 0.548, 0.464, 0.765, -s * 0.053, -0.011, 0.091);
    add(3 + i, s * size.half, 0.552, -0.177, 0.27, 0.369, 0.527, -s * 0.086, 0.011, 0.008 * s);
    add(5 + i, s * size.half, 0.576, 0.73, 0.27, 0.352, 0.461, -s * 0.079, 0.009, -0.011 * s);
    add(7 + i, s * 0.729, 0.564, size.rear, 0.59, 0.465, 0.912, -s * 0.051, -0.013, -0.089);
  }
  return tools;
}

// Smooth compression with an asymmetric fold. Transform the modeller's
// split normals with the inverse transpose of the displacement gradient,
// so reflected highlights buckle but seams and flat faces stay crisp.
export function pressSurface(part, tools) {
  const { position, normal, wear } = part;
  const pos = position.array,
    ns = normal.array;
  if (!part.home) {
    if (!tools.length) return;
    part.home = pos.slice();
    part.normals = ns.slice();
  }
  const base = part.home;
  pos.set(base);
  ns.set(part.normals);
  if (wear) wear.array.fill(0);
  for (const f of tools) {
    const { x, y, z, ix, iy, iz, dx, dy, dz, depth, lean } = f;
    for (let j = 0; j < base.length; j += 3) {
      const w = (base[j + 2] - z) * iz;
      if ((w >= 1 || w <= -1) && (!f.beam || Math.abs(base[j + 2] - z) > 0.74)) continue;
      const u = (base[j] - x) * ix,
        v = (base[j + 1] - y) * iy;
      const rim = 1 - u * u - v * v - w * w;
      // The bumper, grille, licence plate and lamps use different topology.
      // Their common crossmember must transform affinely along its length,
      // otherwise a wide flat lens separates from a finely bevelled bezel.
      // The buckling and the ridge begin *behind* this carrier in the wing.
      if (f.beam) {
        const sign = Math.sign(dz);
        const along = (base[j + 2] - z) * sign;
        if (along > 0.74 || base[j + 1] > 1.01) continue;
        const t = Math.max(0, Math.min(1, (along - 0.135) * 1.7));
        const cap = Math.max(0, Math.min(1, (base[j + 1] - 0.79) * 4.7));
        const yMask = 1 - cap * cap * (3 - 2 * cap);
        const edge = 1 - t * t * (3 - 2 * t);
        const a = f.side ? 0.5 + f.side * base[j] * 0.59 : 0.9 + 0.055 * base[j];
        const tilt = 1 - (base[j + 1] - 0.45) * 0.39;
        const shift = a * tilt * edge * yMask;
        const wave = t * (1 - t);
        const arch = 1 / (1 + (t - 0.35) * (t - 0.35) * 94);
        const buckle = depth * wave * (0.041 + 0.098 * arch);
        pos[j] += dx * shift;
        pos[j + 1] += dy * shift + a * buckle * yMask;
        pos[j + 2] += dz * shift;
        const gx = (f.side ? 0.59 * f.side : 0.055) * tilt * edge * yMask;
        const gy = a * edge * (-0.39 * yMask - tilt * cap * (1 - cap) * 28.2);
        const gz = -a * tilt * sign * 10.2 * yMask * wave;
        const ridgeSlope =
          depth *
          1.7 *
          sign *
          a *
          yMask *
          ((1 - 2 * t) * (0.041 + 0.098 * arch) - 0.098 * 188 * (t - 0.35) * arch * arch * wave);
        const projected =
          (ns[j] * dx + ns[j + 1] * dy + ns[j + 2] * dz) / Math.max(0.4, 1 + gx * dx + gy * dy + gz * dz);
        const nx = ns[j] - projected * gx,
          ny = ns[j + 1] - projected * gy,
          nz = ns[j + 2] - projected * gz - ridgeSlope * ns[j + 1];
        const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        ns[j] = nx * inv;
        ns[j + 1] = ny * inv;
        ns[j + 2] = nz * inv;
        if (wear && rim > 0) wear.array[j / 3] = Math.max(wear.array[j / 3], Math.round(255 * rim * depth));
        continue;
      }
      if (rim <= 0) continue;
      const line = (v + lean * (u + w) + 0.09) * 5.4;
      const ridge = 1 / (1 + line * line);
      const profile = 0.74 + 0.26 * ridge;
      const shift = rim * rim * profile;
      pos[j] += dx * shift;
      pos[j + 1] += dy * shift;
      pos[j + 2] += dz * shift;
      const fold = -2 * 0.26 * 5.4 * rim * rim * line * ridge * ridge;
      const slope = -4 * rim * profile;
      const gx = (slope * u + lean * fold) * ix,
        gy = (slope * v + fold) * iy,
        gz = (slope * w + lean * fold) * iz;
      const correction =
        (ns[j] * dx + ns[j + 1] * dy + ns[j + 2] * dz) / Math.max(0.245, 1 + gx * dx + gy * dy + gz * dz);
      const nx = ns[j] - gx * correction,
        ny = ns[j + 1] - gy * correction,
        nz = ns[j + 2] - gz * correction;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      ns[j] = nx * inv;
      ns[j + 1] = ny * inv;
      ns[j + 2] = nz * inv;
      if (wear) wear.array[j / 3] = Math.max(wear.array[j / 3], Math.round(255 * rim * depth));
    }
  }
  position.needsUpdate = normal.needsUpdate = true;
  if (wear) wear.needsUpdate = true;
  if (!tools.length) {
    part.home = part.normals = null;
  }
}

// No animation, vertex scan or buffer uploads on undamaged frames. A
// distant car can acquire its close-up meshes after a hit has happened.
export class Pressings {
  constructor(size, paint) {
    this.size = size;
    this.paint = paint;
    this.parts = [];
    this.bits = 0;
  }
  attach(mesh) {
    const g = mesh.geometry;
    const { position, normal } = g.attributes;
    if (!position || !normal) return;
    const part = { position, normal };
    if (mesh.material === this.paint) {
      part.wear = new BufferAttribute(new Uint8Array(position.count), 1, true);
      g.setAttribute('wear', part.wear);
    }
    this.parts.push(part);
    if (this.bits) pressSurface(part, fields(this.size, this.bits));
  }
  set(bits) {
    bits = cleanDents(bits);
    if (this.bits === bits) return;
    this.bits = bits;
    const tools = fields(this.size, bits);
    for (const part of this.parts) pressSurface(part, tools);
  }
}
