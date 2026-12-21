import test from 'node:test';
import assert from 'node:assert/strict';
import { Run, Coach } from '../src/session.js';
import { Car, STEP } from '../src/physics.js';
import { clamp, DEG, wrap } from '../src/math.js';
import { TRACKS } from '../src/tracks.js';
import { packet, RemoteDriver } from '../src/netcode.js';
import { approachPressure, bodyGap, clearance, moderate } from '../src/tandem.js';

test('Spacing checks use each body orientation, including a swinging rear bumper', () => {
  const a = { x: 0, z: 0, yaw: 0 },
    b = { x: 0, z: -5, yaw: 0 };
  assert.ok(Math.abs(bodyGap(a, b) - (5 - 4.13)) < 1e-6);
  b.x = 2.8;
  b.z = 0;
  assert.ok(Math.abs(bodyGap(a, b) - 1.11) < 1e-6);
  b.yaw = Math.PI / 2;
  assert.equal(bodyGap(a, b), 0);
  assert.ok(clearance(a, b) < 0);
  b.yaw = 0;
  b.z = -5.7;
  assert.ok(Math.abs(bodyGap(a, b) - Math.hypot(5.7 - 4.13, 1.11)) < 1e-6);
  assert.equal(bodyGap(a, b), bodyGap(b, a));
});

test('Closing on a moving car trims pedals only, oncoming, stationary and overtaking traffic are ignored', () => {
  const a = new Car(),
    b = new Car();
  a.reset({ x: 0, z: 0, yaw: 0 }, 15);
  b.reset({ x: 0, z: -5.6, yaw: 0 }, 12);
  const pad = { gas: 1, steer: 0.66, brake: 0, hand: 0 };
  assert.ok(approachPressure(a, b) > 0.5);
  assert.equal(approachPressure(b, a), 0);
  assert.ok(clearance(a, b, 0.6) < clearance(a, b));
  let output;
  for (let i = 0; i < 20; i++) output = moderate(a, pad, [b], STEP);
  assert.ok(output.gas < 1 && output.brake > 0.25);
  assert.equal(output.steer, pad.steer);
  assert.equal(pad.gas, 1);
  assert.equal(a.x, 0);
  assert.equal(a.z, 0);
  const hand = { ...pad, hand: 1 };
  assert.equal(moderate(a, hand, [b], STEP), hand);
  b.reset({ x: 0, z: -5.6, yaw: Math.PI }, 15);
  assert.equal(approachPressure(a, b), 0);
  b.reset({ x: 0, z: -5.6, yaw: 0 });
  assert.equal(approachPressure(a, b), 0);
});

test('Network interpolation retains yaw rate, limits braking and still scores a tandem', () => {
  const track = TRACKS[0],
    r = new Run(track, {}, 0, 'online');
  const ghost = new RemoteDriver({ slot: 1, name: 'Лёд' });
  const c = r.car;
  const start = track.at(55);
  c.reset(start, 14);
  c.yaw += 30 * DEG;
  c.r = 0.32;
  r.near = track.nearest(c.x, c.z);
  r.distance = r.bestProgress = 55;
  const state = packet(r, 0);
  state[1] += Math.round(Math.sin(start.yaw) * 505);
  state[2] -= Math.round(Math.cos(start.yaw) * 505);
  state[8] = Math.round(30 * DEG * 1000);
  ghost.push(state, 100);
  const other = ghost.sample(172);
  assert.equal(other.r, 0.32);
  assert.ok(Number.isFinite(clearance(c, other, 0.24)));
  r.step({ gas: 1, steer: 1 }, 2, [other]);
  assert.ok(r.pair > 0.8 && r.pairTime > 0);
  assert.ok(approachPressure(c, other, true) <= 0.22);
  Object.assign(other, { x: c.x, z: c.z });
  r.step({ gas: 1, steer: 1 }, 2, [other]);
  assert.equal(r.pair, 0);
  assert.equal(r.partner, null);
});

