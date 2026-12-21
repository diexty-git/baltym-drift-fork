import { clamp } from './math.js';

export const padButtons = {
  steer: 'Левый стик',
  gas: 'RT / R2',
  brake: 'LT / L2',
  hand: 'A / ×',
  camera: 'Y / △',
  wiper: 'RB / R1',
  recover: 'X / □',
  pause: 'Start',
};
const defaults = {
  steer: { type: 'axis', i: 0, sign: 1, base: 0 },
  ...Object.fromEntries(
    Object.entries({ gas: 7, brake: 6, hand: 0, camera: 3, recover: 2, pause: 9, wiper: 5 }).map(
      ([key, i]) => [key, { type: 'button', i }]
    )
  ),
};
function conflicts(key, binding, other, existing) {
  return (
    binding.type === existing.type &&
    binding.i === existing.i &&
    (binding.type === 'button' || binding.sign === existing.sign || key === 'steer' || other === 'steer')
  );
}
// Swap a previous button assignment instead of firing both actions. Opposite
// halves of a shared throttle/brake axis can still be mapped independently.
export function assignBinding(settings, key, binding) {
  const map = settings.map;
  const matches = Object.keys(defaults).filter(
    (id) => id !== key && conflicts(key, binding, id, map[id] || defaults[id])
  );
  const old = map[key] || defaults[key];
  if (matches.length > 1 || (matches[0] === 'steer' && old.type !== 'axis')) return false;
  const other = matches[0];
  if (other) {
    if (
      Object.keys(defaults).some(
        (id) => id !== key && id !== other && conflicts(other, old, id, map[id] || defaults[id])
      )
    )
      return false;
    map[other] = old;
  }
  map[key] = binding;
  return true;
}
export function padConfig(raw) {
  const map = {};
  for (const k of Object.keys(padButtons)) {
    const b = raw?.map?.[k];
    if (!b || !Number.isInteger(b.i) || b.i < 0 || b.i > 63) continue;
    if (b.type === 'button' && k !== 'steer') map[k] = { type: b.type, i: b.i };
    if (b.type === 'axis' && [1, -1].includes(b.sign) && Number.isFinite(b.base))
      map[k] = { type: b.type, i: b.i, sign: b.sign, base: clamp(b.base, -1, 1) };
  }
  // Existing pilots may already use RB for a pedal or the handbrake.
  if (!map.wiper) {
    for (const key in map)
      if (map[key].type === 'button' && map[key].i === 5) {
        const free = [defaults[key].i, 4, 8, 10, 11, 1].find(
          (i) =>
            !Object.keys(defaults).some((k) => {
              const other = map[k] || defaults[k];
              return other.type === 'button' && other.i === i;
            })
        );
        if (free != null) map.wiper = { type: 'button', i: free };
        break;
      }
  }
  const percent = (v, f, max) => (Number.isInteger(v) ? clamp(v, 0, max) : f);
  return { on: raw?.on !== false, dead: percent(raw?.dead, 11, 35), curve: percent(raw?.curve, 32, 85), map };
}
export function buttonValue(pad, i) {
  const v = pad?.buttons?.[i];
  if (typeof v === 'number') return clamp(v);
  if (typeof v?.value === 'number' && Number.isFinite(v.value)) return clamp(v.value);
  return v?.pressed ? 1 : 0;
}
function axis(pad, i) {
  const x = pad?.axes?.[i];
  return Number.isFinite(x) ? clamp(x, -1, 1) : 0;
}
export function bindingValue(pad, b) {
  if (b.type === 'button') return buttonValue(pad, b.i);
  const diff = (axis(pad, b.i) - b.base) * b.sign;
  return diff / Math.max(0.08, 1 - b.base * b.sign * (diff >= 0 ? 1 : -1));
}
export function readGamepad(pad, settings, out = {}) {
  const cfg = settings.map;
  const b = (k) => buttonValue(pad, k);
  const choose = (key, def) => (cfg[key] ? clamp(bindingValue(pad, cfg[key])) : def);
  const extra = (i) => {
    for (const key in cfg) if (cfg[key].type === 'button' && cfg[key].i === i) return 0;
    return b(i);
  };
  const digital = extra(15) - extra(14);
  const stick = cfg.steer ? bindingValue(pad, cfg.steer) : axis(pad, 0);
  const dead = settings.dead / 100;
  const x = clamp((Math.abs(stick) - dead) / (1 - dead));
  out.steer =
    Math.abs(digital) > 0.5
      ? Math.sign(digital)
      : x
        ? Math.sign(stick) * x * (1 - (settings.curve / 100) * (1 - x * x))
        : 0;
  const pedal = (v) => (v < 0.025 ? 0 : clamp(v));
  out.gas = pedal(choose('gas', Math.max(b(7), extra(12))));
  out.brake = pedal(choose('brake', Math.max(b(6), extra(13))));
  out.hand = pedal(choose('hand', b(0)));
  out.camera = choose('camera', b(3)) > 0.55;
  out.recover = choose('recover', b(2)) > 0.55;
  out.pause = choose('pause', b(9)) > 0.55;
  out.wiper = choose('wiper', extra(5)) > 0.55;
  return out;
}
export function detectBinding(pad, base, key) {
  if (!base) return null;
  if (key !== 'steer') {
    for (let i = 0; i < Math.min(64, pad.buttons.length); i++)
      if (buttonValue(pad, i) > 0.57 && (base.buttons[i] || 0) < 0.2) return { type: 'button', i };
  }
  let best = 0.56,
    result = null;
  for (let i = 0; i < Math.min(pad.axes.length, 64); i++) {
    const x = base.axes[i] || 0,
      delta = axis(pad, i) - x;
    if (Math.abs(delta) <= best || (key === 'steer' && Math.abs(x) > 0.3)) continue;
    best = Math.abs(delta);
    result = { type: 'axis', i, base: Math.abs(x) < 0.06 ? 0 : x, sign: Math.sign(delta) };
  }
  return result;
}
