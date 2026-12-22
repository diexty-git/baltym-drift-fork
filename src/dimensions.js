// Local metres. Z increases towards the boot. Overhangs are measured
// from the axle centres, independent of spring travel and weight bias.
export const AXLES = [-1.128, 1.296];
export const BASE = AXLES[1] - AXLES[0];
export const TRACK = [0.711, 0.699]; // outward offset of the drift wheels, per side
export const SCREEN = { y: 0.891, z: -0.718, rise: 0.414, run: 0.414, half: 0.72, upper: 0.619 };
export const SIDE_GLASS = [
  [0.899, -0.543],
  [0.899, 0.292],
  [1.283, 0.293],
  [1.275, -0.219],
];

function measure(model) {
  const six = model === 1,
    estate = model === 2;
  const nose = AXLES[0] - (six ? 0.65 : 0.651);
  const tail = AXLES[1] + (six ? 1.092 : estate ? 1.04 : 1.055);
  return {
    nose,
    tail,
    estate,
    center: (nose + tail) / 2,
    length: tail - nose,
    // Ends of the steel skins. The bumpers and their guards project further.
    front: six ? -1.687 : -1.704,
    rear: six ? 2.262 : estate ? 2.241 : 2.279,
    half: six ? 0.8055 : 0.81,
    roof: estate ? 1.784 : 1.23,
    rearFoot: estate ? 2.077 : 1.636,
    lamp: six ? [0.633, 0.634, -1.708] : [0.511, 0.625, -1.721],
    tailLamp: estate ? [0.657, 0.653, 2.217] : six ? [0.455, 0.61, 2.296] : [0.459, 0.645, 2.309],
    pipe: estate ? 0.491 : six ? 0.336 : 0.343,
  };
}
const measurements = [0, 1, 2, 2, 1].map(measure); // E36 prototype uses 2106 sedan proportions.
export const dimensions = (model) => measurements[model] || measurements[0];

export function mirrorMount(six, side) {
  return { x: side * (six ? 0.854 : 0.842), y: 0.969, z: six ? -0.416 : -0.504, angle: -side * 0.243 };
}

// Progressive bump stops. Use the most compressed corner of the body to
// limit heave, roll and pitch together. Tyres keep their contact patch and
// steering angle. The driver's eyes and the outer skin use this same pose.
export function sprungPose(s, level = 0) {
  // Shallow ridges in the ice are fixed in world space. The front and rear
  // axle meet the same ridge at different times, even when moving backwards.
  // This is body travel only. The tyre contact patches stay on the surface.
  let heave = 0,
    pitch = s.pitch,
    roll = s.roll;
  if (s.speed > 1 && Number.isFinite(s.x + s.z + s.yaw)) {
    const x = Math.sin(s.yaw),
      z = -Math.cos(s.yaw);
    const wave = s.x * 0.91 - s.z * 0.67;
    const heading = x * 0.91 - z * 0.67;
    const rough =
      (Math.min(1, (s.speed - 1) / 9) * (0.0029 + Math.min(1, s.off || 0) * 0.009)) / (1 + level * 0.13);
    const front = Math.sin(wave - AXLES[0] * heading);
    const rear = Math.sin(wave - AXLES[1] * heading);
    heave = rough * ((front + rear) * 0.5 + 0.48 * Math.sin(s.x * 0.26 + s.z * 0.72));
    pitch += (rough * (front - rear)) / BASE;
    roll += rough * Math.sin(s.x * 0.45 + s.z * 0.62) * 0.34;
  }
  const sag = 0.009 * level - heave;
  const compression = 0.831 * Math.abs(roll) + Math.max(AXLES[0] * pitch, AXLES[1] * pitch);
  const room = 0.05 - sag,
    start = 0.7 * room;
  if (compression <= start) return { roll, pitch, y: -sag };
  const excess = compression - start;
  const travel = start + excess / (1 + excess / (room - start));
  const lift = Math.min(0.021, (compression - travel) * 0.28);
  const scale = (travel + lift) / compression;
  return { roll: roll * scale, pitch: pitch * scale, y: lift - sag };
}
