// The game can reach its HTTPS mailbox even when a WebView cannot
// reach the PeerJS lobby. Keep the vehicle transport unchanged. For
// speech only, exchange a one-way WebRTC offer with the seated listener.
// No microphone audio, plaintext SDP or ICE candidates go in a mailbox.
const curve = { name: 'ECDH', namedCurve: 'P-256' };
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const bytes = (data) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
const base64 = (data) => btoa(String.fromCharCode(...new Uint8Array(data)));
const validField = /^[A-Za-z0-9+/]+={0,2}$/;
const SEALED = 'signal';

export function bridgeAvailable() {
  return typeof RTCPeerConnection === 'function' && !!globalThis.crypto?.subtle && typeof atob === 'function';
}

// A host can route a signal on behalf of two browsers without opening
// either microphone. Bind the real sender to the admitted connection.
// A packet addressed to a previous occupant of the slot is discarded.
export function addressed(roster, from, m) {
  if (
    !m ||
    !Number.isInteger(m.to) ||
    m.to === from ||
    typeof m.data !== 'string' ||
    m.data.length > 3980 ||
    m.data.length % 4 !== 0 ||
    !validField.test(m.data)
  )
    return;
  const a = roster.find((p) => p.slot === from),
    b = roster.find((p) => p.slot === m.to);
  if (
    !a?.voiceWire ||
    !b?.voiceWire ||
    !a.voicePeer ||
    !b.voicePeer ||
    b.voicePeer !== m.dest ||
    (!a.talk && !b.talk)
  )
    return;
  if (
    m.kind === SEALED
      ? m.data.length < 40
      : (m.kind !== 'hello' && m.kind !== 'reply') || m.data.length !== 88
  )
    return;
  return { op: 'wire', from, to: m.to, source: a.voicePeer, dest: b.voicePeer, kind: m.kind, data: m.data };
}

async function keys() {
  const subtle = crypto.subtle;
  const key = await subtle.generateKey(curve, false, ['deriveKey']);
  return { secret: key.privateKey, publicKey: base64(await subtle.exportKey('raw', key.publicKey)) };
}
async function shared(secret, remote) {
  const subtle = crypto.subtle;
  const peer = await subtle.importKey('raw', bytes(remote), curve, false, []);
  return subtle.deriveKey({ name: 'ECDH', public: peer }, secret, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}
function envelope(room, source, dest, iv) {
  return { name: 'AES-GCM', iv, additionalData: encoder.encode(JSON.stringify([room, source, dest])) };
}

// Keys are ephemeral per pair. The room host is the roster authority,
// as in the direct WebRTC mode. All async callbacks check the pairing
// again, including after a leave/rejoin with the same room and seat.
export class VoiceBridge {
  constructor(voice) {
    this.voice = voice;
    this.peers = new Map();
  }
  clear() {
    this.peers.clear();
  }
  sync() {
    for (const id of this.peers.keys()) if (!this.voice.member(id)) this.peers.delete(id);
  }
  channel(id) {
    if (!this.peers.has(id))
      this.peers.set(id, {
        pair: keys(),
        read: Promise.resolve(),
        write: Promise.resolve(),
        asked: 0,
      });
    return this.peers.get(id);
  }
  current(id, c) {
    return this.peers.get(id) === c && this.voice.net.ready && this.voice.member(id);
  }
  async request(id) {
    const c = this.channel(id);
    if (c.key || c.asked > Date.now()) return;
    c.asked = Date.now() + 6500;
    try {
      const k = await c.pair;
      const member = this.current(id, c);
      if (member && this.voice.stream) this.voice.net.sendWire(member, 'hello', k.publicKey);
    } catch {
      this.fail(id, c);
    }
  }
  fail(id, c) {
    if (!this.current(id, c)) return;
    this.peers.delete(id);
    if (this.voice.stream)
      this.voice.net.h.toast('Для голоса не удалось установить прямую связь. Чат доступен.');
  }
  ready(id) {
    return !!this.peers.get(id)?.key;
  }
  send(id, signal) {
    const c = this.peers.get(id);
    if (!c?.key) return;
    const n = this.voice.net;
    // Encrypted controls must preserve the order of the reliable pipe.
    // In particular, never deliver a candidate ahead of its offer.
    c.write = c.write
      .then(async () => {
        if (!this.current(id, c)) return;
        const clear = encoder.encode(JSON.stringify(signal));
        if (clear.length > 2950) return;
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const body = await crypto.subtle.encrypt(envelope(n.code, n.peerID, id, iv), c.key, clear);
        const data = new Uint8Array(12 + body.byteLength);
        data.set(iv);
        data.set(new Uint8Array(body), 12);
        const member = this.current(id, c);
        if (member) n.sendWire(member, SEALED, base64(data));
      })
      .catch(() => this.fail(id, c));
  }
  receive(m) {
    const v = this.voice,
      n = v.net,
      id = m.source;
    if (!n.ready || m.to !== n.slot || !v.member(id) || !bridgeAvailable()) return;
    if (!this.peers.has(id) && m.kind !== 'hello') return;
    const c = this.channel(id);
    c.read = c.read
      .then(async () => {
        if (!this.current(id, c)) return;
        if (m.kind !== SEALED) {
          if (c.remote && c.remote !== m.data) return;
          const k = await c.pair;
          c.key ??= await shared(k.secret, m.data);
          c.remote = m.data;
          const member = this.current(id, c);
          if (!member) return;
          if (m.kind === 'hello') n.sendWire(member, 'reply', k.publicKey);
          v.sync();
          return;
        }
        if (!c.key) return;
        const packet = bytes(m.data);
        const body = await crypto.subtle.decrypt(
          envelope(n.code, id, n.peerID, packet.subarray(0, 12)),
          c.key,
          packet.subarray(12)
        );
        if (!this.current(id, c)) return;
        const payload = JSON.parse(decoder.decode(body));
        v.signal(m.from, { ...payload, source: id }, true);
      })
      .catch(() => {
        /* Ignore incomplete or malformed handshakes. */
      });
  }
}
