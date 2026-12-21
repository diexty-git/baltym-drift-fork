import * as T from 'three';
import { Batch, flat, matte, canvasMap } from './geometry.js';
import { DEG, clamp, TAU } from './math.js';

function dialMap(tach) {
  return canvasMap(256, 256, (g, w, h) => {
    g.translate(128, 128);
    const base = g.createRadialGradient(-25, -80, 1, 0, 0, 126);
    base.addColorStop(0, '#192a35');
    base.addColorStop(1, '#070c10');
    g.fillStyle = base;
    g.fillRect(-128, -128, 256, 256);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i <= 40; i++) {
      const angle = (i * 6 - 120) * DEG;
      const large = i % 5 === 0,
        red = tach && i > 31;
      g.save();
      g.rotate(angle);
      g.fillStyle = red ? '#ff4815' : '#fcf8dc';
      g.fillRect(large ? -2 : -1, -115, large ? 4 : 2, large ? 16 : 8);
      if (large) {
        g.translate(0, -79);
        g.rotate(-angle);
        g.font = 'bold 22px Arial';
        g.fillText(i * (tach ? 0.2 : 4), 0, 0);
      }
      g.restore();
    }
    g.font = '600 15px Arial';
    g.fillStyle = '#ffdf8e';
    g.fillText(tach ? '×1000' : 'КМ/Ч', 0, 51);
    g.font = 'bold 14px Arial';
    g.fillStyle = '#81929b';
    g.fillText(tach ? 'RPM' : 'ВАЗ', 0, -33);
  });
}

const leather = 0x171b21,
  edge = 0x343741,
  panel = 0x111317,
  orange = 0xff5821;
function gauge(parent, x, y, z, tach) {
  const group = new T.Group();
  const bezel = new Batch(matte());
  bezel.pipe([0, 0, -0.01], [0, 0, 0], 0.071, 0x0d141b, 32);
  bezel.ring([0, 0, 0.001], [0, 0, 1], 0.066, 0.0035, 0x565961, 40);
  bezel.finish(group);
  const face = new T.Mesh(
    new T.CircleGeometry(0.063, 40),
    new T.MeshBasicMaterial({ map: dialMap(tach), toneMapped: false })
  );
  face.position.z = 0.002;
  group.add(face);
  const needle = new Batch(flat());
  needle.face(
    [
      [-0.0025, -0.016, 0.004],
      [0.0025, -0.016, 0.004],
      [0.001, 0.055, 0.004],
      [-0.0008, 0.055, 0.004],
    ],
    0xff4d13
  );
  needle.pipe([0, 0, 0.004], [0, 0, 0.006], 0.008, 0x2f353b, 12);
  const hand = needle.finish(group);
  group.position.set(x, y, z);
  group.rotation.x = -0.33;
  parent.add(group);
  return (value) => {
    hand.rotation.z = (120 - clamp(value / (tach ? 8000 : 160)) * 240) * DEG;
  };
}

