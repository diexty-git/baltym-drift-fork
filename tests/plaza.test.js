import test from 'node:test';
import assert from 'node:assert/strict';
import { PLACES, TRACKS } from '../src/tracks.js';
import { STEP, Car } from '../src/physics.js';
import { Run } from '../src/session.js';
import { clearance, collide } from '../src/contact.js';
import { Statistics, snapshot } from '../src/stats.js';
import { newProfile, reward } from '../src/profile.js';
import { Tape } from '../src/motion.js';
import { validRoster, CODE, RemoteDriver } from '../src/netcode.js';
import { BAYS, PARKING, PLAZA, PLAZA_SIZE, LOT_ID, ISLANDS, areaName, pressPost } from '../src/plaza.js';
import { MeetRelay, lotPacket, lotState, PUBLIC_CODE, sanitizeTalk } from '../src/meetnet.js';

const still = { gas: 0, brake: 0, hand: 0, steer: 0 };
const venue = (slot = 0) => new Run(PLAZA, { model: slot % 3 }, slot, 'online');
const move = (run, steps, control = still) => {
  for (let i = 0; i < steps; i++) run.step({ ...still, ...control });
};
test('free ice is a separate venue with a continuous rounded snow bank, no inner edges', () => {
  assert.equal(PLACES[LOT_ID], PLAZA);
  assert.equal(TRACKS.length, 4);
  assert.ok(!TRACKS.includes(PLAZA));
  assert.equal(PLAZA.width, 400);
  assert.equal(PLAZA.depth, 280);
  for (const x of [-100, 0, 100])
    for (const z of [-60, 0, 60]) {
      const near = PLAZA.nearest(x, z);
      assert.ok(near.offset >= 0 && near.offset <= PLAZA.half - 70);
    }
  for (let i = 0; i < 1600; i++) {
    const s = (i / 1600) * PLAZA.length;
    for (const d of [0, -1, 1]) {
      const p = PLAZA.at(s, d),
        n = PLAZA.nearest(p.x, p.z);
      assert.ok(Math.abs(n.offset - PLAZA.half - d) < 0.00001);
      assert.ok(n.rx * p.rx + n.rz * p.rz > 0.99999);
    }
  }
  assert.equal(areaName(-3, 122), 'Стоянка');
  assert.equal(areaName(20, -92), 'Змейка');
  assert.equal(areaName(-144, 5), 'Западный круг');
  assert.equal(areaName(117, 20), 'Восточный круг');
  assert.equal(areaName(0, 0), 'Свободный лёд');
});
test('twenty arrivals on the same tick occupy independent spaces; blocked bay assigned to a safe reserve', () => {
  const relay = new MeetRelay(),
    taken = new Set(),
    spots = [];
  assert.equal(PLAZA_SIZE, 20);
  for (let i = 0; i < PLAZA_SIZE; i++) {
    const slot = i === 0 ? 0 : relay.pick(taken);
    assert.equal(slot, i);
    const idx = relay.reserve(slot, { model: slot % 3 });
    const car = venue(slot).car;
    assert.ok(car.parked);
    assert.equal(idx, slot);
    assert.deepEqual([car.x, car.z], [BAYS[idx].x, BAYS[idx].z]);
    assert.ok(spots.every((q) => clearance(car, q) > 1.45));
    spots.push(car);
    taken.add(slot);
  }
  assert.equal(relay.pick(taken), undefined);
  for (let i = 0; i < PLAZA_SIZE; i++) assert.ok(relay.put(i, lotPacket(venue(i), 0), 10));
  assert.equal(relay.arriving.size, 0);
  const r = venue(0);
  r.recover(spots);
  assert.ok(r.car.parked);
  // Reserve row is preferred when every standard space is occupied.
  r.started = true;
  r.recover(spots);
  assert.ok(PARKING.slice(20).some((q) => q.x === r.car.x && q.z === r.car.z));
  assert.ok(spots.every((q) => clearance(r.car, q) >= 1.25));
  const incoming = venue(4);
  incoming.car.reset({ ...BAYS[4], z: BAYS[4].z + 9 }, 14);
  incoming.car.parked = false;
  relay.drop(1);
  relay.drop(4);
  assert.ok(relay.put(1, lotPacket(incoming, 1), 20));
  assert.notEqual(relay.reserve(4, {}), 4);
});
test('all twenty bays have a straight exit, even when the entire parking lot launches together', () => {
  const convoy = BAYS.map((_, i) => venue(i));
  for (let i = 0; i < 1600; i++) {
    for (const run of convoy) {
      run.step({ ...still, gas: 1 });
      assert.ok(!run.onEdge, 'obstruction in lane ' + run.slot);
    }
    if (i % 6 !== 0) continue;
    for (let a = 0; a < convoy.length; a++)
      for (let b = 0; b < a; b++)
        assert.ok(clearance(convoy[a].car, convoy[b].car) > 0.45, 'converging lanes ' + a + ' ' + b);
  }
  assert.ok(convoy.every((r) => r.car.z < -85 && r.touches === 0));
});
test('both directions earn drift points past a full perimeter without laps or repeated payouts', () => {
  for (const steer of [-1, 1]) {
    const r = venue(),
      p = newProfile(),
      credits = p.credits;
    move(r, 460, { gas: 1 });
    move(r, 21300, { gas: 1, steer });
    assert.ok(r.metres > PLAZA.length);
    assert.ok(r.total > 8000 && r.driftTime > 20);
    assert.ok(r.maxAngle > 28);
    assert.equal(r.completed, 0);
    assert.equal(r.done, false);
    assert.equal(r.wrong, false);
    assert.equal(r.fraction, 0);
    const points = r.total;
    r.recover();
    assert.equal(r.score, points);
    assert.equal(r.car.speed, 0);
    assert.ok(r.car.parked);
    r.earned = Math.floor(r.score / 10);
    assert.ok(reward(p, r) > 0);
    r.finishSession();
    assert.equal(reward(p, r), 0);
    assert.equal(p.laps, 0);
    assert.deepEqual(p.records, {});
    assert.equal(p.credits - credits, Math.floor(points / 10));
  }
});
test('no runs for chat on the parking lot, driving time stops when parked', () => {
  const r = venue(),
    p = newProfile(),
    s = new Statistics(p, { storage: { getItem() {}, setItem() {} }, url: '' });
  r.started = true;
  s.begin(r);
  move(r, 8400);
  s.step(r);
  s.checkpoint();
  assert.equal(s.local().runs, 0);
  assert.equal(r.drivingTime, 0);
  assert.equal(r.reward, 0);
  move(r, 480, { gas: 1 });
  r.recover();
  move(r, 480);
  s.end();
  const row = s.local(LOT_ID, 'online');
  assert.equal(row.runs, 1);
  assert.equal(row.time, 4000);
  assert.ok(row.metres > 5);
  const packed = snapshot(r, 'test', 0, true);
  assert.deepEqual([packed.lap, packed.laps, packed.best, packed.time], [0, 0, 0, 4000]);
  assert.deepEqual([s.local().runs, s.local().laps], [1, 0]);
});
test('bumping a parked vehicle or a protected support never drags it along', () => {
  const a = new Car(),
    b = new Car();
  a.reset({ x: 0, z: 4.02, yaw: 0 }, 7);
  b.reset({ x: 0, z: 0, yaw: 0 });
  b.parked = true;
  assert.ok(collide(a, b, true).closing > 6);
  assert.ok([b.x, b.z, b.vx, b.vz, b.r].every((v) => v === 0));
  assert.ok(clearance(a, b) > 0);
  for (const pole of ISLANDS) {
    a.reset({ x: pole.x + 0.2, z: pole.z + pole.r + 1.7, yaw: 0 }, 7);
    assert.ok(pressPost(a) > 0);
    assert.ok(a.vz > -2);
    assert.ok(a.z > pole.z + pole.r + 1.7);
    assert.ok(pressPost(a) < 0.001);
  }
});
test('chat and room data are bounded, normal rooms retain their four seats', () => {
  assert.ok(CODE.test(PUBLIC_CODE));
  assert.equal(sanitizeTalk(' И\u0306\n \u202eтест \u0000 '), 'Й тест');
  assert.equal(sanitizeTalk(undefined), '');
  assert.equal(Array.from(sanitizeTalk('🧊'.repeat(900))).length, 140);
  const list = BAYS.map((_, slot) => ({
    slot,
    voicePeer: 'peer-' + slot,
    name: 'Урал',
    cfg: { model: slot % 3 },
  }));
  assert.equal(validRoster(list), null);
  assert.equal(validRoster(list, PLAZA_SIZE).length, 20);
  assert.equal(validRoster([...list, list[0]], PLAZA_SIZE), null);
  assert.equal(validRoster([list[0], list[0]], PLAZA_SIZE), null);
});
test('relay keeps close drifts responsive, coalesces distant motion and never echoes a driver', () => {
  const relay = new MeetRelay();
  const a = venue(0),
    b = venue(1),
    far = venue(2);
  for (const r of [a, b, far]) r.car.parked = false;
  far.car.x = -170;
  const tick = (seq, t) => {
    for (const r of [a, b, far]) assert.ok(relay.put(r.slot, lotPacket(r, seq), t));
    return relay.frame(0, t).map(([id]) => id);
  };
  assert.deepEqual(tick(0, 10), [1, 2]);
  assert.deepEqual(tick(1, 61), [1]);
  assert.deepEqual(tick(2, 180), [1, 2]);
  b.car.parked = true;
  assert.deepEqual(tick(3, 242), [1]);
  assert.deepEqual(tick(4, 304), []);
  assert.deepEqual(tick(5, 605), [1, 2]);
  assert.equal(relay.put(1, lotPacket(b, 3), 620), false);
  relay.drop(1);
  assert.equal(relay.put(1, lotPacket(b, 0), 635), true);
  assert.deepEqual(
    relay.frame(0, 640).map(([id]) => id),
    [1]
  );
  assert.deepEqual(relay.frame(1, 1690), []);
});
test('parked heartbeat, stale state and invalid motion get distinct treatment', () => {
  const d = new RemoteDriver({ cfg: {}, slot: 16 });
  d.meet = true;
  const r = venue(16),
    row = lotPacket(r, 0);
  assert.ok(lotState(row));
  for (const [i, v] of [
    [1, 32000],
    [2, -25000],
    [4, 1000],
    [6, 300],
    [17, 2],
    [18, 1],
  ]) {
    const invalid = [...row];
    invalid[i] = v;
    assert.equal(lotState(invalid), false);
  }
  d.push(row, 100);
  assert.equal(d.sample(1050, true).stale, false);
  assert.equal(d.sample(2050, true).stale, true);
  r.car.parked = false;
  d.push(lotPacket(r, 1), 2080);
  assert.equal(d.sample(2100, true).parked, false);
  assert.equal(d.sample(2800, true).stale, true);
});
test('live replay keeps 20 poses, handles re-used slots and validates track capacity', () => {
  const t = new Tape(LOT_ID, 3, 'online', {}),
    self = venue(0).car;
  const poses = BAYS.slice(1).map((_, i) => Object.assign(venue(i + 1).car, { id: 'player' + (i + 1) }));
  const hold = () => {
    for (let j = 0; j < 6; j++) t.capture(self, poses, 100);
  };
  hold();
  for (const q of poses) t.join(q.id, { model: 1 });
  hold();
  assert.equal(t.sample(0).others.length, 0);
  assert.equal(t.sample(t.duration).others.length, 19);
  t.join('player4', { model: 2 });
  assert.equal(t.sample(t.duration).others.length, 18);
  hold();
  const saved = t.pack(),
    t2 = Tape.restore(saved, PLACES);
  assert.ok(t2);
  assert.equal(t2.drivers.length, 20);
  assert.equal(t2.drivers[4].cfg.model, 2);
  assert.equal(t2.sample(t2.duration).others.length, 19);
  assert.equal(Tape.restore({ ...saved, track: 0 }, PLACES), null);
});

