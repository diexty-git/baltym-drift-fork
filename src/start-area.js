// All service park objects share the existing route buffers. Axes are across
// the track, vertical and along the straight in metres.
const ink = 0x111f30,
  white = 0xf3f5ff,
  orange = 0xfa481d,
  dark = 0x273349,
  alloy = 0xabb9c7;

export function servicePark(t, { plain, lit, banner, shade, flag, tires }) {
  const origin = t.at(18, -t.half - 9.5);
  const c = Math.cos(origin.yaw),
    s = Math.sin(origin.yaw);
  const p = (u, y, v) => [origin.x + u * c + v * s, y, origin.z + u * s - v * c];
  const box = (u, y, v, w, h, l, col, target = plain) =>
    target.box(...p(u, y, v), w, h, l, col, [0, -origin.yaw, 0]);
  const pipe = (a, b, r, col, r2 = r, n = 7) => plain.pipe(p(...a), p(...b), r, col, n, r2);
  const sign = (x, y, z, length, h) =>
    banner.quad(
      p(x, y, z - length * 0.5),
      p(x, y, z + length * 0.5),
      p(x, y + h, z + length * 0.5),
      p(x, y + h, z - length * 0.5),
      white
    );
  function tent(offset, exterior) {
    const peak = p(0, 3.91, offset);
    const [x, , z] = p(0, 0, offset);
    shade(x, z, 7.2, 8.2, -0.051);
    const corners = [
      [-2.7, -3.12],
      [2.7, -3.12],
      [2.7, 3.12],
      [-2.7, 3.12],
    ];
    for (let i = 0; i < 4; i++) {
      const [u, v] = corners[i],
        [next, k] = corners[(i + 1) % 4];
      const a = p(u, 2.73, v + offset),
        b = p(next, 2.73, k + offset);
      const mid = p((u + next) * 0.5, 2.63, (v + k) * 0.5 + offset);
      plain.tri(a, mid, peak, exterior);
      plain.tri(mid, b, peak, exterior);
      plain.quad(a, b, p(next, 2.25, k + offset), p(u, 2.25, v + offset), ink);
      box(u * 0.964, 1.23, offset + v * 0.965, 0.068, 2.62, 0.068, alloy);
      box(u * 0.964, 0.13, offset + v * 0.965, 0.22, 0.3, 0.22, dark);
    }
    box(-2.56, 1.21, offset, 0.066, 2.56, 5.93, dark);
    box(-1.06, 0.47, offset, 1.16, 0.91, 3.52, ink);
    box(-1.06, 0.91, offset, 1.2, 0.093, 3.66, alloy);
    box(-0.46, 0.72, offset, 0.033, 0.19, 3.48, orange);
    sign(2.71, 2.264, offset, 3.59, 0.447);
    box(1.09, 2.46, offset, 0.052, 0.055, 3.83, 0xffde98, lit);
    for (const end of [-1, 1]) {
      const [x, , z] = p(1.31, 0, offset + 2.38 * end);
      tires(x, z, 1.29);
    }
  }
  tent(1.57, orange);
  tent(8.32, 0x1a4c7c);
  // A glazed raised timing cabin with a checkered sign and two radio aerials.
  const z = -5.25;
  const [xc, , zc] = p(0.18, 0, z);
  shade(xc, zc, 5.87, 7.65, -0.05);
  box(0, 1.33, z, 3.47, 2.79, 5.64, ink);
  box(0, 1.3, z, 3.5, 0.21, 5.67, orange);
  box(0, 3.21, z, 3.55, 1.92, 5.85, 0x34536b);
  box(0, 2.38, z, 3.6, 0.46, 5.96, alloy);
  box(0, 3.93, z, 4.12, 0.31, 6.47, ink);
  box(0, 4.16, z, 4.32, 0.22, 6.69, white);
  for (let j = -2; j <= 2; j++) {
    box(1.795, 3.186, z + j * 1.413, 0.079, 1.22, 0.066, ink);
    if (j === 2 || j === -2)
      for (let d = -1; d <= 1; d++) box(d * 1.64, 3.185, z + j * 1.48, 0.088, 1.22, 0.12, ink);
  }
  box(1.785, 3.644, z, 0.024, 0.117, 5.64, 0xffde9d, lit);
  sign(1.74, 1.48, z, 5.32, 0.67);
  pipe([0.93, 4.26, z - 1.5], [0.93, 6.77, z - 1.5], 0.033, ink, 0.017);
  pipe([-0.26, 4.26, z - 1.5], [-0.26, 6.31, z - 1.5], 0.046, ink, 0.028);
  box(0.93, 6.79, z - 1.5, 0.092, 0.117, 0.09, 0xff3322, lit);
  for (const at of [-8.64, -1.77, 5, 11.8]) {
    const [x, , z] = p(2.77, 0, at);
    flag(x, z, origin.yaw - Math.PI * 0.46, 1.29, at > 2 ? 0 : 1);
  }
  // Officials in reflective jackets stand on the far side of the padded fence.
  function marshal(x, z, coat, arm = 0) {
    const graphite = 0x253044,
      boot = 0x1c1b20;
    const [xp, , zp] = p(x, 0, z);
    shade(xp, zp, 1.14, 1.3, -0.046);
    for (let i of [-1, 1]) {
      const y = z + 0.118 * i;
      pipe([x, 0.89, y], [x, 0.08, y + 0.04 * i], 0.111, graphite, 0.078);
      box(x + 0.043, 0.021, y + 0.04 * i, 0.28, 0.155, 0.181, boot);
      const wrist = arm && i < 0 ? [x + 0.245, 1.78, y - 0.38] : [x + 0.276, 1.054, y + 0.087 * i];
      const elbow = [x + 0.026, arm && i < 0 ? 1.47 : 1.12, y + 0.182 * i];
      pipe([x, 1.341, y + 0.066 * i], elbow, 0.096, coat, 0.091);
      pipe(elbow, wrist, 0.094, coat, 0.069);
      box(...wrist, 0.139, 0.142, 0.14, boot);
    }
    pipe([x, 0.78, z], [x, 1.392, z], 0.243, coat, 0.226, 9);
    pipe([x, 0.958, z], [x, 1.019, z], 0.246, white, 0.246, 9);
    pipe([x, 1.239, z], [x, 1.282, z], 0.239, white, 0.237, 9);
    pipe([x, 1.33, z], [x, 1.481, z], 0.192, graphite, 0.15);
    pipe([x, 1.414, z], [x, 1.678, z], 0.113, 0xb87855, 0.124);
    pipe([x, 1.595, z], [x, 1.711, z], 0.144, ink, 0.101);
    box(x + 0.116, 1.575, z, 0.043, 0.065, 0.218, dark);
  }
  for (let i = 0; i < 6; i++) {
    const z = -6.5 + i * 3.19;
    box(4.82, 0.476, z, 0.23, 1.054, 3.22, i % 2 ? white : orange);
    box(4.82, 0.99, z, 0.31, 0.15, 3.24, white);
    box(4.82, 0.557, z, 0.26, 0.14, 3.22, ink);
  }
  marshal(3.73, -5.91, orange, 1);
  marshal(3.52, -4.77, 0xfeac25);
  marshal(3.75, 2.31, 0x356792);
  marshal(3.42, 3.15, orange);
  marshal(3.74, 9.17, 0xfcc927);
}
