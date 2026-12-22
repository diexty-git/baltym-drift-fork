// Automatic HTTPS backup for a guest who can't establish a PeerJS channel.
// The host still owns the roster, rules, chat, collisions and start times.
// The service sees short-lived game packets and sealed call setup only.
// No audio, plaintext SDP or ICE data is sent through the backup server.
import { RESULTS_SITE } from './stats.js';
import { validState } from './netcode.js';

export const viaRadio = (id) => typeof id === 'string' && /^via-[a-f0-9]{24}$/.test(id);
export function radioEndpoint() {
  if (location.origin === 'https://ilyachet57-svg.github.io') return RESULTS_SITE + '/api/radio';
  if (import.meta.env?.VITE_RADIO_URL) return import.meta.env.VITE_RADIO_URL;
  return ['127.0.0.1', 'localhost'].includes(location.hostname) ? 'http://127.0.0.1:8796/api/radio' : '';
}
const random = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => n.toString(16).padStart(2, '0')).join('');
const controls = new Set([
  'hi',
  'body',
  'leave',
  'talk',
  'car',
  'ready',
  'ping',
  'seat',
  'list',
  'refuse',
  'stop',
  'mic',
  'wire',
  'micBusy',
  'lights',
  'course',
  'pong',
  'run',
  'standings',
]);

// Reliable controls use a cumulative acknowledgement. Positions are
// disposable and coalesced by slot, even when the local game runs at 120 Hz.
export class RadioLink {
  constructor(owner, peer) {
    this.radio = true;
    this.owner = owner;
    this.peer = peer;
    this.open = true;
    this.callbacks = {};
    this.sent = 0;
    this.received = 0;
    this.pending = [];
    this.sizes = [];
    this.motion = new Map();
    this.latest = new Map();
  }
  on(name, fn) {
    this.callbacks[name] = fn;
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.callbacks.close?.();
  }
  send(packet) {
    if (!this.open || !packet) return;
    if (packet.op === 'motion') this.position(packet.slot || 0, packet.race, packet.tick || 0, packet.state);
    else if (packet.op === 'fleet') {
      for (const [slot, state] of packet.rows) this.position(slot, 1, 0, state);
    } else if (controls.has(packet.op)) {
      // Cap bursts of call setup traffic independently. Protect chat,
      // seat offers and a late join from a stalled voice negotiation.
      if (packet.op === 'wire' && this.pending.length >= 68) return;
      if (packet.op === 'list') {
        const ids = new Map(packet.roster.map((p) => [p.slot, p.voicePeer]));
        for (const slot of this.motion.keys())
          if (this.ids?.get(slot) !== ids.get(slot)) this.motion.delete(slot);
        this.ids = ids;
      }
      if (packet.op === 'run') this.motion.clear();
      // Expired events must not consume unbounded memory on a bad link.
      if (this.pending.length >= 96) {
        this.close();
        return;
      }
      const encoded = JSON.stringify(packet);
      this.pending.push(JSON.parse(encoded));
      // Budget wire bytes, not UTF-16 units. Several simultaneous Russian
      // chat messages must still fit the server limit for a 20-car plaza.
      this.sizes.push(new TextEncoder().encode(encoded).byteLength + 1);
      this.sent++;
      this.owner.wake();
    }
  }
  position(slot, race, tick, state) {
    if (!validState(state) || !Number.isInteger(slot) || slot < 0 || slot >= 20) return;
    const now = performance.now();
    // Cars are visible during the countdown. The direct channel uses a
    // negative clock there, but the relay has a non-negative race clock.
    if (!Number.isSafeInteger(race) || race < 0 || !Number.isSafeInteger(tick)) return;
    this.motion.set(slot, { time: now, row: [slot, race, Math.max(0, tick), state] });
    if (Math.abs(state[4]) + Math.abs(state[5]) > 20) this.owner.moving(now);
  }
  frame(now) {
    const rows = [];
    for (const { row, time } of this.motion.values()) if (now - time < 1900) rows.push(row);
    // Restrict one reply even when a number of visitors arrive together.
    let size = 0;
    const pending = [];
    for (const [index, m] of this.pending.entries()) {
      const length = this.sizes[index];
      if (pending.length && (size + length > 4800 || pending.length === 16)) break;
      pending.push(m);
      size += length;
    }
    return [this.received, this.sent - this.pending.length + 1, pending, rows];
  }
  take(frame) {
    if (!this.open || !Array.isArray(frame) || frame.length !== 4) return;
    const [ack, first, list, rows] = frame;
    if (
      !Number.isSafeInteger(ack) ||
      !Number.isSafeInteger(first) ||
      first < 1 ||
      !Array.isArray(list) ||
      !Array.isArray(rows)
    )
      return;
    const prior = this.sent - this.pending.length;
    if (ack > prior && ack <= this.sent) {
      this.pending.splice(0, ack - prior);
      this.sizes.splice(0, ack - prior);
    }
    if (first > this.received + 1) return;
    for (const [i, m] of list.entries()) {
      if (first + i <= this.received) continue;
      if (!this.open || !controls.has(m?.op)) return;
      this.received = first + i;
      if (m.op === 'list' && Array.isArray(m.roster)) {
        const ids = new Map(m.roster.filter(Boolean).map((p) => [p.slot, p.voicePeer]));
        for (const slot of this.latest.keys())
          if (this.incoming?.get(slot) !== ids.get(slot)) this.latest.delete(slot);
        this.incoming = ids;
      }
      this.callbacks.data?.(m);
    }
    if (!this.open) return;
    const fleet = [];
    for (const row of rows) {
      if (!Array.isArray(row)) continue;
      const [slot, race, tick, state] = row;
      if (
        !Number.isInteger(slot) ||
        slot < 0 ||
        slot >= 20 ||
        !Number.isSafeInteger(race) ||
        race < 0 ||
        !Number.isSafeInteger(tick) ||
        tick < 0 ||
        !validState(state)
      )
        continue;
      const last = this.latest.get(slot);
      if (last && (race < last.race || (race === last.race && state[0] <= last.seq))) continue;
      this.latest.set(slot, { race, seq: state[0] });
      if (Math.abs(state[4]) + Math.abs(state[5]) > 20) this.owner.moving(performance.now());
      if (this.owner.arena && !this.owner.host) fleet.push([slot, state]);
      else this.callbacks.data?.({ op: 'motion', slot, race, tick, state });
    }
    if (fleet.length) this.callbacks.data?.({ op: 'fleet', rows: fleet });
  }
}

