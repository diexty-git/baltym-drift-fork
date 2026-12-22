// Suspension hard points and drivetrain components for the optional
// workshop. The axle centres and wheel offsets are shared with the race.
import { piece } from './coach-doors.js';
import { AXLES } from './dimensions.js';
import { TAU } from './math.js';
import { bead, charcoal, rubber, satin, skin } from './panels.js';

const steel = 0x59626b,
  iron = 0x424b54,
  zinc = 0xb0afa7,
  caseMetal = 0x858784;
const along = [0, 0, 1];
const [nose, rear] = AXLES;
const sides = [-1, 1];

// Cast shells: a spiral-free series of rings, with a flat underside on
// the gear case. Stepped lands catch light even in the unlit studio view.
function casting(batch, rings, sides, floor, finish) {
  const rows = rings.map(([z, y, width, height]) =>
    Array.from({ length: sides + 1 }, (_, i) => {
      const a = (TAU * i) / sides;
      return [width * Math.cos(a), Math.max(floor, y + height * Math.sin(a)), z];
    })
  );
  skin(batch, rows, { tint: ([, y]) => finish * Math.min(1, (y - floor) * 1.67 + 0.57) });
  // Only a convex perimeter may be capped with a fan. Remove intermediate
  // vertices along the flattened oil pan seam.
  function end(row) {
    return row
      .slice(0, -1)
      .filter(
        ([, y], i) => y > floor || row[(i + sides - 1) % sides][1] > floor || row[(i + 1) % sides][1] > floor
      );
  }
  batch.face(end(rows[0]).reverse(), iron);
  batch.face(end(rows[rows.length - 1]), steel);
}
function flange({ metal, trim }, x, y, z, r, n, collar, depth = 0.016) {
  const at = (d) => [x, y, z + d];
  trim.pipe(at(-depth), at(0), r, collar, 20);
  metal.ring(at(0), along, r - 0.002, 0.0036, steel, 20, 4);
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) * TAU) / n;
    const point = (d) => [x + (r - 0.012) * Math.cos(a), y + (r - 0.012) * Math.sin(a), z + d];
    metal.pipe(point(-0.001), point(0.009), 0.0078, zinc, 6);
  }
}
function boxAndClutch(b) {
  const unit = piece(b, 0, 'Gearbox · clutch housing and casing');
  const { trim, metal } = unit;
  // Clutch bell with reinforcing ribs, bolted face and stepped rear case.
  casting(
    trim,
    [
      [-0.885, 0.321, 0.156, 0.164],
      [-0.845, 0.32, 0.157, 0.164],
      [-0.829, 0.319, 0.15, 0.158],
      [-0.769, 0.31, 0.139, 0.148],
      [-0.698, 0.302, 0.113, 0.122],
      [-0.678, 0.299, 0.11, 0.12],
      [-0.655, 0.297, 0.103, 0.117],
      [-0.63, 0.296, 0.105, 0.119],
      [-0.506, 0.284, 0.104, 0.119],
      [-0.478, 0.282, 0.097, 0.107],
      [-0.432, 0.273, 0.083, 0.091],
      [-0.424, 0.27, 0.081, 0.089],
      [-0.412, 0.269, 0.066, 0.063],
      [-0.369, 0.264, 0.059, 0.058],
    ],
    20,
    0.169,
    0.198
  );
  flange(unit, 0, 0.32, -0.841, 0.171, 10, steel);
  for (const s of sides) {
    for (const a of [0.06, 0.56, 1.17]) {
      const at = (z, y, r) => [s * Math.cos(a) * r, y + Math.sin(a) * r, z];
      trim.pipe(at(-0.835, 0.32, 0.152), at(-0.675, 0.299, 0.111), 0.0085, caseMetal, 6, 0.0068);
    }
    metal.box(s * 0.1, 0.286, -0.576, 0.013, 0.015, 0.172, steel);
    metal.pipe([s * 0.093, 0.29, -0.554], [s * 0.114, 0.29, -0.554], 0.014, caseMetal, 6);
  }
  for (const [z, y, r] of [
    [-0.677, 0.3, 0.117],
    [-0.648, 0.297, 0.116],
    [-0.589, 0.292, 0.112],
    [-0.512, 0.285, 0.109],
    [-0.433, 0.276, 0.087],
  ])
    trim.ring([0, y, z], along, r, 0.0067, caseMetal, 18, 5);
  trim.box(0, 0.178, -0.556, 0.202, 0.036, 0.24, iron, null, 0.011);
  metal.box(0, 0.19, -0.557, 0.207, 0.009, 0.246, caseMetal);
  trim.pipe([0, 0.308, -0.466], [0, 0.392, -0.422], 0.062, steel, 10, 0.042);
  trim.pipe([0, 0.38, -0.429], [0, 0.415, -0.415], 0.037, rubber, 12);
  const tail = piece(b, 0, 'Gearbox · crossmember and mount');
  tail.trim.box(0, 0.179, -0.397, 0.158, 0.044, 0.061, rubber);
  tail.trim.box(0, 0.152, -0.397, 0.347, 0.022, 0.067, steel, null, 0.008);
  for (const s of sides) {
    tail.trim.pipe([s * 0.152, 0.157, -0.397], [s * 0.231, 0.215, -0.397], 0.018, steel, 8);
    tail.trim.box(s * 0.247, 0.217, -0.397, 0.072, 0.013, 0.073, iron);
    tail.metal.pipe([s * 0.242, 0.209, -0.397], [s * 0.242, 0.24, -0.397], 0.011, zinc, 6);
  }
}
function universal(group, z, y) {
  const { metal, trim } = group;
  // The two fork axes are orthogonal and meet at the needle cross.
  for (const k of [0, 1]) {
    const at = (v, d) => (k ? [0, y + v, z + d] : [v, y, z + d]);
    const dir = k ? 1 : -1;
    trim.pipe(at(0, dir * 0.046), at(0, dir * 0.026), 0.034, iron, 12, 0.038);
    metal.pipe(at(-0.045, 0), at(0.045, 0), 0.012, satin, 9);
    for (const s of sides) {
      trim.pipe(at(s * 0.025, dir * 0.032), at(s * 0.032, 0), 0.015, steel, 8, 0.017);
      trim.pipe(at(s * 0.025, 0), at(s * 0.043, 0), 0.02, iron, 10);
      metal.pipe(at(s * 0.042, 0), at(s * 0.045, 0), 0.014, zinc, 10);
    }
  }
}
function propeller(b) {
  const front = piece(b, 0, 'Propeller shaft · flexible coupling');
  const at = (z, y = 0.263) => [0, y, z];
  front.trim.pipe(at(-0.378), at(-0.34), 0.047, iron, 12);
  front.trim.pipe(at(-0.351), at(-0.306), 0.073, rubber, 18);
  for (let i = 0; i < 6; i++) {
    const a = (TAU * i) / 6;
    const bolt = (z) => [Math.sin(a) * 0.053, 0.263 + Math.cos(a) * 0.053, z];
    front.trim.pipe(at(i % 2 ? -0.345 : -0.31), bolt(i % 2 ? -0.35 : -0.302), 0.014, steel, 8, 0.019);
    front.metal.pipe(bolt(-0.361), bolt(-0.298), 0.011, zinc, 6);
  }
  const shaft = piece(b, 0, 'Propeller shaft · yokes and intermediate bearing');
  const { trim, metal } = shaft;
  trim.pipe(at(-0.318), at(0.432), 0.031, charcoal, 14);
  for (const z of [-0.274, 0.312, 0.351]) {
    metal.pipe(at(z - 0.011), at(z + 0.012), 0.035, steel, 12);
  }
  trim.pipe(at(0.327), at(0.392), 0.053, rubber, 14);
  metal.ring(at(0.363), along, 0.054, 0.009, iron, 16, 5);
  trim.box(0, 0.205, 0.363, 0.355, 0.019, 0.046, iron);
  for (const s of sides) {
    metal.pipe([s * 0.145, 0.192, 0.362], [s * 0.145, 0.221, 0.362], 0.01, zinc, 6);
    trim.pipe([s * 0.104, 0.211, 0.362], [s * 0.045, 0.264, 0.362], 0.009, steel, 7);
  }
  universal(shaft, 0.469, 0.263);
  trim.pipe(at(0.51), at(0.987, 0.295), 0.036, iron, 14);
  universal(shaft, 1.029, 0.296);
  flange(shaft, 0, 0.297, 1.091, 0.061, 4, steel, 0.024);
}
function differential(b) {
  const unit = piece(b, 0, 'Rear axle · reduction gear and half-shafts');
  const { metal, trim } = unit;
  casting(
    trim,
    [
      [rear - 0.21, 0.298, 0.054, 0.054],
      [rear - 0.163, 0.299, 0.063, 0.062],
      [rear - 0.116, 0.299, 0.088, 0.084],
      [rear - 0.074, 0.299, 0.139, 0.117],
      [rear - 0.058, 0.299, 0.162, 0.127],
      [rear + 0.026, 0.299, 0.161, 0.125],
      [rear + 0.077, 0.299, 0.112, 0.102],
      [rear + 0.101, 0.299, 0.084, 0.077],
      [rear + 0.113, 0.299, 0.042, 0.045],
    ],
    20,
    0.16,
    0.058
  );
  metal.ring([0, 0.299, rear - 0.066], along, 0.129, 0.0078, iron, 20, 5);
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) * TAU) / 10;
    const f = (d) => [0.125 * Math.cos(a), 0.299 + 0.11 * Math.sin(a), rear + d];
    metal.pipe(f(-0.098), f(-0.059), 0.009, satin, 6);
  }
  metal.pipe([0.045, 0.32, rear + 0.088], [0.045, 0.32, rear + 0.12], 0.018, satin, 6);
  trim.pipe([-0.543, 0.289, rear + 0.158], [0.533, 0.443, rear + 0.184], 0.016, iron, 10);
  for (const s of sides) {
    const pivot = s < 0 ? [s * 0.543, 0.289, rear + 0.158] : [s * 0.533, 0.443, rear + 0.184];
    trim.pipe(
      [pivot[0], pivot[1], pivot[2] - 0.029],
      [pivot[0], pivot[1], pivot[2] + 0.031],
      0.029,
      rubber,
      10
    );
    metal.pipe(
      [pivot[0], pivot[1], pivot[2] - 0.035],
      [pivot[0], pivot[1], pivot[2] + 0.036],
      0.011,
      zinc,
      6
    );
    trim.pipe([s * 0.094, 0.299, rear], [s * 0.252, 0.299, rear], 0.078, iron, 12, 0.041);
    for (const x of [0.31, 0.526, 0.619]) {
      trim.pipe([s * (x - 0.012), 0.299, rear], [s * (x + 0.012), 0.299, rear], 0.047, steel, 12);
    }
    trim.box(s * 0.441, 0.337, rear, 0.126, 0.021, 0.083, iron);
    metal.pipe([s * 0.598, 0.619, rear + 0.158], [s * 0.629, 0.619, rear + 0.158], 0.014, satin, 6);
    trim.pipe([s * 0.569, 0.62, rear + 0.158], [s * 0.617, 0.62, rear + 0.158], 0.029, rubber, 10);
    trim.box(s * 0.506, 0.273, rear + 0.033, 0.086, 0.036, 0.09, iron);
    metal.pipe([s * 0.563, 0.62, rear + 0.158], [s * 0.572, 0.62, rear + 0.158], 0.015, satin, 6);
  }
  trim.pipe([-0.535, 0.299, rear], [-0.544, 0.29, rear + 0.158], 0.021, steel, 8);
}
function cradle(b) {
  const cradle = piece(b, 0, 'Engine cradle · crossbeam and mount towers');
  const { metal, trim } = cradle;
  trim.box(0, 0.203, nose, 0.669, 0.092, 0.164, iron, null, 0.024);
  trim.box(0, 0.231, nose, 0.612, 0.031, 0.197, steel, null, 0.012);
  trim.box(-0.025, 0.29, -1.081, 0.246, 0.079, 0.4, 0x262d35, null, 0.026);
  trim.box(-0.025, 0.315, -1.084, 0.279, 0.02, 0.432, iron, null, 0.008);
  metal.pipe([-0.015, 0.236, -1.023], [-0.015, 0.254, -1.023], 0.012, satin, 6);
  // Radiator saddle, pressed top seam, fins and resilient feet.
  trim.box(0, 0.291, -1.533, 0.67, 0.03, 0.074, iron, null, 0.012);
  for (let j = -8; j <= 8; j++) trim.box(0, 0.495 + j * 0.0197, -1.5704, 0.51, 0.006, 0.004, 0x414953);
  for (let j = -4; j <= 4; j++) metal.box(j * 0.062, 0.493, -1.574, 0.006, 0.339, 0.003, steel);
  for (const s of sides) {
    const point = (x, y, z = 0) => [x * s, y, nose + z];
    trim.box(...point(0.34, 0.251, -0.011), 0.077, 0.082, 0.497, iron, null, 0.019);
    trim.box(...point(0.343, 0.27, -0.248), 0.061, 0.043, 0.329, steel);
    trim.box(...point(0.255, 0.3, -0.405), 0.085, 0.036, 0.058, rubber);
    trim.pipe(point(0.339, 0.265), point(0.361, 0.331), 0.047, rubber, 10);
    metal.pipe(point(0.344, 0.315), point(0.353, 0.33), 0.055, steel, 10);
    for (const post of sides) {
      const along = post * 0.135;
      trim.pipe(point(0.32, 0.259, post * 0.177), point(0.392, 0.413, along), 0.024, steel, 8, 0.017);
      trim.pipe(point(0.39, 0.406, along), point(0.444, 0.553, 0.023 * post), 0.017, iron, 8);
      trim.box(...point(0.332, 0.222, 0.181 * post), 0.076, 0.053, 0.025, iron);
      metal.pipe(point(0.322, 0.182, 0.181 * post), point(0.322, 0.257, 0.181 * post), 0.009, zinc, 6);
    }
    metal.pipe(point(0.452, 0.643), point(0.452, 0.659), 0.05, steel, 14);
    metal.pipe(point(0.452, 0.654), point(0.452, 0.67), 0.012, zinc, 6);
  }
  // Small lateral shelf under the ignition coil.
  trim.box(-0.459, 0.528, -0.958, 0.097, 0.021, 0.093, iron);
  trim.pipe([-0.388, 0.4, -0.985], [-0.464, 0.529, -0.959], 0.013, steel);
  const steer = piece(b, 0, 'Steering linkage · centre link and anti-roll bar');
  steer.trim.pipe([-0.194, 0.273, nose + 0.094], [0.195, 0.273, nose + 0.094], 0.013, iron, 10);
  for (const s of sides) {
    const p = (x, y, z) => [x * s, y, nose + z];
    steer.trim.pipe(p(0.173, 0.25, 0.094), p(0.173, 0.298, 0.094), 0.024, rubber, 10);
    steer.metal.pipe(p(0.173, 0.255, 0.094), p(0.173, 0.302, 0.094), 0.011, zinc, 6);
    steer.trim.pipe(p(0.173, 0.292, 0.094), p(0.283, 0.332, 0.224), 0.017, steel, 8);
    steer.trim.pipe(p(0.282, 0.314, 0.222), p(0.282, 0.36, 0.222), 0.026, iron, 9);
    steer.trim.pipe(p(0.336, 0.266, 0.19), p(0.286, 0.339, 0.221), 0.021, iron, 8);
    steer.trim.pipe(p(0.515, 0.155, -0.125), p(0.51, 0.22, -0.125), 0.019, steel, 8);
    steer.trim.pipe(p(0.264, 0.177, -0.243), p(0.335, 0.251, -0.264), 0.015, iron, 8);
    steer.trim.pipe(p(0.23, 0.176, -0.245), p(0.284, 0.176, -0.245), 0.024, rubber, 10);
  }
  bead(
    steer.trim,
    [
      [-0.518, 0.173, nose - 0.113],
      [-0.481, 0.173, nose - 0.219],
      [-0.417, 0.176, nose - 0.245],
      [0.417, 0.176, nose - 0.245],
      [0.481, 0.173, nose - 0.219],
      [0.518, 0.173, nose - 0.113],
    ],
    0.0126,
    b.cfg.vinyl !== 2 ? 0x9e3021 : steel,
    8
  );
}
function axleLines(b) {
  const { trim, metal } = piece(b, 0, 'Brake lines · fixed and flexible pipes');
  trim.box(-0.112, 0.343, rear + 0.092, 0.044, 0.034, 0.039, 0x93704b);
  for (const s of sides) {
    const point = (x, y, z = 0) => [x * s, y, rear + z];
    bead(
      metal,
      [
        [-0.112, 0.338, rear + 0.104],
        point(0.213, 0.336, 0.031),
        point(0.394, 0.326, 0.036),
        point(0.547, 0.332, 0.041),
        point(0.572, 0.332, 0.053),
      ],
      0.0044,
      0xab8c65,
      6
    );
    bead(
      trim,
      [
        point(0.572, 0.332, 0.053),
        point(0.61, 0.353, 0.09),
        point(0.641, 0.327, 0.126),
        point(0.682, 0.291, 0.129),
      ],
      0.0065,
      rubber
    );
    // Inner rubber pivot sleeves at the body ends of the four rods.
    for (const [x, l] of [
      [0.528, 0.563],
      [0.286, 0.359],
    ]) {
      const pin = (d) => point(x * 0.905 + d, 0.269, -l);
      trim.pipe(pin(-0.023), pin(0.023), 0.029, rubber, 10);
      metal.pipe(pin(-0.034), pin(0.034), 0.012, satin, 7);
      for (const k of sides) trim.box(...pin(k * 0.026), 0.006, 0.056, 0.073, steel);
    }
    trim.box(...point(0.626, 0.316, 0.067), 0.026, 0.043, 0.114, iron);
    metal.pipe(point(0.563, 0.33, 0.052), point(0.584, 0.331, 0.064), 0.008, zinc, 6);
  }
}
function downpipe(b) {
  const { trim, metal } = piece(b, 0, 'Exhaust · collectors and clamps');
  const mouth = (j, z) => [0.194 + 0.053 * j, 0.27, z];
  for (let j = 0; j < 4; j++) {
    trim.pipe(mouth(j, -0.736), [0.249 + Math.floor(j / 2) * 0.067, 0.245, -0.656], 0.021, 0x776052, 8, 0.02);
    metal.pipe(mouth(j, -0.727), mouth(j, -0.713), 0.0235, 0x958779, 8);
  }
  for (let j = 0; j < 2; j++)
    trim.pipe([0.249 + j * 0.067, 0.245, -0.665], [0.236, 0.199, -0.556], 0.0225, 0x735b48, 9, 0.021);
  metal.pipe([0.236, 0.199, -0.563], [0.233, 0.195, -0.526], 0.032, 0x938676, 10);
  trim.pipe([0.226, 0.182, -0.399], [0.224, 0.18, -0.359], 0.034, 0x55483e, 10);
  // Rolled end caps of the muffler and a rubber hanger behind the axle.
  const x = b.size.pipe;
  for (const z of [1.689, b.size.tail - 0.265]) metal.ring([x, 0.233, z], along, 0.081, 0.0043, steel, 16, 5);
  trim.pipe([x - 0.075, 0.262, 1.818], [x - 0.112, 0.329, 1.818], 0.009, rubber);
  metal.box(x, 0.239, 1.824, 0.167, 0.007, 0.042, steel);
}
export function driveline(b) {
  cradle(b);
  axleLines(b);
  downpipe(b);
  boxAndClutch(b);
  propeller(b);
  differential(b);
}
