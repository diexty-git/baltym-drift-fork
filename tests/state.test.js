import assert from 'node:assert/strict';
import test from 'node:test';
import {
  newProfile,
  saveProfile,
  readProfile,
  current,
  reward,
  upgrade,
  buyStyle,
  nickname,
} from '../src/profile.js';
import { ROOM_SIZE, CODE, roomCode, validRoster, packet, validState, RemoteDriver } from '../src/netcode.js';
import { Run, Coach } from '../src/session.js';
import { TRACKS } from '../src/tracks.js';

test('garage, role, cockpit and personal bests survive saving', () => {
  const p = newProfile();
  const store = {
    setItem(key, value) {
      this[key] = value;
    },
    getItem(key) {
      return this[key];
    },
  };
  p.settings.camera = 3;
  p.mode = 'pair';
  p.lead = true;
  assert.equal(upgrade(p, 'tires'), true);
  assert.equal(upgrade(p, 'engine'), false);
  assert.equal(p.credits, 200);
  assert.equal(current(p).tires, 1);
  const r = new Run(TRACKS[1]);
  Object.assign(r, { done: true, score: 4212, time: 79.25 });
  assert.equal(reward(p, r), 971);
  assert.equal(reward(p, r), 0);
  const next = new Run(TRACKS[1]);
  Object.assign(next, { done: true, score: 2460, time: 69.7 });
  reward(p, next);
  assert.equal(p.laps, 2);
  assert.deepEqual(p.records[1], { score: 4212, time: 69.7, stars: 2 });
  assert.equal(buyStyle(p, 'wheels', 3), true);
  const remaining = p.credits;
  p.model = 1;
  assert.equal(current(p).tires, 0);
  assert.equal(buyStyle(p, 'wheels', 3), true);
  assert.equal(p.credits, remaining);
  assert.equal(saveProfile(p, store), true);
  assert.deepEqual(readProfile(store), p);
});

test('a blocked or corrupted storage does not lock players out', () => {
  const bad = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('denied');
    },
  };
  assert.equal(saveProfile(newProfile(), bad), false);
  assert.deepEqual(readProfile(bad), newProfile());
  assert.deepEqual(readProfile({ getItem: () => '{' }), newProfile());
  const p = readProfile({
    getItem: () => JSON.stringify({ name: '<>', credits: -3, model: 500, garage: [{ tires: 18, model: 1 }] }),
  });
  assert.equal(p.name, 'Пилот');
  assert.equal(p.credits, 0);
  assert.equal(p.garage[0].model, 0);
  assert.equal(p.garage[0].tires, 3);
  assert.equal(p.model, 2);
});

test('rosters are bounded and player names and car indices are normalized', () => {
  for (let i = 0; i < 256; i++) assert.match(roomCode(), CODE);
  assert.equal(nickname('  Саша   Жигули<>!  '), 'Саша Жигули');
  const members = Array.from({ length: ROOM_SIZE }, (_, slot) => ({
    slot,
    cfg: { model: -3, paint: 20 },
    name: 'Урал' + slot,
  }));
  const valid = validRoster(members);
  assert.equal(valid.length, 4);
  assert.equal(valid[2].cfg.model, 0);
  assert.equal(valid[1].cfg.paint, 7);
  assert.equal(validRoster([...members, { slot: 4 }]), null);
  assert.equal(validRoster([{ slot: 1 }, { slot: 1 }]), null);
  assert.equal(validRoster([{}]), null);
});

test('network poses validate, interpolate across ±π, extrapolate briefly then expire', () => {
  const r = new Run(TRACKS[0], {}, 0, 'online');
  const remote = new RemoteDriver({ slot: 1, name: 'Пилот' });
  Object.assign(r.car, { x: 0, vx: 10, yaw: 3.12 });
  const a = packet(r, 0);
  assert.equal(validState(a), true);
  assert.equal(validState([0, 0]), false);
  assert.equal(validState(a.map((k, i) => (i === 7 ? NaN : k))), false);
  assert.equal(validState(a.map((k, i) => (i === 1 ? 74000 : k))), false);
  remote.push(a, 100);
  Object.assign(r.car, { x: 1, yaw: -3.12 });
  remote.push(packet(r, 1), 200);
  remote.push(a, 210);
  const pose = remote.sample(222);
  assert.ok(Math.abs(pose.yaw) > 3.14);
  assert.equal(pose.x, 0.5);
  assert.ok(Math.abs(remote.sample(980).x - 2.2) < 0.001);
  assert.equal(remote.sample(2690), null);
});

test('four distinct grid positions and a complete sequence of legal poses', () => {
  const t = TRACKS[2];
  const grid = [0, 1, 2, 3].map((i) => new Run(t, {}, i, 'online'));
  for (const r of grid)
    for (const q of grid) if (q !== r) assert.ok(Math.hypot(r.car.x - q.car.x, r.car.z - q.car.z) > 3);
  const d = new Coach(t, 0),
    r = grid[0];
  d.car = r.car;
  for (let i = 0; i < 120 * 130 && !r.done; i++) {
    if (i % 6 === 0) {
      d.near = r.near;
      d.plan(1);
      assert.ok(validState(packet(r, i)));
    }
    r.step(d, 2);
  }
  assert.ok(r.done);
  assert.equal(packet(r, 20000)[18], 1);
});
