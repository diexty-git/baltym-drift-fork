// Ten local pressings, three bits per pressing. One integer fits in a
// profile, a reliable change event and a replay without a new pose format.
// Left and right are seen from the driver's seat.
export const PANELS = [
  'Передний бампер',
  'Левое переднее крыло',
  'Правое переднее крыло',
  'Передняя левая дверь',
  'Передняя правая дверь',
  'Задняя левая дверь',
  'Задняя правая дверь',
  'Левое заднее крыло',
  'Правое заднее крыло',
  'Задний бампер',
];
export const MAX_DENTS = (1 << (PANELS.length * 3)) - 1;
export const validDents = (n) => Number.isInteger(n) && n >= 0 && n <= MAX_DENTS;
export const cleanDents = (n) => (validDents(n) ? n : 0);
export const dent = (bits, zone) => (bits >>> (zone * 3)) & 7;

export function zoneAt(across, forward) {
  const side = Number(across >= 0);
  if (forward > 1.02) return Math.abs(across) < 0.382 ? 0 : 1 + side;
  if (forward < -0.94) return Math.abs(across) < 0.382 ? 9 : 7 + side;
  return (forward >= -0.014 ? 3 : 5) + side;
}

// Only velocity INTO the obstacle counts. A long tandem rub, even at high
// road speed, should not turn into hundreds of damage events at 120 Hz.
export function strike(car, speed, across, forward, snow = false) {
  const threshold = snow ? 6.2 : 3.65;
  if (!(speed > threshold) || car.damageDelay > 0 || car.parked || car.noDamage) return;
  const zone = zoneAt(across, forward);
  const strength = Math.min(7, 1 + Math.floor((speed - threshold) / (snow ? 2.65 : 2.04)));
  const before = car.dents || 0;
  const level = Math.min(7, dent(before, zone) + strength);
  car.dents = (before & ~(7 << (3 * zone))) | (level << (3 * zone));
  car.damageDelay = snow ? 1.15 : 0.68;
}

export function repairBill(bits, zone = -1) {
  let cost = 0;
  for (let i = 0; i < PANELS.length; i++) {
    const k = dent(bits, i);
    if (k && (zone === -1 || zone === i)) cost += 50 + 70 * k;
  }
  return cost;
}
export function repair(p, zone = -1) {
  const bits = p.dents[p.model];
  const cost = repairBill(bits, zone);
  if (!cost || !Number.isSafeInteger(p.repairPoints) || p.repairPoints < cost) return false;
  p.repairPoints -= cost;
  p.dents[p.model] = zone === -1 ? 0 : bits & ~(7 << (3 * zone));
  return true;
}
// Only banked drift points can be spent. Gross race totals and the
// leaderboard never change on repair. The ledger also covers open sessions.
export function recordBody(p, run) {
  if (!run?.car || run.mode === 'practice' || run.practice66) return false;
  const model = run.model ?? p.model,
    bits = cleanDents(run.car.dents);
  const gain = Math.max(0, Math.floor(run.score || 0) - (run.paidPoints || 0));
  if (p.dents[model] === bits && !gain) return false;
  p.dents[model] = bits;
  if (gain) {
    run.paidPoints = (run.paidPoints || 0) + gain;
    p.repairPoints = Math.min(1e12, p.repairPoints + gain);
  }
  return true;
}
