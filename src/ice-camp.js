// Small winter fishing camps on the open lake, beyond the ploughed bends.
// Reject sites close to any arm of a course, including a nearby switchback.
export function campSites(track) {
  const result = [];
  for (let i = 2; i < track.gates; i += 2) {
    const s = (i - 0.12) * track.spacing;
    const pt = track.at(s);
    const outward =
      Math.sign((pt.x - track.cx) * Math.cos(pt.yaw) + (pt.z - track.cz) * Math.sin(pt.yaw)) || 1;
    for (const side of [outward, -outward]) {
      const site = track.at(s, side * (track.half + 15 + ((i * 11) % 16)));
      if (Math.hypot(site.x - track.cx, site.z - track.cz) > 181) continue;
      const lane = track.nearest(site.x, site.z);
      if (lane.s < 34 || track.length - lane.s < 18) continue;
      if (Math.hypot(site.x - lane.x, site.z - lane.z) < track.half + 13) continue;
      if (result.some(({ x, z }) => Math.hypot(site.x - x, site.z - z) < 63)) continue;
      result.push({ ...site, side });
      break;
    }
  }
  return result;
}

// Fold-out insulated tents, hand auger, sled and rods. The camp shares the
// existing opaque and emissive batches, with no lights or separate textures.
export function lakeCamps(track, { plain, lit, shade }, theme) {
  const graphite = 0x243044,
    band = 0xf6f3e7,
    steel = 0x75828a;
  for (const [index, site] of campSites(track).entries()) {
    const { x, z, yaw, side } = site;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const p = (u, y, v) => [x + u * s + v * c * side, y - 0.061, z - u * c + v * s * side];
    const pipe = (a, b, r, col) => plain.pipe(p(...a), p(...b), r, col, 5);
    const box = (u, y, v, w, h, d, col) => plain.box(...p(u, y, v), d, h, w, col, [0, -yaw, 0]);
    const shadow = (u, v, w, d) => {
      const [px, , pz] = p(u, 0, v);
      shade(px, pz, w, d, -0.051);
    };
    function tent(left, back, k, cloth) {
      const corner = (a, h, r) => p(left + a * k, h * k, back + r * k);
      const half = 1.44;
      const frame = [
        [-half, -half],
        [half, -half],
        [half, half],
        [-half, half],
      ];
      const peak = corner(0, 2.57, 0);
      shadow(left, back, 6.25 * k, 6 * k);
      for (let i = 0; i < 4; i++) {
        const [a, b] = frame[i],
          [d, e] = frame[(i + 1) % 4];
        const at = (t, y, r) => corner((a + (d - a) * t) * r, y, (b + (e - b) * t) * r);
        plain.quad(at(0, 0, 1.13), at(1, 0, 1.13), at(1, 0.24, 1), at(0, 0.24, 1), graphite);
        plain.quad(at(0, 0.24, 1), at(1, 0.24, 1), at(1, 0.54, 0.98), at(0, 0.54, 0.98), cloth);
        const hub = at(0.5, 1.33, 1.079);
        const rim = [at(0, 0.54, 0.98), at(1, 0.54, 0.98), at(1, 2.04, 0.858), at(0, 2.04, 0.858)];
        for (let j = 0; j < 4; j++) {
          const next = rim[(j + 1) % 4];
          plain.tri(rim[j], next, hub, j % 2 ? band : 0xd8e0e5);
          plain.pipe(rim[j], hub, 0.013 * k, steel, 4);
        }
        const topL = at(0, 2.17, 0.795),
          topR = at(1, 2.17, 0.795);
        plain.quad(rim[3], rim[2], topR, topL, cloth);
        plain.tri(topL, topR, peak, 0xe9eff2);
        plain.pipe(at(0, 2.04, 0.858), at(0, 0.02, 1.68), 0.011, graphite, 4);
        plain.pipe(at(0, 0.23, 1), at(0, 2.04, 0.858), 0.023 * k, cloth, 5);
        const window = (target, w, y, y2, col) =>
          target.quad(
            at(0.5 - w, y, 1.099),
            at(0.5 + w, y, 1.099),
            at(0.5 + w, y2, 1.059),
            at(0.5 - w, y2, 1.059),
            col
          );
        window(plain, 0.161, 1.28, 1.78, graphite);
        window(lit, 0.136, 1.329, 1.74, theme === 3 ? 0xffba5e : theme === 2 ? 0xffd99a : 0x8798a3);
      }
      const vent = corner(-0.7, 2.32, 0.65);
      plain.pipe(vent, corner(-0.7, 3.09, 0.65), 0.056 * k, graphite, 6);
      plain.pipe(corner(-0.7, 3.015, 0.65), corner(-0.7, 3.13, 0.65), 0.115 * k, steel, 6);
    }
    const cloth = [0xee581f, 0x1c8090, 0xf3a726, 0x23609c][index % 4];
    tent(0, 0, 1, cloth);
    if (!(index % 2)) tent(-4.47, 2.44, 0.78, 0x296794);
    // Low sled towing a tackle box, with a tow line. The steel auger has
    // a helical bit and two offset handles above its shaft.
    shadow(3.61, 0.41, 2.81, 2.54);
    box(3.61, 0.117, 0.41, 1.82, 0.207, 0.66, graphite);
    box(3.36, 0.351, 0.41, 0.67, 0.36, 0.48, cloth);
    box(3.36, 0.557, 0.41, 0.69, 0.08, 0.51, band);
    for (const sign of [-1, 1]) {
      pipe([4.51, 0.125, 0.41 + sign * 0.29], [5.67, 0.014, 0.64], 0.016, steel);
      pipe([2.76, 0.218, 0.41 + sign * 0.23], [3.66, 1.21, 0.41 + sign * 0.31], 0.014, graphite);
    }
    pipe([2.93, 0.0, -1.06], [2.93, 1.68, -1.06], 0.028, steel);
    for (let j = 0; j < 9; j++)
      pipe([2.84, 0.063 * j, -1.06], [3.02, 0.063 * j + 0.046, -1.06], 0.038, 0x226aa2);
    pipe([2.93, 1.36, -1.06], [3.21, 1.36, -1.06], 0.017, graphite);
    pipe([3.21, 1.31, -1.06], [3.21, 1.5, -1.06], 0.031, cloth);
    // Two padded boots and a seated angler looking over the hole.
    const suit = index % 2 ? 0x5c7359 : 0x284c77;
    shadow(-2.84, -1.56, 2.26, 1.65);
    box(-2.84, 0.22, -1.52, 0.49, 0.45, 0.39, graphite);
    for (const j of [-1, 1]) {
      const a = -2.84 + j * 0.13;
      pipe([a, 0.48, -1.51], [a, 0.45, -1.86], 0.109, suit);
      pipe([a, 0.45, -1.86], [a, 0.09, -1.95], 0.101, graphite);
      box(a, 0.065, -2.027, 0.176, 0.142, 0.325, graphite);
      pipe([a, 0.958, -1.59], [a, 0.693, -1.946], 0.089, suit);
    }
    pipe([-2.84, 0.51, -1.52], [-2.84, 1.004, -1.651], 0.233, suit);
    pipe([-2.84, 1.014, -1.67], [-2.84, 1.219, -1.727], 0.152, graphite);
    pipe([-2.84, 1.179, -1.71], [-2.84, 1.277, -1.72], 0.153, cloth);
    pipe([-2.706, 0.73, -1.94], [-2.6, 0.59, -2.66], 0.009, graphite);
  }
}
