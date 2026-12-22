import {
  skin,
  rounded,
  frame,
  inset,
  bead,
  black,
  rubber,
  chrome,
  charcoal,
  white,
  amber,
  red,
  satin,
} from './panels.js';
import { piece } from './coach-doors.js';
import { portion } from './livery.js';

// Give the trim, lens, reflector and plate the same rake as the steel panel.
function panel(x, y, z, dir = 1, slope = 0) {
  return (u, v, d = 0) => [x + dir * u, y + v, z + dir * d - v * slope];
}
function stamp(batch, loc, w, h, uv, t = 0) {
  const x = w * 0.5,
    y = h * 0.5;
  batch.quad(loc(-x, -y, t), loc(x, -y, t), loc(x, y, t), loc(-x, y, t), white, uv);
}

// A bezel has depth, most apparent when looking along the wing. Its
// rubber return meets the steel before the side curves away at the corner.
function casing(trim, loc, w, h, r, back, front, low) {
  const pts = rounded(w, h, r, low ? 1 : 3);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    trim.quad(loc(...a, front), loc(...b, front), loc(...b, back), loc(...a, back), rubber);
  }
}

function bumper(b, front) {
  const { classic, trim, metal, size: d, low } = b,
    dir = front ? -1 : 1;
  const y = classic ? 0.367 : front ? 0.376 : 0.377,
    z = front ? d.nose : d.tail;
  const edge = z - dir * (classic ? 0.049 : 0.007);
  const out = (u, v, depth) => [u, y + v, edge + depth * dir];
  // The polished centre extrusion is curved through its section. Rubber
  // end caps return along the sides of the wings.
  const xs = [-0.787, -0.756, -0.677, -0.572, -0.401, 0, 0.401, 0.572, 0.677, 0.756, 0.787];
  const section = classic
    ? [
        [-0.045, -0.041],
        [-0.045, -0.018],
        [-0.039, -0.006],
        [-0.022, 0],
        [0.021, 0],
        [0.04, -0.008],
        [0.047, -0.024],
        [0.047, -0.07],
      ]
    : [
        [-0.059, -0.066],
        [-0.059, -0.012],
        [-0.052, -0.004],
        [-0.023, -0.003],
        [0.022, -0.003],
        [0.052, -0.004],
        [0.06, -0.012],
        [0.06, -0.072],
      ];
  const rows = section.map(([h, k]) => xs.map((x) => out(x, h, k - 0.012 * (x / 0.787) ** 4)));
  skin(metal, rows, { tint: () => (classic ? 0.79 : 0.465) });
  trim.box(0, y, edge - dir * 0.069, 1.562, classic ? 0.064 : 0.094, 0.075, black);
  if (!classic) {
    const rib = [
      [-0.023, -0.004],
      [-0.018, 0.005],
      [0.016, 0.005],
      [0.022, -0.004],
    ];
    skin(
      trim,
      rib.map(([h, k]) => xs.map((x) => out(x, h, k - 0.012 * (x / 0.787) ** 4))),
      { tint: () => 0.014 }
    );
    if (!low) metal.box(0, y - 0.047, edge - dir * 0.009, 1.451, 0.004, 0.008, satin);
  }
  for (const s of [-1, 1]) {
    const px = classic ? 0.791 : 0.787;
    const l = front ? 0.218 : 0.275;
    trim.box(
      s * px,
      y,
      edge + dir * (0.007 - l * 0.5),
      0.089,
      classic ? 0.105 : 0.131,
      l,
      rubber,
      [0, s * dir * 0.052, 0],
      0.014
    );
    if (!low) trim.box(s * 0.826, y, edge - dir * (l * 0.564), 0.017, 0.045, l * 0.748, black);
    if (classic) {
      trim.box(s * 0.463, y + 0.008, z - dir * 0.046, 0.072, 0.173, 0.092, black, [dir * 0.029, 0, 0], 0.017);
      if (!low) trim.box(s * 0.463, y + 0.005, z - dir * 0.003, 0.048, 0.113, 0.007, 0x262d35);
    }
    if (!low) metal.pipe(out(s * 0.593, 0, -0.023), out(s * 0.593, 0, 0.004), 0.008, chrome, 7);
  }
  if (front) {
    // Pressed lower air slots and an offset competition tow eye.
    for (const s of [-1, 1]) {
      const port = panel(s * 0.43, 0.302, -1.641, -1, 0.22);
      inset(trim, port, 0.181, 0.022, 0.008, black, 0.012);
      inset(trim, port, 0.151, 0.01, 0.004, charcoal, 0.016);
    }
    if (b.cfg.vinyl !== 2) {
      trim.pipe([0.442, 0.29, -1.577], [0.442, 0.258, z + 0.032], 0.016, red);
      metal.ring([0.442, 0.248, z + 0.018], [0, 0, 1], 0.036, 0.008, 0xde321c, 14, 5);
    }
  } else if (!low) {
    trim.box(-0.438, 0.28, z - 0.114, 0.17, 0.063, 0.058, black, null, 0.012);
    inset(trim, panel(-0.438, 0.282, z - 0.082), 0.143, 0.049, 0.009, red, 0.005);
  }
}
function plate(b, front) {
  const { trim, metal, decals, size: d, wagon, classic, low } = b;
  const y = front ? (classic ? 0.361 : 0.369) : wagon ? 0.626 : classic ? 0.609 : 0.611;
  const z = front ? d.nose - 0.009 : wagon ? 2.207 : classic ? 2.297 : 2.303;
  const dir = front ? -1 : 1,
    tilt = !front && wagon ? 0.318 : 0,
    loc = panel(0, y, z, dir, tilt);
  trim.box(0, y, z - dir * 0.016, 0.548, 0.132, 0.031, black, [-Math.atan(tilt), 0, 0], low ? 0 : 0.005);
  if (front && classic) trim.box(0, y, z + 0.045, 0.483, 0.088, 0.053, rubber);
  stamp(decals, loc, 0.522, 0.112, portion(0, 768, 560, 122), 0.004);
  if (!low)
    for (const side of [-1, 1]) {
      const a = side * 0.236;
      metal.pipe(loc(a, 0, 0.004), loc(a, 0, 0.008), 0.0045, satin, 6);
    }
}
function fog(b, x) {
  const { metal, trim, emissive, size: d, low } = b;
  const radius = 0.094,
    z = d.nose - 0.04,
    y = 0.485,
    n = low ? 16 : 30;
  trim.pipe([x, y, d.front], [x, y, z], radius + 0.012, black, n);
  trim.pipe([x, 0.398, d.nose + 0.028], [x, 0.47, z], 0.024, black);
  metal.ring([x, y, z], [0, 0, 1], radius + 0.001, 0.009, chrome, n, 4);
  const spot = panel(x, y, z, -1);
  inset(emissive, spot, 0.174, 0.174, 0.086, 0xffce62, 0.009, low ? 4 : 8);
}

