import assert from 'node:assert/strict';
import test from 'node:test';
import { RadioClock, RadioLink, RadioRoom, viaRadio } from '../src/radio.js';
import { RemoteDriver } from '../src/netcode.js';

function link(host = true, arena = false) {
  const events = [];
  const p = new RadioLink({ host, arena, wake() {}, moving() {} }, 'pilot');
  p.on('data', (m) => events.push(m));
  p.events = events;
  return p;
}
function pose(seq, position = 0) {
  const a = Array(21).fill(0);
  a[0] = seq;
  a[1] = position;
  a[4] = 1050;
  a[15] = 1;
  return a;
}
const send = (a, b) => b.take(a.frame(performance.now()));

test('shared race deadline removes server work and survives different device clocks', () => {
  const host = new RadioClock(),
    guest = new RadioClock();
  const base = 1_798_000_000_000;
  // Host time 110 = guest time 5010 = same instant on the server.
  host.sample([base, base + 75], 100, 195);
  guest.sample([base + 100, base + 100], 5100, 5120);
  const target = host.stamp(110 + 4250);
  assert.equal(target, base + 4250);
  assert.equal(guest.remaining(target, 5010 + 375), 4250 - 375);
  // A queued HTTP reply is slower and must not shift the invitation.
  guest.sample([base + 555, base + 570], 5200, 6210);
  assert.equal(guest.remaining(target, 6510), 2750);
  assert.equal(guest.remaining(null, 6510), undefined);
  assert.equal(guest.remaining(target + 10000, 6510), undefined);
  assert.equal(guest.stamp(80000), undefined);
  guest.sample([base + 74010, base + 74030], 79010, 79050);
  assert.equal(guest.stamp(79020), base + 74010);
});

test('missing, corrupt or very late relay time leaves old hosts on the ping fallback', () => {
  const c = new RadioClock();
  for (const pair of [null, [], [5, 2], [Infinity, 4], ['0', '1'], [1, 1500]]) c.sample(pair, 400, 440);
  c.sample([1000, 1002], 0, 3005);
  assert.equal(c.stamp(5100), undefined);
  assert.equal(c.remaining(7100, 5100), undefined);
});

test('relay peer addresses cannot be confused with direct PeerJS names', () => {
  assert.equal(viaRadio('via-' + 'e8'.repeat(12)), true);
  for (const id of ['pilot-ARCTIC', 'baltym-ice-v4-BALTYM', null, '', 'via-X', 'via-' + '0'.repeat(45)])
    assert.equal(viaRadio(id), false);
});

test('HTTP replay, missed replies and out-of-order acknowledgements deliver each control once', () => {
  const a = link(false),
    b = link();
  a.send({ op: 'hi', name: 'Озеро' });
  const first = a.frame(0);
  b.take(first);
  b.take(first);
  b.send({ op: 'seat', slot: 2 });
  const ack = b.frame(0);
  a.send({ op: 'ready', race: 1 });
  a.take(ack);
  a.take(ack);
  a.take([50, 2, [], []]); // invalid cumulative ACK
  assert.equal(a.pending.length, 1);
  send(a, b);
  b.take(first);
  send(b, a);
  send(a, b);
  assert.deepEqual(
    a.events.map((m) => m.op),
    ['seat']
  );
  assert.deepEqual(
    b.events.map((m) => m.op),
    ['hi', 'ready']
  );
  assert.equal(a.pending.length + b.pending.length, 0);
});

test('controls remain ordered when a burst spans multiple polls, no SDP or microphone payloads', () => {
  const a = link(),
    b = link(false);
  a.send({ op: 'audio', signal: { type: 'offer', sdp: 'ignored' } });
  for (let i = 0; i < 37; i++) a.send({ op: 'talk', slot: 1, text: String(i) });
  const first = a.frame(0);
  assert.equal(first[2].length, 16);
  assert.equal(JSON.stringify(first).includes('offer'), false);
  b.take([0, 5, [{ op: 'talk', text: 'out of order' }], []]);
  assert.equal(b.events.length, 0);
  for (let i = 0; i < 4; i++) {
    send(a, b);
    send(b, a);
  }
  assert.equal(a.pending.length, 0);
  assert.deepEqual(
    b.events.map((m) => m.text),
    Array.from({ length: 37 }, (_, i) => String(i))
  );
});