import { audioPacket } from '../src/meet-voice.js';
import { flexibleCones } from '../src/slalom.js';
import { Group, PerspectiveCamera } from 'three';
import { Batch } from '../src/geometry.js';
import { ParkingView } from '../src/parking-view.js';

test('only an admitted speaker can signal one audio stream to a matching live destination', () => {
  const roster = [
    { slot: 0, voicePeer: 'host', talk: true },
    { slot: 1, voicePeer: 'guest', talk: false },
  ];
  const sdp = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=sendonly\r\n';
  const offer = {
    origin: true,
    id: '12aa578043904def',
    value: sdp,
    type: 'offer',
    dest: 'guest',
    source: 'ignored',
  };
  assert.equal(audioPacket(roster, 0, 1, offer).source, 'host');
  assert.ok(!audioPacket(roster, 1, 0, { ...offer, dest: 'host' }));
  assert.ok(!audioPacket(roster, 0, 1, { ...offer, dest: 'old-peer' }));
  assert.ok(!audioPacket(roster, 0, 1, { ...offer, value: sdp + 'm=video 9\r\n' }));
  assert.ok(!audioPacket(roster, 0, 1, { ...offer, value: sdp.replace('sendonly', 'sendrecv') }));
  const answer = {
    ...offer,
    dest: 'host',
    origin: false,
    type: 'answer',
    value: sdp.replace('sendonly', 'recvonly'),
  };
  assert.ok(audioPacket(roster, 1, 0, answer));
  roster[0].talk = false;
  assert.equal(audioPacket(roster, 1, 0, answer), undefined);
});
test('flexible slalom markers bend with the car, stay on the ice and spring back', () => {
  const art = { root: new Group(), plain: new Batch(), shade() {} };
  const animate = flexibleCones(art, {});
  const positions = art.root.children[0].geometry.attributes.position;
  const old = positions.array.slice();
  const c = venue().car;
  c.reset({ x: 0, z: -95, yaw: 0 }, 12);
  for (let i = 0; i < 30; i++) animate(1 / 60, c, [], false);
  assert.ok(old.some((a, i) => Math.abs(a - positions.array[i]) > 0.5));
  assert.ok(positions.array.every((v, i) => i % 3 !== 1 || v >= 0.0239));
  c.z = 5;
  for (let i = 0; i < 120; i++) animate(1 / 60, c, [], false);
  assert.ok(old.every((a, i) => Math.abs(a - positions.array[i]) < 0.0001));
});
test('panorama fits all twenty participants from either end on phone and desktop', () => {
  for (const ratio of [320 / 568, 390 / 844, 1.35, 16 / 9, 844 / 390, 2.42]) {
    for (const slot of [0, 18, 19]) {
      const v = new ParkingView(),
        cam = new PerspectiveCamera(50, ratio, 0.09, 1100);
      v.reset(true);
      v.place(
        cam,
        BAYS[slot],
        BAYS.filter((q, i) => i !== slot),
        0.02
      );
      for (const p of BAYS) {
        const m = cam.position.clone().set(p.x, 0.75, p.z).project(cam);
        assert.ok(
          Math.max(Math.abs(m.x), Math.abs(m.y)) < 0.96,
          'Aspect ' + ratio + ' · seat ' + slot + ' · x ' + m.x + ' · y ' + m.y
        );
      }
    }
  }
});

