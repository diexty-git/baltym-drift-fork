import { Color } from 'three';

// Evaluated in Blender and packed by scripts/blender/press.py. Each section
// belongs to a mask of cars. No skeletal transforms, extra materials or
// draw calls are needed: we append to the usual batches on assembly.
const surfaces = ['paint', 'trim', 'metal', 'emissive', 'brakes', 'reversing', 'beam'];
const linear = Float32Array.from(
  { length: 256 },
  (_, i) => new Color().setRGB(i / 255, 0, 0).convertSRGBToLinear().r
);
export function readPanels(bytes, service = false) {
  const v = new DataView(bytes);
  if (v.getUint32(0) !== (service ? 0x42415931 : 0x424c5432)) throw new Error('Unknown panel library');
  const cars = [[], [], [], [], []];
  let p = 6;
  for (let n = v.getUint16(4, true); n > 0; n--) {
    const mask = v.getUint8(p),
      kind = v.getUint8(p + 1),
      flags = v.getUint8(p + 2);
    const count = v.getUint16(p + 3, true),
      length = v.getUint16(p + 5, true);
    const section = v.getUint8(p + 7);
    p += 8;
    const start = p,
      indices = p + 14 * count;
    p = indices + length * 2;
    if (
      p > v.byteLength ||
      !count ||
      !length ||
      length % 3 ||
      !surfaces[kind] ||
      (service ? section < 40 || section > 66 : !section || section > 33) ||
      mask < 1 ||
      mask > 7 ||
      flags >> 2 > (service ? 1 : 6) ||
      (flags >> 2 === 6 && section !== 2 && section !== 23) ||
      (service && kind > 2)
    )
      throw new Error('Broken panel');
    for (let i = start + 6; i < indices; i += 14)
      if (!(v.getUint8(i) | v.getUint8(i + 1) | v.getUint8(i + 2))) throw new Error('Missing normal');
    const part = {
      v,
      kind: surfaces[kind],
      section,
      joint: flags >> 2,
      flags: flags & 3,
      count,
      length,
      start,
      indices,
    };
    for (let i = 0; i < length; i++)
      if (v.getUint16(indices + 2 * i, true) >= count) throw new Error('Broken index');
    for (let i = 0; i < 3; i++) if (mask & (1 << i)) cars[i].push(part);
  }
  const required = service ? surfaces.slice(0, 3) : surfaces;
  const joints = service ? [0, 1] : [0, 1, 2, 3, 4, 5, 6];
  if (
    p !== v.byteLength ||
    cars.slice(0, 3).some(
      (car) =>
        required.some((k) => !car.some((part) => part.kind === k)) ||
        joints.some((id) => !car.some((part) => part.joint === id))
    )
  )
    throw new Error('Incomplete panel library');
  // 21004 is a separate vehicle profile but shares the exact 2104 body assets.
  cars[3] = cars[2];
  // Experimental E36 profile temporarily reuses the 2106 sedan body assets.
  cars[4] = cars[1];
  return cars;
}

export function fitPanels(b, parts, closeTandem = false) {
  const bulb = new Color(b.cfg.lights === 1 ? 0xd2eeff : 0xffdfa0);
  for (const { v, kind, section, joint, flags, count, length, start, indices } of parts) {
    if ((flags & 1 && b.low && !closeTandem) || (flags & 2 && b.cfg.vinyl === 2)) continue;
    const isLamp = kind === 'beam';
    const group = b.piece?.(joint, section) ?? b;
    const dst = isLamp ? group.emissive : group[kind];
    const base = dst.p.length / 3;
    let p = start;
    for (let i = 0; i < count; i++, p += 14) {
      dst.p.push(v.getInt16(p, true) / 1e4, v.getInt16(p + 2, true) / 1e4, v.getInt16(p + 4, true) / 1e4);
      const x = v.getInt8(p + 6),
        y = v.getInt8(p + 7),
        z = v.getInt8(p + 8),
        k = 1 / Math.sqrt(x * x + y * y + z * z);
      dst.n.push(x * k, y * k, z * k);
      if (isLamp) dst.col.push(bulb.r, bulb.g, bulb.b);
      else dst.col.push(linear[v.getUint8(p + 9)], linear[v.getUint8(p + 10)], linear[v.getUint8(p + 11)]);
      dst.uv.push(v.getUint8(p + 12) / 255, v.getUint8(p + 13) / 255);
    }
    for (let i = 0; i < length; i++) dst.idx.push(base + v.getUint16(indices + 2 * i, true));
  }
}

// Never delay an invitation or fail startup over a cosmetic resource. Old
// WebViews, an offline cache miss or a truncated update retain the JS panels.
export async function loadCoachwork(service = false, retry = false) {
  if (typeof DecompressionStream !== 'function') return null;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 7500);
  try {
    const url = service
      ? new URL('./service-bay.bin', import.meta.url)
      : new URL('./coachwork.bin', import.meta.url);
    if (retry) url.searchParams.set('retry', '1');
    const res = await fetch(url, { signal: abort.signal, cache: retry ? 'reload' : 'default' });
    if (!res.ok || !res.body) return null;
    const stream = res.body.pipeThrough(new DecompressionStream('gzip'));
    return readPanels(await new Response(stream).arrayBuffer(), service);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
