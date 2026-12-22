import { cleanDents, validDents } from './damage.js';
import { LOT_ID, PLAZA_SIZE } from './plaza.js';
import { wrap, mix, clamp } from './math.js';
import { STEP } from './physics.js';
import { daylight } from './rules.js';
import { vehicleSpec, cleanConfig } from './specs.js';

const fields = [
  'x',
  'z',
  'yaw',
  'vx',
  'vz',
  'r',
  'steerL',
  'steerR',
  'roll',
  'pitch',
  'frontSpin',
  'rearSpin',
  'speed',
  'u',
  'v',
  'beta',
  'spin',
  'off',
  'brake',
  'hand',
  'throttle',
  'rpm',
  'impact',
  'nudge',
  'scrape',
  'shift',
  'gear',
];
const stride = fields.length;
const rearPhase = fields.indexOf('rearSpin');
const rate = 40;
export const WAKE_RATE = rate / 2;
export const WAKE_FRAMES = 24;
const sampleStep = Math.round(1 / (rate * STEP));
const slots = 180 * rate + 1;
function interpolated(key, a, b, k) {
  if (key === 'gear') return k >= 0.5 ? b : a;
  if (key === 'yaw' || key === 'frontSpin' || key === 'rearSpin') return wrap(a + wrap(b - a) * k);
  return mix(a, b, k);
}

// Keep fixed-step simulation, score and impacts independent from the display.
// Draw between the two last physics samples, including on 90/144 Hz panels.
export class PoseSmoother {
  constructor() {
    this.cache = new WeakMap();
  }
  capture(car) {
    let item = this.cache.get(car);
    if (!item) {
      item = { before: {}, view: { id: car.id, spec: car.spec } };
      this.cache.set(car, item);
    }
    for (const key of fields) item.before[key] = car[key] || 0;
    item.before.wheel = car.wheel ?? car.u ?? 0;
  }
  sample(car, fraction) {
    const item = this.cache.get(car);
    if (!item) return car;
    const { before, view } = item;
    if ((before.x - car.x) ** 2 + (before.z - car.z) ** 2 > 4) return car;
    for (const key of fields) view[key] = interpolated(key, before[key], car[key] || 0, fraction);
    view.wheel = mix(before.wheel, car.wheel ?? car.u ?? 0, fraction);
    view.signal = car.signal;
    view.dents = car.dents || 0;
    return view;
  }
}