import { enginePosition } from '../src/nearby-audio.js';
test('a drive-by pans with the camera, shifts pitch, and falls quiet behind glass and at range', () => {
  const a = venue(),
    b = venue(1);
  b.car.x = a.car.x + 10;
  b.car.z = a.car.z;
  b.car.vx = -14;
  b.car.rpm = 4650;
  b.car.throttle = 0.84;
  b.car.parked = false;
  const d = new RemoteDriver({ cfg: {}, slot: 1 });
  const packet = lotPacket(b, 0);
  assert.ok(lotState(packet));
  d.push(packet, 10);
  const car = d.sample(10, true);
  assert.equal(car.rpm, 4650);
  assert.equal(car.throttle, 0.84);
  const right = enginePosition(a.car, car, 1, 0),
    left = enginePosition(a.car, car, -1, 0);
  assert.ok(right.pan > 0.8 && left.pan < -0.8);
  car.vx = 14;
  const pass = enginePosition(a.car, car, 1, 0);
  const cabin = enginePosition(a.car, car, 1, 0, true);
  assert.ok(right.hz > 155 && pass.hz < 155);
  assert.ok(pass.motor > cabin.motor && pass.cutoff > cabin.cutoff);
  car.x += 128;
  assert.equal(enginePosition(a.car, car, 1, 0), undefined);
  packet[19] = 40000;
  assert.equal(lotState(packet), false);
});

