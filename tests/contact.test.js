import test from 'node:test';
import assert from 'node:assert/strict';
import { Car, STEP } from '../src/physics.js';
import { bodyGap, clearance, collide } from '../src/contact.js';
import { Run } from '../src/session.js';
import { RemoteDriver, packet, advancePose } from '../src/netcode.js';
import { TRACKS } from '../src/tracks.js';

function driver(x, z, vx, vz, model = 0) {
  const c = new Car({ model });
  Object.assign(c, { x, z, vx, vz, speed: Math.hypot(vx, vz) });
  return c;
}
const kinetic = (c) => 0.5 * (c.spec.mass * (c.vx ** 2 + c.vz ** 2) + c.spec.inertia * c.r * c.r);
test('Rubbing side by side preserves momentum and forward speed', () => {
  const a = driver(0, 0, 0.5, -14),
    b = driver(1.688, 0, -0.2, -14, 2);
  const energy = kinetic(a) + kinetic(b);
  const momentum = a.vx * a.spec.mass + b.vx * b.spec.mass;
  const touch = collide(a, b);
  assert.ok(touch.closing > 0.69 && touch.closing < 0.71);
  assert.ok(a.vx < b.vx);
  assert.ok(Math.abs(momentum - a.vx * a.spec.mass - b.vx * b.spec.mass) < 1e-6);
  assert.equal(a.vz, -14);
  assert.equal(b.vz, -14);
  assert.ok(kinetic(a) + kinetic(b) <= energy);
  assert.ok(clearance(a, b) > 0);
  assert.ok(a.nudge > 0 && b.nudge > 0);
  assert.equal(collide(a, b), null);
});
test('A glancing bumper turns both cars. Separating cars do not get a second kick', () => {
  const a = driver(0, 4.25, 0, -15),
    b = driver(0.87, 0, 0, -11);
  const before = kinetic(a) + kinetic(b);
  assert.equal(bodyGap(a, b), 0);
  assert.ok(collide(a, b));
  assert.ok(clearance(a, b) > 0 && a.vz > -15 && b.vz < -11);
  assert.ok(Math.abs(a.r) > 0.1 && Math.abs(b.r) > 0.1);
  assert.ok(kinetic(a) + kinetic(b) < before);
  const c = driver(0, 4.25, 0, -9),
    d = driver(0, 0, 0, -14);
  assert.equal(collide(c, d).closing, 0);
  assert.equal(c.vz, -9);
  assert.ok(clearance(c, d) > 0);
});
test('At a high closing speed the two cars cannot swap sides between physics ticks', () => {
  const a = driver(0, 5.5, 0, -27),
    b = driver(0, -5.5, 0, 22);
  b.yaw = Math.PI;
  for (let tick = 0; tick < 120; tick++) {
    a.z += a.vz * STEP;
    b.z += b.vz * STEP;
    collide(a, b);
    assert.ok(a.z > b.z && clearance(a, b) >= 0);
  }
});
test('Finished and disconnected peers do not block the course', () => {
  const a = driver(0, 0, 1, -11),
    b = driver(1.6, 0, 0, -11);
  b.stale = true;
  assert.equal(collide(a, b, true), null);
  b.stale = false;
  b.finished = true;
  assert.equal(collide(a, b, true), null);
  assert.equal(a.vx, 1);
});

// Two different frame rates and a delayed 20 Hz link. Each peer controls
// its own car and receives quantized packets for the other.
function pair(delay, sideways = false) {
  const track = TRACKS[0],
    o = track.at(26),
    s = Math.sin(o.yaw),
    c = Math.cos(o.yaw);
  const clients = [0, 1].map((i) => {
    const r = new Run(track, {}, i, 'online');
    const d = i * (sideways ? 0.25 : 7),
      side = i * (sideways ? 2.4 : 0);
    r.car.reset(
      { x: o.x + s * d + c * side, z: o.z - c * d + s * side, yaw: o.yaw - (sideways ? 0.13 * i : 0) },
      i && !sideways ? 10 : 14
    );
    r.near = track.nearest(r.car.x, r.car.z);
    r.distance = r.bestProgress = r.near.s;
    r.started = true;
    return { r, ghost: new RemoteDriver({ slot: 1 - i }), queue: [], rate: 2 + 2 * i, min: Infinity };
  });
  let closest = Infinity;
  for (let tick = 0; tick < 192; tick++) {
    const t = tick * 1000 * STEP;
    if (tick % 6 === 0)
      clients.forEach(({ r }, i) => clients[1 - i].queue.push({ state: packet(r, tick), t }));
    for (const cl of clients) {
      if (tick % cl.rate === 0) {
        while (cl.queue.length && cl.queue[0].t <= t - delay) {
          const a = cl.queue.shift();
          cl.ghost.push(a.state, a.t);
        }
        cl.remote = cl.ghost.sample(t, true);
      }
      if (cl.remote) advancePose(cl.remote, STEP);
      cl.r.step({}, 0, cl.remote ? [cl.remote] : []);
      if (cl.remote) cl.min = Math.min(cl.min, clearance(cl.r.car, cl.remote));
    }
    closest = Math.min(closest, clearance(clients[0].r.car, clients[1].r.car));
  }
  assert.ok(clients.every((m) => m.r.touches >= 1 && m.min >= -1e-6));
  return { closest, speeds: clients.map((m) => m.r.car.speed), hits: clients.map((m) => m.r.touches) };
}
test('Delayed packets do not replay a bumper impulse at 30 or 60 fps', () => {
  const baseline = pair(0);
  for (const delay of [40, 80, 150, 200]) {
    const { closest, speeds, hits } = pair(delay);
    assert.ok(closest > -0.05);
    assert.deepEqual(hits, [1, 1]);
    speeds.forEach((v, i) => assert.ok(Math.abs(v - baseline.speeds[i]) < 0.12));
  }
});
test('Sustained door contact remains in sync across two independent simulations', () => {
  for (const delay of [0, 40, 80, 125, 180, 200]) {
    const { closest, speeds } = pair(delay, true);
    assert.ok(closest > -0.11, 'overlap ' + closest);
    assert.ok(speeds.every((v) => v > 11 && v < 14));
  }
});

test('Online recovery chooses an empty lane outside the path of a fast follower', () => {
  const t = TRACKS[3];
  const run = new Run(t, {}, 0, 'online');
  const group = [0, 3, -3].map((side, i) => {
    const car = new Car();
    car.reset(t.at(i === 0 ? 91 : 97, side), i === 0 ? 19 : 3);
    return car;
  });
  run.started = true;
  run.bestProgress = 100;
  run.recover(group);
  assert.ok(run.distance <= 97);
  assert.equal(run.bestProgress, 100);
  assert.equal(run.time, 2);
  for (const peer of group) for (const dt of [0, 0.25, 0.5]) assert.ok(clearance(run.car, peer, dt) > 1);
});
test('Simultaneous side contacts settle before the next frame', () => {
  const t = TRACKS[0],
    r = new Run(t, {}, 0, 'online');
  r.car.reset(t.at(25), 12);
  r.near = t.nearest(r.car.x, r.car.z);
  r.started = true;
  const peers = [-1.58, 1.58].map((x) => {
    const c = new Car();
    c.reset(t.at(25, x), 12);
    return c;
  });
  r.step({ gas: 1 }, 2, peers);
  for (const peer of peers) assert.ok(clearance(r.car, peer) > -0.003);
});
