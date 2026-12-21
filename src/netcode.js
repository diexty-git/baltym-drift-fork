import { clamp, wrap, mix } from './math.js';
import { nickname } from './profile.js';
import { cleanConfig } from './specs.js';

export const ROOM_SIZE = 4,
  CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
export function roomCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...crypto.getRandomValues(new Uint8Array(6))].map((v) => abc[v % abc.length]).join('');
}
export function validRoster(data) {
  if (!Array.isArray(data) || !data.length || data.length > ROOM_SIZE) return null;
  const set = new Set(),
    players = [];
  for (const q of data) {
    if (
      !q ||
      typeof q !== 'object' ||
      !Number.isInteger(q.slot) ||
      q.slot < 0 ||
      q.slot >= 4 ||
      set.has(q.slot)
    )
      return null;
    set.add(q.slot);
    players.push({ slot: q.slot, name: nickname(q.name), cfg: cleanConfig(q.cfg) });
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
  ];
}
export function validState(a) {
  if (!Array.isArray(a) || a.length !== 19 || !a.every(Number.isSafeInteger)) return false;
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
    a[16] <= 1e7 &&
    a[17] >= 0 &&
    a[17] <= 1000 &&
    (a[18] === 1 || a[18] === 0)
  );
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
    this.pose = { id: this.id, name: this.name, rearSpin: 0, frontSpin: 0, off: 0 };
    this.last = 0;
  }
  push(a, time) {
    if (!validState(a) || (this.list.length && a[0] <= this.list[this.list.length - 1].a[0])) return;
    this.list.push({ a, time });
    if (this.list.length > 8) this.list.shift();
    this.score = a[16];
    this.progress = a[17];
    this.done = !!a[18];
  }
  sample(now) {
    const latest = this.list.at(-1);
    if (!latest || (now - latest.time > 2200 && !this.done)) return null;
    const target = now - 72;
    while (this.list.length >= 3 && this.list[1].time <= target) this.list.shift();
    const one = this.list[0],
      two = this.list[1] || one;
    const a = one.a,
      b = two.a;
    const ratio = clamp((target - one.time) / Math.max(1, two.time - one.time));
    const dt = clamp((now - this.last) * 0.001, 0, 0.1);
    const further = this.done ? 0 : clamp((target - two.time) * 0.001, 0, 0.12);
    const value = (k, scale = 100) => mix(a[k], b[k], ratio) / scale;
    const s = this.pose;
    s.x = value(1) + value(4) * further;
    s.z = value(2) + value(5) * further;
    s.r = this.done ? 0 : value(6, 1000);
    s.yaw = wrap(a[3] / 1000 + wrap((b[3] - a[3]) / 1000) * ratio + s.r * further);
    s.vx = value(4);
    s.vz = value(5);
    s.speed = this.done ? 0 : Math.hypot(s.vx, s.vz);
    s.steerL = s.steerR = value(7, 1000);
    s.beta = value(8, 1000);
    s.roll = value(9, 1000);
    s.pitch = value(10, 1000);
    s.v = -Math.sin(s.beta) * s.speed;
    s.wheel = value(11);
    s.spin = value(12);
    s.brake = value(13);
    s.hand = value(14);
    s.gear = b[15];
    if (!this.done) {
      s.frontSpin = wrap(s.frontSpin - (s.speed * dt) / 0.298);
      s.rearSpin = wrap(s.rearSpin - (s.wheel * dt) / 0.298);
    }
    this.last = now;
    return s;
  }
}
