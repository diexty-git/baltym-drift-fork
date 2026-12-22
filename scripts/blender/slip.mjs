// The animation and its wheel transforms follow a real solo lap. Physics
// integrates at 120 Hz, keys are sampled at 30 fps with two seconds of lead-in.
import { setup66 as cfg, route66 as track, trace66, duration66 } from '../../src/run66.js';
import { passPose } from '../../src/pass-camera.js';
import { AXLES, sprungPose } from '../../src/dimensions.js';
import { vehicleSpec } from '../../src/specs.js';
import { STEP } from '../../src/physics.js';
import { wrap } from '../../src/math.js';
import { Batch } from '../../src/geometry.js';
import { racer } from '../../src/racer.js';
import { mkdir, writeFile } from 'node:fs/promises';

const fps = 30,
  frames = duration66 * fps;
const offset = -AXLES[0] - (AXLES[1] - AXLES[0]) * (1 - vehicleSpec(cfg).front);
const records = [];
let yaw = 0,
  front = 0,
  rear = 0;
trace66(duration66 + 0.25, (s, tick) => {
  yaw += wrap(s.yaw - yaw);
  front += wrap(s.frontSpin - front);
  rear += wrap(s.rearSpin - rear);
  if (tick % 4 || tick < -2 / STEP) return;
  const { pitch, roll, y } = sprungPose(s, cfg.springs);
  records.push({
    frame: 1 + tick / 4,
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
    spin: s.spin,
    camera: passPose(tick * STEP),
  });
});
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
// In the service view the seats are empty. Attach the game's articulated
// pilot just for the run, including the steering wheel held in his hands.
const pilot = new Batch();
racer(pilot, false);
await writeFile(
  'qa/coachwork/pilot.json',
  JSON.stringify(pilot, (_, v) => (typeof v === 'number' ? +v.toFixed(7) : v))
);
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
