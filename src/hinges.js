// Joint coordinates belong to the unsprung drawing, in game metres.
// The same pivots go into the .blend files through scripts/blender/chassis.mjs.
import { Group } from 'three';
import { Batch } from './geometry.js';
import { cutRear, stays } from './luggage.js';
import { smooth } from './math.js';

export function hinges(size) {
  return [
    null,
    {
      name: 'Bonnet',
      at: [0, size.lamp[1] + 0.122, size.front - 0.004],
      axis: 'x',
      angle: -1.215,
      travel: [0, 1.025, -0.566, 0.04],
    },
    ...[false, true].flatMap((rear) =>
      [-1, 1].map((s) => ({
        name: (rear ? 'Rear' : 'Front') + ' door · ' + (s < 0 ? 'L' : 'R'),
        at: [s * 0.793, 0.676, rear ? 0.284 : -0.646],
        axis: 'y',
        angle: s * (rear ? 1.026 : 1.145),
        travel: [s * 1.027, 0.442, rear ? 0.108 : -0.058, 0.07],
      }))
    ),
    {
      name: size.estate ? 'Tailgate' : 'Boot lid',
      at: size.estate ? [0, 1.33, size.roof + 0.012] : [0, 0.882, size.rearFoot + 0.038],
      axis: 'x',
      angle: size.estate ? -1.445 : -1.269,
      travel: size.estate ? [0, 0.366, 0.762, 0.085] : [0, 0.611, 0.316, 0.05],
    },
  ];
}

// The fourth coordinate is the release phase. The same drawing drives
// Three.js and Blender. Numeric sections are stamped by the Blender press.
export const axleTravel = [
  [1.113, 0, -0.073, 0],
  [1.113, 0, 0.227, 0],
];
export function travel(name) {
  if (typeof name === 'number') {
    if (name === 1) return [0, 0.312, -0.128, 0.17];
    if (name === 2) return null; // Fixed deck surround. Lid uses pivot 6.
    if (name === 3) return [0, 0.402, -0.148, 0.17];
    if (name === 10 || name === 11 || name === 14) return [0, 0.294, -0.678, 0.07];
    if (name === 12 || name === 13) return [0, 0.291, -0.783, 0.05];
    if (name >= 20 && name <= 23) return [0, 0.29, 0.536, 0.11];
    if (name === 30) return [0, 0.036, -1.05, 0];
    if (name === 31 || name === 33) return [0, 0.043, 0.817, 0];
    if (name === 32) return [0, 0.043, -0.27, 0.17];
    if (name === 50 || name === 51) return [0, 0.523, 0.086, 0.24];
    if ((name >= 44 && name <= 49) || name === 54) return [0, 0.327, -0.081, 0.3];
    if (name >= 52 && name <= 61) return [0, 0.161, -0.042, 0.27];
    return null;
  }
  const side = name.endsWith(' · R') ? 1 : -1;
  if (name === 'Roof' || name.startsWith('Rain channel')) return [0, 0.902, 0.013, 0.02];
  if (name === 'Windscreen' || name === 'Wipers') return travel(3);
  if (name === 'Rear screen') return [0, 0.404, 0.164, 0.17];
  if (name.startsWith('Front wing') || name.startsWith('Front arch'))
    return [side * 0.527, 0.332, -0.164, 0.16];
  if (name.startsWith('Rear quarter') || name.startsWith('Rear arch') || name.startsWith('Fuel filler'))
    return [side * 0.528, 0.329, 0.156, 0.16];
  if (name === 'Grille crest') return travel(11);
  if (name === 'Front plate' || name === 'Rally lights') return travel(30);
  if (name === 'Rear plate') return travel(20);
  if (name === 'Spare wheel') return [-0.084, 0.291, 0.073, 0.21];
  if (name === 'Tool case') return [0.094, 0.201, 0.108, 0.22];
  if (name === 'Wheel brace' || name === 'Recovery strap') return [0.065, 0.14, 0.035, 0.28];
  if (name === 'Front apron') return travel(32);
  if (name === 'Rear apron') return [0, 0.036, 0.27, 0.17];
  if (['Driver seat', 'Passenger seat', 'Rear cabin', 'Steering wheel', 'Fascia and gauges'].includes(name))
    return [0, 0.157, 0, 0.29];
  return null;
}

