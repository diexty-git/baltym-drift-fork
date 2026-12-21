export const TAU = Math.PI * 2,
  DEG = Math.PI / 180;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, rate, dt) => mix(a, b, 1 - Math.exp(-rate * dt));
export const move = (a, b, d) => a + clamp(b - a, -d, d);
export const mod = (a, b) => ((a % b) + b) % b;
export const wrap = (a) => mod(a + Math.PI, TAU) - Math.PI;
export function smooth(a, b, x) {
  let t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
export function random(seed = 66) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '—:——.——';
  const ms = Math.floor(sec * 100);
  return (
    Math.floor(ms / 6000) +
    ':' +
    String(Math.floor(ms / 100) % 60).padStart(2, '0') +
    '.' +
    String(ms % 100).padStart(2, '0')
  );
}
export const number = (n) => Math.round(n).toLocaleString('ru-RU');
