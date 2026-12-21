import * as T from 'three';
import { Batch } from './geometry.js';
import { castSun } from './sun-shadow.js';
import { TAU } from './math.js';

const rims = [0xf5f5ec, 0x44484b, 0xda9247, 0xced4dc];
export function wheelGeo(style, mat, low) {
  const w = new Batch(mat);
  const sides = low ? 20 : 36;
  const tire = 0x1a1d22,
    rim = rims[style],
    shadow = 0x191e26,
    alloy = 0x9eabb1;
  const axis = [1, 0, 0];
  // Model the wheel about X. The wheel face is always +X before mirroring.
  const disk = (x0, x1, r, color, r2 = r, n = sides, open = false) =>
    w.pipe([x0, 0, 0], [x1, 0, 0], r, color, n, r2, open);
  disk(-0.105, -0.081, 0.27, tire, 0.298, sides, true);
  disk(-0.081, 0.075, 0.298, 0x262c31, 0.298, sides, true);
  disk(0.075, 0.106, 0.298, tire, 0.273, sides, true);
  disk(0.106, 0.111, 0.273, 0x202329, 0.239, sides, true);
  disk(0.111, 0.105, 0.239, tire, 0.195, sides, true);
  disk(-0.105, -0.104, 0.27, tire);
  disk(-0.07, 0.101, 0.198, shadow, 0.198, sides, true);
  disk(-0.07, -0.052, 0.198, shadow);
  disk(0.008, 0.022, 0.145, 0x66686b);
  disk(0.022, 0.046, 0.085, 0x393d42);
  disk(0.046, 0.084, 0.058, rim);
  disk(0.084, 0.094, 0.027, shadow);
  disk(0.052, 0.104, 0.187, rim, 0.196, sides, true);
  w.ring([0.105, 0, 0], axis, 0.197, 0.009, rim, sides, 5);
  if (!low) {
    w.ring([0.11, 0, 0], axis, 0.214, 0.0025, 0x3c4347, sides, 4);
    w.ring([0.109, 0, 0], axis, 0.255, 0.002, 0x373b40, sides, 4);
    w.ring([0.027, 0, 0], axis, 0.133, 0.003, alloy, sides, 4);
    for (let i = 0; i < 42; i++) {
      const a = (TAU * i) / 42,
        y = Math.cos(a),
        z = Math.sin(a);
      w.box(0, y * 0.297, z * 0.297, 0.164, 0.004, 0.015, 0x11151a, [a, i % 2 ? 0.29 : -0.29, 0]);
      w.box(0.085, y * 0.295, z * 0.295, 0.038, 0.006, 0.021, 0x12161a, [a, 0, -0.72]);
    }
  }
  const cnt = [10, 6, 8, 18][style],
    width = [0.032, 0.045, 0.037, 0.023][style];
  for (let i = 0; i < cnt; i++) {
    const a = (i * TAU) / cnt;
    const p = (x, r, d) => [x, r * Math.cos(a) - d * Math.sin(a), r * Math.sin(a) + d * Math.cos(a)];
    const twist = style === 3 ? 0.028 : 0;
    const v = [
      p(0.083, 0.049, -width * 0.5),
      p(0.106, 0.188, twist - width * 0.44),
      p(0.106, 0.188, twist + width * 0.44),
      p(0.083, 0.049, width * 0.5),
    ];
    w.face(v, rim);
    for (const j of [1, -1])
      w.quad(
        p(0.06, 0.049, j * width * 0.5),
        p(0.082, 0.188, twist + j * width * 0.44),
        p(0.106, 0.188, twist + j * width * 0.44),
        p(0.083, 0.049, j * width * 0.5),
        rim
      );
    if (style === 0 && !low)
      w.quad(
        p(0.09, 0.085, -0.004),
        p(0.104, 0.172, -0.004),
        p(0.104, 0.172, 0.004),
        p(0.09, 0.085, 0.004),
        0xa0a5a3
      );
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4 + 0.76,
      y = 0.043 * Math.cos(a),
      z = 0.043 * Math.sin(a);
    w.pipe([0.082, y, z], [0.092, y, z], 0.009, shadow, 6);
  }
  return w.make();
}
export function wheels(parent, cfg, a, b, mat, low) {
  const geo = wheelGeo(cfg.wheels, mat, low);
  const nodes = [];
  for (const [i, z] of [-a, b].entries())
    for (let side of [-1, 1]) {
      const pivot = new T.Group();
      pivot.position.set(side * (i ? 0.755 : 0.762), 0.299, z);
      const w = castSun(new T.Mesh(geo, mat));
      w.scale.x = side;
      pivot.add(w);
      parent.add(pivot);
      nodes.push({ pivot, w, front: i === 0, side });
    }
  return (state) => {
    for (const { pivot, w, front, side } of nodes) {
      pivot.rotation.set(
        0,
        front ? -(side < 0 ? state.steerL : state.steerR) : 0,
        (front ? 0.066 : 0.014) * side,
        'YXZ'
      );
      w.rotation.x = front ? state.frontSpin : state.rearSpin;
    }
  };
}
