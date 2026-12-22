import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FrameRate } from '../src/frame-rate.js';
import { World } from '../src/world.js';
import { Mirror } from '../src/mirror.js';
import { PerspectiveCamera, Scene } from 'three';

test('Pause shows only measured frame intervals and forgets stale frame rates', () => {
  const fps = new FrameRate();
  for (let i = 0; i < 30; i++) fps.add(1 / 60);
  assert.equal(fps.fps, 0);
  for (let i = 0; i < 300; i++) fps.add(1 / 60);
  assert.equal(fps.fps, 60);
  for (let i = 0; i < 110; i++) fps.add(1 / 30);
  assert.equal(fps.fps, 30);
  fps.add(0);
  fps.add(NaN);
  fps.add(Infinity);
  assert.equal(fps.fps, 30);
  for (let i = 0; i < 720; i++) fps.add(1 / 120);
  assert.equal(fps.fps, 120);
  assert.ok(fps.count < 380);
  fps.reset();
  assert.equal(fps.fps, 0);
});
test('Auto keeps reflections before dropping the phone to low and restores slowly', () => {
  const w = {
    mobile: true,
    quality: 'auto',
    age: 5,
    auto: 1,
    resScale: 1,
    sampleTime: 0,
    frames: 0,
    upgradeDelay: 0,
    fastFrames: 0,
    lowFrames: 0,
  };
  const run = (fps, time) => {
    for (let i = 0; i < fps * time; i++) World.prototype.adapt.call(w, 1 / fps);
  };
  run(45, 4);
  assert.equal(w.auto, 1);
  assert.ok(w.resScale > 0.85 && w.resScale < 1);
  run(60, 3);
  assert.equal(w.auto, 1);
  run(32, 6);
  assert.equal(w.auto, 0);
  run(60, 140);
  assert.equal(w.auto, 2);
  assert.equal(w.resScale, 1);
});
test('Cropping or resizing the lake forces a fresh reflection and never hides an object after the pass', () => {
  const current = { name: 'original' };
  const show = { visible: true },
    hidden = { visible: false },
    extra = { visible: true };
  const cam = new PerspectiveCamera(44, 2, 0.1, 500);
  cam.position.set(8, 1.6, 3);
  cam.lookAt(0, 0, 0);
  const renderer = {
    target: current,
    getRenderTarget() {
      return this.target;
    },
    setRenderTarget(t) {
      this.target = t;
    },
    render(scene, eye) {
      assert.equal(show.visible, false);
      assert.equal(hidden.visible, false);
      assert.equal(extra.visible, false);
      assert.equal(eye.position.y, -1.6);
    },
  };
  const mirror = new Mirror(renderer, new Scene());
  mirror.resize(900, 450, false);
  assert.equal(mirror.dirty, true);
  mirror.draw(cam, [show, hidden], extra);
  assert.equal(mirror.dirty, false);
  assert.equal(renderer.target, current);
  assert.ok(!hidden.visible && show.visible && extra.visible);
  mirror.resize(900, 450, false);
  assert.equal(mirror.dirty, false);
  mirror.resize(450, 900, false);
  assert.equal(mirror.dirty, true);
  renderer.render = () => {
    throw Error('context lost');
  };
  assert.throws(() => mirror.draw(cam, [show, hidden], extra), /context lost/);
  assert.ok(show.visible && extra.visible && !hidden.visible);
  assert.equal(renderer.target, current);
  assert.equal(mirror.restore.length, 0);
  mirror.rt.dispose();
});