test('an idle chat cannot replace a replay, a drifting friend keeps it recording', () => {
  const self = venue(0).car,
    other = venue(1).car;
  const t = new Tape(LOT_ID, 2, 'online', {}, [['guest', {}]]);
  for (let i = 0; i < 1000; i++) t.record(self, [other]);
  assert.equal(t.count, 0);
  other.speed = 8;
  for (let i = 0; i < 120; i++) t.record(self, [other]);
  assert.equal(t.count, 40);
  other.speed = 0;
  for (let i = 0; i < 21000; i++) t.record(self, [other]);
  assert.equal(t.count, 100);
});

import { Departure, LIGHT_DELAY } from '../src/departure.js';
test('start signal tolerates latency and wall clock offset without moving parked cars', () => {
  const host = new Departure(),
    peer = new Departure(),
    stamp = 1_900_000_000_000;
  assert.equal(host.phase(0), 0);
  assert.ok(host.arm(900));
  const offset = -72000,
    lag = 215;
  assert.ok(peer.receive(stamp + LIGHT_DELAY, offset, 3200 + lag, stamp - offset + lag));
  assert.equal(peer.arm(3300), false);
  for (const [dt, n] of [
    [lag, 1],
    [1260, 2],
    [2300, 3],
    [3320, 4],
    [4250, 5],
    [5850, 5],
    [5900, 0],
  ]) {
    assert.equal(host.phase(900 + dt), n);
    assert.equal(peer.phase(3200 + dt), n);
  }
  assert.equal(peer.receive(stamp + LIGHT_DELAY, offset, 33300, stamp - offset + 33000), false);
  assert.equal(peer.receive('bad', 0, 33500, stamp), false);
  assert.equal(peer.receive(stamp + 60000, 0, 33500, stamp), false);
  assert.ok(peer.receive(stamp + LIGHT_DELAY, null, 33500, stamp));
  assert.equal(peer.phase(33500 + LIGHT_DELAY), 5);
});
test('the start signal persists in a recorded departure, previous tapes still play', () => {
  const car = venue().car,
    t = new Tape(LOT_ID, 3, 'online', {}),
    signal = new Departure();
  signal.arm(0);
  for (let i = 0; i < 120 * 7; i++) {
    car.signal = signal.phase(i * STEP * 1000);
    t.record(car, [], 125);
  }
  assert.equal(car.parked, true);
  const packed = t.pack(),
    restored = Tape.restore(packed, PLACES);
  for (const [sec, phase] of [
    [0.55, 1],
    [2.45, 3],
    [3.7, 4],
    [4.55, 5],
    [6.1, 0],
  ]) {
    assert.equal(restored.sample(sec).car.signal, phase);
  }
  delete packed.lights;
  assert.equal(Tape.restore(packed, PLACES).sample(4.4).car.signal, 0);
});