// The two barrels rotate around the fixed lower balls. The two rods
// follow the upper sockets. The rod slides inside the barrel, never scales.
// Once shut, both stays unclip from the lid for the exploded view.
export function poseStays(lower, upper, hinge, opening) {
  const [, y, z] = stays.lower;
  const [, a, b] = stays.upper;
  const [, hy, hz] = hinge.at;
  if (!opening) {
    lower.rotation.x = upper.rotation.x = 0;
    upper.position.fromArray(stays.upper);
    return;
  }
  const angle = opening * hinge.angle,
    c = Math.cos(angle),
    s = Math.sin(angle);
  const endY = hy + c * (a - hy) - s * (b - hz);
  const endZ = hz + s * (a - hy) + c * (b - hz);
  const tilt = Math.atan2(endZ - z, endY - y) - Math.atan2(b - z, a - y);
  lower.rotation.x = upper.rotation.x = tilt;
  upper.position.set(0, endY, endZ);
}

const phase = (time, delta) => smooth(delta[3], delta[3] + 0.7, time);

// The same classification is used for isolating the rolling chassis in
// Blender. Don't keep the battery, reservoirs or body-mounted inner wings.
export function powertrain(name) {
  if (typeof name === 'number')
    return (name >= 44 && name <= 51) || name === 54 || name === 56 || name === 57;
  return /^(?:Front suspension|Rear suspension|Transmission|Front disc|Rear drum|Exhaust|Silencer|Propeller shaft|Steering linkage|Rear axle|Gearbox|Engine cradle|Brake lines)\b/.test(
    name
  );
}

