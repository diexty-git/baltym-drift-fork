import assert from 'node:assert/strict';
import test from 'node:test';
import { addressed, VoiceBridge } from '../src/voice-bridge.js';

const seats = () => [
  { slot: 0, voicePeer: 'host-01', voiceWire: true, talk: true },
  { slot: 1, voicePeer: 'via-1234567890abcdef12345678', voiceWire: true, talk: false },
  { slot: 2, voicePeer: 'via-abcdef123456789012345678', voiceWire: false, talk: false },
];

test('the room owns voice routing, the original sender cannot select another identity', () => {
  const people = seats();
  const data = 'A'.repeat(87) + '=';
  const base = { to: 1, dest: people[1].voicePeer, kind: 'hello', data };
  assert.deepEqual(addressed(people, 0, { ...base, from: 2, source: 'other', extra: 'private' }), {
    op: 'wire',
    from: 0,
    source: people[0].voicePeer,
    ...base,
  });
  assert.equal(addressed(people, 1, base), undefined);
  assert.equal(addressed(people, 2, base), undefined);
  for (const changes of [
    { kind: 'audio' },
    { data: 'v=0\r\nm=audio' },
    { data: data.slice(3) },
    { kind: 'signal', data: 'a'.repeat(3984) },
    { to: 2, dest: people[2].voicePeer },
    { to: 1.5 },
    { dest: 'previous-user' },
  ])
    assert.equal(addressed(people, 0, { ...base, ...changes }), undefined);
  people[0].talk = false;
  assert.equal(addressed(people, 0, base), undefined);
});

function devices(t) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'RTCPeerConnection');
  Object.defineProperty(globalThis, 'RTCPeerConnection', { configurable: true, value: class {} });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'RTCPeerConnection', old);
    else delete globalThis.RTCPeerConnection;
  });
  const roster = seats();
  const frames = [];
  const voice = (slot) => {
    const v = {
      stream: roster[slot].talk,
      member: (other) => roster.find((p) => p.slot !== slot && p.voicePeer === other),
      net: {
        slot,
        ready: true,
        peerID: roster[slot].voicePeer,
        code: 'TEST01',
        roster,
        sendWire(member, kind, data) {
          const m = addressed(roster, slot, { kind, data, to: member.slot, dest: member.voicePeer });
          assert.ok(m);
          frames.push(m);
        },
        h: { toast: assert.fail },
      },
      sync() {},
      received: [],
      signal(from, signal, sealed) {
        this.received.push({ from, signal, sealed });
      },
    };
    v.bridge = new VoiceBridge(v);
    return v;
  };
  const host = voice(0),
    guest = voice(1);
  const deliver = async (frame) => {
    assert.ok(frame);
    const v = frame.to === 0 ? host : guest;
    v.bridge.receive(frame);
    await v.bridge.peers.get(frame.source)?.read;
  };
  const connect = async () => {
    await host.bridge.request(guest.net.peerID);
    assert.equal(frames[0].kind, 'hello');
    await deliver(frames.shift());
    assert.equal(frames[0].kind, 'reply');
    await deliver(frames.shift());
    assert.ok(host.bridge.ready(guest.net.peerID));
    assert.ok(guest.bridge.ready(host.net.peerID));
  };
  return { host, guest, frames, deliver, connect, roster };
}

test('relay setup preserves offer and candidate order without exposing either to the mailbox', async (t) => {
  const { host, guest, frames, deliver, connect } = devices(t);
  await connect();
  const id = guest.net.peerID;
  const packets = [
    { type: 'offer', value: 'v=0\r\nm=audio 9\r\na=sendonly\r\n' },
    { type: 'ice', value: 'candidate:1 1 UDP 1 192.0.2.1 10001 typ host' },
  ];
  for (const packet of packets) host.bridge.send(id, packet);
  await host.bridge.peers.get(id).write;
  assert.equal(frames.length, 2);
  assert.doesNotMatch(JSON.stringify(frames), /candidate:|m=audio|192\.0\.2\.1/);
  await Promise.all(frames.splice(0).map(deliver));
  assert.deepEqual(
    guest.received,
    packets.map((p) => ({ from: 0, signal: { ...p, source: host.net.peerID }, sealed: true }))
  );
  guest.bridge.send(host.net.peerID, { type: 'answer' });
  await guest.bridge.peers.get(host.net.peerID).write;
  await deliver(frames.shift());
  assert.equal(host.received[0].signal.type, 'answer');
});

test('old room, leaving the room, or a replacement in the same seat cancels delivery', async (t) => {
  const { host, guest, roster, frames, deliver, connect } = devices(t);
  await connect();
  host.bridge.send(guest.net.peerID, { type: 'offer' });
  await host.bridge.peers.get(guest.net.peerID).write;
  guest.net.code = 'NEXT02';
  await deliver(frames[0]);
  assert.equal(guest.received.length, 0);
  guest.net.code = 'TEST01';
  guest.bridge.receive(frames[0]);
  const pending = guest.bridge.peers.get(host.net.peerID).read;
  guest.bridge.clear();
  await pending;
  assert.equal(guest.received.length, 0);
  roster[1].voicePeer = 'new-player';
  host.bridge.sync();
  assert.equal(host.bridge.peers.size, 0);
  assert.equal(addressed(roster, 0, frames[0]), undefined);
});
