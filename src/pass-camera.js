import { smooth, clamp } from './math.js';

// Distances in metres, positive longitudinal offsets toward the nose. The
// offline Blender shot and the replay camera use this same tracking path.
export const PASS_VIEW = 8; // 7 is the overhead parking view
export function passPose(seconds, result = {}) {
  const u = seconds / 5;
  const swing = smooth(0.025, 1.03, u);
  result.arc = 0.879 + 0.29 * u + 1.66 * swing;
  result.distance = 7.69 + 0.77 * swing + 3.67 * smooth(0.71, 1.09, u);
  result.height = 1.076 - 0.32 * smooth(0.05, 0.39, u) + 1.37 * smooth(0.56, 1, u);
  result.aim = -0.165 - 0.325 * swing;
  result.level = 0.771 + 0.07 * swing;
  return result;
}

export function trackPass(camera, car, clock, aspect, offset, buffer) {
  // Follow a five second sweep, returning gently on longer replays.
  const phase = 5 - Math.abs(5 - (clock % 10));
  const pose = passPose(phase, buffer);
  const angle = car.yaw - pose.arc;
  const span = Math.hypot(offset.x, offset.z);
  const r = pose.distance + 0.53 * span;
  const x = car.x + offset.x,
    z = car.z + offset.z;
  camera.position.set(x + r * Math.sin(angle), pose.height + span * 0.149, z - r * Math.cos(angle));
  const xAim = x - 0.046 * Math.cos(car.yaw) + pose.aim * Math.sin(car.yaw);
  const zAim = z - 0.046 * Math.sin(car.yaw) - pose.aim * Math.cos(car.yaw);
  camera.lookAt(xAim, pose.level, zAim);
  camera.fov = (360 / Math.PI) * Math.atan(18 / (46 * clamp(aspect, 0.4, 2.06)));
}
