import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { SCREEN } from '../src/dimensions.js';
import { WiperMotor, PANE, BLADES, PIVOT_Y, PARK, SWEEP, STROKE } from '../src/wiper.js';
import { readGamepad, padConfig, assignBinding } from '../src/pad-input.js';
import { newProfile, readProfile, saveProfile } from '../src/profile.js';
import { DriverView } from '../src/eyes.js';
import { World } from '../src/world.js';

test('A stroke accelerates, reverses and parks without double-triggering', () => {
  const w = new WiperMotor();
  assert.equal(w.start(), true);
  assert.equal(w.start(), false);
  w.step(STROKE * 0.25, false);
  assert.ok(Math.abs(w.angle - PARK - SWEEP * 0.5) < 1e-6 && w.velocity > 0);
  w.step(STROKE * 0.25, false);
  assert.ok(Math.abs(w.angle - PARK - SWEEP) < 1e-6 && Math.abs(w.velocity) < 1e-6);
  w.step(STROKE * 0.25, false);
  assert.ok(w.velocity < 0);
  w.step(STROKE * 0.25, false);
  assert.equal(w.angle, PARK);
  assert.equal(w.velocity, 0);
  assert.equal(w.passes, 1);
  assert.equal(w.phase, -1);
  assert.equal(w.age, 0);
});

test('Swept sectors cover the driver sightline, leave a snow bank and fit the sloped glass', () => {
  const hits = (x, y) =>
    BLADES.some(([pivot, start, end]) => {
      const a = Math.atan2(y - PIVOT_Y, x - pivot),
        r = Math.hypot(x - pivot, y - PIVOT_Y);
      return a >= PARK && a <= PARK + SWEEP && r >= start && r <= end;
    });
  assert.ok(hits(-0.314, 0.394) && hits(-0.267, 0.334) && hits(0.24, 0.409));
  assert.ok(!hits(-0.381, PANE - 0.004) && !hits(0.638, 0.56) && !hits(0, 0.015));
  for (const [x, start, end] of BLADES) {
    for (let i = 0; i <= 128; i++)
      for (const r of [start, end]) {
        const t = PARK + (SWEEP * i) / 128,
          y = PIVOT_Y + r * Math.sin(t);
        assert.ok(y >= 0 && y < PANE);
        assert.ok(Math.abs(x + Math.cos(t) * r) < SCREEN.half - ((SCREEN.half - SCREEN.upper) * y) / PANE);
      }
  }
});
test('Automatic wipe delay responds to snow and manual mode stays parked', () => {
  const cycles = (hz, auto, snow) => {
    const w = new WiperMotor();
    for (let j = 0; j < 60 * hz; j++) w.step(1 / hz, auto, snow);
    return w.passes;
  };
  assert.equal(cycles(60, false, 1), 0);
  assert.ok(cycles(60, true, 0.9) > cycles(60, true, 0.2));
  assert.equal(cycles(30, true, 0.55), cycles(144, true, 0.55));
});
test('Settings preserve the garage, accept old profiles and clamp seat and colour', () => {
  let db = JSON.stringify({ settings: { camera: 2 }, credits: 5432 });
  const store = {
    getItem: () => db,
    setItem: (k, s) => {
      db = s;
    },
  };
  const a = readProfile(store);
  assert.equal(a.credits, 5432);
  assert.deepEqual(a.settings, { ...newProfile().settings, camera: 2 });
  Object.assign(a.settings, { seat: 3, tint: -1, motion: false, hands: false, wipers: false, camera: 3 });
  assert.ok(saveProfile(a, store));
  const s = readProfile(store).settings;
  assert.deepEqual([s.seat, s.tint, s.motion, s.hands, s.wipers, s.camera], [2, 0, false, false, false, 3]);
});
test('RB wipes once without stealing a handbrake already assigned by an earlier player', () => {
  const p = { buttons: Array(16).fill(0), axes: [0] },
    defaultPad = padConfig();
  p.buttons[5] = 1;
  assert.equal(readGamepad(p, defaultPad).wiper, true);
  const legacy = padConfig({ map: { hand: { i: 5, type: 'button' } } });
  assert.equal(readGamepad(p, legacy).hand, 1);
  assert.equal(readGamepad(p, legacy).wiper, false);
  p.buttons[5] = 0;
  p.buttons[legacy.map.wiper.i] = 1;
  assert.equal(readGamepad(p, legacy).wiper, true);
  assert.equal(readGamepad(p, legacy).hand, 0);
  assert.ok(assignBinding(defaultPad, 'wiper', { i: 3, type: 'button' }));
  p.buttons[3] = 1;
  assert.equal(readGamepad(p, defaultPad).camera, false);
});

