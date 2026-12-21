import test from 'node:test';
import assert from 'node:assert/strict';
import { Car, STEP } from '../src/physics.js';
import { DEG } from '../src/math.js';

function hold(car, seconds, controls, mode = 2) {
  let minimum = Infinity;
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    car.step(controls, STEP, mode);
    minimum = Math.min(minimum, Math.abs(car.beta) / DEG);
  }
  return minimum;
}
function slide(direction = 1, model = 0, level = 0, mode = 2) {
  const car = new Car({ model, tires: level, engine: level, rack: level, springs: level });
  hold(car, 4.8, { gas: 1 }, mode);
  hold(car, 2, { steer: direction, gas: 1 }, mode);
  assert.ok((car.beta * direction) / DEG > 31);
  return car;
}
test('A short lift trims torque without losing the held drift, even after reapplying power', () => {
  for (const steer of [-1, 1])
    for (let model = 0; model < 3; model++)
      for (const level of [0, 3]) {
        const c = slide(steer, model, level);
        const entry = Math.abs(c.beta) / DEG;
        hold(c, 0.18, { steer });
        assert.ok(c.throttle < 0.32);
        assert.ok(c.charge > c.throttle);
        const min = hold(c, 1.25, { steer, gas: 1 });
        assert.ok(entry - min < 3.2, 'lost ' + (entry - min).toFixed(1) + ' degrees');
        assert.ok((c.beta * steer) / DEG > entry - 3);
      }
});
test('Partial pedal, lift and full throttle settle to separate angles', () => {
  const angles = [0, 0.5, 1].map((gas) => {
    const c = slide();
    hold(c, 1.9, { gas, steer: 1 });
    return Math.abs(c.beta) / DEG;
  });
  assert.ok(angles[0] < 7);
  assert.ok(angles[1] > 21 && angles[1] < 33);
  assert.ok(angles[2] > 34);
});
test('A handbrake tap suspends the slide even with the steering released, then expires', () => {
  for (const steer of [-1, 1]) {
    const normal = slide(steer),
      tapped = slide(steer);
    const speed = tapped.speed;
    hold(normal, 0.6, {});
    hold(tapped, 0.14, { hand: 1 });
    hold(tapped, 0.46, {});
    assert.ok(Math.abs(tapped.beta) / DEG > 28);
    assert.ok(Math.abs(normal.beta) / DEG < 17);
    assert.ok(tapped.hand === 0 && tapped.speed < speed);
    hold(tapped, 1.8, {});
    assert.equal(tapped.hang, 0);
    assert.equal(tapped.anchor, 0);
    assert.ok(Math.abs(tapped.beta) < 0.09);
  }
});
test('Reversal, recovery, manual steering and braking cancel handbrake support', () => {
  const build = () => {
    const c = slide();
    hold(c, 0.14, { hand: 1 });
    hold(c, 0.08, {});
    assert.ok(c.hang > 0.25);
    return c;
  };
  const c = build();
  c.step({ steer: -1, gas: 1 });
  assert.equal(c.anchor, 0);
  hold(c, 0.9, { steer: -1, gas: 1 });
  assert.ok(c.beta < 0);
  const manual = build();
  manual.step({ gas: 1 }, STEP, 0);
  assert.equal(manual.hang, 0);
  const brake = build();
  hold(brake, 0.22, { brake: 1 });
  assert.equal(brake.anchor, 0);
  const reset = build();
  reset.reset({ x: 0, z: 0, yaw: 0 });
  assert.equal(reset.charge + reset.hang, 0);
});
