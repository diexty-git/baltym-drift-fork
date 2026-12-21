import { validState, packet } from './netcode.js';
import { PLAZA_SIZE, BAYS, PARKING, parkingSpot } from './plaza.js';
import { vehicleSpec } from './specs.js';

// The shared venue uses the same direct WebRTC connection as a private
// invitation. A deterministic room name allows the first visitor to host.
export const PUBLIC_CODE = 'BALTYM';
export const CHAT_LIMIT = 140;
export const sanitizeTalk = (value) =>
  typeof value !== 'string'
    ? ''
    : Array.from(
        value
          .slice(0, CHAT_LIMIT * 3)
          .normalize('NFC')
          .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
          .replace(/\s+/gu, ' ')
          .trim()
      )
        .slice(0, CHAT_LIMIT)
        .join('');
export const activeSlot = (n) => Number.isInteger(n) && n >= 0 && n < PLAZA_SIZE;
export function lotPacket(run, seq) {
  const a = packet(run, seq);
  a[17] = run.car.parked ? 1 : 0;
  a[18] = 0;
  return a;
}
export function lotState(a) {
  return (
    validState(a) &&
    Math.abs(a[1]) <= 20400 &&
    Math.abs(a[2]) <= 14400 &&
    a[17] <= 1 &&
    a[18] === 0 &&
    (!a[17] || (Math.abs(a[4]) < 35 && Math.abs(a[5]) < 35 && Math.abs(a[6]) < 180))
  );
}

// Only the host fans out moves. Each receiver gets one packet per tick,
// not one event per vehicle. Ignore old frames instead of building a queue.
// A fresh stationary pose is also a heartbeat, to distinguish parking from
// loss of signal. Nearby drifters retain the full movement rate.
export class MeetRelay {
  constructor() {
    this.sources = new Map();
    this.receipts = new Map();
    this.arriving = new Map();
  }
  put(slot, a, now) {
    if (!activeSlot(slot) || !lotState(a)) return false;
    const last = this.sources.get(slot);
    if (last && last.a[0] >= a[0]) return false;
    this.sources.set(slot, { a, now });
    this.arriving.delete(slot);
    return true;
  }
  drop(slot) {
    this.sources.delete(slot);
    this.arriving.delete(slot);
    this.receipts.delete(slot);
    for (const r of this.receipts.values()) r.delete(slot);
  }
  pick(taken) {
    let best,
      space = -Infinity;
    for (let i = 1; i < PLAZA_SIZE; i++) {
      if (taken.has(i)) continue;
      const p = BAYS[i];
      let d = Infinity;
      for (const { a } of this.sources.values())
        for (const dt of [0, 0.32, 0.64]) {
          d = Math.min(d, Math.hypot((a[1] + a[4] * dt) / 100 - p.x, (a[2] + a[5] * dt) / 100 - p.z));
        }
      if (d > 4.15) return i;
      if (d > space) {
        best = i;
        space = d;
      }
    }
    return best;
  }
  // Reserve a safe physical bay immediately, even while the new driver's
  // scene is loading. Their room slot need not match the parking space.
  reserve(slot, cfg) {
    const obstacles = [...this.arriving.values()];
    for (const { a } of this.sources.values())
      obstacles.push({
        x: a[1] / 100,
        z: a[2] / 100,
        yaw: a[3] / 1000,
        vx: a[4] / 100,
        vz: a[5] / 100,
        r: a[6] / 1000,
      });
    const spot = parkingSpot(slot, vehicleSpec(cfg), obstacles);
    this.arriving.set(slot, { ...spot, vx: 0, vz: 0 });
    return PARKING.indexOf(spot);
  }
  frame(recipient, now) {
    let receipts = this.receipts.get(recipient);
    if (!receipts) this.receipts.set(recipient, (receipts = new Map()));
    const mine = this.sources.get(recipient)?.a;
    const rows = [];
    for (const [slot, src] of this.sources) {
      if (slot === recipient || now - src.now > 750) continue;
      const last = receipts.get(slot),
        a = src.a;
      if (last?.seq === a[0]) continue;
      const d = mine ? Math.max(Math.abs(a[1] - mine[1]), Math.abs(a[2] - mine[2])) * 0.01 : 0;
      const wait = a[17] ? 340 : d > 116 ? 159 : d > 56 ? 95 : 0;
      if (last && last.parked === a[17] && now - last.time < wait) continue;
      rows.push([slot, a]);
      receipts.set(slot, { seq: a[0], time: now, parked: a[17] });
    }
    return rows;
  }
}
