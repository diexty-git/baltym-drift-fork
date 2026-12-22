import test from 'node:test';
import assert from 'node:assert/strict';
import { Chase, lookSlip } from '../src/chase.js';
import { sprungPose, AXLES } from '../src/dimensions.js';
import { wrap } from '../src/math.js';

function drive(hz, high) {
  const tracker = new Chase();
  const sample = (t) => (t <= 0.5 ? 2.93 + 1.38 * t : 3.62 - (t - 0.5) * 2.25);
  tracker.turn(sample(0), 0, high, true);
  for (let i = 1; i <= hz; i++) tracker.turn(wrap(sample(i / hz)), 1 / hz, high, false);
  return tracker;
}

test('Chase camera crosses the ±π seam and follows a flick the same way at 30, 60, 90, 120 and 144 Hz', () => {
  for (const high of [true, false]) {
    const ref = drive(60, high);
    assert.ok(ref.velocity < -2 && ref.velocity > -2.26);
    for (const fps of [30, 90, 120, 144]) {
      const other = drive(fps, high);
      assert.ok(Math.abs(ref.yaw - other.yaw) < 1e-9);
      assert.ok(Math.abs(ref.velocity - other.velocity) < 1e-9);
    }
    const angle = ref.yaw;
    assert.equal(ref.turn(2.2, 0, high, false), angle);
    assert.equal(ref.turn(-2.7, 0, high, true), -2.7);
    assert.equal(ref.velocity, 0);
  }
});

test('Counter-look fades continuously through a sideways stop and reverse', () => {
  const car = { speed: 14, u: 9, beta: 1.12 };
  assert.equal(lookSlip(car), car.beta);
  const left = lookSlip({ ...car, u: -0.721 }),
    right = lookSlip({ ...car, u: -0.719 });
  assert.ok(Math.abs(left - right) < 0.001);
  assert.equal(lookSlip({ ...car, speed: 0 }), 0);
  assert.equal(lookSlip({ ...car, u: -10 }), 0);
});

test('Ridge travel is reproducible in replay and respects the bump stops on snow', () => {
  for (const level of [0, 1, 2, 3]) {
    for (let x = 0; x < 180; x++) {
      const state = Object.freeze({
        x,
        z: -x * 0.2,
        yaw: x * 0.013,
        off: 1,
        speed: 23,
        roll: 0.074,
        pitch: -0.06,
      });
      const pose = sprungPose(state, level);
      assert.deepEqual(sprungPose({ ...state }, level), pose);
      for (const side of [-0.831, 0.831])
        for (const z of AXLES) assert.ok(pose.y + side * pose.roll - z * pose.pitch >= -0.050001);
    }
  }
});
