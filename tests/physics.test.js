import test from 'node:test';
import assert from 'node:assert/strict';
import { Car, STEP } from '../src/physics.js';
import { DEG, random, clamp } from '../src/math.js';
import { TRACKS } from '../src/tracks.js';
import { Coach, Run } from '../src/session.js';

function drive(c, sec, input, assist = 2) {
  for (let i = 0; i < Math.round(sec / STEP); i++) c.step(input, STEP, assist);
  return c;
}

test('RWD launch, shifting, braking and reverse', () => {
  const c = new Car();
  drive(c, 5.3, { gas: 1 });
  assert.ok(c.speed > 13 && c.speed < 16);
  assert.ok(c.z < -30 && Math.abs(c.x) < 0.01);
  assert.ok(c.wheel > c.speed && c.gear === 2);
  drive(c, 2.3, { brake: 1 });
  assert.ok(c.speed < 4);
  drive(c, 2, { brake: 1 });
  assert.equal(c.gear, -1);
  assert.ok(c.u < -2);
  drive(c, 3, { gas: 1 });
  assert.ok(c.u > 2);
});

test('Sustained oversteer requires physical opposite lock and reverses smoothly', () => {
  for (const dir of [-1, 1]) {
    const c = drive(new Car(), 4, { gas: 1 });
    drive(c, 2.8, { gas: 1, steer: dir });
    assert.ok(c.beta * dir > 32 * DEG && c.beta * dir < 42 * DEG);
    assert.ok(c.steer * dir < -24 * DEG);
    assert.ok(c.r * dir > 0.2 && c.speed > 9);
    drive(c, 2.8, { gas: 1, steer: -dir });
    assert.ok(c.beta * dir < -26 * DEG);
    assert.ok(c.steer * dir > 19 * DEG);
    drive(c, 2, { gas: 0.25 });
    assert.ok(Math.abs(c.beta) < 5 * DEG);
  }
});

test('Manual steering cannot turn a stationary car. Handbrake locks the rear axle', () => {
  const c = drive(new Car(), 2, { steer: 1 }, 0);
  assert.equal(c.speed, 0);
  assert.equal(c.yaw, 0);
  drive(c, 5, { gas: 1 });
  drive(c, 0.36, { hand: 1, gas: 1, steer: 1 });
  assert.ok(c.wheel === 0 && c.speed > 9);
});

test('Four independent upgrades change the model', () => {
  const a = new Car(),
    b = new Car({ tires: 3 }),
    engine = new Car({ engine: 3 }),
    rack = new Car({ rack: 3 }),
    stiff = new Car({ springs: 3 });
  for (const c of [a, b, engine, rack, stiff]) drive(c, 5, { gas: 1 });
  assert.ok(b.speed > a.speed);
  for (const c of [a, stiff, rack]) drive(c, 2.8, { gas: 1, steer: 1 });
  assert.ok(rack.beta > a.beta + 12 * DEG);
  assert.ok(Math.abs(stiff.roll) < Math.abs(a.roll));
  drive(engine, 7, { gas: 1 });
  assert.ok(engine.speed > drive(new Car(), 12, { gas: 1 }).speed);
});


test('VAZ-21004 has independent stage-based engine and gearbox physics', () => {
  const stock = new Car({ model: 3, engine: 0 });
  const stage1 = new Car({ model: 3, engine: 1 });
  const stage2 = new Car({ model: 3, engine: 2 });
  const stage3 = new Car({ model: 3, engine: 3 });
  assert.equal(stock.spec.engine.label, 'Сток');
  assert.equal(stage1.spec.engine.label, 'Stage 1');
  assert.equal(stage2.spec.engine.label, 'Stage 2');
  assert.equal(stage3.spec.engine.label, 'Stage 3');
  assert.equal(stock.spec.gearbox, null); // Keep the original 2104 five-speed gearing.
  assert.equal(stock.spec.hp, 135);
  assert.equal(stage3.spec.hp, 209);
  assert.equal(stage3.spec.engine.peakTorqueNm, 263);
  for (const c of [stock, stage1, stage2, stage3]) {
    drive(c, 7, { gas: 1 });
    assert.ok(c.speed > 0);
    assert.ok(c.rpm <= c.spec.engine.revLimit);
    assert.ok(Number.isFinite(c.speed));
  }
  assert.ok(stage3.speed > stock.speed);
});

test('VAZ-21004 engine swaps use factory stock ratings and their own gearboxes', () => {
  const stock = new Car({ model: 3, engineSwap: 0 });
  const m57 = new Car({ model: 3, engineSwap: 1 });
  const jz = new Car({ model: 3, engineSwap: 2 });
  assert.equal(stock.spec.engine.name, 'Штатный 1.8');
  assert.equal(stock.spec.hp, 135);
  assert.equal(stock.spec.gearbox, null);
  assert.equal(m57.spec.engine.name, 'M57 Bi-Turbo');
  assert.equal(m57.spec.hp, 286);
  assert.equal(m57.spec.engine.peakTorqueNm, 580);
  assert.equal(m57.spec.engine.torqueRpm, 1750);
  assert.equal(m57.spec.gearbox.ratios.length, 6);
  assert.equal(jz.spec.engine.name, '2JZ-GTE');
  assert.equal(jz.spec.hp, 280);
  assert.equal(jz.spec.engine.peakTorqueNm, 451);
  assert.equal(jz.spec.engine.torqueRpm, 3600);
  assert.deepEqual(jz.spec.gearbox.ratios, [3.724, 2.246, 1.541, 1.205, 1, 0.818]);
  drive(stock, 8, { gas: 1 });
  drive(m57, 8, { gas: 1 });
  drive(jz, 8, { gas: 1 });
  assert.ok(Number.isFinite(stock.speed) && Number.isFinite(m57.speed) && Number.isFinite(jz.speed));
  assert.ok(stock.rpm <= stock.spec.engine.revLimit);
  assert.ok(m57.rpm <= m57.spec.engine.revLimit);
  assert.ok(jz.rpm <= jz.spec.engine.revLimit);
  assert.ok(new Car({ model: 3, engineSwap: 2, engine: 3 }).spec.hp > jz.spec.hp);
});

