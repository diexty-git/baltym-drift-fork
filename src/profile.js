import { QUALITIES, videoSettings } from './graphics.js';
import { CARS, STYLES, PARTS, cleanConfig, DEFAULT_CONFIG } from './specs.js';
import { cleanDents, recordBody } from './damage.js';
import { countryCode } from './countries.js';
import { padConfig } from './pad-input.js';
import { courseRules } from './rules.js';
import { clamp } from './math.js';
import { ENGINE_SWAPS_21004, ENGINE_SWAP_COST } from './vehicle-configs.js';

export function nickname(value) {
  return (
    String(value || '')
      .normalize('NFKC')
      .replace(/[^a-zA-Zа-яА-ЯёЁ0-9 _.-]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 14) || 'Пилот'
  );
}
export const KEY = 'baltym-drift-v1';
const int = (v, max, fallback = 0) => (Number.isInteger(v) ? clamp(v, 0, max) : fallback);
export const newProfile = () => ({
  name: 'Пилот',
  enrolled: false,
  country: '',
  credits: 650,
  dents: CARS.map(() => 0),
  repairPoints: 0,
  model: 0,
  track: 0,
  ...courseRules(),
  mode: 'solo',
  lead: false,
  garage: CARS.map((car, model) => ({ ...DEFAULT_CONFIG, paint: car.color, number: car.number, model })),
  owned: [],
  customLooks: {},
  records: {},
  laps: 0,
  settings: {
    sound: true,
    pad: padConfig(),
    camera: 0,
    hands: true,
    wipers: true,
    motion: true,
    tint: 0,
    seat: 1,
    assist: 2,
    controls: 'keys',
    quality: 'auto',
    video: videoSettings(),
    vibration: true,
    volume: 64,
  },
});
export function readProfile(store) {
  const init = newProfile();
  try {
    const data = JSON.parse((store || localStorage).getItem(KEY));
    if (!data) return init;
    const raw = data.settings || {};
    const p = {
      ...init,
      name: nickname(data.name),
      enrolled: data.enrolled === true,
      country: countryCode(data.country),
      credits: int(data.credits, 999999999, 650),
      dents: CARS.map((_, i) => cleanDents(data.dents?.[i])),
      model: int(data.model, CARS.length - 1),
      track: int(data.track, 3),
      ...courseRules(data),
      mode: data.mode === 'pair' ? 'pair' : 'solo',
      lead: data.lead === true,
      laps: int(data.laps, 9999999),
    };
    p.garage = p.garage.map((cfg, i) => cleanConfig({ ...cfg, ...data.garage?.[i], model: i }));
    for (const [idx] of CARS.entries()) {
      const prev = data.customLooks?.[idx];
      if (prev && typeof prev === 'object') {
        const cfg = cleanConfig(prev);
        p.customLooks[idx] = Object.fromEntries(Object.keys(classicParts).map((key) => [key, cfg[key]]));
      }
    }
    p.owned = Array.isArray(data.owned)
      ? data.owned.filter((v) => typeof v === 'string' && v.length < 16)
      : [];
    p.settings = {
      sound: raw.sound !== false,
      pad: padConfig(raw.pad),
      camera: int(raw.camera, 3),
      hands: raw.hands !== false,
      wipers: raw.wipers !== false,
      motion: raw.motion !== false,
      tint: int(raw.tint, 2),
      seat: int(raw.seat, 2, 1),
      assist: int(raw.assist, 2, 2),
      controls: raw.controls === 'slider' ? 'slider' : 'keys',
      vibration: raw.vibration !== false,
      volume: int(raw.volume, 100, 64),
      quality: QUALITIES.includes(raw.quality) ? raw.quality : 'auto',
      video: videoSettings(raw.video),
    };
    for (let t = 0; t < 4; t++) {
      const prev = data.records?.[t];
      if (prev && Number.isFinite(prev.time) && prev.time > 0)
        p.records[t] = { time: prev.time, score: int(prev.score, 1e9), stars: int(prev.stars, 3) };
    }
    // Honour best laps already saved by pre-repair versions once.
    p.repairPoints = int(
      data.repairPoints,
      1e12,
      Object.values(p.records).reduce((n, r) => n + r.score, 0)
    );
    return p;
  } catch {
    return init;
  }
}
export function saveProfile(p, store) {
  try {
    (store || localStorage).setItem(KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}
export const current = (p) => p.garage[p.model];
export function swapEngine(p, index) {
  const cfg = current(p);
  if (cfg.model !== 3 || !Number.isInteger(index) || !ENGINE_SWAPS_21004[index]) return false;
  if (cfg.engineSwap === index || p.credits < ENGINE_SWAP_COST) return false;
  p.credits -= ENGINE_SWAP_COST;
  cfg.engineSwap = index;
  return true;
}
export function upgrade(p, key) {
  const part = PARTS.find((x) => x.key === key),
    cfg = current(p);
  const cost = part?.costs[cfg[key]];
  if (!Number.isFinite(cost) || p.credits < cost) return false;
  p.credits -= cost;
  cfg[key]++;
  return true;
}
export function stylePrice(p, key, value) {
  const style = STYLES.find((s) => s.key === key);
  return p.owned.includes(key + ':' + value) ? 0 : style?.costs[value];
}
export function buyStyle(p, key, value) {
  const cost = stylePrice(p, key, value);
  if (!Number.isFinite(cost) || cost > p.credits) return false;
  if (cost) {
    p.credits -= cost;
    p.owned.push(key + ':' + value);
  }
  current(p)[key] = value;
  return true;
}
export function reward(p, run) {
  if (run.mode === 'practice' || run.practice66) return 0;
  recordBody(p, run);
  const laps = run.completed || (run.done && !run.stopEarly ? 1 : 0);
  const pay = run.done ? run.reward : run.earned || 0;
  const gain = Math.max(0, pay - (run.paidCredits || 0));
  run.paidCredits = pay;
  p.credits += gain;
  if (laps > (run.paidLaps || 0)) {
    p.laps += laps - (run.paidLaps || 0);
    run.paidLaps = laps;
    const id = run.track.id,
      record = p.records[id];
    const score = run.completed ? run.bestLapScore : run.total,
      time = run.completed ? run.bestLapTime : run.time;
    run.newBest = run.newBest || !record || score > record.score;
    const stars = run.track.goals.filter((g) => score >= g).length;
    p.records[id] = {
      score: Math.max(record?.score || 0, score),
      time: Math.min(record?.time ?? Infinity, time),
      stars: Math.max(record?.stars || 0, stars),
    };
  }
  return gain;
}

// The showroom only swaps the four visible parts. Keep each car's paint,
// race number, upgrades and previous custom build independent.
const classicParts = { vinyl: 2, wheels: 4, wing: 1, lights: 0 };
export function isClassic(cfg) {
  return Object.keys(classicParts).every((key) => cfg[key] === classicParts[key]);
}
export function displayBuild(p, model, classic) {
  const cfg = p.garage[model];
  if (classic) return { ...cfg, ...classicParts };
  if (!isClassic(cfg)) return { ...cfg };
  const previous = cleanConfig(p.customLooks?.[model]);
  const custom = { ...cfg };
  for (const key of Object.keys(classicParts)) {
    const v = previous[key];
    custom[key] = stylePrice(p, key, v) === 0 ? v : DEFAULT_CONFIG[key];
  }
  return custom;
}
export function applyBuild(p, model, classic) {
  const cfg = p.garage[model];
  const look = displayBuild(p, model, classic);
  if (classic && !isClassic(cfg)) {
    p.customLooks ??= {};
    p.customLooks[model] = Object.fromEntries(Object.keys(classicParts).map((key) => [key, cfg[key]]));
  }
  Object.assign(cfg, look);
  p.model = model;
}