function nose(b) {
  const { trim, metal, decals, emissive, low, cfg, classic, size: d } = b;
  const [sx, y, z] = d.lamp;
  const grille = panel(0, y, z, -1, 0.108);
  const color = cfg.lights === 1 ? 0xd2eeff : 0xffdfa0;
  const w = classic ? 0.686 : 0.722,
    h = classic ? 0.19 : 0.206;
  casing(trim, grille, 1.497, h + 0.019, 0.024, -0.087, 0.003, low);
  inset(trim, grille, 1.487, h + 0.013, 0.023, 0x0a0e11, 0.003);
  frame(trim, grille, 1.497, h + 0.019, 0.024, 0.008, 0.009, rubber, 3, 0.003);
  frame(classic ? metal : trim, grille, w, h, 0.012, 0.009, 0.009, classic ? chrome : charcoal, 2, 0.008);
  // Slats are wedge sections, with a bright leading edge and the core in
  // shadow. Vertical supports behind the fins are finer on the chrome grille.
  const count = classic ? 8 : 6;
  for (let j = 0; j < count; j++) {
    const a = (j - (count - 1) / 2) * (0.162 / (count - 1));
    const f = (r, t) => grille(r * (w * 0.5 - 0.009), a + t, 0.016 + 0.35 * t);
    const mat = classic ? metal : trim;
    mat.quad(f(-1, -0.005), f(1, -0.005), f(1, 0.004), f(-1, 0.004), classic ? satin : 0x252a31);
    mat.quad(
      f(-1, 0.004),
      f(1, 0.004),
      grille(w * 0.5 - 0.009, a + 0.009, 0.005),
      grille(-w * 0.5 + 0.009, a + 0.009, 0.005),
      classic ? chrome : 0x444b53
    );
  }
  const bars = classic ? 18 : 8;
  for (let i = 1; i < bars; i++) {
    const x = (i / bars - 0.5) * (w - 0.014);
    (classic ? metal : trim).quad(
      grille(x - 0.002, -0.084, 0.009),
      grille(x + 0.002, -0.084, 0.009),
      grille(x + 0.002, 0.084, 0.009),
      grille(x - 0.002, 0.084, 0.009),
      classic ? chrome : charcoal
    );
  }
  inset(trim, grille, 0.073, 0.114, 0.006, black, 0.021);
  frame(metal, grille, 0.065, 0.097, 0.006, 0.005, 0.004, chrome, 2, 0.023);
  stamp(decals, grille, 0.056, 0.088, portion(482, 903, 78, 116), 0.028);
  if (classic) {
    for (const s of [-1, 1]) {
      const surround = panel(0.532 * s, y, z, -1);
      frame(trim, surround, 0.377, 0.196, 0.017, 0.011, 0.014, charcoal, 3, 0.006);
      inset(trim, surround, 0.356, 0.179, 0.009, black, 0.013);
      for (let j = 0; j < 2; j++) {
        const x = s * (sx - j * 0.185);
        const n = low ? 18 : 32,
          lens = panel(x, y, z, -1);
        trim.pipe(lens(0, 0, 0.003), lens(0, 0, 0.028), 0.087, charcoal, n, 0.082);
        metal.ring(lens(0, 0, 0.031), [0, 0, 1], 0.079, 0.0067, chrome, n, 5);
        if (!low) trim.ring(lens(0, 0, 0.028), [0, 0, 1], 0.087, 0.0032, black, n, 4);
        inset(emissive, lens, 0.146, 0.146, 0.072, j ? 0xd0c8b2 : color, 0.034, low ? 4 : 9);
      }
      const turn = panel(0.627 * s, 0.479, z + 0.031, -1, 0.18);
      casing(trim, turn, 0.178, 0.068, 0.016, -0.054, 0.004, low);
      inset(trim, turn, 0.178, 0.068, 0.016, black, 0.003);
      frame(metal, turn, 0.172, 0.063, 0.013, 0.005, 0.006, chrome, 3, 0.005);
      const part = (x) => (a, h, t) => turn(a - s * x, h, t);
      inset(emissive, part(0.025), 0.108, 0.048, 0.005, amber, 0.013);
      inset(emissive, part(-0.055), 0.046, 0.048, 0.004, 0xe1e2d4, 0.013);
      inset(trim, panel(0.155 * s, 0.473, z + 0.038, -1, 0.21), 0.282, 0.039, 0.013, black, 0.004);
    }
  } else {
    for (const s of [-1, 1]) {
      const loc = panel(0.548 * s, y, z, -1, 0.108);
      casing(trim, loc, 0.366, 0.188, 0.012, -0.014, 0.013, low);
      frame(metal, loc, 0.366, 0.188, 0.012, 0.007, 0.006, satin, 3, 0.013);
      inset(trim, loc, 0.35, 0.175, 0.008, black, 0.016);
      inset(emissive, panel(s * sx, y, z, -1, 0.108), 0.274, 0.16, 0.009, color, 0.024);
      inset(emissive, panel(s * 0.689, y, z, -1, 0.108), 0.069, 0.158, 0.008, amber, 0.024);
      frame(metal, panel(s * sx, y, z, -1, 0.108), 0.282, 0.168, 0.009, 0.004, 0.008, chrome, 3, 0.021);
      if (!low) {
        // Screws in the metal headlight brackets.
        for (const j of [-1, 1])
          metal.pipe(loc(s * 0.175, 0.062 * j, 0.015), loc(s * 0.175, 0.062 * j, 0.023), 0.004, satin, 7);
      }
    }
  }
  if (cfg.lights === 2) for (const s of [-1, 1]) fog(b, 0.269 * s);
}

