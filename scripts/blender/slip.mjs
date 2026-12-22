// The animation and its wheel transforms follow a real solo lap. Physics
// integrates at 120 Hz, keys are sampled at 30 fps with two seconds of lead-in.
import { Run, Coach } from '../../src/session.js';
import { TRACKS } from '../../src/tracks.js';
import { AXLES, sprungPose } from '../../src/dimensions.js';
import { cleanConfig, vehicleSpec } from '../../src/specs.js';
import { wrap } from '../../src/math.js';
import { mkdir, writeFile } from 'node:fs/promises';

const cfg = cleanConfig({ model: 0, tires: 1, rack: 1, engine: 1, springs: 1, number: 66 });
const track = TRACKS[1];
const run = new Run(track, cfg, 0, 'solo', false, 0);
const driver = new Coach(track, 0);
driver.car = run.car;
const fps = 30,
  start = 10.5,
  frames = 5 * fps;
const offset = -AXLES[0] - (AXLES[1] - AXLES[0]) * (1 - vehicleSpec(cfg).front);
const records = [];
let yaw = 0,
  front = 0,
  rear = 0;
for (let i = 0; i <= (start + 5.25) * 120; i++) {
  if (i % 6 === 0) {
    driver.near = run.near;
    driver.plan(1.03);
  }
  run.step(driver, 2, []);
  const s = run.car;
  yaw += wrap(s.yaw - yaw);
  front += wrap(s.frontSpin - front);
  rear += wrap(s.rearSpin - rear);
  if (i % 4 || i < 120 * (start - 2)) continue;
  const { pitch, roll, y } = sprungPose(s, cfg.springs);
  records.push({
    frame: 1 + (i - start * 120) / 4,
    x: s.x,
    z: s.z,
    yaw,
    roll,
    pitch,
    y,
    front,
    rear,
    left: s.steerL,
    right: s.steerR,
    speed: s.speed,
    slip: s.beta,
    rpm: s.rpm,
    gear: s.gear,
    throttle: s.throttle,
    brake: s.brake,
  });
}
const origin = records.find((s) => s.frame === 1);
const snap = { ...origin };
for (const s of records) {
  const dx = s.x - snap.x,
    dz = s.z - snap.z;
  s.x = dx * Math.cos(snap.yaw) + dz * Math.sin(snap.yaw);
  s.z = dz * Math.cos(snap.yaw) - dx * Math.sin(snap.yaw);
  s.yaw -= snap.yaw;
  s.front -= snap.front;
  s.rear -= snap.rear;
}
await mkdir('qa/coachwork', { recursive: true });
await writeFile(
  'qa/coachwork/slide.json',
  JSON.stringify({ fps, frames, offset, records }, (_, v) => (typeof v === 'number' ? +v.toFixed(7) : v))
);
console.log(
  track.name,
  frames,
  'frames',
  Math.round(snap.speed * 3.6),
  'km/h at',
  Math.round((snap.slip * 180) / Math.PI),
  'degrees'
);