// One geometry per finish and joint. Sections that only translate share
// the fixed draw calls. Keep just the moving ranges in rest coordinates.
// This never runs in races or on the compact distant car.
export function movingPanels(b) {
  const joints = hinges(b.size);
  b.cutRear = cutRear;
  const groups = new Map(),
    islands = new Map();
  const batches = Object.entries(b).filter(([, v]) => v instanceof Batch);
  function kit() {
    const set = Object.create(b);
    for (const [key, batch] of batches) set[key] = new Batch(batch.mat);
    return set;
  }
  const struts = new Map();
  b.piece = (id, name) => {
    if (name === stays.barrels || name === stays.rods) {
      if (!struts.has(name)) struts.set(name, kit());
      return struts.get(name);
    }
    if (id) {
      if (!groups.has(id)) groups.set(id, kit());
      return groups.get(id);
    }
    const delta = travel(name);
    const running = powertrain(name);
    if (!delta && !running) return b;
    const key = (running ? '+' : '-') + (delta?.join() || 'fixed');
    if (!islands.has(key)) islands.set(key, { delta, running, set: kit() });
    return islands.get(key).set;
  };
  return (parent, linkage) => {
    // The live wiper motor is a separate scene node. Keep both pivots
    // on the moving windscreen, without altering the motor's sweep.
    const wiperHome = linkage?.position.clone();
    const wiperTravel = travel('Wipers');
    const pivots = [],
      motion = [];
    for (const [id, set] of groups) {
      const { name, at } = joints[id];
      const pivot = new Group(),
        offset = new Group();
      pivot.name = name;
      pivot.position.fromArray(at);
      offset.position.copy(pivot.position).negate();
      pivot.add(offset);
      parent.add(pivot);
      for (const [key] of batches) set[key].finish(offset);
      pivots[id] = pivot;
    }
    const sockets = [];
    for (const [name, set] of struts) {
      const node = new Group(),
        offset = new Group();
      node.name = name;
      const lower = name === stays.barrels;
      node.position.fromArray(lower ? stays.lower : stays.upper);
      offset.position.copy(node.position).negate();
      node.add(offset);
      parent.add(node);
      for (const [key] of batches) set[key].finish(offset);
      sockets[lower ? 0 : 1] = node;
    }
    struts.clear();
    // Put the fixed drivetrain first, then the moving engine, then body
    // panels. Switching to the chassis is an index window on the very same
    // buffers. No duplicate geometry, draw calls or material variants.
    const windows = [];
    const order = (island) => (island.running ? +!!island.delta : 2);
    const sections = [...islands.values()].sort((a, b) => order(a) - order(b));
    for (const [key, batch] of batches) {
      const ranges = [];
      const from = batch.idx.length;
      let count = 0;
      for (const { delta, running, set } of sections) {
        const src = set[key];
        if (!src.p.length) continue;
        const start = batch.p.length;
        for (const k of ['p', 'n', 'col', 'uv']) for (const value of src[k]) batch[k].push(value);
        for (const i of src.idx) batch.idx.push(i + start / 3);
        if (running) count += src.idx.length;
        if (delta) ranges.push({ delta, start, stop: batch.p.length });
      }
      const mesh = batch.finish(parent);
      if (mesh) windows.push({ mesh, from, count });
      if (!ranges.length) continue;
      const geometry = mesh.geometry,
        position = geometry.attributes.position;
      const start = ranges[0].start;
      geometry.boundingSphere.radius += 1.2;
      motion.push({ ranges, position, base: position.array.slice(start), start });
    }
    groups.clear();
    islands.clear();
    delete b.piece;
    delete b.cutRear;
    let previous = 0,
      lastBonnet = 0,
      lastDoors = 0,
      lastBoot = 0;
    const shell = [...pivots, ...sockets, linkage].filter(Boolean);
    const swing = (bonnet, doors, spread = 0, boot = 0, stripped = false) => {
      if (
        bonnet === lastBonnet &&
        doors === lastDoors &&
        boot === lastBoot &&
        spread === previous &&
        stripped === swing.stripped
      )
        return;
      lastBonnet = bonnet;
      lastDoors = doors;
      lastBoot = boot;
      swing.revision++;
      if (stripped !== swing.stripped) {
        swing.stripped = stripped;
        for (const part of shell) part.visible = !stripped;
        for (const { mesh, from, count } of windows) {
          mesh.visible = !stripped || !!count;
          mesh.geometry.setDrawRange(stripped ? from : 0, stripped ? count : Infinity);
        }
      }
      pivots.forEach((pivot, id) => {
        const { axis, angle, at, travel: d } = joints[id];
        pivot.rotation[axis] = angle * (id === 1 ? bonnet : id === 6 ? boot : doors);
        const t = phase(spread, d);
        pivot.position.set(at[0] + t * d[0], at[1] + t * d[1], at[2] + t * d[2]);
      });
      if (sockets.length) poseStays(sockets[0], sockets[1], joints[6], boot);
      if (spread === previous) return;
      previous = spread;
      swing.separation = spread;
      if (wiperHome) {
        const t = phase(spread, wiperTravel);
        linkage.position.set(
          wiperHome.x + t * wiperTravel[0],
          wiperHome.y + t * wiperTravel[1],
          wiperHome.z + t * wiperTravel[2]
        );
      }
      const amount = phase(spread, axleTravel[0]);
      swing.axles[0] = amount * axleTravel[0][0];
      swing.axles[1] = amount * axleTravel[0][2];
      swing.axles[2] = amount * axleTravel[1][2];
      for (const { position, ranges, base, start } of motion) {
        const out = position.array;
        for (const { delta: d, start: first, stop } of ranges) {
          const t = phase(spread, d),
            x = t * d[0],
            y = t * d[1],
            z = t * d[2];
          for (let i = first; i < stop; i += 3) {
            out[i] = base[i - start] + x;
            out[i + 1] = base[i + 1 - start] + y;
            out[i + 2] = base[i + 2 - start] + z;
          }
        }
        position.clearUpdateRanges();
        position.addUpdateRange(start, base.length);
        position.needsUpdate = true;
      }
    };
    swing.revision = 0;
    swing.stripped = false;
    swing.separation = 0;
    swing.axles = [0, 0, 0];
    return swing;
  };
}
