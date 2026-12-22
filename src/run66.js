// A single deterministic input stream for the 3D preview, its drivable
// starting pose and the Blender export. No video download or profile writes.
import { Run, Coach } from './session.js';
import { TRACKS } from './tracks.js';
import { cleanConfig } from './specs.js';
import { STEP } from './physics.js';
import { TWILIGHT } from './rules.js';
import { Tape, WAKE_FRAMES, WAKE_RATE } from './motion.js';
import { clamp } from './math.js';

export const setup66 = Object.freeze(
  cleanConfig({ model: 0, tires: 1, rack: 1, engine: 1, springs: 1, number: 66 })
);
export const route66 = TRACKS[1];
export const theme66 = TWILIGHT;
export const duration66 = 5;
const startTick = Math.round(10.5 / STEP);

export function trace66(until = duration66, sample) {
  const run = new Run(route66, setup66, 0, 'solo', false, 0);
  const driver = new Coach(route66, 0);
  driver.car = run.car;
  const last = startTick + Math.round(until / STEP);
  for (let i = 0; i <= last; i++) {
    if (i % 6 === 0) {
      driver.near = run.near;
      driver.plan(1.03);
    }
    run.step(driver, 2, []);
    sample?.(run.car, i - startTick);
  }
  return run;
}

export function demo66() {
  const t = new Tape(route66.id, theme66, 'solo', setup66);
  // The lead-in restores airborne snow in the opening frame without
  // changing the five-second timeline or the replay storage format.
  const interval = Math.round(1 / (STEP * WAKE_RATE));
  t.leadIn = [];
  trace66(duration66, (car, tick) => {
    if (tick >= 0) t.capture(car, []);
    else if (tick >= -WAKE_FRAMES * interval && tick % interval === 0) t.leadIn.push({ ...car });
  });
  return t;
}

// A repeatable, unranked free drive. Transfer the whole simulated chassis
// (including tyre forces and inertia), but no points from the computer.
export function takeWheel66(time) {
  const at = Number.isFinite(time) ? clamp(time, 0, duration66) : 0;
  const pose = trace66(at);
  const ride = new Run(route66, setup66, 0, 'solo', false, 0);
  ride.practice66 = true;
  ride.startFrameTime = at;
  for (const field of ['car', 'near', 'distance', 'bestProgress', 'check', 'angle', 'bendLimit', 'bendTick'])
    ride[field] = pose[field];
  return ride;
}
