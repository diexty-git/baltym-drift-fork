import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3, Vector4 } from 'three';
import { LakeLights, lakeUniforms, carGlints, reflectionShift } from '../src/ice-lights.js';
import { lampUniforms, placeLight } from '../src/lights.js';
import { Car } from '../src/physics.js';
import { dimensions } from '../src/dimensions.js';
import { demo66 } from '../src/run66.js';
import { Tape, WAKE_FRAMES } from '../src/motion.js';
import { daylight, nextLight, TWILIGHT } from '../src/rules.js';
import { WEATHER } from '../src/sky.js';

const near = (a, b, t = 1e-6) => assert.ok(Math.abs(a - b) < t, a + ' ≠ ' + b);
function lights() {
  const u = { ...lampUniforms(), ...lakeUniforms(), fixtures: { value: [new Vector3(), new Vector3()] } };
  u.dusk.value = 0.68;
  return u;
}
test('Each pair of reflected lenses lies on the eye–virtual lamp ray for every body and camera', () => {
  const u = lights();
  const car = new Car();
  car.x = 105;
  car.z = -31;
  for (const yaw of [0, 0.391, Math.PI, -2.113]) {
    car.yaw = yaw;
    for (let model = 0; model < 3; model++) {
      placeLight(u, model, car, { model, lights: model }, 0.17);
      const { x, y: z, z: fx, w: fz } = u.carLight.value[model];
      for (const front of [true, false]) {
        const [span, h, station] = front ? dimensions(model).lamp : dimensions(model).tailLamp;
        for (const height of [0.32, 1.05, 3.91]) {
          const range = front ? 9 : -7;
          const eye = new Vector3(x + fx * range - fz * 2, height, z + fz * range + fx * 2);
          carGlints(u, model, model, eye);
          const spot = u.headSpot.value[model];
          const axes = u.headAxes.value[model];
          assert.ok(axes.toArray().every(Number.isFinite));
          assert.equal(Math.sign(spot.w), front ? 1 : -1);
          for (const side of [-1, 1]) {
            const virtual = new Vector3(
              x - fx * station - fz * span * side,
              -h,
              z - fz * station + fx * span * side
            );
            const center = eye.clone().lerp(virtual, eye.y / (eye.y + h));
            near(center.y, 0);
            near(center.x, spot.x - fz * spot.z * side);
            near(center.z, spot.y + fx * spot.z * side);
          }
        }
      }
      carGlints(u, model, model, new Vector3(x, 1, z));
      assert.equal(u.headSpot.value[model].w, 0);
    }
  }
});
test('Local lighting follows the car while glints follow the low camera, including distant poles', () => {
  const lake = new LakeLights(),
    u = lights(),
    camera = new PerspectiveCamera(18, 2, 0.03, 600);
  const car = { x: 0, z: 0 };
  const lamp = (x, z) => ({ x, h: 8, z });
  const poles = [lamp(10, 5), lamp(-1, -68), lamp(4, 4), lamp(-5, 3), lamp(7, 7)];
  camera.position.set(0, 1, 12);
  camera.lookAt(0, 0.4, 0);
  lake.update(poles, car, camera, u);
  assert.deepEqual(lake.local, [poles[2], poles[3], poles[4]]);
  assert.equal(u.towers.value, 1);
  const spot = u.towerSpot.value[0];
  near(spot.x, -1 / 9);
  near(spot.y, 12 - 80 / 9);
  assert.ok(spot.z > 0);
  camera.lookAt(0, 1, 55);
  lake.update(poles, car, camera, u);
  assert.equal(u.towers.value, 0);
  lake.update([], car, camera, u);
  assert.equal(lake.local.length, 0);
  assert.equal(u.fixtures.value[0].y, 120);
});
test('Reflected lights stay bounded in a busy arena and never reorder route objects', () => {
  const lake = new LakeLights(),
    u = lights(),
    cam = new PerspectiveCamera(74, 2, 0.08, 900);
  cam.position.set(1, 2, 4);
  const lamps = Array.from({ length: 40 }, (_, i) => ({ x: (i % 3) * 7 - 9, z: i - 64, h: 7.2, id: i }));
  lake.update(lamps, { x: -5, z: -31 }, cam, u);
  assert.equal(u.towers.value, 4);
  assert.equal(lake.visible.length, 5);
  assert.equal(lake.local.length, 3);
  assert.ok(lamps.every((v, i) => v.id === i));
  assert.ok(u.towerSpot.value.every((v) => v.z >= 0 && v.z <= 1 && v.toArray().every(Number.isFinite)));
  u.dusk.value = 0;
  lake.update(lamps, { x: -5, z: -31 }, cam, u);
  assert.equal(u.towers.value, 0);
});
test('Seeking or taking over the opening frame restores only a bounded trail, ending at the exact pose', () => {
  const tape = demo66();
  assert.equal(tape.theme, TWILIGHT);
  const n = tape.count;
  for (const t of [0, 0.134, 0.5, 1.1999, 3.3, 4.85, 5]) {
    const poses = [];
    const end = { ...tape.sample(t).car };
    tape.wake(t, (car, others, dt) => {
      assert.equal(others.length, 0);
      assert.ok(dt > 0 && dt <= 0.05001);
      poses.push({ ...car });
    });
    assert.ok(poses.length >= WAKE_FRAMES && poses.length <= WAKE_FRAMES + 1);
    for (let i = 1; i < poses.length; i++) {
      const a = poses[i - 1],
        b = poses[i];
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1.25);
    }
    near(poses.at(-1).x, end.x);
    near(poses.at(-1).z, end.z);
    assert.equal(tape.count, n);
    assert.equal(tape.duration, 5);
  }
  const empty = new Tape(tape.track, 0, 'solo', tape.drivers[0].cfg);
  empty.wake(0, () => assert.fail('No fictitious pre-roll for a new run'));
});
test('A held reflection follows its own vehicle between captures, except across a recovery', () => {
  const car = {};
  const light = new Vector4(4, 7, 0, -1);
  const cam = new PerspectiveCamera(53, 1.91, 0.01, 500);
  cam.position.set(2, -1.67, 12);
  cam.lookAt(5, 0, 6);
  cam.updateMatrixWorld();
  const m = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse);
  const eye = new Vector3(2, 1.67, 12),
    delta = new Vector3();
  const project = () => {
    const k = eye.y / (eye.y + 0.53);
    return new Vector4(
      eye.x + (light.x - eye.x) * k,
      0,
      eye.z + (light.y + 0.28 - eye.z) * k,
      1
    ).applyMatrix4(m);
  };
  reflectionShift(car, eye, light, m, true, delta);
  const first = project();
  assert.equal(delta.lengthSq(), 0);
  light.x += 0.34;
  light.y -= 0.28;
  eye.x += 0.12;
  eye.y -= 0.012;
  const next = project();
  reflectionShift(car, eye, light, m, false, delta);
  near((next.x + delta.x) / (next.w + delta.z), first.x / first.w);
  near((next.y + delta.y) / (next.w + delta.z), first.y / first.w);
  light.x += 45;
  reflectionShift(car, eye, light, m, false, delta);
  assert.equal(delta.lengthSq(), 0);
  reflectionShift({}, eye, light, m, false, delta);
  assert.equal(delta.lengthSq(), 0);
});

test('Twilight is selectable between sunset and night while old IDs still load', () => {
  assert.deepEqual(
    WEATHER.map((w) => w.name),
    ['Рассвет', 'День', 'Закат', 'Ночь', 'Сумерки']
  );
  assert.equal(TWILIGHT, 4);
  assert.equal(nextLight(2), TWILIGHT);
  assert.equal(nextLight(TWILIGHT), 3);
  assert.equal(nextLight(3), 0);
  for (let i = 0; i <= 4; i++) assert.equal(daylight(i), i);
  assert.equal(daylight(5), -1);
});
