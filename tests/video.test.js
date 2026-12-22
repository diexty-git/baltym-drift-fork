import assert from 'node:assert/strict';
import test from 'node:test';
import { QUALITIES, SIZES, renderPlan, sceneRatio, videoSettings, usePreset } from '../src/graphics.js';
import { newProfile, readProfile } from '../src/profile.js';

test('Recover old, malformed or partial graphics settings and keep manual selections across visits', () => {
  const clean = newProfile().settings.video;
  const visit = (data) => readProfile({ getItem: () => JSON.stringify(data) });
  assert.deepEqual(visit({ settings: { quality: 'medium' } }).settings.video, clean);
  assert.deepEqual(
    visit({
      settings: { video: { fps: 1, reflection: 25, shadow: true, snow: 1.9, cars: null, resolution: 9999 } },
    }).settings.video,
    clean
  );
  const p = newProfile();
  p.settings.quality = 'low';
  p.settings.video = { resolution: 1080, fps: true, reflection: 1, shadow: 0, snow: 2, cars: 2 };
  assert.deepEqual(visit(p).settings.video, p.settings.video);
  const { fps, ...effects } = p.settings.video;
  assert.equal(fps, true);
  assert.deepEqual(renderPlan(p.settings.video, 0, false), effects);
  const limited = renderPlan(p.settings.video, 0, true);
  assert.equal(limited.resolution, 540);
  assert.equal(renderPlan(p.settings.video, 1, true).resolution, 900);
  assert.equal(renderPlan(p.settings.video, 2, true).resolution, 1080);
  assert.equal(limited.cars, 2);
  assert.equal(limited.snow, 0);
  assert.equal(limited.reflection, 0);
  assert.equal(p.settings.video.reflection, 1);
  for (const q of QUALITIES) {
    usePreset(p.settings, q);
    assert.deepEqual(p.settings.video, { ...clean, fps: true });
    const plan = renderPlan(p.settings.video, 1, q === 'auto');
    assert.equal(plan.cars, 1);
    assert.equal(plan.reflection, 1);
  }
  assert.deepEqual(videoSettings(null), clean);
});
test('Phone and desktop rendering fit the selected resolution and keep the original proportions', () => {
  for (const [width, height] of [
    [844, 390],
    [320, 568],
    [1024, 768],
    [5120, 1440],
    [1920, 1080],
    [390, 844],
    [7680, 4320],
  ]) {
    for (const resolution of SIZES.slice(1)) {
      const first = sceneRatio(width, height, 3, 2, false, resolution);
      const rotated = sceneRatio(height, width, 1, 1, true, resolution);
      assert.equal(first.ratio, rotated.ratio);
      const w = width * first.ratio,
        h = height * first.ratio;
      assert.ok(Math.max(w, h) <= Math.round((resolution * 16) / 9) + 0.0001);
      assert.ok(Math.min(w, h) <= resolution + 0.0001);
      assert.ok(Math.abs(w / h - width / height) < 0.001);
      assert.ok(w * h <= first.cap + 0.001);
    }
    for (const tier of [0, 1, 2]) {
      const { ratio, cap } = sceneRatio(width, height, 3, tier, true, 0);
      assert.ok(width * height * ratio * ratio <= cap + 0.01);
      assert.ok(sceneRatio(width, height, 3, tier, true, 0, 0.73).ratio <= ratio);
    }
  }
});
