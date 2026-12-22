// Venue audio uses direct, one-way WebRTC. Exchange offers, answers and
// ICE candidates over the reliable connection a driver already has to the
// organiser. This avoids opening up to 76 calls on the public lobby server.
// An audio stream is never forwarded by the organiser or attached to a replay.

function cleanDescription(type, sdp) {
  if (typeof sdp !== 'string' || sdp.length > 24576 || !sdp.startsWith('v=0')) return false;
  const media = sdp.match(/^m=.+$/gm);
  return (
    media?.length === 1 &&
    media[0].startsWith('m=audio ') &&
    (type === 'offer' ? /^a=sendonly\s*$/m : /^a=recvonly\s*$/m).test(sdp)
  );
}
// Rebuild the packet from an allowlist. Only the room owner sets its source.
// Validate the identity as well as the slot so late candidates cannot leak to
// a new arrival after a participant leaves.
export function audioPacket(roster, from, to, payload) {
  if (
    !payload ||
    typeof payload !== 'object' ||
    from === to ||
    typeof payload.origin !== 'boolean' ||
    typeof payload.id !== 'string' ||
    !/^[a-f0-9]{16}$/.test(payload.id)
  )
    return;
  const a = roster.find((p) => p.slot === from),
    b = roster.find((p) => p.slot === to);
  const { origin, id, type, value } = payload;
  if (!a || !b || !a.voicePeer || b.voicePeer !== payload.dest || !(origin ? a : b).talk) return;
  const out = { origin, id, type, dest: b.voicePeer, source: a.voicePeer };
  if (type === 'ice') {
    if (
      typeof value !== 'string' ||
      !value.startsWith('candidate:') ||
      value.length > 1400 ||
      /[\n\r]/.test(value)
    )
      return;
  } else if (type === 'offer' || type === 'answer') {
    if ((type === 'offer') !== origin || !cleanDescription(type, value)) return;
  } else if (type === 'end') return out;
  else return;
  return { ...out, value };
}
const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => n.toString(16).padStart(2, '0')).join('');

export class MeetingCall {
  constructor(voice, peer, offer = null) {
    this.voice = voice;
    this.peer = peer;
    this.id = offer?.id || newId();
    this.origin = !offer;
    this.offer = offer;
    this.callbacks = {};
    this.candidates = [];
    this.local = [];
    const config = voice.peer?.options?.config;
    const pc = (this.peerConnection = new RTCPeerConnection({
      iceServers: config?.iceServers || [{ urls: 'stun:stun.l.google.com:19302' }],
    }));
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate?.candidate || this.closed) return;
      if (this.localReady) this.send('ice', candidate.candidate);
      else this.local.push(candidate.candidate);
    };
    pc.onconnectionstatechange = () => {
      clearTimeout(this.stalled);
      if (pc.connectionState === 'failed') this.close();
      if (pc.connectionState === 'disconnected') this.stalled = setTimeout(() => this.close(), 4200);
    };
    pc.ontrack = ({ track, streams }) => {
      if (this.closed || this.origin || track.kind !== 'audio') return;
      this.callbacks.stream?.(streams[0] || new MediaStream([track]));
    };
    if (this.origin) {
      const track = voice.stream.getAudioTracks()[0];
      // A low mono speech budget keeps 19 outgoing copies affordable.
      pc.addTransceiver(track, { direction: 'sendonly', streams: [voice.stream] });
      this.prepare().catch(() => this.close());
    }
  }
  get open() {
    return this.peerConnection.connectionState === 'connected';
  }
  on(type, fn) {
    this.callbacks[type] = fn;
  }
  send(type, value) {
    const to = this.voice.member(this.peer);
    if (!to || this.closed) return;
    this.voice.net.sendAudio(to.slot, { id: this.id, origin: this.origin, dest: this.peer, type, value });
  }
  async prepare() {
    const pc = this.peerConnection;
    const description = await (this.origin ? pc.createOffer() : pc.createAnswer());
    if (this.closed) return;
    await pc.setLocalDescription(description);
    if (this.closed) return;
    this.send(description.type, description.sdp);
    this.localReady = true;
    for (const candidate of this.local) this.send('ice', candidate);
    this.local.length = 0;
    if (this.origin) {
      const sender = pc.getSenders()[0];
      const params = sender.getParameters();
      if (params.encodings?.length) {
        params.encodings[0].maxBitrate = 26000;
        sender.setParameters(params).catch(() => {});
      }
    }
  }
  answer() {
    this.accept(this.offer);
  }
  accept(packet) {
    if (this.closed || packet.id !== this.id || this.origin === packet.origin) return;
    if (packet.type === 'end') this.close(false);
    else if (packet.type === 'ice') {
      if (this.remoteReady) this.add(packet.value);
      else if (this.candidates.length < 48) this.candidates.push(packet.value);
    } else if (!this.receiving) {
      this.receiving = true;
      this.describe(packet).catch(() => this.close());
    }
  }
  add(candidate) {
    this.peerConnection.addIceCandidate({ candidate, sdpMLineIndex: 0 }).catch(() => {});
  }
  async describe(packet) {
    const pc = this.peerConnection;
    await pc.setRemoteDescription({ type: packet.type, sdp: packet.value });
    if (this.closed) return;
    this.remoteReady = true;
    for (const candidate of this.candidates) this.add(candidate);
    this.candidates.length = 0;
    if (!this.origin) await this.prepare();
  }
  close(notify = true) {
    if (this.closed) return;
    if (notify) this.send('end');
    this.closed = true;
    clearTimeout(this.stalled);
    this.peerConnection.close();
    this.callbacks.close?.();
    this.callbacks = {};
  }
}