test('countdown frames are legal on the wire, latest pose wins and repeated frames do not act as heartbeats', () => {
  const a = link(),
    b = link(false);
  for (let i = 0; i < 80; i++)
    a.send({ op: 'motion', race: 1, slot: 0, tick: -3200 + i * 10, state: pose(i) });
  const first = a.frame(performance.now());
  assert.equal(first[3].length, 1);
  assert.equal(first[3][0][2], 0);
  assert.equal(first[3][0][3][0], 79);
  b.take(first);
  b.take(first);
  assert.equal(b.events.length, 1);
  a.send({ op: 'run', race: 2 });
  a.send({ op: 'motion', slot: 0, race: 2, tick: 100, state: pose(0) });
  send(a, b);
  b.take(first);
  assert.deepEqual(
    b.events.map((m) => [m.op, m.race]),
    [
      ['motion', 1],
      ['run', 2],
      ['motion', 2],
    ]
  );
  assert.deepEqual(a.frame(performance.now() + 2000)[3], []);
});

test('a new guest taking the same bay starts at sequence zero without inheriting the old pose', () => {
  const a = link(true, true),
    b = link(false, true);
  const roster = [{ slot: 4, voicePeer: 'old' }];
  a.send({ op: 'list', roster });
  a.send({
    op: 'fleet',
    rows: [
      [4, pose(47)],
      [2, [0, 1]],
    ],
  });
  send(a, b);
  send(b, a);
  roster[0].voicePeer = 'next';
  a.send({ op: 'list', roster });
  assert.deepEqual(a.frame(performance.now())[3], []);
  a.send({ op: 'fleet', rows: [[4, pose(0)]] });
  send(a, b);
  assert.equal(b.events[0].roster[0].voicePeer, 'old');
  assert.deepEqual(
    b.events.filter((m) => m.op === 'fleet').map((m) => m.rows[0][1][0]),
    [47, 0]
  );
});

test('a guest opening a fresh private invitation waits for a late host registration', async (t) => {
  const waits = [];
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    waits.push(delay);
    queueMicrotask(callback);
  });
  const guest = new RadioRoom({ code: 'ABCDEF', host: false, arena: false });
  const session = 'c'.repeat(24);
  const data = { session, guest: 'via-' + 'f'.repeat(24) };
  let joins = 0;
  guest.post = async (op, frame) => {
    if (op === 'leave') return {};
    assert.equal(op, 'join');
    assert.deepEqual(frame[2], [{ op: 'hi', name: 'Гость' }]);
    return ++joins < 5 ? { status: 404 } : { status: 200, data };
  };
  assert.equal(await guest.begin({ op: 'hi', name: 'Гость' }), '');
  assert.equal(joins, 5);
  assert.equal(waits.length, joins - 1);
  assert.ok(waits.reduce((total, delay) => total + delay, 0) < 5000);
  assert.equal(guest.session, session);
  guest.close();
});

test('private backup reuses its first identity, with no extra requests for a normal refusal', async (t) => {
  const waits = [];
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    waits.push(delay);
    queueMicrotask(callback);
  });
  const setup = (common) =>
    new RadioRoom({ code: common ? 'BALTYM' : 'ABCDEF', host: true, common, arena: common });
  const host = setup(false);
  const identities = [];
  host.post = async () => {
    identities.push(host.secret);
    return identities.length === 1 ? { status: 0 } : { status: 200, data: { session: 'f'.repeat(24) } };
  };
  assert.equal(await host.begin(null, true), '');
  assert.deepEqual(identities, [host.secret, host.secret]);
  host.close();
  const shared = setup(true);
  shared.post = async () => ({ status: 0 });
  assert.equal(await shared.begin(null, true), 'network');
  const other = setup(false);
  other.post = async () => ({ status: 409 });
  assert.equal(await other.begin(null, true), 'unavailable-id');
  assert.equal(waits.length, 1);
});

test('an unanswered lobby poll cannot block heartbeats, late packets stay bounded', async () => {
  const room = new RadioRoom({ code: 'ABCDEF', host: true, lost: assert.fail });
  const gaps = [];
  const pending = [];
  room.running = true;
  room.last = performance.now() - 14400;
  room.post = () => new Promise((resolve) => pending.push(resolve));
  room.schedule = (time) => gaps.push(time);
  const slow = room.poll();
  assert.ok(gaps[0] < 2000);
  const recovery = room.poll();
  await room.poll();
  assert.equal(room.inflight, 2);
  pending[0]({ status: 0 });
  await slow;
  pending[1]({ status: 200, data: { peers: [] } });
  await recovery;
  assert.equal(room.applied, 2);
  assert.equal(room.inflight, 0);
  room.close();
});

