// Use a Vite-only build for quality, actual buffer, delayed panel and
// LOD assertions. The production version never exposes a debugging API.
import { createServer } from 'vite';
import { chromium, webkit } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { returning } from './returning.mjs';
import assert from 'node:assert/strict';
const wk = process.argv.includes('--webkit');
const shots = process.argv.includes('--shots');
const server = await createServer({ server: { host: '127.0.0.1', port: 5193, open: false, hmr: false } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await (wk ? webkit : chromium).launch(
  wk ? {} : { args: ['--mute-audio', '--enable-unsafe-swiftshader'] }
);
const errors = [];
try {
  if (shots) await mkdir('qa', { recursive: true });
  const p = await browser.newPage({
    locale: 'ru-RU',
    isMobile: true,
    hasTouch: true,
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    serviceWorkers: 'block',
  });
  await returning(p);
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => {
    if (/(Shader Error|INVALID_OPERATION|WebGL:.*error)/i.test(m.text())) errors.push(m.text().slice(-440));
  });
  await p.route('**/api/**', (r) => r.abort());
  const act = (id, v) =>
    p
      .locator(
        '[data-action="' + id + '"]' + (v === undefined ? '' : '[data-value="' + v + '"]') + ':visible'
      )
      .first()
      .tap();
  const shot = async (label) => {
    if (shots)
      await p.screenshot({
        path: 'qa/tune-' + (wk ? 'wk' : 'ch') + '-' + label + '.jpg',
        quality: 94,
        scale: 'css',
      });
  };
  const delay = () => p.waitForTimeout(300);
  const key = 'baltym-drift-v1';
  const inspect = () =>
    p.evaluate(() => {
      const { world: w, p } = window.baltym,
        canvas = w.renderer.domElement;
      return {
        options: p.settings.video,
        quality: p.settings.quality,
        plan: w.plan,
        width: canvas.width,
        height: canvas.height,
        shadow: w.sunShadow.uniforms.penumbra.value.y,
        mirror: w.mirror.enabled,
        lit: w.ice.uniforms.mirrorPower.value,
      };
    });
  const sizes = [
    [844, 390],
    [390, 844],
    [320, 568],
    [640, 320],
    [568, 320],
    [1280, 720],
  ];
  await p.goto(base);
  await p.waitForFunction(() => window.baltym?.world?.renderer, null, { timeout: 45000 });
  await p.evaluate(() => document.fonts.ready);
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await delay();
    await shot('home' + width);
    await act('settings');
    await delay();
    await shot('options' + width);
    await act('graphics');
    await delay();
    await shot('panel' + width);
    const fit = await p.locator('.graphics').evaluate((el) => ({
      clip: el.scrollWidth - el.clientWidth,
      overlap: [...el.querySelectorAll('button')]
        .filter((b) =>
          b.classList.contains('skew')
            ? [...b.children].some(
                (child) => child.getBoundingClientRect().right > b.getBoundingClientRect().right + 1
              )
            : b.scrollWidth > b.clientWidth + 2
        )
        .map((b) => b.textContent),
      below: el.scrollHeight - el.clientHeight,
      width: el.clientWidth,
    }));
    if (fit.clip || fit.overlap.length || fit.below > 2) console.log(width, fit);
    assert.ok(fit.clip <= 2, 'Graphics dialogue exceeds available width');
    assert.deepEqual(fit.overlap, []);
    await act('close');
    await act('close');
  }
  await p.setViewportSize({ width: 844, height: 390 });
  await act('settings');
  await act('graphics');
  await act('quality', 1);
  await act('video-resolution', 2);
  await act('video-reflection', 2);
  await act('video-shadow', 1);
  await act('video-cars', 3);
  await act('video-snow', 2);
  await act('video-fps');
  await delay();
  const custom = await inspect();
  assert.equal(custom.quality, 'low');
  assert.equal(custom.plan.cars, 2);
  assert.equal(custom.shadow, 0);
  assert.equal(custom.lit, 1);
  assert.equal(custom.plan.snow, 1);
  assert.equal(custom.mirror, true);
  assert.ok(Math.abs(custom.width - 1280) <= 1 && custom.height < 720);
  await shot('custom');
  await p.reload();
  await p.waitForFunction(() => window.baltym?.world?.renderer);
  await delay();
  assert.deepEqual(await inspect(), custom);
  await act('start');
  await p.locator('#hud').waitFor();
  await p.keyboard.down('w');
  await p.locator('#driveFps').waitFor({ timeout: 30000 });
  await delay();
  await shot('driving');
  await p.keyboard.up('w');
  await act('pause');
  await act('settings');
  await act('graphics');
  await act('video-reflection', 1);
  await act('video-shadow', 3);
  await delay();
  const changed = await inspect();
  assert.equal(changed.mirror, false);
  assert.equal(changed.lit, 0);
  assert.equal(changed.plan.shadow, 2);
  await act('video-defaults');
  await delay();
  const normal = await inspect();
  assert.equal(normal.quality, 'auto');
  assert.equal(normal.options.cars, -1);
  assert.equal(normal.options.fps, true);
  await act('video-fps');
  await act('close');
  await act('close');
  await act('resume');
  await p.locator('#driveFps').waitFor({ state: 'hidden' });
  await p.evaluate((k) => localStorage.removeItem(k), key);
  // Start without the asset. A returning driver must still be able to
  // open the direct pair link, then receive the optional model in place.
  let ready;
  const release = new Promise((resolve) => {
    ready = resolve;
  });
  let intercepted = 0;
  await p.route(/\/coachwork\.bin(?:\?|$)/, async (r) => {
    intercepted++;
    await release;
    await r.continue();
  });
  try {
    await p.goto(base + '?trial=steel#ice', { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.baltym?.world?.foes.size && window.baltym.run);
    assert.ok(intercepted > 0);
    assert.equal(await p.evaluate(() => window.baltym.world.driver.coachbuilt), false);
  } finally {
    ready();
  }
  await p.waitForFunction(
    () =>
      window.baltym.world.driver.coachbuilt &&
      [...window.baltym.world.foes.values()].every((o) => o.coachbuilt)
  );
  assert.equal(await p.evaluate(() => window.baltym.world.renderer.getContext().getError()), 0);
  assert.deepEqual(errors, []);
  console.log(
    wk ? 'WebKit' : 'Chromium',
    'graphics, 6 sizes, presets, independent shadows and reflections, FPS, pause, auto reset, persistence, delayed car pair OK',
    custom.width,
    custom.height
  );
} finally {
  await browser.close();
  await server.close();
}