function tail(b) {
  const { paint, trim, metal, decals, emissive, brakes, reversing, classic, wagon, size: d, low } = b;
  const z = wagon ? 2.201 : classic ? 2.291 : 2.304;
  const rake = wagon ? 0.318 : 0;
  const rear = panel(0, 0.615, z, 1, rake);
  if (wagon) {
    const opening = panel(0, 0.611, z - 0.005, 1, rake);
    frame(trim, opening, 1.117, 0.371, 0.022, 0.004, 0.002, black, 3, 0.009);
    frame(paint, opening, 0.665, 0.191, 0.022, 0.014, -0.008, 0xeeefed, 4, 0.014);
    trim.box(0, 0.754, 2.156, 0.264, 0.052, 0.084, rubber, [-0.31, 0, 0], 0.009);
    stamp(decals, panel(0, 0.757, 2.202, 1, 0.318), 0.202, 0.027, portion(265, 904, 201, 41));
    metal.box(0, 0.455, 2.273, 0.14, 0.043, 0.036, satin, [-0.21, 0, 0], 0.005);
    trim.box(0, 0.45, 2.292, 0.104, 0.016, 0.014, black);
    metal.pipe([0, 0.481, 2.275], [0, 0.481, 2.291], 0.012, chrome, 10);
  } else {
    const gap = (x, y, t) => [x, y, d.rear + 0.028 + t];
    bead(
      trim,
      [
        gap(-0.668, 0.795, -0.031),
        gap(-0.669, 0.747, -0.018),
        gap(-0.644, 0.722, 0),
        gap(-0.421, 0.722, 0.002),
        gap(-0.336, 0.722, 0.005),
        gap(0.34, 0.722, 0.005),
        gap(0.627, 0.722, 0.002),
        gap(0.654, 0.735, -0.007),
        gap(0.671, 0.792, -0.031),
      ],
      0.0037,
      black,
      5
    );
    const lock = panel(0, 0.769, d.rear + 0.019);
    metal.pipe(lock(0, 0, -0.017), lock(0, 0, 0.006), 0.014, chrome, 12);
    trim.box(...lock(0, 0, 0.007), 0.004, 0.016, 0.002, black);
    const badge = panel(0.473, 0.764, d.rear + 0.022, 1, 0.246);
    inset(metal, badge, 0.254, 0.041, 0.005, satin, 0.006);
    stamp(decals, badge, 0.241, 0.033, portion(265, 904, 201, 41), 0.009);
    if (classic && !b.coachbuilt) {
      casing(trim, rear, 1.453, 0.235, 0.03, -0.064, 0.005, low);
      inset(trim, rear, 1.441, 0.218, 0.021, 0x1d2227, 0.005);
      frame(metal, rear, 1.453, 0.235, 0.03, 0.011, 0.01, chrome, 4, 0.005);
      frame(metal, rear, 0.558, 0.148, 0.011, 0.005, 0.01, satin, 3, 0.018);
    } else if (!classic) {
      const recess = piece(b, 0, 'Rear apron').paint;
      frame(recess, rear, 0.654, 0.197, 0.017, 0.018, -0.019, 0xf1f2f3, 3, 0.002);
      frame(recess, rear, 0.616, 0.169, 0.012, 0.007, -0.006, 0xd9dadc, 2, -0.013);
    }
  }
  if (b.coachbuilt) return;
  for (const s of [-1, 1]) {
    const x = wagon ? 0.662 : classic ? 0.521 : 0.526;
    const lamp = (u, v, t) => rear(s * (x + u), v, t - (wagon ? 0.013 : 0));
    const w = wagon ? 0.17 : classic ? 0.341 : 0.382,
      h = wagon ? 0.261 : classic ? 0.166 : 0.174;
    casing(trim, lamp, w + 0.016, h + 0.016, 0.016, -0.058, 0.015, low);
    inset(trim, lamp, w + 0.016, h + 0.016, 0.016, black, 0.013);
    frame(
      classic ? metal : trim,
      lamp,
      w + 0.011,
      h + 0.011,
      0.016,
      0.007,
      0.009,
      classic ? chrome : charcoal,
      3,
      0.015
    );
    inset(trim, lamp, w - 0.004, h - 0.004, 0.009, 0x420e12, 0.024);
    const lens = (batch, u, v, a, c, k = white) =>
      inset(batch, (i, j, t) => lamp(i + u, j + v, t), a, c, 0.005, k, 0.029, low ? 1 : 3);
    if (wagon) {
      lens(brakes, 0, 0.083, 0.144, 0.071);
      lens(brakes, -0.039, -0.041, 0.068, 0.168);
      lens(emissive, 0.035, -0.014, 0.071, 0.11, amber);
      lens(reversing, 0.035, -0.099, 0.07, 0.05);
    } else if (classic) {
      lens(emissive, 0.113, 0, 0.092, 0.143, amber);
      lens(brakes, -0.034, 0.046, 0.19, 0.054);
      lens(reversing, -0.006, -0.014, 0.134, 0.059);
      lens(brakes, -0.102, -0.017, 0.052, 0.101);
      lens(brakes, -0.031, -0.058, 0.189, 0.026);
      if (!low) {
        inset(trim, (a, v, t) => lamp(a - 0.195, v, t), 0.061, 0.157, 0.009, charcoal, 0.023);
        for (let i = -3; i <= 3; i++)
          metal.box(...lamp(-0.198, i * 0.019, 0.026), 0.036, 0.003, 0.005, satin);
      }
    } else {
      // 2105 lamps carry the red stop strip across the top, amber on
      // the outer lower corner and the reversing window nearer the centre.
      lens(brakes, 0, 0.04, 0.356, 0.072);
      lens(emissive, 0.102, -0.039, 0.152, 0.074, amber);
      lens(reversing, -0.033, -0.039, 0.109, 0.074);
      lens(brakes, -0.137, -0.039, 0.081, 0.074, 0xbec2c5);
      frame(metal, lamp, w - 0.006, h - 0.006, 0.011, 0.003, 0.002, satin, 3, 0.023);
    }
    if (!low) {
      for (const i of [-1, 1])
        metal.pipe(
          lamp(i * (w * 0.5 - 0.008), 0, 0.021),
          lamp(i * (w * 0.5 - 0.008), 0, 0.031),
          0.0039,
          satin,
          7
        );
    }
  }
}

export function lamps(b) {
  if (b.coachbuilt) {
    // The crest is part of the player's own texture sheet. The rally lamps
    // and tow eye also depend on the build, and stay separate from the die.
    const [, y, z] = b.size.lamp;
    stamp(
      piece(b, 0, 'Grille crest').decals,
      panel(0, y, z, -1, 0.055),
      0.049,
      0.077,
      portion(482, 903, 78, 116),
      0.041
    );
    if (b.cfg.lights === 2) for (const s of [-1, 1]) fog(piece(b, 0, 'Rally lights'), 0.269 * s);
    if (b.cfg.vinyl !== 2) {
      const tip = b.size.nose;
      b.trim.pipe([0.442, 0.29, -1.577], [0.442, 0.281, tip + 0.014], 0.012, red);
      b.metal.ring([0.442, 0.248, tip + 0.018], [0, 0, 1], 0.036, 0.008, 0xde321c, 14, 5);
    }
  } else nose(b);
  tail(piece(b, 6, 'Rear trim'));
  for (const front of [true, false]) {
    if (!b.coachbuilt) bumper(b, front);
    plate(piece(b, !front && b.wagon ? 6 : 0, front ? 'Front plate' : 'Rear plate'), front);
  }
}
