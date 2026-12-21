import test from 'node:test';
import assert from 'node:assert/strict';
import { Convoy } from '../src/convoy.js';
import { Run } from '../src/session.js';
import { PLAZA, BAYS } from '../src/plaza.js';
import { PLACES } from '../src/tracks.js';
import { clearance } from '../src/contact.js';
import { Tape } from '../src/motion.js';
import { snapshot } from '../src/stats.js';
import { STEP } from '../src/physics.js';

function session(model = 0, level = 0) {
  const cfg = { model, tires: level, rack: level, engine: level, springs: level };
  const run = new Run(PLAZA, cfg, 0, 'pair', true);
  const convoy = new Convoy(run.car, cfg);
  const tick = (gas = 0, steer = 0, brake = 0, hand = 0) => {
    const input = { gas, steer, brake, hand };
    convoy.step(run.car, input);
    run.step(input, 2, convoy.cars);
  };
  return { run, convoy, cfg, tick };
}
function checkGrid({ run, convoy }) {
  const cars = [run.car, ...convoy.cars];
  assert.equal(cars.length, 6);
  assert.equal(new Set(cars.map((q) => q.id)).size, 6);
  for (const [idx, car] of cars.entries()) {
    assert.ok(car.parked && car.speed === 0);
    assert.ok(BAYS.slice(0, 6).some((q) => car.x === q.x && car.z === q.z));
    for (let i = 0; i < idx; i++) assert.ok(clearance(car, cars[i]) > 1.5);
  }
}
test('convoy parks in six separate spaces, waits and regroups without bringing its trail back', () => {
  const s = session();
  checkGrid(s);
  for (let i = 0; i < 1200; i++) s.tick();
  checkGrid(s);
  assert.equal(s.run.started, false);
  assert.equal(s.run.total, 0);
  assert.equal(s.convoy.trail.distance, 0);
  for (let i = 0; i < 1440; i++) s.tick(1, i >= 624 ? 1 : 0);
  const bank = s.run.total;
  assert.ok(bank > 2000);
  assert.ok(s.convoy.trail.distance > 120);
  s.run.recover();
  s.convoy.reset(s.run.car);
  for (let i = 0; i < 420; i++) s.tick();
  checkGrid(s);
  assert.equal(s.run.total, bank);
  assert.equal(s.run.pairBoost, 1);
  assert.equal(s.convoy.trail.distance, 0);
  assert.equal(s.run.completed, 0);
  assert.equal(s.run.reward, Math.floor(bank / 10));
});

test('full throttle then a single turn at 50 km/h gives every stock car a sustained tandem and five sideways followers', () => {
  for (const model of [0, 1, 2])
    for (const side of [-1, 1]) {
      const { run, convoy, tick } = session(model);
      let turning = false,
        simultaneous = 0;
      for (let f = 0; f < 16 / STEP; f++) {
        turning ||= run.car.speed * 3.6 >= 49.5;
        tick(1, turning ? side : 0);
        if (!turning) assert.equal(run.touches, 0);
        if (
          run.drifting &&
          convoy.cars.every((c) => c.speed > 5 && run.car.beta * c.beta > 0 && Math.abs(c.beta) > 0.27)
        )
          simultaneous++;
      }
      assert.ok(simultaneous > 0);
      assert.equal(run.bestBoost, 8);
      assert.ok(run.closeBest > 6);
    }
});

test('the group can hold a tight circle on upgraded tyres, motor, suspension and rack', () => {
  for (const model of [0, 1, 2])
    for (const side of [-1, 1]) {
      const { run, convoy, tick } = session(model, 3);
      for (let f = 0; f < 38 / STEP; f++) {
        tick(1, f * STEP >= 5.2 ? side : 0);
        if (f * STEP < 5.2) assert.equal(run.touches, 0);
        for (const c of convoy.cars) assert.ok(Number.isFinite(c.x + c.z + c.yaw + c.speed));
      }
      assert.ok(run.bestBoost >= 7.8);
      assert.ok(run.closeBest > 6);
      assert.ok(run.pairTime > 9);
    }
});

test('followers brake with the leader and do not shove a parked player or go into reverse', () => {
  for (const model of [0, 1, 2])
    for (const level of [0, 3])
      for (const start of [3, 5.2, 7.2]) {
        const { run, convoy, tick } = session(model, level);
        for (let f = 0; f < (start + 9) / STEP; f++) {
          if (f * STEP < start) tick(1);
          else tick(0, 0, run.car.speed > 1.2 ? 1 : 0, 1);
        }
        assert.equal(run.touches, 0);
        assert.equal(run.total, 0);
        assert.ok(run.car.parked);
        for (const c of convoy.cars) {
          assert.ok(c.parked && c.speed < 0.01 && c.gear > 0);
          assert.ok(clearance(c, run.car) >= 0);
        }
      }
});

test('convoy records all five cars through a transition and banks a single driver result', () => {
  const { run, convoy, tick, cfg } = session();
  const tape = new Tape(
    PLAZA.id,
    2,
    run.mode,
    cfg,
    convoy.fleet.map((a) => [a.car.id, a.cfg])
  );
  for (let f = 0; f < 17 / STEP; f++) {
    tick(1, f < 624 ? 0 : f < 1100 ? 1 : -1, 0, f >= 1060 && f < 1100 ? 1 : 0);
    tape.record(run.car, convoy.cars, run.metres);
  }
  assert.ok(run.transitions > 0);
  run.finishSession();
  const race = snapshot(run, '42', 0, true);
  assert.deepEqual([race.mode, race.track, race.laps], ['pair', PLAZA.id, 0]);
  assert.ok(race.points > 0 && race.pair > 1000 && race.pair <= race.drift);
  const saved = Tape.restore(tape.pack(), PLACES);
  assert.equal(saved.mode, 'pair');
  const { car, others } = saved.sample(8);
  assert.equal(others.length, 5);
  assert.ok(others.every((c) => c.speed > 4 && Number.isFinite(c.x + c.z)));
  assert.ok(car.speed > 4);
});