export function makeCockpit(body, rearMap) {
  const cab = new T.Group();
  body.add(cab);
  const plastics = new Batch(matte()),
    buttons = new Batch(flat());
  // The top of the dash, the sun hood over the gauges and the centre console.
  plastics.box(0, 0.794, -0.442, 1.475, 0.22, 0.37, panel, null, 0.028);
  plastics.box(-0.339, 0.891, -0.436, 0.496, 0.186, 0.243, leather, null, 0.033);
  plastics.box(-0.339, 0.928, -0.316, 0.465, 0.143, 0.053, 0x080e13, [-0.33, 0, 0], 0.012);
  plastics.box(-0.34, 1.011, -0.398, 0.508, 0.021, 0.197, 0x1b212a, [0.024, 0, 0], 0.009);
  for (const dx of [-1, 1]) {
    plastics.box(-0.34 + dx * 0.239, 0.935, -0.347, 0.022, 0.147, 0.112, edge, [-0.42, 0, 0]);
  }
  const speed = gauge(cab, -0.43, 0.93, -0.282, false);
  const rpm = gauge(cab, -0.257, 0.93, -0.282, true);
  for (const x of [0.104, 0.227]) {
    plastics.box(x, 0.878, -0.323, 0.118, 0.089, 0.115, edge, null, 0.008);
    plastics.box(x, 0.882, -0.263, 0.102, 0.071, 0.012, 0x05080c);
    for (let j = 0; j < 5; j++)
      plastics.box(x, 0.853 + 0.014 * j, -0.251, 0.101, 0.004, 0.016, 0x42454e, [-0.1, 0, 0]);
  }
  for (let j = 0; j < 4; j++) {
    const x = 0.023 + j * 0.066;
    plastics.box(x, 0.77, -0.243, 0.056, 0.064, 0.044, leather, [-0.27, 0, 0]);
    buttons.box(x, 0.785, -0.215, 0.025, 0.012, 0.004, j === 1 ? 0xff5121 : 0x565146);
  }
  for (let side of [-1, 1]) {
    plastics.pipe([0.742 * side, 0.847, -0.649], [0.638 * side, 1.337, -0.159], 0.032, 0x19202b, 7);
    plastics.box(side * 0.72, 0.776, 0, 0.121, 0.201, 1.333, leather, null, 0.017);
    plastics.box(side * 0.608, 0.829, 0.023, 0.139, 0.043, 0.294, edge, null, 0.017);
  }
  plastics.box(0, 1.333, 0.23, 1.36, 0.055, 0.816, 0x191c22);
  plastics.box(-0.342, 1.323, -0.126, 0.457, 0.031, 0.149, 0x242a30);
  plastics.box(-0.068, 1.274, -0.291, 0.199, 0.067, 0.025, black, null, 0.008);
  plastics.pipe([-0.068, 1.283, -0.3], [-0.068, 1.358, -0.222], 0.01, black, 7);
  const mirror = new T.Mesh(
    new T.PlaneGeometry(0.183, 0.052),
    new T.MeshBasicMaterial({ map: rearMap, side: T.DoubleSide })
  );
  mirror.scale.x = -1;
  mirror.position.set(-0.068, 1.274, -0.276);
  cab.add(mirror);
  // Each fender mirror shows the matching half of the rear camera feed.
  const edges = new Batch(new T.MeshBasicMaterial({ map: rearMap, side: T.DoubleSide }));
  for (const side of [-1, 1]) {
    const corner = (x, y) => [side * 0.917 + x * 0.982 + 0.002 * side, 0.998 + y, -0.494 + side * 0.189 * x];
    const left = side < 0 ? 0.988 : 0.49,
      right = side < 0 ? 0.51 : 0.012;
    edges.quad(
      corner(-0.076, -0.042),
      corner(0.076, -0.042),
      corner(0.076, 0.042),
      corner(-0.076, 0.042),
      0xffffff,
      [
        [left, 0.04],
        [right, 0.04],
        [right, 0.96],
        [left, 0.96],
      ]
    );
  }
  edges.finish(cab);
  plastics.finish(cab);
  buttons.finish(cab);
  const steering = new T.Group();
  steering.position.set(-0.338, 0.949, -0.142);
  steering.rotation.x = -0.392;
  const rim = new Batch(matte());
  rim.ring([0, 0, 0], [0, 0, 1], 0.166, 0.015, 0x15171b, 48, 8);
  rim.ring([0, 0, 0.007], [0, 0, 1], 0.156, 0.002, 0x7c3728, 48, 5);
  rim.pipe([0, 0, -0.031], [0, 0, 0.008], 0.046, black, 24);
  for (let j = 0; j < 3; j++) {
    const a = [-0.11, Math.PI + 0.11, -Math.PI / 2][j];
    const x = Math.cos(a),
      y = Math.sin(a);
    rim.box(0.095 * x, 0.095 * y, -0.01, 0.141, 0.034, 0.008, 0x53565b, [0, 0, a]);
    for (const r of [0.063, 0.093, 0.122])
      rim.pipe([x * r, y * r, -0.007], [x * r, y * r, -0.003], 0.0095, black, 10);
  }
  for (let j = 0; j < 6; j++) {
    const a = (j * TAU) / 6,
      x = 0.034 * Math.sin(a),
      y = 0.034 * Math.cos(a);
    rim.pipe([x, y, 0.008], [x, y, 0.013], 0.0032, 0x929497, 6);
  }
  rim.pipe([-0.012, 0.166, 0], [0.012, 0.166, 0], 0.016, orange, 12);
  rim.pipe([0, 0, 0.008], [0, 0, 0.012], 0.023, orange, 18);
  const wheel = rim.finish(steering);
  cab.add(steering);
  return {
    group: cab,
    update(state, enabled) {
      cab.visible = enabled;
      if (!enabled) return;
      speed(state.speed * 3.6);
      rpm(state.rpm);
      wheel.rotation.z = -(state.steerL + state.steerR) * 2.15;
    },
  };
}
const black = 0x060a10;