// A ping sent through two mailboxes includes both polling intervals. They
// are independent, so halving that time can skew a start by a few tenths.
// Use timestamps on the HTTP replies already in flight and take out time
// spent processing the request. Never change the phone's clock.
export class RadioClock {
  sample(stamps, start, end) {
    if (!Array.isArray(stamps) || stamps.length !== 2) return;
    const [arrived, sent] = stamps;
    if (!Number.isSafeInteger(arrived) || !Number.isSafeInteger(sent) || arrived < 1 || sent < arrived)
      return;
    const elapsed = end - start;
    const cost = elapsed - (sent - arrived);
    if (!Number.isFinite(cost) || elapsed < 0 || elapsed > 2400 || cost < -3 || cost > 1700) return;
    if (
      this.updated !== undefined &&
      (end < this.updated || (end - this.updated < 20000 && cost >= this.cost))
    )
      return;
    this.updated = end;
    this.cost = Math.max(0, cost);
    this.offset = arrived + (sent - arrived - elapsed) * 0.5 - start;
  }
  stamp(time) {
    if (!Number.isFinite(time) || this.updated === undefined || Math.abs(time - this.updated) > 40000) return;
    return Math.round(time + this.offset);
  }
  remaining(deadline, time) {
    const current = this.stamp(time);
    if (!current || !Number.isSafeInteger(deadline)) return;
    const delta = deadline - current;
    if (delta >= -1000 && delta <= 4900) return delta;
  }
}

