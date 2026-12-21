import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Run, Coach } from '../src/session.js';
import { TRACKS } from '../src/tracks.js';
import { STEP, Car } from '../src/physics.js';
import { clamp, wrap } from '../src/math.js';
import { LAPS, courseRules, themeFor } from '../src/rules.js';
import { newProfile, readProfile, reward, saveProfile } from '../src/profile.js';

test('Race options survive reload, while older profiles keep the original lighting per track', () => {
  const store = {
    setItem(k, v) {
      this[k] = v;
    },
    getItem(k) {
      return this[k];
    },
  };
  const p = newProfile();
  for (const t of TRACKS) assert.equal(themeFor(t, p.daylight), t.theme);
  for (const n of LAPS) {
    p.daylight = 3;
    p.lapLimit = n;
    assert.ok(saveProfile(p, store));
    const copy = readProfile(store);
    assert.equal(copy.lapLimit, n);
    assert.equal(themeFor(TRACKS[0], copy.daylight), 3);
  }
  assert.deepEqual(courseRules({ lapLimit: -12, daylight: '3' }), { lapLimit: 1, daylight: -1 });
  assert.deepEqual(courseRules(null), { lapLimit: 1, daylight: -1 });
});
function follow(r, mate, condition) {
  const car = r.car,
    input = { gas: 1, steer: 0 };
  for (let i = 0; i < 120 * 175 && !r.done && condition(); i++) {
    if (i % 30 === 0) {
      const aim = r.track.at(r.distance + clamp(car.speed * 1.5, 10, 29));
      const error = wrap(Math.atan2(aim.x - car.x, car.z - aim.z) - car.yaw + car.beta);
      input.steer = Math.abs(error) > 0.105 ? Math.sign(error) : 0;
    }
    mate?.tandem(r);
    r.step(input, 2, mate ? [mate.car] : []);
  }
}
for (const laps of [0, 3])
  test('Payouts and records are per completed lap · ' + (laps || 'open session'), () => {
    const p = newProfile(),
      r = new Run(TRACKS[0], {}, 0, 'pair', false, laps);
    const startCredits = p.credits,
      bot = new Coach(r.track, 1.15);
    let score = 0,
      expected = 0,
      record = 0,
      best = Infinity;
    for (let lap = 1; lap <= 3; lap++) {
      follow(r, bot, () => r.completed < lap);
      assert.equal(r.completed, lap);
      assert.equal(r.done, lap === laps);
      score += r.lastLap.score;
      record = Math.max(record, r.lastLap.score);
      best = Math.min(best, r.lastLap.time);
      assert.equal(r.total, score);
      assert.equal(r.fraction === 1, r.done);
      if (!r.done) assert.equal(r.clips.size, 0);
      const credits = Math.floor(r.lastLap.score / 10) + 350 + 100 * r.lastLap.stars;
      expected += credits;
      assert.equal(reward(p, r), credits);
      assert.equal(reward(p, r), 0);
      assert.equal(p.credits - startCredits, expected);
      assert.equal(p.laps, lap);
      assert.equal(p.records[r.track.id].score, record);
      assert.equal(p.records[r.track.id].time, best);
    }
    if (laps === 0) {
      follow(r, bot, () => r.fraction < 0.43);
      const partial = Math.floor((r.total - r.lapBase) / 10);
      assert.ok(partial > 0);
      r.finishSession();
      assert.equal(r.done, true);
      assert.equal(reward(p, r), partial);
      assert.equal(reward(p, r), 0);
      assert.equal(p.laps, 3);
      assert.equal(p.records[0].score, record);
      assert.equal(r.reward, expected + partial);
    }
    assert.equal(r.reward, p.credits - startCredits);
  });
test('Stopping before the first line pays no finish bonus and cannot set a lap record', () => {
  const p = newProfile(),
    r = new Run(TRACKS[1], {}, 0, 'solo', false, 0);
  r.pending = 537;
  r.finishSession();
  assert.equal(reward(p, r), 53);
  assert.deepEqual(p.records, {});
  assert.equal(p.laps, 0);
  assert.equal(r.fraction, 0);
});
test('Door distance and sustained synchronized drifting multiply the score up to eight times', () => {
  const r = new Run(TRACKS[0], {}, 0, 'pair');
  r.drifting = true;
  r.car.reset({ x: 0, z: 0, yaw: 0 }, 13);
  r.car.beta = 0.44;
  const b = new Car();
  b.reset({ x: 2.25, z: 0, yaw: 0 }, 13);
  b.beta = 0.45;
  const hold = (n, others = [b]) => {
    for (let i = 0; i < Math.round(n / STEP); i++) {
      r.time += STEP;
      r.updateTandem(others, STEP);
    }
  };
  hold(0.5);
  assert.ok(Math.abs(r.pairGap - 0.56) < 0.005);
  assert.ok(r.pairBoost > 4 && r.pairBoost < 5);
  const initial = r.closeTime;
  b.beta = -0.4;
  hold(0.75);
  assert.equal(r.closeTime, initial);
  assert.equal(r.pairBoost, 1);
  b.beta = 0.45;
  hold(3.6);
  assert.equal(r.pairBoost, 8);
  b.x = 1.691;
  r.lastTouch = r.time;
  hold(0.2);
  assert.equal(r.pairBoost, 8);
  b.x = 5.5;
  hold(0.45);
  assert.ok(r.pairBoost <= 2 && r.closeTime > 4);
  hold(0.8);
  assert.equal(r.closeTime, 0);
  assert.equal(r.bestBoost, 8);
  assert.ok(r.closeBest > 4.25);
  b.x = 2.25;
  hold(2);
  r.hardTouch = r.time;
  hold(0.14);
  assert.equal(r.closeTime, 0);
  assert.equal(r.pairBoost, 1);
  b.gear = -1;
  hold(0.8);
  assert.equal(r.pairBoost, 1);
  b.gear = 1;
  b.finished = true;
  hold(0.2);
  assert.equal(r.pairBoost, 1);
});
test('The coach can catch upgraded cars through the transitions on the slalom', () => {
  for (const model of [0, 1, 2]) {
    const setup = { model, tires: 3, rack: 3, engine: 3, springs: 3 };
    const r = new Run(TRACKS[1], setup, 0, 'pair', true, 2);
    const mate = new Coach(r.track, 1.15, setup, true);
    mate.reset(-17);
    let together = 0;
    follow(r, mate, () => {
      const gap = Math.hypot(mate.car.x - r.car.x, mate.car.z - r.car.z);
      if (gap < 6.5) together += STEP;
      return true;
    });
    assert.equal(r.completed, 2);
    assert.ok(together > 0.68 * r.time);
    assert.ok(r.bestBoost > 7.5);
  }
});

test('The bonus is attainable with only a gas button and intermittent steering in both roles', () => {
  for (const lead of [true, false]) {
    const r = new Run(TRACKS[0], {}, 0, 'pair', lead, 0);
    const mate = new Coach(r.track, 1.15);
    if (lead) mate.reset(-17);
    follow(r, mate, () => r.completed < 3 && r.bestBoost < 8);
    assert.equal(r.bestBoost, 8);
    assert.ok(r.closeBest >= 4);
  }
});
