import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { wrap } from '../src/math.js';
import { demo66, takeWheel66, setup66, route66, trace66, duration66 } from '../src/run66.js';
import { FilmCamera } from '../src/film.js';
import { PASS_VIEW, passPose } from '../src/pass-camera.js';

const clip = demo66();
test('No. 66 reproduces a five-second lap excerpt and retains inertia on takeover', () => {
  assert.equal(clip.duration, 5);
  assert.equal(clip.track, route66.id);
  assert.equal(clip.drivers[0].cfg.number, 66);
  assert.equal(clip.drivers[0].cfg.model, 0);
  const c = clip.sample(0).car;
  assert.equal(Math.round(c.speed * 3.6), 54);
  assert.equal(Math.round((c.beta * 180) / Math.PI), 42);
  for (const t of [0, 0.225, 0.625, 1.45, 2.5, 3.75, 4.025, 4.925, 5]) {
    const replay = clip.sample(t).car,
      run = takeWheel66(t);
    assert.equal(run.practice66, true);
    assert.equal(run.total, 0);
    assert.equal(run.lapLimit, 0);
    assert.equal(run.completed, 0);
    assert.equal(run.metres, 0);
    assert.equal(run.driftTime, 0);
    for (const k of [
      'x',
      'z',
      'speed',
      'u',
      'v',
      'r',
      'brake',
      'beta',
      'steerL',
      'steerR',
      'rpm',
      'throttle',
    ]) {
      assert.ok(Math.abs(run.car[k] - replay[k]) < 0.001, k + ' at ' + t);
    }
    for (const k of ['yaw', 'frontSpin', 'rearSpin'])
      assert.ok(Math.abs(wrap(run.car[k] - replay[k])) < 1e-5, k + ' at ' + t);
    const x = run.car.x,
      z = run.car.z,
      beta = run.car.beta;
    const input = { gas: 0, brake: 0, steer: 0, hand: 0 };
    for (let j = 0; j < 100; j++) run.step(input);
    assert.equal(run.car.x, x);
    assert.equal(run.started, false);
    run.step({ ...input, gas: 1 });
    assert.equal(run.started, true);
    assert.ok(Math.hypot(run.car.x - x, run.car.z - z) > 0.075);
    assert.ok(Math.abs(beta - run.car.beta) < 0.05);
    assert.ok(run.time > 0 && run.time < 0.01);
    assert.equal(run.score, 0);
  }
  assert.equal(takeWheel66(-7).startFrameTime, 0);
  assert.equal(takeWheel66(Infinity).startFrameTime, 0);
  assert.equal(takeWheel66(7).startFrameTime, duration66);
  assert.ok(Object.isFrozen(setup66));
});

test('Holding right on the first arc keeps the slide as the throttle eases to half', () => {
  const r = takeWheel66(1.25);
  assert.equal(Math.round(r.angle), 44);
  for (let i = 0; i < 120; i++) {
    r.step({ gas: i < 30 ? 1 : 0.5, hand: 0, brake: 0, steer: 1 }, 2, []);
    assert.ok(!r.onEdge && r.angle > 36 && r.angle < 48 && r.car.beta > 0);
  }
  assert.ok(r.angle < 43 && r.car.speed * 3.6 > 45);
});

test('At every 30 fps frame the shared shot matches the full simulation within a centimetre', () => {
  let samples = 0;
  trace66(5, (s, i) => {
    if (i < 0 || i % 4) return;
    const replay = clip.sample(i / 120).car;
    assert.ok(Math.hypot(s.x - replay.x, s.z - replay.z) < 0.01);
    assert.ok(Math.abs(wrap(s.yaw - replay.yaw)) < 0.002);
    samples++;
  });
  assert.equal(samples, 151);
});

test('The low pass frames both ends of the car in portrait, landscape and after seeking', () => {
  for (const [width, height] of [
    [1920, 1080],
    [844, 390],
    [320, 568],
    [360, 820],
    [1080, 1080],
  ]) {
    const world = {
      cam: new PerspectiveCamera(43, width / height, 0.04, 700),
      track: route66,
      viewport: { width, height },
      first: true,
    };
    const f = new FilmCamera();
    for (const t of [0, 0.7, 1, 1.8, 2.5, 3, 3.85, 4.5, 5, 1.33, 0]) {
      const c = clip.sample(t).car,
        pose = passPose(t);
      f.clock = t;
      f.update(world, c, [], PASS_VIEW, 0);
      assert.ok(Math.abs(world.cam.position.y - pose.height) < 1e-5);
      assert.ok(
        Math.abs(Math.hypot(world.cam.position.x - c.x, world.cam.position.z - c.z) - pose.distance) < 1e-5
      );
      for (const x of [-0.83, 0.83])
        for (const z of [-1.94, 2.24])
          for (const y of [0, 1.42]) {
            const p = new Vector3(x, y, z).applyAxisAngle(new Vector3(0, 1, 0), -c.yaw);
            p.x += c.x;
            p.z += c.z;
            p.project(world.cam);
            assert.ok(
              Math.abs(p.x) < 0.995 && Math.abs(p.y) < 0.994 && p.z < 1,
              JSON.stringify({ width, t, p })
            );
          }
    }
  }
});
