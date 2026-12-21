import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignBinding, padConfig, readGamepad, detectBinding } from '../src/pad-input.js';
import { Statistics } from '../src/stats.js';
import { newProfile } from '../src/profile.js';
import { Run } from '../src/session.js';
import { TRACKS } from '../src/tracks.js';

test('A centred pad is quiet, triggers have independent travel, opposite locks match', () => {
  const p = { axes: [0.075], buttons: Array(16).fill(0) },
    c = padConfig();
  p.buttons[6] = { value: 0.33 };
  p.buttons[7] = { value: 0.68 };
  const s = readGamepad(p, c);
  assert.equal(s.steer, 0);
  assert.equal(s.gas, 0.68);
  assert.equal(s.brake, 0.33);
  p.axes[0] = 0.5;
  const turn = readGamepad(p, c).steer;
  assert.ok(turn > 0.2 && turn < 0.45);
  p.axes[0] = -0.5;
  assert.equal(readGamepad(p, c).steer, -turn);
  p.axes[0] = 1;
  assert.equal(readGamepad(p, c).steer, 1);
  p.buttons[14] = 1;
  assert.equal(readGamepad(p, c).steer, -1);
});
test('Custom axes can idle at -1, reverse steering and survive config validation', () => {
  const base = { axes: [0, -1], buttons: [0, 0, 0] };
  const gp = { axes: [-0.8, -1], buttons: [0, 0, 0] };
  const steer = detectBinding(gp, base, 'steer');
  gp.axes = [0, 1];
  const gas = detectBinding(gp, base, 'gas');
  gp.axes[1] = 0;
  gp.axes[0] = -1;
  gp.buttons[2] = 1;
  const hand = detectBinding(gp, base, 'hand');
  const cfg = padConfig({ map: { steer, gas, hand } });
  const v = readGamepad(gp, cfg);
  assert.equal(v.gas, 0.5);
  assert.equal(v.steer, 1);
  assert.equal(v.hand, 1);
  gp.axes[1] = -1;
  assert.equal(readGamepad(gp, cfg).gas, 0);
  assert.deepEqual(padConfig({ map: { steer: { i: 999 } } }).map, {});
});
function memory() {
  return {
    setItem(k, v) {
      this[k] = v;
    },
    getItem(k) {
      return this[k];
    },
  };
}
function race() {
  const r = new Run(TRACKS[0], {}, 0, 'pair', false, 0);
  r.started = true;
  Object.assign(r, { score: 1200, driftTime: 1, pairTime: 0.65, closeBest: 0.65, time: 3, metres: 9 });
  return r;
}
test('Race checkpoints are cumulative, survive offline reload and hide the name until opted in', async () => {
  const storage = memory(),
    p = newProfile();
  p.name = 'Север';
  const url = 'https://test.invalid/';
  const stats = new Statistics(p, {
    storage,
    url,
    send: async () => {
      throw Error('offline');
    },
  });
  const r = race();
  stats.begin(r);
  stats.step(r);
  await stats.flush();
  Object.assign(r, {
    time: 45,
    metres: 635,
    score: 20220,
    completed: 1,
    bestLapScore: 20220,
    bestLapTime: 45,
  });
  stats.step(r);
  stats.checkpoint();
  stats.end();
  stats.end();
  assert.equal(stats.state.pending.length, 1);
  assert.deepEqual(stats.local(), {
    runs: 1,
    laps: 1,
    metres: 635,
    time: 45000,
    drift: 1000,
    pair: 650,
    close: 650,
    points: 20220,
    best: 20220,
    lap: 45000,
  });
  const packets = [];
  const s = new Statistics(p, {
    storage,
    url,
    send: async (_, x) => {
      packets.push(x);
      return { ok: true, tag: 'aafde123face' };
    },
  });
  await s.flush();
  assert.equal(packets.length, 1);
  assert.equal(packets[0].nick, '');
  assert.equal(packets[0].run.finished, 1);
  assert.equal(s.state.pending.length, 0);
  await s.policy('name');
  assert.equal(packets.at(-1).nick, p.name);
  await s.policy('off');
  assert.equal(packets.at(-1).nick, '');
  s.begin(r);
  s.end();
  await s.flush();
  assert.equal(packets.length, 3);
  assert.equal(s.local('all', 'pair').runs, 2);
  assert.equal(s.local(1).runs, 0);
  assert.equal(await s.erase(), true);
  assert.equal(s.state.key, '');
  assert.equal(s.local().points, 40440);
  assert.equal(packets.at(-1).action, 'erase');
});
test('An earlier network acknowledgement cannot discard a later finish', async () => {
  const sent = [];
  let resolve;
  const first = new Promise((ok) => {
    resolve = ok;
  });
  const s = new Statistics(newProfile(), {
    storage: memory(),
    url: 'test',
    send: async (_, p) => {
      sent.push(p.run);
      if (sent.length === 1) await first;
      return { ok: true };
    },
  });
  const r = race();
  s.begin(r);
  s.checkpoint();
  r.time = 6;
  r.score = 3200;
  s.end();
  resolve();
  await s.flush();
  assert.equal(sent.length, 2);
  assert.equal(sent[1].points, 3200);
  assert.equal(s.state.pending.length, 0);
  s.begin({ mode: 'practice' });
  s.end();
  assert.equal(s.local().runs, 1);
});

test('Assigning handbrake to X swaps recovery onto A and removes hidden d-pad conflicts', () => {
  const cfg = padConfig(),
    p = { buttons: Array(17).fill(0), axes: [0, 0] };
  assert.ok(assignBinding(cfg, 'hand', { type: 'button', i: 2 }));
  p.buttons[2] = 1;
  assert.equal(readGamepad(p, cfg).hand, 1);
  assert.equal(readGamepad(p, cfg).recover, false);
  p.buttons[0] = 1;
  p.buttons[2] = 0;
  assert.equal(readGamepad(p, cfg).hand, 0);
  assert.equal(readGamepad(p, cfg).recover, true);
  assert.ok(assignBinding(cfg, 'hand', { type: 'button', i: 12 }));
  p.buttons[12] = 1;
  assert.equal(readGamepad(p, cfg).hand, 1);
  assert.equal(readGamepad(p, cfg).gas, 0);
  assert.equal(assignBinding(cfg, 'brake', { type: 'axis', i: 0, sign: 1, base: 0 }), false);
  assert.ok(assignBinding(cfg, 'gas', { type: 'axis', i: 1, sign: 1, base: 0 }));
  assert.ok(assignBinding(cfg, 'brake', { type: 'axis', i: 1, sign: -1, base: 0 }));
});
