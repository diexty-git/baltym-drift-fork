import * as T from 'three';
import { Batch, flat, canvasMap } from './geometry.js';
import { TAU, damp, clamp } from './math.js';

const black = 0x0c1015,
  skin = 0x282c34,
  rubber = 0x141920,
  chrome = 0xa2a3a4;
const normal = [0, 0, 1];
const wheelRadius = 0.162;
function spokes(b, count, classic) {
  const shape = new T.Shape();
  shape.moveTo(0.029, -0.02);
  shape.lineTo(0.089, -0.015);
  shape.lineTo(0.146, -0.019);
  shape.lineTo(0.161, -0.024);
  shape.lineTo(0.161, 0.024);
  shape.lineTo(0.111, 0.014);
  shape.lineTo(0.038, 0.023);
  shape.lineTo(0.029, -0.02);
  for (const x of [0.066, 0.094, 0.121]) {
    const cut = new T.Path();
    cut.absarc(x, 0.001, 0.0077, 0, TAU, true);
    shape.holes.push(cut);
  }
  const geo = new T.ExtrudeGeometry(shape, {
    depth: 0.004,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.001,
    bevelThickness: 0.0008,
    curveSegments: 6,
  });
  for (let i = 0; i < count; i++) {
    const a = [-0.16, Math.PI + 0.16, Math.PI * 1.5][i];
    b.add(geo, classic ? 0x8d806d : 0x545d67, 0, 0, -0.008, [0, 0, a]);
  }
  geo.dispose();
}
function emblem(cfg) {
  const tex = canvasMap(192, 192, (g) => {
    g.fillStyle = '#10141b';
    g.fillRect(0, 0, 192, 192);
    g.strokeStyle = '#ff6234';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(96, 96, 85, 0, TAU);
    g.stroke();
    g.textAlign = 'center';
    g.fillStyle = '#f8e7ce';
    g.font = 'italic 87px "Russo One", Arial';
    g.fillText(String(cfg.number).padStart(2, '0'), 94, 122, 138);
    g.font = 'bold 19px Arial';
    g.fillText('БАЛТЫМ', 96, 151);
  });
  const badge = new T.Mesh(
    new T.CircleGeometry(0.023, 32),
    new T.MeshBasicMaterial({ map: tex, color: 0xabb1b6 })
  );
  badge.position.z = 0.018;
  return badge;
}
function wheel(parent, material, cfg) {
  const group = new T.Group();
  parent.add(group);
  const rim = new Batch(material);
  const classic = cfg.model === 1;
  const marker = classic ? 0xe8b759 : cfg.model === 2 ? 0x60cbf5 : 0xfa6824;
  const cylinder = (a, b, r, color, r2 = r) => rim.pipe([0, 0, a], [0, 0, b], r, color, 32, r2);
  cylinder(-0.116, -0.049, 0.031, black, 0.04);
  for (let i = 0; i < 6; i++) cylinder(-0.075 + i * 0.006, -0.072 + i * 0.006, 0.041, skin);
  cylinder(-0.042, 0.003, 0.043, black);
  spokes(rim, 3, classic);
  rim.ring([0, 0, 0], normal, wheelRadius, 0.016, classic ? 0x2e2927 : skin, 96, 12);
  rim.ring([0, 0, 0.009], normal, 0.149, 0.0017, 0x080b11, 72, 5);
  rim.ring([0, 0, 0.009], normal, 0.175, 0.0014, 0x15171d, 84, 5);
  // Tangential cross-stitches on the inner edge of the suede.
  for (let i = 0; i < 118; i++) {
    const a = (i * TAU) / 118,
      r = 0.151;
    rim.box(
      r * Math.cos(a),
      r * Math.sin(a),
      0.0117,
      0.0034,
      0.0044,
      0.00092,
      i % 2 === 0 ? 0xb25834 : 0x815444,
      [0, 0, a + (i % 2 ? 0.42 : -0.42)]
    );
  }
  for (const s of [-1, 1]) {
    const x = s * 0.147;
    rim.pipe([x, 0.034, -0.002], [x, 0.014, 0.001], 0.013, skin, 14, 0.019);
    rim.pipe([x, 0.014, 0.001], [x, -0.031, 0.001], 0.019, skin, 14, 0.014);
  }
  for (const x of [-0.011, 0.011])
    rim.pipe([x - 0.002, 0.1617, 0], [x + 0.002, 0.1617, 0], 0.0165, rubber, 14);
  rim.pipe([-0.009, 0.162, 0], [0.009, 0.162, 0], 0.0168, marker, 18);
  cylinder(0.002, 0.009, 0.043, classic ? 0x423937 : 0x232831);
  rim.ring([0, 0, 0.01], normal, 0.041, 0.0017, 0x5f6570, 40, 5);
  cylinder(0.008, 0.015, 0.029, black);
  rim.ring([0, 0, 0.016], normal, 0.025, 0.0017, chrome, 28, 4);
  for (let j = 0; j < 6; j++) {
    const a = ((j + 0.5) * TAU) / 6,
      x = 0.034 * Math.cos(a),
      y = 0.034 * Math.sin(a);
    rim.pipe([x, y, 0.008], [x, y, 0.013], 0.0039, chrome, 8);
    rim.pipe([x, y, 0.013], [x, y, 0.0134], 0.0019, black, 6);
  }
  rim.finish(group);
  group.add(emblem(cfg));
  return group;
}

