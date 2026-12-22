import { cleanDents } from './damage.js';
import { clamp, wrap, mix } from './math.js';
import { nickname } from './profile.js';
import { cleanConfig, vehicleSpec } from './specs.js';

export const ROOM_SIZE = 4,
  CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
export function roomCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...crypto.getRandomValues(new Uint8Array(6))].map((v) => abc[v % abc.length]).join('');
}
export function validRoster(data, capacity = ROOM_SIZE) {
  if (!Array.isArray(data) || !data.length || data.length > capacity) return null;
  const set = new Set(),
    players = [];
  for (const q of data) {
    if (
      !q ||
      typeof q !== 'object' ||
      !Number.isInteger(q.slot) ||
      q.slot < 0 ||
      q.slot >= capacity ||
      set.has(q.slot)
    )
      return null;
    set.add(q.slot);
    const voicePeer =
      typeof q.voicePeer === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(q.voicePeer) ? q.voicePeer : '';
    if (capacity > ROOM_SIZE && (!voicePeer || players.some((p) => p.voicePeer === voicePeer))) return null;
    players.push({
      slot: q.slot,
      name: nickname(q.name),
      cfg: cleanConfig(q.cfg),
      dents: cleanDents(q.dents),
      voicePeer,
      ...(q.voiceWire === true ? { voiceWire: true } : {}),
      talk: q.talk === true,
    });
  }
  return players;
}
export function packet(run, seq) {
  const c = run.car;
  return [
    seq,
    Math.round(c.x * 100),
    Math.round(c.z * 100),
    Math.round(c.yaw * 1000),
    Math.round(c.vx * 100),
    Math.round(c.vz * 100),
    Math.round(c.r * 1000),
    Math.round(c.steer * 1000),
    Math.round(c.beta * 1000),
    Math.round(c.roll * 1000),
    Math.round(c.pitch * 1000),
    Math.round(c.wheel * 100),
    Math.round(c.spin * 100),
    Math.round(c.brake * 100),
    Math.round(c.hand * 100),
    c.gear,
    run.total,
    Math.round(run.fraction * 1000),
    run.done ? 1 : 0,
    Math.round(c.rpm),
    Math.round(c.throttle * 100),
  ];
}
export function validState(a) {
  if (!Array.isArray(a) || a.length !== 21 || !a.every(Number.isSafeInteger)) return false;
  return (
    a[0] >= 0 &&
    a[0] < 1e8 &&
    Math.abs(a[1]) < 55000 &&
    Math.abs(a[2]) < 55000 &&
    Math.abs(a[3]) <= 3142 &&
    Math.abs(a[4]) < 7800 &&
    Math.abs(a[5]) < 7800 &&
    Math.abs(a[6]) <= 3600 &&
    Math.abs(a[7]) <= 1300 &&
    Math.abs(a[8]) <= 1571 &&
    Math.abs(a[9]) < 500 &&
    Math.abs(a[10]) < 500 &&
    Math.abs(a[11]) <= 9000 &&
    a.slice(12, 15).every((x) => x >= 0 && x <= 100) &&
    a[15] >= -1 &&
    a[15] <= 5 &&
    a[16] >= 0 &&
    a[16] <= 1e12 &&
    a[17] >= 0 &&
    a[17] <= 1000 &&
    (a[18] === 1 || a[18] === 0) &&
    a[19] >= 0 &&
    a[19] <= 7600 &&
    a[20] >= 0 &&
    a[20] <= 100
  );
}
// Advance only the predicted physical proxy, never a packet. This lets both
// cars move for each 120 Hz contact step, including on 30 Hz phones.
export function advancePose(pose, dt) {
  pose.x += pose.vx * dt;
  pose.z += pose.vz * dt;
  pose.yaw = wrap(pose.yaw + pose.r * dt);
  pose.predictedTo += dt * 1000;
}
// A short buffer smooths packet jitter, extrapolation is strictly bounded.
export class RemoteDriver {
  constructor(player) {
    this.id = 'player' + player.slot;
    this.name = player.name;
    this.slot = player.slot;
    this.list = [];
    this.score = 0;
    this.progress = 0;
    this.done = false;
    this.pose = {
      spec: vehicleSpec(player.cfg),
      dents: cleanDents(player.dents),
      id: this.id,
      name: this.name,
      rearSpin: 0,
      frontSpin: 0,
      off: 0,
    };
    this.last = 0;
  }
  push(a, time, received = time) {
    if (!validState(a) || (this.list.length && a[0] <= this.list[this.list.length - 1].a[0])) return;
    const previous = this.list[this.list.length - 1];
    this.list.push({ a, time: Math.max(time, (previous?.time ?? -Infinity) + 0.1), received });
    if (this.list.length > 8) this.list.shift();
    this.score = a[16];
    this.progress = a[17];
    this.done = !!a[18];
  }
  sample(now, live = false) {
    const latest = this.list[this.list.length - 1];
    if (!latest || (now - latest.time > 2200 && !this.done)) return null;
    const target = live ? now : now - 72;
    while (this.list.length >= 3 && this.list[1].time <= target) this.list.shift();
    const one = this.list[0],
      two = this.list[1] || one;
    const a = one.a,
      b = two.a;
    const ratio = clamp((target - one.time) / Math.max(1, two.time - one.time));
    const dt = clamp((now - this.last) * 0.001, 0, 0.1);
    const horizon = !live ? 0.12 : this.viaServer ? 0.39 : 0.26;
    const further = this.done ? 0 : clamp((target - two.time) * 0.001, 0, horizon);
    const value = (k, scale = 100) => mix(a[k], b[k], ratio) / scale;
    const s = this.pose;
    // Blend new samples into the previous prediction for small network
    // corrections only. A recovery or a long outage must snap to the new pose.
    const elapsed = (now - s.predictedTo) * 0.001;
    const smooth = live && !this.done && elapsed >= -0.002 && elapsed < 0.135;
    if (smooth) advancePose(s, elapsed);
    const px = s.x,
      pz = s.z,
      pyaw = s.yaw;
    // Keep the locally predicted impulse until we have a pose produced
    // AFTER the contact. Otherwise each old packet replays a bumper hit.
    const pending = smooth && now - s.hitAt < 260 && latest.time < s.hitAt + 9;
    s.predictedTo = now;
    s.finished = this.done;
    s.parked = !!(this.meet && b[17]);
    // A relay can receive a whole burst late. Never grant tandem points or
    // apply contact to a stale prediction. Briefly keep a stopped silhouette
    // so one lost update doesn't make a car disappear in a nearby drift.
    const age = now - (this.viaServer ? latest.received : latest.time);
    s.stale = age > (s.parked ? 1900 : this.meet ? 650 : this.viaServer ? 475 : 350);
    s.holdVisible = !!(this.viaServer && s.stale && age <= 1150);
    if (!pending) {
      s.x = value(1) + value(4) * further;
      s.z = value(2) + value(5) * further;
      s.r = this.done ? 0 : value(6, 1000);
      s.yaw = wrap(a[3] / 1000 + wrap((b[3] - a[3]) / 1000) * ratio + s.r * further);
      s.vx = value(4);
      s.vz = value(5);
      s.speed = this.done ? 0 : Math.hypot(s.vx, s.vz);
      if (
        smooth &&
        !s.stale &&
        (s.x - px) ** 2 + (s.z - pz) ** 2 < (this.viaServer ? 12.25 : 1.44) &&
        Math.abs(wrap(s.yaw - pyaw)) < 0.45
      ) {
        const catchUp = 1 - Math.exp(-dt * (this.viaServer ? 15 : 32));
        s.x = mix(px, s.x, catchUp);
        s.z = mix(pz, s.z, catchUp);
        s.yaw = wrap(pyaw + wrap(s.yaw - pyaw) * catchUp);
      }
    }
    if (s.holdVisible) s.vx = s.vz = s.speed = s.r = 0;
    s.steerL = s.steerR = value(7, 1000);
    if (!pending) s.beta = value(8, 1000);
    s.roll = value(9, 1000);
    s.pitch = value(10, 1000);
    s.v = -Math.sin(s.beta) * s.speed;
    s.wheel = value(11);
    s.spin = value(12);
    s.brake = value(13);
    s.hand = value(14);
    s.gear = b[15];
    s.rpm = value(19, 1);
    s.throttle = value(20);
    s.u = s.speed * Math.cos(s.beta) * (s.gear < 0 ? -1 : 1);
    if (!this.done) {
      s.frontSpin = wrap(s.frontSpin - (s.speed * dt) / 0.298);
      s.rearSpin = wrap(s.rearSpin - (s.wheel * dt) / 0.298);
    }
    this.last = now;
    return s;
  }
}