function look(hz, seat = 1, aspect = 2, motion = true) {
  const v = Object.assign(Object.create(DriverView.prototype), {
    lookX: 0,
    lookY: 0,
    left: false,
    right: false,
  });
  const world = {
    cam: new PerspectiveCamera(65, aspect, 0.085, 1100),
    opts: { seat, motion },
    driver: { cfg: { springs: 2 }, center: -0.1 },
    age: 1,
  };
  const c = {
    x: 1,
    z: 2,
    yaw: 0,
    r: 0,
    roll: 0,
    pitch: 0,
    beta: 0,
    u: 15,
    speed: 15,
    off: 0,
    nudge: 0,
    impact: 0,
  };
  v.update(world, c, 0, true);
  Object.assign(c, { roll: 0.068, pitch: 0.034, beta: 0.66 });
  for (let i = 0; i < hz / 2; i++) v.update(world, c, 1 / hz, false);
  return { v, cam: world.cam };
}
test('Head lag, counter-look and FOV converge consistently across display refresh rates', () => {
  const ref = look(60);
  assert.ok(ref.v.lean > 0 && ref.v.lean < 0.068 && ref.v.gaze > 0.28 && ref.v.gaze < 0.36);
  for (const hz of [30, 90, 120, 144]) {
    const { cam } = look(hz);
    assert.ok(cam.position.distanceTo(ref.cam.position) < 1e-5);
    assert.ok(
      cam.getWorldDirection(new Vector3()).distanceTo(ref.cam.getWorldDirection(new Vector3())) < 1e-5
    );
  }
  assert.equal(look(30, 1, 2, false).v.lean, 0);
  assert.ok(look(60, 1, 0.48).cam.fov > ref.cam.fov + 15);
  assert.ok(look(60, 2).cam.position.z > look(60, 0).cam.position.z);
});
test('four severe frames reduce auto quality early without touching a manual setting', () => {
  const w = { quality: 'auto', age: 0.4, auto: 1, resScale: 1 };
  const step = (dt) => World.prototype.adapt.call(w, dt);
  step(0.28);
  step(0.02);
  step(0.12);
  step(0.14);
  step(0.17);
  assert.equal(w.auto, 1);
  step(0.16);
  assert.equal(w.auto, 0);
  assert.equal(w.sizeDirty, true);
  assert.equal(w.resScale, 0.73);
  Object.assign(w, { quality: 'high', auto: 2, resScale: 1, sizeDirty: false });
  for (let i = 0; i < 10; i++) step(0.26);
  assert.equal(w.resScale, 1);
  assert.equal(w.sizeDirty, false);
});
test('Adaptive rendering spends headroom slowly and never resets camera tracking', () => {
  const w = {
    quality: 'auto',
    age: 3,
    sampleTime: 0,
    frames: 0,
    upgradeDelay: 0,
    lowFrames: 0,
    fastFrames: 0,
    auto: 2,
    resScale: 1,
    resize(reset) {
      assert.equal(reset, false);
    },
  };
  const run = (fps, len) => {
    for (let i = 0; i < fps * len; i++) World.prototype.adapt.call(w, 1 / fps);
  };
  World.prototype.adapt.call(w, 0.1);
  run(60, 3);
  assert.equal(w.auto, 2);
  run(20, 5);
  assert.equal(w.auto, 0);
  run(18, 13);
  assert.ok(w.resScale >= 0.73 && w.resScale < 1);
  run(60, 9);
  assert.equal(w.auto, 0);
  run(60, 100);
  assert.equal(w.auto, 2);
  assert.equal(w.resScale, 1);
  w.quality = 'high';
  run(15, 12);
  assert.equal(w.auto, 2);
});

import { Tape } from '../src/motion.js';
import { TRACKS } from '../src/tracks.js';
test('Dashboard data follows the same replay samples and older tapes remain playable', () => {
  const tape = new Tape(0, 3, 'pair', newProfile().garage[0]);
  const car = { x: 1, z: 2, hand: 1 };
  for (let i = 0; i < 18; i++)
    tape.capture(car, [], 8990 + i, { phase: i < 6 ? -1 : i < 12 ? 0.07 * i : -1, age: i < 12 ? 3 : 0 });
  const raw = tape.pack(),
    t = Tape.restore(raw, TRACKS);
  assert.ok(t);
  assert.equal(t.sample(0).car.wipe, -1);
  assert.equal(t.sample(0.05).car.mileage, 8996);
  assert.ok(Math.abs(t.sample(0.05).car.wipe - 0.42) < 0.001);
  assert.ok(t.sample(0.095).car.wipe > 0.75);
  assert.equal(t.sample(0.1).car.wipe, -1);
  delete raw.dashboard;
  const old = Tape.restore(raw, TRACKS);
  assert.ok(old);
  assert.equal(old.sample(0.05).car.hand, 1);
  assert.equal(old.sample(0.05).car.wipe, undefined);
});
test('A manual takeover of a replay sweep returns to the recorded motor after parking', () => {
  const w = new WiperMotor();
  w.seek(0.25, 4);
  assert.ok(w.velocity > 0);
  w.seek(0.75, 4);
  assert.ok(w.velocity < 0);
  w.seek(-1, 2);
  assert.equal(w.angle, PARK);
  assert.equal(w.age, 2);
  w.start(true);
  w.step(0.7, true);
  assert.ok(w.override);
  w.step(0.7, true);
  assert.equal(w.override, false);
  assert.equal(w.phase, -1);
});