const round = new T.SphereGeometry(1, 12, 7);
function glove(parent, side, material, accent) {
  const mount = new T.Group();
  parent.add(mount);
  const b = new Batch(material);
  const piece = (x, y, z, w, h, d, tint, rx = 0, ry = 0, rz = 0) =>
    b.add(round, tint, x * side, y, z, [rx, ry * side, rz * side], new T.Vector3(w, h, d));
  // Palm, then four independently curved fingers wrapped behind the rim.
  piece(0.011, -0.006, 0.024, 0.039, 0.048, 0.0195, rubber, -0.16, 0.15, 0.03);
  piece(0.021, -0.011, 0.034, 0.03, 0.041, 0.014, 0x465466, -0.23, 0.19, -0.31);
  for (let j = 0; j < 4; j++) {
    const y = 0.029 - j * 0.0182,
      len = 1 - j * 0.039,
      dx = j === 0 ? -0.003 : j === 3 ? -0.004 : 0;
    const color = j % 2 ? 0x232a32 : 0x272e36;
    piece(0.015 + dx, y, 0.024, 0.026 * len, 0.0104, 0.0115, color, -0.02, -0.37, 0.095 - j * 0.024);
    piece(0.024 + dx, y, 0.003, 0.012 * len, 0.0103, 0.0225, color, 0.03, -0.09);
    piece(0.008 + dx, y, -0.015, 0.02 * len, 0.0093, 0.0106, 0x151a20, 0.05, 0.22);
    piece(-0.009 + dx, y, -0.012, 0.011, 0.009, 0.01, rubber, 0.05, 0.26);
    piece(0.024 + dx, y, 0.023, 0.012, 0.0066, 0.0095, 0x414750, -0.18, -0.29);
  }
  // Thumb crosses toward the inside of the rim above the spoke.
  piece(-0.009, 0.001, 0.027, 0.015, 0.031, 0.014, 0x252b33, -0.12, -0.45, 0.48);
  piece(-0.021, 0.024, 0.018, 0.0124, 0.024, 0.0118, skin, -0.49, -0.18, 0.24);
  piece(-0.024, 0.039, 0.008, 0.011, 0.014, 0.011, rubber, -0.43, -0.12, 0.13);
  piece(0.012, -0.046, 0.05, 0.031, 0.04, 0.025, 0x202732, -0.56, 0.16, 0.21);
  for (const j of [0, 1, 2])
    piece(
      0.004 + j * 0.006,
      -0.009,
      0.049,
      0.0021,
      0.012,
      0.0025,
      j === 2 ? accent : 0xa1a8af,
      -0.17,
      0.08,
      -0.46
    );
  for (let j = 0; j < 3; j++) {
    b.box(
      0.013 * side,
      -0.053 - j * 0.005,
      0.07 + j * 0.003,
      0.053,
      0.003,
      0.0035,
      j === 1 ? accent : 0x12171f,
      [-0.57, 0.14 * side, 0.08 * side]
    );
  }
  b.finish(mount);
  const sleeve = new Batch(material);
  sleeve.pipe([0, 0, 0], [0, 1, 0], 0.059, 0x1c2431, 16, 0.038);
  sleeve.pipe([0, 0.85, 0], [0, 1.02, 0], 0.041, 0x303843, 16, 0.034);
  sleeve.pipe([0, 0.872, 0], [0, 0.887, 0], 0.041, accent, 16, 0.04);
  sleeve.pipe([0, 0.825, 0], [0, 0.838, 0], 0.042, 0xa9afb6, 16);
  for (let j = 0; j < 4; j++) {
    const h = 0.1 + j * 0.158;
    sleeve.pipe([0, h, 0], [0, h + 0.13, 0], 0.062 - h * 0.016, 0x222a36, 14, 0.05 - h * 0.014);
  }
  const forearm = sleeve.finish(parent);
  const upper = new Batch(material);
  upper.pipe([0, 0, 0], [0, 1, 0], 0.066, 0x222a36, 16, 0.059);
  upper.pipe([0, 0.24, 0], [0, 0.73, 0], 0.065, 0x28323d, 16, 0.064);
  upper.pipe([0, 0.61, 0], [0, 0.666, 0], 0.066, 0x424b56, 16);
  const shoulderPiece = upper.finish(parent);
  const jointPad = new Batch(material);
  jointPad.add(round, 0x242d38, 0, 0, 0, null, new T.Vector3(0.061, 0.063, 0.061));
  const elbowPad = jointPad.finish(parent);
  const shoulder = new T.Vector3(0.171 * side, -0.057, 0.506);
  const elbow = new T.Vector3(),
    bend = new T.Vector3();
  const up = new T.Vector3(0, 1, 0),
    joint = new T.Vector3(),
    direction = new T.Vector3();
  const align = (part, a, b) => {
    direction.copy(b).sub(a);
    part.position.copy(a);
    part.scale.y = direction.length();
    part.quaternion.setFromUnitVectors(up, direction.normalize());
  };
  return (turn, release, target) => {
    const angle = turn + (side < 0 ? Math.PI - 0.095 : 0.095);
    const x = Math.cos(angle) * wheelRadius,
      y = Math.sin(angle) * wheelRadius;
    mount.position.set(x, y, 0.001);
    if (release > 0) {
      mount.position.lerp(target, release);
      // Bring the fingers up and over the rim before crossing to the tunnel.
      mount.position.z += 0.075 * Math.sin(Math.PI * release);
    }
    mount.rotation.set(-0.36 * release, side * release * 0.51, turn * 0.56 * (1 - release));
    joint
      .set(0.012 * side, -0.065, 0.057)
      .applyQuaternion(mount.quaternion)
      .add(mount.position);
    // Two-bone IK. Bend down and slightly out, keeping the elbow between
    // the door card and the tunnel when crossing to either lever.
    direction.copy(joint).sub(shoulder);
    const reach = Math.max(0.04, direction.length());
    direction.multiplyScalar(1 / reach);
    bend.set(0.32 * side, -1, -0.06);
    bend.addScaledVector(direction, -bend.dot(direction)).normalize();
    const along = (0.297 ** 2 - 0.306 ** 2 + reach * reach) / (2 * reach);
    const offset = Math.sqrt(Math.max(0.0004, 0.297 ** 2 - along ** 2));
    elbow.copy(shoulder).addScaledVector(direction, along).addScaledVector(bend, offset);
    elbow.x = side * clamp(elbow.x * side, 0.141, 0.226);
    elbowPad.position.copy(elbow);
    align(shoulderPiece, shoulder, elbow);
    align(forearm, elbow, joint);
  };
}
function driverLegs(parent, material) {
  const trousers = new Batch(material);
  for (const side of [-1, 1]) {
    const x = -0.329 + 0.105 * side;
    const knee = [x, 0.595, -0.173],
      hip = [x - 0.019 * side, 0.615, 0.32];
    trousers.pipe(hip, knee, 0.099, 0x202937, 18, 0.078);
    trousers.pipe(
      [x - 0.011 * side, 0.61, 0.193],
      [x - 0.002 * side, 0.597, -0.126],
      0.095,
      0x232e3d,
      18,
      0.083
    );
    trousers.pipe([x - 0.013 * side, 0.7, 0.17], [x, 0.676, -0.128], 0.003, 0x505966, 6);
    trousers.add(round, 0x202937, ...knee, null, new T.Vector3(0.078, 0.077, 0.087));
    trousers.pipe(knee, [x, 0.396, -0.386], 0.077, 0x1d2632, 15, 0.049);
    for (let j = 0; j < 3; j++)
      trousers.pipe(
        [x, 0.625 - j * 0.012, -0.239 - j * 0.007],
        [x, 0.615 - j * 0.012, -0.243 - j * 0.007],
        0.039,
        0x202936,
        10
      );
    trousers.pipe([x, 0.393, -0.41], [x, 0.463, -0.531], 0.048, 0x121820, 14, 0.043);
  }
  const suit = trousers.finish(parent);
  return (state) => {
    suit.position.z = -0.011 * state.brake - 0.003 * state.throttle;
  };
}
export function steering(parent, material, cfg, gear, handbrake) {
  const axis = new T.Group();
  parent.add(axis);
  axis.position.set(-0.329, 0.882, -0.108);
  axis.rotation.x = -0.34;
  const rim = wheel(axis, material, cfg);
  const limbs = new T.Group();
  axis.add(limbs);
  const lap = new T.Group();
  parent.add(lap);
  const legs = driverLegs(lap, material);
  const left = glove(limbs, -1, material, 0xeb531f),
    right = glove(limbs, 1, material, 0xeb531f);
  let rotation = 0,
    reach = 0,
    grip = 0,
    shift = 0,
    pull = 0;
  const gearGrip = new T.Vector3(),
    handGrip = new T.Vector3();
  const inv = axis.quaternion.clone().invert();
  const locate = (v, part, y, z) =>
    v
      .set(0, y, z)
      .applyQuaternion(part.quaternion)
      .add(part.position)
      .sub(axis.position)
      .applyQuaternion(inv);
  return (state, world, dt, reset) => {
    const target = -(state.steerL + state.steerR) * 2.27;
    rotation = reset || !dt ? target : damp(rotation, target, 33, dt);
    rim.rotation.z = rotation;
    lap.visible = limbs.visible = world.opts.hands !== false;
    if (!limbs.visible) return;
    legs(state);
    // At large lock the suede slides through the palms instead of tying the
    // arms in a knot. The right hand briefly reaches for the hydraulic lever.
    const hold = 0.98 * Math.tanh(rotation / 0.98);
    grip = reset || !dt ? hold : damp(grip, hold, 24, dt);
    if (reset) shift = 0;
    if (state.shift > 0) shift = 0.17;
    else shift = Math.max(0, shift - dt);
    const tug = clamp(state.hand * 2.6),
      extension = shift > 0 ? 1 : tug;
    reach = reset ? extension : damp(reach, extension, extension > reach ? 23 : 14, dt);
    if (reach < 0.001) reach = 0;
    if (tug > 0) pull = shift > 0 ? damp(pull, 1, 30, dt) : 1;
    else if (shift > 0) pull = damp(pull, 0, 28, dt);
    if (reach) {
      locate(gearGrip, gear, 0.143, 0.028);
      locate(handGrip, handbrake, 0.171, -0.115);
      gearGrip.lerp(handGrip, pull);
    }
    left(grip, 0);
    right(grip, reach, gearGrip);
  };
}
