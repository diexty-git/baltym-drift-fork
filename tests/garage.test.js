import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry } from 'three';
import { newProfile, readProfile, saveProfile, reward, current } from '../src/profile.js';
import { countryCode } from '../src/countries.js';
import { Statistics } from '../src/stats.js';
import { dimensions } from '../src/dimensions.js';
import { Car } from '../src/physics.js';
import { collide } from '../src/contact.js';
import { pressPost, GATE_X, GATE_Z } from '../src/plaza.js';
import {
  cleanDents,
  dent,
  MAX_DENTS,
  PANELS,
  repair,
  repairBill,
  strike,
  recordBody,
  zoneAt,
} from '../src/damage.js';
import { Pressings } from '../src/pressing.js';
import { PoseSmoother, Tape } from '../src/motion.js';
import { TRACKS } from '../src/tracks.js';

const store = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) };
};
test('Registration is optional online, idempotent across reload and independent of races and an opt-out', async () => {
  const p = newProfile(),
    storage = store(),
    packets = [];
  const opts = {
    storage,
    url: 'local',
    send: async (_, payload) => {
      packets.push(payload);
      return { ok: true, tag: 'ab1234cd1234' };
    },
  };
  const s = new Statistics(p, opts);
  await s.flush();
  assert.equal(packets.length, 0);
  p.name = 'Дым';
  p.country = 'KZ';
  p.enrolled = true;
  await s.policy('alias');
  assert.equal(packets.length, 1);
  assert.equal(packets[0].country, 'KZ');
  assert.equal(packets[0].nick, '');
  assert.equal(packets[0].action, 'profile');
  assert.equal(s.local().runs, 0);
  const reloaded = new Statistics(p, opts);
  await reloaded.flush();
  assert.equal(packets.length, 1);
  p.country = '';
  await reloaded.policy('name');
  assert.equal(packets.at(-1).nick, p.name);
  assert.equal(packets.at(-1).country, '');
  assert.equal(packets.at(-1).key, packets[0].key);
  await reloaded.policy('off');
  assert.equal(packets.at(-1).withdraw, true);
  assert.equal(packets.at(-1).nick, '');
  assert.equal(packets.at(-1).country, undefined);
  await reloaded.erase();
  await reloaded.flush();
  assert.equal(packets.at(-1).action, 'erase');
  assert.equal(reloaded.state.key, '');
  const local = new Statistics(p, opts);
  await local.flush();
  assert.equal(local.state.key, '');
  assert.equal(countryCode('RU'), 'RU');
  assert.equal(countryCode('<script>'), '');
});
test('Pending first entry survives loss of connectivity with no extra result', async () => {
  const p = { ...newProfile(), enrolled: true, country: 'RU' },
    storage = store();
  const s = new Statistics(p, {
    storage,
    url: 'local',
    send: async () => {
      throw Error('offline');
    },
  });
  await s.flush();
  const key = s.state.key;
  assert.equal(key.length, 64);
  const sent = [];
  const retry = new Statistics(p, {
    storage,
    url: 'local',
    send: async (_, q) => {
      sent.push(q);
      return { ok: true };
    },
  });
  await retry.flush();
  await retry.flush();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].key, key);
  assert.equal(sent[0].country, 'RU');
  assert(!sent[0].run);
});
function car(x, z, vx, vz) {
  const c = new Car();
  Object.assign(c, { x, z, vx, vz, speed: Math.hypot(vx, vz) });
  return c;
}
test('Body contacts choose local sides, immune to gentle tandem brushing and duplicate impulses', () => {
  const lead = car(0, 0, 0, -6),
    follow = car(0, 4.1, 0, -18);
  assert(collide(follow, lead));
  assert(dent(follow.dents, 0) > 0);
  assert(dent(lead.dents, 9) > 0);
  const first = follow.dents;
  strike(follow, 24, -0.76, 1.5);
  assert.equal(follow.dents, first);
  follow.reset({ x: 0, z: 0, yaw: 2 });
  assert.equal(follow.dents, first);
  const a = car(0, 0, 0.42, -28),
    b = car(1.68, 0, -0.14, -22);
  assert(collide(a, b));
  assert.equal(a.dents | b.dents, 0);
  const c = car(0, 0, 11, -14),
    d = car(1.68, 0, 0, -14);
  assert(collide(c, d));
  assert(dent(c.dents, 4));
  assert(dent(d.dents, 3));
  const remote = car(0, 0, 0, -8),
    self = car(0.9, 4.1, 0, -18);
  assert(collide(self, remote, true));
  assert.equal(remote.dents, 0);
  assert(dent(self.dents, 1));
  const jump = car(0, 0, 12, 0),
    late = car(0.93, 0, 0, 0);
  collide(jump, late, true);
  assert.equal(jump.dents, 0);
  assert.equal(zoneAt(0.7, -0.35), 6);
});
test('Only a hard arrival at a packed bank or tyre stack creases the metal', () => {
  const edge = { offset: 7.41, rx: 1, rz: 0 };
  const c = car(0, 0, 4, -15);
  c.bank(edge, 8);
  assert.equal(c.dents, 0);
  c.vx = 12;
  c.bank(edge, 8);
  assert(dent(c.dents, 4));
  const bits = c.dents;
  for (let i = 0; i < 15; i++) c.bank(edge, 8);
  assert.equal(c.dents, bits);
  const nose = car(GATE_X, GATE_Z + 2.5, 0, -16);
  assert(pressPost(nose) > 0);
  assert(dent(nose.dents, 0));
});
test('Dents belong to the selected vehicle, points can only be spent once and records survive repair', () => {
  const p = newProfile(),
    storage = store(),
    car = { dents: 3 + (5 << 18) };
  const r = { car, mode: 'pair', score: 1200, completed: 0, model: 0 };
  assert(recordBody(p, r));
  assert(!recordBody(p, r));
  assert.equal(p.repairPoints, 1200);
  assert.equal(repairBill(car.dents), 660);
  assert.equal(p.dents[0], car.dents);
  current(p).paint = 2;
  saveProfile(p, storage);
  const q = readProfile(storage);
  q.model = 2;
  assert(!repair(q));
  assert.equal(q.dents[2], 0);
  q.model = 0;
  const price = repairBill(q.dents[0], 6);
  assert(repair(q, 6));
  assert.equal(q.dents[0], 3);
  assert.equal(q.repairPoints, 1200 - price);
  assert.equal(q.credits, p.credits);
  assert(!repair(q, 6));
  assert(!repair(q, -2));
  q.repairPoints = 20;
  assert(!repair(q));
  assert(q.dents[0]);
  q.repairPoints += 1000;
  assert(repair(q));
  assert(!repair(q));
  assert.deepEqual(q.records, p.records);
  assert.equal(r.score, 1200);
  assert(!recordBody(q, { ...r, score: 9000, mode: 'practice' }));
  assert(!recordBody(q, { ...r, practice66: true }));
  assert.equal(reward(q, { ...r, practice66: true }), 0);
  assert.equal(cleanDents(2 ** 30), 0);
  assert.equal(cleanDents(-1), 0);
  assert(PANELS.every((_, i) => dent(MAX_DENTS, i) === 7));
});
test('Replay carries discrete dents, no interpolation into imaginary damage and old tapes remain valid', () => {
  const c = new Car(),
    t = new Tape(0, 1, 'solo', {});
  const smoother = new PoseSmoother();
  smoother.capture(c);
  t.capture(c, []);
  c.dents = (7 << 27) + 2;
  assert.equal(smoother.sample(c, 0.1).dents, c.dents);
  for (let n = 0; n < 9; n++) t.capture(c, []);
  const raw = t.pack(),
    back = Tape.restore(raw, TRACKS);
  assert.equal(back.sample(0.021).car.dents, 0);
  assert.equal(back.sample(0.026).car.dents, c.dents);
  delete raw.drivers[0].dents;
  assert.equal(Tape.restore(raw, TRACKS).sample(0.026).car.dents, 0);
});
test('Pressing a panel bends normals, leaves the roof alone, does no extra frame work and restores exactly', () => {
  const g = new BufferGeometry(),
    paint = {};
  const original = new Float32Array([-0.81, 0.56, -0.18, -0.81, 0.58, -0.03, -0.71, 1.16, -0.11]);
  const position = new BufferAttribute(original.slice(), 3),
    normal = new BufferAttribute(new Float32Array([-1, 0, 0, -1, 0, 0, -1, 0, 0]), 3);
  g.setAttribute('position', position);
  g.setAttribute('normal', normal);
  const set = new Pressings(dimensions(0), paint);
  set.attach({ geometry: g, material: paint });
  set.set(7 << 9);
  const version = position.version;
  assert(position.getX(0) > -0.795);
  assert(Math.abs(normal.getZ(1)) > 0.01);
  for (let i = 0; i < 3; i++)
    assert(Math.abs(Math.hypot(...normal.array.slice(i * 3, i * 3 + 3)) - 1) < 1e-6);
  assert.equal(position.getX(2), original[6]);
  assert(g.getAttribute('wear').getX(0) > 0.45);
  set.set(7 << 9);
  assert.equal(position.version, version);
  set.set(0);
  assert.deepEqual(position.array, original);
  assert.equal(normal.getX(1), -1);
  assert.equal(normal.getZ(1), 0);
});