for (const track of TRACKS)
  for (const lead of [true, false]) {
    test(track.name + ' · full throttle and two direction buttons, ' + (lead ? 'lead' : 'chase'), () => {
      const r = new Run(track, {}, 0, 'pair', lead),
        bot = new Coach(track, 1.15);
      if (lead) bot.reset(-17);
      const c = r.car,
        controls = { gas: 1, steer: 0 };
      let close = 0,
        overlap = 0,
        samples = 0,
        contact = 0;
      // A first-time player can hold gas and make only four decisions per second.
      // Look at a single point ahead, with neither analog steering nor braking.
      for (let i = 0; i < 120 * 130 && !r.done; i++) {
        if (i % 30 === 0) {
          const aim = track.at(r.distance + clamp(c.speed * 1.5, 10, 29));
          const error = wrap(Math.atan2(aim.x - c.x, c.z - aim.z) - c.yaw + c.beta);
          controls.steer = Math.abs(error) > 0.105 ? Math.sign(error) : 0;
        }
        bot.tandem(r);
        r.step(controls, 2, [bot.car]);
        if (i < 400) continue;
        const gap = Math.hypot(c.x - bot.car.x, c.z - bot.car.z);
        if (clearance(c, bot.car) < 0) overlap++;
        else if (gap < 6.5) close++;
        if (r.onEdge) contact++;
        samples++;
      }
      assert.ok(r.done && r.resetCount === 0);
      assert.ok(r.maxAngle > 30 && r.driftTime > r.time * 0.38);
      assert.ok(r.pairTime > r.time * 0.23);
      assert.ok(r.bestBoost > 7.5 && r.closeBest > 3.5);
      assert.ok(close / samples > 0.65);
      assert.ok(overlap / samples < 0.04);
      assert.ok(contact / samples < 0.06);
    });
  }

test('A slowing leader only requests a lift if the player is on a collision course', () => {
  for (const offset of [0, -6, 6]) {
    const r = new Run(TRACKS[0], {}, 0, 'pair');
    const bot = new Coach(r.track, offset);
    r.distance = 0;
    r.car.reset(r.track.at(0), 17);
    r.near = r.track.nearest(r.car.x, r.car.z);
    bot.reset(3.8, 13);
    bot.tandem(r);
    if (offset) {
      assert.equal(bot.car.guard, 0);
      assert.ok(approachPressure(r.car, bot.car) === 0);
    } else assert.ok(bot.car.guard > 0.5);
  }
});

test('An over-rotated coach lifts to catch the slide after a push in either direction', () => {
  for (const side of [-1, 1]) {
    const r = new Run(TRACKS[0], {}, 0, 'pair');
    const bot = new Coach(r.track, 0);
    r.distance = 0;
    r.car.reset(r.track.at(0), 15);
    r.near = r.track.nearest(r.car.x, r.car.z);
    bot.reset(4.9, 15);
    bot.car.r = side * 0.52;
    bot.car.beta = side * 55 * DEG;
    bot.car.yaw += bot.car.beta;
    bot.car.throttle = 1;
    for (let i = 0; i < 180; i++) {
      bot.tandem(r);
      if (!i) assert.ok(bot.gas < 0.1);
      r.step({ gas: 1 }, 2, [bot.car]);
      assert.ok(Math.abs(bot.near.offset) < r.track.half);
    }
    assert.ok(Math.abs(bot.car.beta) < 35 * DEG);
  }
});

test('A pursuing coach reacts to a hard stop before the bumpers overlap and can set off again', () => {
  for (let model = 0; model < 3; model++)
    for (const level of [0, 3]) {
      const cfg = { model, tires: level, engine: level, rack: level, springs: level };
      const r = new Run(TRACKS[0], cfg, 0, 'pair', true);
      const partner = new Coach(r.track, 1.15, cfg, true);
      partner.reset(-17);
      for (let tick = 0; tick < 1440; tick++) {
        const input = tick < 468 || tick >= 1080 ? { gas: 1 } : { brake: r.car.speed > 1.45 ? 1 : 0 };
        partner.tandem(r);
        r.step(input, 2, [partner.car]);
        assert.ok(clearance(r.car, partner.car) > 0);
        assert.ok(partner.car.gear > 0);
        if (tick === 1079) assert.ok(partner.car.speed < 0.6);
      }
      assert.ok(partner.car.speed > 6);
    }
});