test('cancelling a slow open releases its late claim exactly once', async () => {
  const r = new RadioRoom({ url: 'https://example.invalid/', code: 'ABCDEF', host: true, arena: false });
  let complete;
  const calls = [];
  r.post = (op) => {
    calls.push(op);
    return op === 'open'
      ? new Promise((res) => {
          complete = res;
        })
      : Promise.resolve({ status: 200 });
  };
  const start = r.begin();
  r.close();
  complete({ status: 200, data: { session: 'a'.repeat(24) } });
  assert.equal(await start, 'cancelled');
  r.close();
  assert.deepEqual(calls, ['open', 'close']);
  assert.ok(!r.running && !r.timer);
});

test('relay accepts a temporary network failure without emptying the room, but closes when owner leaves', async () => {
  const dropped = [];
  const r = new RadioRoom({
    url: 'https://example.invalid/',
    code: 'ABCDEF',
    host: false,
    arena: false,
    lost: (why) => dropped.push(why),
  });
  r.link = link(false);
  r.last = performance.now();
  const responses = [
    { status: 0 },
    { status: 200, data: { frame: [0, 1, [{ op: 'seat', slot: 1 }], []] } },
    { status: 410 },
  ];
  r.post = async () => responses.shift();
  await r.poll();
  assert.deepEqual(dropped, []);
  await r.poll();
  assert.equal(r.link.events[0].slot, 1);
  await r.poll();
  assert.deepEqual(dropped, ['closed']);
  r.close();
});

test('a burst of long multilingual chat messages respects the byte limit and eventually drains', () => {
  const a = link(),
    b = link(false);
  for (let i = 0; i < 25; i++) a.send({ op: 'talk', slot: 1, text: 'Привет🚗'.repeat(20) });
  let polls = 0;
  while (a.pending.length && polls++ < 6) {
    assert.ok(Buffer.byteLength(JSON.stringify(a.frame(0))) < 5000);
    send(a, b);
    send(b, a);
  }
  assert.equal(a.pending.length, 0);
  assert.equal(a.sizes.length, 0);
  assert.equal(b.events.length, 25);
});

test('two concurrent polls cannot rewind the roster when the slower request returns last', async () => {
  let created = 0;
  const r = new RadioRoom({
    url: 'https://example.invalid/',
    code: 'ABCDEF',
    host: true,
    arena: true,
    accept: () => created++,
  });
  const complete = [];
  r.post = () => new Promise((resolve) => complete.push(resolve));
  const first = r.poll(),
    second = r.poll();
  await r.poll();
  assert.equal(complete.length, 2);
  const guest = 'via-' + '8'.repeat(24);
  complete[1]({ status: 200, data: { peers: [[guest, [0, 1, [{ op: 'hi' }], []]]] } });
  await second;
  complete[0]({ status: 200, data: { peers: [] } });
  await first;
  assert.equal(r.inflight, 0);
  assert.equal(created, 1);
  assert.ok(r.links.get(guest).open);
  r.close();
});

test('one late relay frame can keep the car visible without ghost contacts or unlimited prediction', () => {
  const d = new RemoteDriver({ slot: 1 });
  d.viaServer = true;
  d.push(pose(1), 100, 265);
  const fresh = d.sample(532, true);
  assert.equal(fresh.stale, false);
  const stopped = d.sample(820, true);
  assert.equal(stopped.stale, true);
  assert.equal(stopped.holdVisible, true);
  assert.equal(stopped.speed, 0);
  assert.ok(stopped.x <= 4.1);
  assert.equal(d.sample(1420, true).holdVisible, false);
  d.push(pose(2, 1600), 1540, 1680);
  assert.equal(d.sample(1690, true).stale, false);
  assert.ok(Math.abs(d.pose.x - 17.575) < 0.01);
  assert.equal(d.sample(4000, true), null);
});

test('relay handles a full fleet and bounded retries without a growing position queue', () => {
  const from = link(true, true),
    to = link(false, true);
  const crew = Array.from({ length: 19 }, (_, slot) => [slot, pose(slot)]);
  for (let i = 0; i < 140; i++) from.send({ op: 'fleet', rows: crew });
  for (let i = 0; i < 4; i++) send(from, to);
  assert.equal(from.motion.size, 19);
  assert.equal(from.pending.length, 0);
  assert.equal(to.events.length, 1);
  assert.deepEqual(to.events[0].rows, crew);
  let closed = 0;
  from.on('close', () => closed++);
  for (let i = 0; i < 130; i++) from.send({ op: 'ping', stamp: i });
  assert.equal(closed, 1);
  assert.ok(from.pending.length <= 96);
});