export class RadioRoom {
  constructor({ url, code, host, arena, common = false, accept, lost, listing, onListed }) {
    this.listing = listing;
    this.onListed = onListed;
    this.url = url;
    this.code = code;
    this.host = host;
    this.arena = arena;
    this.common = common;
    this.accept = accept;
    this.lost = lost;
    this.secret = random();
    this.clock = new RadioClock();
    this.rev = 0;
    this.links = new Map();
    this.until = 0;
    this.last = 0;
    this.inflight = 0;
    this.requestNo = 0;
    this.applied = 0;
    this.lastStart = -Infinity;
    this.closed = false;
  }
  async post(op, frames, keep = false, budget = this.session ? 4100 : 5300) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), budget);
    try {
      const request = {
        v: 1,
        op,
        code: this.code,
        secret: this.secret,
        session: this.session,
        arena: this.arena,
        rev: ++this.rev,
        listing: op === 'host' ? this.listing?.() : undefined,
        frames,
      };
      const sendTime = performance.now();
      const response = await fetch(this.url, {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(request),
        keepalive: keep,
        signal: controller.signal,
      });
      if (!response.ok) return { status: response.status };
      const received = performance.now();
      const data = await response.json();
      this.clock.sample(data?.clock, sendTime, received);
      return { status: 200, data, advertised: !!request.listing };
    } catch {
      return { status: 0 };
    } finally {
      clearTimeout(timeout);
    }
  }
  async begin(hi, optional = false) {
    if (!this.host) {
      this.link = new RadioLink(this, 'host');
      this.link.send(hi);
    }
    const op = this.host ? 'open' : 'join';
    // A direct host shares the invitation before HTTPS has necessarily
    // registered it. Give early guests time to catch up with a slow open.
    // Reuse the same identity for all attempts. Keep public host election
    // short and leave time for the host's seat reply in the 15.4 s window.
    const waits = this.common ? [530, 950] : [440, 830, 1320, 2080];
    const deadline = performance.now() + 11900;
    let result;
    for (let attempt = 0; ; attempt++) {
      const budget = Math.min(optional ? 3200 : 5300, deadline - performance.now());
      if (budget < 400 && result) break;
      result = await this.post(op, this.link?.frame(performance.now()), false, budget);
      if (this.closed || result.status === 200 || (optional && this.common)) break;
      const early = !this.host && result.status === 404;
      const transient = result.status === 0 || result.status >= 500;
      if (!early && (!transient || attempt > 0)) break;
      const wait = waits[attempt];
      if (!wait || performance.now() + wait + 400 > deadline) break;
      await new Promise((resolve) => setTimeout(resolve, wait));
      if (this.closed) return 'cancelled';
    }
    const { status, data } = result;
    if (status === 200) this.session = data?.session;
    if (this.closed) {
      if (this.session) this.release();
      return 'cancelled';
    }
    if (status === 409) return 'unavailable-id';
    if (status === 404) return this.host ? 'network' : 'peer-unavailable';
    if (status === 429) return this.arena ? 'meetFull' : 'full';
    if (!this.session || !viaRadio('via-' + this.session) || (!this.host && !viaRadio(data?.guest)))
      return 'network';
    if (!this.host) {
      this.arena = data.arena === true;
      this.id = data.guest;
      this.first = data.frame;
    } else this.id = 'via-' + this.session;
    this.last = performance.now();
    return '';
  }
  start() {
    if (!this.session || this.closed) return;
    this.running = true;
    if (this.first) this.link.take(this.first);
    this.schedule(this.host ? 260 : 25);
  }
  schedule(ms) {
    if (this.closed || !this.running || this.inflight >= 2) return;
    const due = performance.now() + ms;
    if (this.due && this.due <= due) return;
    this.due = due;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.due = 0;
      this.poll();
    }, ms);
  }
  wake() {
    if (this.running) this.schedule(12);
  }
  moving(now) {
    if (now >= this.until) this.wake();
    this.until = now + 880;
  }
  async poll() {
    if (this.closed || this.inflight >= 2) return;
    const sequence = ++this.requestNo;
    this.inflight++;
    const start = performance.now();
    this.lastStart = start;
    // The next pose needn't wait an entire round trip behind this one.
    // Never queue more than two requests and ignore late replies. The
    // server applies monotonically increasing revisions independently.
    // Keep a stalled lobby poll from delaying the next heartbeat for a
    // full timeout. Fast replies still replace this timer with normal pacing.
    this.schedule(start < this.until ? 125 : 1750);
    const frames = this.host
      ? Object.fromEntries(Array.from(this.links, ([id, p]) => [id, p.frame(start)]))
      : this.link.frame(start);
    const { status, data, advertised } = await this.post(this.host ? 'host' : 'guest', frames);
    this.inflight--;
    if (this.closed) return;
    if (sequence <= this.applied) return;
    if (status !== 200 || !data || (this.host && !Array.isArray(data.peers))) {
      if (status === 410 || status === 400 || performance.now() - this.last > 17500) {
        this.running = false;
        clearTimeout(this.timer);
        this.lost(status === 410 ? 'closed' : 'network');
        return;
      }
      if (!this.inflight) this.schedule(650);
      return;
    }
    this.applied = sequence;
    this.last = performance.now();
    if (this.host) {
      this.onListed?.(advertised);
      const present = new Map(data.peers || []);
      for (const [id, link] of this.links)
        if (!present.has(id)) {
          this.links.delete(id);
          link.close();
        }
      for (const [id, frame] of present) {
        if (!viaRadio(id)) continue;
        let link = this.links.get(id);
        if (!link) {
          link = new RadioLink(this, id);
          this.links.set(id, link);
          this.accept(link);
        }
        link.take(frame);
      }
    } else this.link.take(data.frame);
    const links = this.host ? Array.from(this.links.values()) : [this.link];
    const delay =
      links.length === 0
        ? 1450
        : links.some((l) => l.pending.length) || this.last < this.until
          ? 125
          : this.host || this.link.received
            ? 325
            : 180;
    this.schedule(Math.max(12, delay - (performance.now() - this.lastStart)));
  }
  release() {
    this.post(this.host ? 'close' : 'leave', undefined, true).catch(() => {});
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.running = false;
    clearTimeout(this.timer);
    if (this.session) this.release();
    this.link?.close();
    for (const link of this.links.values()) link.close();
    this.links.clear();
  }
}