// A circular buffer of three minutes. Even a four-car replay stays below 3.2 MB.
// It contains motion and livery only, with no audio, nicknames or network IDs.
function driver(id, cfg) {
  const car = { id, spec: vehicleSpec(cfg) };
  return {
    id,
    cfg: cleanConfig(cfg),
    car,
    data: new Float32Array(slots * stride),
    present: new Uint8Array(slots),
  };
}
function writePose(slot, index, car) {
  slot.present[index] = car ? 1 : 0;
  if (!car) return;
  if (car.dents || slot.dents) (slot.dents ??= new Uint32Array(slots))[index] = cleanDents(car.dents);
  let i = index * stride;
  for (const key of fields) slot.data[i++] = car[key] || 0;
}
function readPose(slot, a, b, k) {
  if (!slot.present[a]) return null;
  if (!slot.present[b]) b = a;
  const data = slot.data;
  slot.car.dents = slot.dents?.[a] || 0;
  let i = a * stride,
    j = b * stride;
  // Recovery is a jump. Never draw a fast sweep across intervening bends.
  if ((data[i] - data[j]) ** 2 + (data[i + 1] - data[j + 1]) ** 2 > 12.25) j = i;
  // Recover rotation speed from adjacent recorded angles. This keeps older
  // replays compatible and avoids smearing a rear wheel locked by the handbrake.
  slot.car.wheel = -wrap(data[j + rearPhase] - data[i + rearPhase]) * rate * 0.298;
  for (const key of fields) slot.car[key] = interpolated(key, data[i++], data[j++], k);
  return slot.car;
}
export class Tape {
  constructor(track, theme, mode, own, foes = []) {
    this.track = track;
    this.theme = theme;
    this.mode = mode;
    this.drivers = [driver('self', own), ...foes.map(([id, cfg]) => driver(id, cfg))];
    this.dashboard = new Float32Array(slots * 3);
    if (track === LOT_ID) this.lights = new Uint8Array(slots);
    this.count = 0;
    this.next = 0;
    this.step = 0;
  }
  join(id, cfg) {
    const index = this.drivers.findIndex((d) => d.id === id);
    // A new occupant must never inherit the previous driver's positions.
    if (index > 0) this.drivers[index] = driver(id, cfg);
    else if (index < 0 && this.drivers.length < PLAZA_SIZE) this.drivers.push(driver(id, cfg));
  }
  get duration() {
    return Math.max(0, (this.count - 1) / rate);
  }
  record(car, rivals, metres, motor) {
    // Keep the last moving sequence while people stay in chat. A friend
    // driving past is enough to keep recording from a parked car.
    if (this.track === LOT_ID) {
      if (car.signal || !car.parked || rivals.some((p) => p.speed > 0.45)) this.tail = 1.5 / STEP;
      else if (!this.tail) return;
      else this.tail--;
    }
    this.capture(car, rivals, metres, motor);
  }
  capture(car, rivals, metres = 0, motor = null) {
    if (this.step++ % sampleStep) return;
    const n = this.next;
    this.next = (n + 1) % slots;
    this.count = Math.min(slots, this.count + 1);
    writePose(this.drivers[0], n, car);
    if (this.lights) this.lights[n] = car.signal || 0;
    this.dashboard[3 * n] = metres;
    this.dashboard[3 * n + 1] = motor?.phase ?? -1;
    this.dashboard[3 * n + 2] = motor?.age ?? 0;
    for (let i = 1; i < this.drivers.length; i++) {
      const d = this.drivers[i];
      writePose(
        d,
        n,
        rivals.find((o) => o.id === d.id)
      );
    }
  }
  // Replay only recent contacts after a seek, ending at the exact requested
  // time. This advances no physics, recorded poses, lap timers or statistics.
  wake(time, visit) {
    const last = Math.floor(time * WAKE_RATE);
    const step = 1 / WAKE_RATE;
    for (let f = last - WAKE_FRAMES + 1; f <= last; f++) {
      if (f < 0) {
        const car = this.leadIn?.[WAKE_FRAMES + f];
        if (car) visit(car, [], step);
        continue;
      }
      if (f === 0 && !this.leadIn) continue;
      const { car, others } = this.sample(f / WAKE_RATE);
      visit(car, others, step);
    }
    const dt = time - last / WAKE_RATE;
    if (dt > 0.00001) {
      const { car, others } = this.sample(time);
      visit(car, others, dt);
    }
  }
  sample(time) {
    const t = clamp(time * rate, 0, Math.max(0, this.count - 1)),
      j = Math.floor(t);
    const a = (this.next + slots - this.count + j) % slots,
      b = j === this.count - 1 ? a : (a + 1) % slots;
    const car = readPose(this.drivers[0], a, b, t - j),
      others = [];
    for (let i = 1; i < this.drivers.length; i++) {
      const other = readPose(this.drivers[i], a, b, t - j);
      if (other) others.push(other);
    }
    if (car) car.signal = this.lights?.[a] || 0;
    const d = this.dashboard;
    if (d && car) {
      const f = t - j;
      car.mileage = mix(d[a * 3], d[b * 3], f);
      const pa = d[a * 3 + 1],
        pb = d[b * 3 + 1],
        wa = d[a * 3 + 2],
        wb = d[b * 3 + 2];
      // Never blend the idle sentinel through the outgoing arc after parking.
      if (pa === -1 && pb >= 0) car.wipe = f * pb;
      else if (pb === -1 && pa >= 0) car.wipe = mix(pa, 1, f);
      else car.wipe = mix(pa, pb, f);
      car.wet = wb < wa && f < 1 ? wa : mix(wa, wb, f);
    }
    return { car, others };
  }
  pack() {
    return {
      version: 1,
      track: this.track,
      theme: this.theme,
      mode: this.mode,
      count: this.count,
      next: this.next,
      lights: this.lights?.slice(0, this.count),
      dashboard: this.dashboard?.slice(0, this.count * 3),
      drivers: this.drivers.map(({ id, cfg, data, present, dents }) => ({
        dents: dents?.slice(0, this.count),
        id,
        cfg,
        data: this.count === slots ? data : data.slice(0, this.count * stride),
        present: present.slice(0, this.count),
      })),
    };
  }
  static restore(raw, tracks) {
    if (
      !raw ||
      raw.version !== 1 ||
      !tracks[raw.track] ||
      !Number.isInteger(raw.track) ||
      daylight(raw.theme) < 0 ||
      !Number.isInteger(raw.count) ||
      raw.count < 2 ||
      raw.count > slots ||
      !Number.isInteger(raw.next) ||
      raw.next < 0 ||
      raw.next >= slots ||
      (raw.count < slots && raw.next !== raw.count) ||
      !Array.isArray(raw.drivers) ||
      raw.drivers.length < 1 ||
      raw.drivers.length > (tracks[raw.track].arena ? PLAZA_SIZE : 4)
    )
      return null;
    const t = Object.create(Tape.prototype);
    t.track = raw.track;
    t.theme = raw.theme;
    t.mode = raw.mode;
    t.count = raw.count;
    t.next = raw.next;
    t.drivers = [];
    if (raw.lights instanceof Uint8Array && raw.lights.length === t.count && raw.lights.every((k) => k <= 5))
      t.lights = raw.lights;
    if (
      raw.dashboard instanceof Float32Array &&
      raw.dashboard.length === t.count * 3 &&
      raw.dashboard.every(Number.isFinite)
    )
      t.dashboard = raw.dashboard;
    for (const d of raw.drivers) {
      if (
        !(d?.data instanceof Float32Array) ||
        d.data.length !== t.count * stride ||
        !(d.present instanceof Uint8Array) ||
        d.present.length !== t.count
      )
        return null;
      const cfg = cleanConfig(d.cfg),
        id = 'car' + t.drivers.length;
      const dents =
        d.dents instanceof Uint32Array && d.dents.length === t.count && d.dents.every(validDents)
          ? d.dents
          : undefined;
      t.drivers.push({
        id,
        cfg,
        data: d.data,
        present: d.present,
        dents,
        car: { id, spec: vehicleSpec(cfg) },
      });
    }
    return t;
  }
}