test('BMW E36 325i prototype has its own engine, gearing and Stage tuning', () => {
  const stock = new Car({ model: 4, engine: 0 });
  const stage3 = new Car({ model: 4, engine: 3 });
  assert.equal(stock.spec.engine.name, 'BMW E36 325i');
  assert.equal(stock.spec.engine.code, 'M50B25');
  assert.equal(stock.spec.hp, 192);
  assert.equal(stock.spec.engine.peakTorqueNm, 245);
  assert.equal(stock.spec.gearbox.ratios.length, 5);
  assert.equal(stock.spec.mass, 1390);
  assert.ok(stage3.spec.hp > stock.spec.hp);
  drive(stock, 8, { gas: 1 });
  drive(stage3, 8, { gas: 1 });
  assert.ok(Number.isFinite(stock.speed) && stock.speed > 0);
  assert.ok(Number.isFinite(stage3.speed) && stage3.speed > stock.speed);
});
test('Long mixed input is finite in every car and assistance mode', () => {
  const rnd = random(57);
  for (let model = 0; model < 5; model++)
    for (let mode = 0; mode < 3; mode++) {
      const c = new Car({ model, rack: 3, engine: 3, tires: 3, springs: 3 });
      for (let i = 0; i < 410; i++) {
        drive(
          c,
          0.23,
          {
            steer: rnd() * 2 - 1,
            gas: rnd() < 0.87 ? 1 : 0,
            hand: rnd() < 0.1 ? 1 : 0,
            brake: rnd() < 0.13 ? 1 : 0,
          },
          mode
        );
        for (const v of [c.x, c.z, c.yaw, c.speed, c.roll, c.r, c.steer, c.wheel, c.rpm])
          assert.ok(Number.isFinite(v));
        assert.ok(c.speed < 69 && Math.abs(c.steer) <= c.spec.lock * DEG);
      }
    }
});

test('No points for reversing and no free lap on return to track', () => {
  const r = new Run(TRACKS[0]);
  for (let i = 0; i < 200; i++) r.step({ brake: 1 });
  assert.equal(r.total, 0);
  assert.equal(r.fraction, 0);
  for (let i = 0; i < 10; i++) r.recover();
  assert.equal(r.check, 0);
  assert.equal(r.done, false);
});

for (const track of TRACKS)
  for (const lead of [false, true])
    for (const digital of [false, true])
      for (const pace of [1, 1.055]) {
        test([track.name, lead ? 'lead' : 'chase', digital ? 'buttons' : 'analog', pace].join(' · '), () => {
          const partner = new Coach(track, 1.15),
            run = new Run(track, {}, 0, 'pair', lead);
          if (lead) partner.reset(-17);
          const driver = new Coach(track, 0);
          driver.car = run.car;
          const error = { steer: 0, gas: 0, brake: 0 },
            keys = {};
          for (let i = 0; i < 120 * 140 && !run.done; i++) {
            if (i % (digital ? 18 : 6) === 0) {
              driver.near = run.near;
              driver.plan(pace);
              // Convert analog requests to held inputs for 150 ms, then release.
              for (const k of Object.keys(error)) {
                error[k] += driver[k];
                keys[k] = clamp(Math.round(error[k]), k === 'steer' ? -1 : 0, 1);
                error[k] -= keys[k];
              }
            }
            partner.tandem(run);
            run.step(digital ? keys : driver, 2, [partner.car]);
            assert.ok(Math.abs(run.near.offset) < track.half + 2);
          }
          assert.ok(run.done);
          assert.equal(run.check, track.gates);
          assert.ok(run.maxAngle > 20 && run.driftTime > 5 && run.pairTime > 3);
          assert.ok(run.score >= track.goals[0]);
          assert.ok(run.reward >= 350);
        });
      }

test('bank contact follows the bumper, damps impact and mirrors the yaw impulse', () => {
  for (const side of [-1, 1]) {
    const p = { rx: 1, rz: 0, offset: side * 8.6 };
    const car = new Car();
    assert.equal(car.bank(p, 10), 0);
    car.yaw = -side * 35 * DEG;
    car.vx = side * 6;
    assert.ok(car.bank(p, 10) > 0.25);
    assert.ok(Math.abs(car.vx) < 6);
    assert.ok(car.r * side > 0);
    assert.ok(car.snowDepth > 0);
    assert.ok(car.impact > 0.4);
    car.reset({ x: 0, z: 0, yaw: 0 });
    assert.equal(car.snowDepth, 0);
  }
});
