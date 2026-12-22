// Production-build mobile checks. Optional models and video must not hold
// up a player on a slow connection or leak downloads into the main menu.
import { chromium, webkit } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { preview } from 'vite';
const wk = process.argv.includes('--webkit'),
  tag = wk ? 'wk' : 'ch';
const shots = process.argv.includes('--shots');
const base = process.argv.find((a) => a.startsWith('https://'));
const server = base ? null : await preview({ preview: { host: '127.0.0.1', port: 4199, open: false } });
let browser;
try {
  const root = base || server.resolvedUrls.local[0];
  browser = await (wk ? webkit : chromium).launch(
    wk ? {} : { channel: process.env.BALTYM_CHROME, args: ['--mute-audio', '--enable-unsafe-swiftshader'] }
  );
  if (shots) await mkdir('qa', { recursive: true });
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  });
  page.setDefaultTimeout(base ? 60000 : 18000);
  const issues = [],
    media = [];
  page.on('pageerror', (e) => issues.push(e.message));
  page.on('request', (r) => {
    if (/\/models\/.*\.(jpg|mp4)/.test(r.url())) media.push(r.url());
  });
  page.on('console', (m) => {
    if (/invalid_operation|shader error|failed to compile|gl_invalid/i.test(m.text())) issues.push(m.text());
  });
  let resolveRequest;
  const pending = new Promise((r) => (resolveRequest = r));
  let called = false;
  const asset = /\/assets\/coachwork-[\w-]+\.bin(?:\?|$)/;
  await page.route(asset, async (route) => {
    called = true;
    await pending;
    await route.continue().catch(() => {});
  });
  await page.goto(root + '#2105', { waitUntil: 'domcontentloaded' });
  await page.locator('.inspection').waitFor();
  assert.equal(called, true, 'deferred panel request');
  await page.locator('[data-action="inspect-angle"]').tap();
  assert.deepEqual(media, []);
  resolveRequest();
  await page.waitForTimeout(580);
  assert.equal(await page.locator('.modelGallery').getAttribute('href'), './models/#2105');
  const opened = page.waitForEvent('popup');
  await page.locator('.modelGallery').tap();
  const tab = await opened;
  await tab.waitForURL(/models\/#2105/);
  await tab.close();
  await page.unroute(asset);
  await page.route(asset, (route) => route.fulfill({ status: 200, body: 'broken' }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.inspection').waitFor();
  await page.locator('[data-action="inspect-next"]').tap();
  await page.locator('.inspectModel', { hasText: '2106' }).waitFor();
  await page.unroute(asset);
  await page.goto(root + 'models/#2105');
  const waitImg = () =>
    page.waitForFunction(
      () =>
        ['photo'].every((k) => document.getElementById(k).naturalWidth > 0) &&
        document.getElementById('notice').hidden
    );
  await waitImg();
  const screen = async (label) => {
    const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.equal(width[0], width[1], 'overflow at ' + label);
    if (label === 'assembly' || label === 'landscape-assembly' || label === 'build-narrow') {
      const layout = await page.evaluate(() => {
        const controls = Array.from(document.querySelectorAll('#tools>*'), (el) =>
          el.getBoundingClientRect()
        );
        return {
          inView: controls.every(
            (r) => r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1
          ),
          singleLine: document.getElementById('count').getBoundingClientRect().height < 23,
        };
      });
      assert.ok(layout.inView, 'Keep workshop controls in view at ' + label);
      assert.ok(layout.singleLine, 'Do not wrap the angle counter at ' + label);
    }
    if (shots)
      await page.screenshot({
        path: 'qa/catalogue-' + tag + '-' + label + '.jpg',
        fullPage: true,
        quality: 93,
      });
  };
  await screen('phone');
  await page.setViewportSize({ width: 320, height: 568 });
  await screen('small');
  for (const id of ['2105', '2106', '2104']) {
    await page.locator('[data-car="' + id + '"]').tap();
    await page.waitForFunction((id) => document.getElementById('photo').src.endsWith(id + '-show.jpg'), id);
    await waitImg();
    for (const name of ['back', 'close', 'show']) {
      await page.locator('#next').tap();
      await page.waitForFunction(
        (name) => document.getElementById('photo').src.endsWith(name + '.jpg'),
        name
      );
      await waitImg();
    }
    await page.locator('[data-mode=parts]').tap();
    assert.equal(new URL(page.url()).hash, '#parts-' + id);
    for (const [i, view] of ['parts', 'open', 'engine', 'inside', 'boot', 'chassis'].entries()) {
      if (i) await page.locator('#next').tap();
      await page.waitForFunction(
        (suffix) => document.getElementById('photo').src.endsWith(suffix),
        id + '-' + view + '.jpg'
      );
      await waitImg();
      assert.equal(await page.locator('#photo').evaluate((p) => p.naturalWidth), 1920);
      assert.ok(
        (await page.locator('#jump').getAttribute('href')).endsWith(
          '#' + ['assembly', 'boot-parts', 'engine', 'doors', 'boot', 'chassis'][i] + '-' + id
        )
      );
      assert.equal(new URL(page.url()).hash, '#' + view + '-' + id);
      if (i === 0 && id === '2105') await screen('assembly');
    }
    await page.locator('[data-mode=game]').tap();
    await page.locator('#split').waitFor();
    for (const name of ['before', 'old']) {
      if (name === 'old') await page.locator('#next').tap();
      await page.waitForFunction((name) => document.getElementById('old').src.endsWith(name + '.jpg'), name);
      await waitImg();
      assert.equal(new URL(page.url()).hash, (name === 'old' ? '#compare-detail-' : '#compare-') + id);
      await page.locator('#split').press('ArrowRight');
      assert.equal(await page.locator('#old').evaluate((e) => e.naturalWidth), 1600);
    }
    assert.ok((await page.locator('#drive').getAttribute('href')).endsWith('#' + id));
    assert.ok((await page.locator('#save').getAttribute('href')).endsWith(id + '.blend'));
    await page.locator('[data-mode=studio]').tap();
    await waitImg();
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto(root + 'models/#parts-2105');
  await page.waitForFunction(() => document.getElementById('photo').src.endsWith('2105-parts.jpg'));
  await waitImg();
  await screen('landscape-assembly');
  await page.locator('#prev').tap();
  await page.waitForFunction(() => document.getElementById('photo').src.endsWith('2105-chassis.jpg'));
  await page.locator('[data-car="2106"]').tap();
  await page.waitForFunction(() => document.getElementById('photo').src.endsWith('2106-chassis.jpg'));
  assert.ok((await page.locator('#drive').getAttribute('href')).endsWith('#chassis-2106'));
  await page.locator('#next').tap();
  await page.waitForFunction(() => document.getElementById('photo').src.endsWith('2106-parts.jpg'));
  await page.locator('[data-car="2104"]').tap();
  await page.waitForFunction(() => document.getElementById('photo').src.endsWith('2104-parts.jpg'));
  await page.locator('[data-mode=studio]').tap();
  await waitImg();
  await screen('landscape');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('[data-mode=game]').tap();
  await page.locator('#split').waitFor();
  await waitImg();
  await screen('desktop');
  assert.equal(
    media.some((p) => p.endsWith('.mp4')),
    false
  );
  assert.ok(await page.locator('#film').isHidden());
  await page.setViewportSize({ width: 390, height: 844 });
  const video = page.locator('#movie');
  const mp4 = await video.evaluate((v) => v.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'));
  await page.goto(root + 'models/#muse');
  await page.locator('#start').waitFor();
  await video.evaluate((v) => {
    v.muted = true;
  });
  await page.locator('#photo').evaluate((p) => p.decode());
  assert.equal(await video.getAttribute('src'), null);
  assert.equal(
    media.some((p) => p.endsWith('.mp4')),
    false
  );
  await screen('film');
  for (const [name, src, width] of [
    ['muse', 'teaser.mp4', 1280],
    ['blender', 'physics.mp4', 1920],
  ]) {
    const play = page.locator('[data-clip="' + name + '"]');
    // WebKit on Windows delegates media to its native player. It can play
    // the entire video without reporting a network event to Playwright.
    const requested = wk ? null : page.waitForRequest((r) => r.url().endsWith(src));
    if (name === 'muse') await page.locator('#start').tap();
    else await play.tap();
    await requested;
    assert.ok((await page.locator('#jump').getAttribute('href')).endsWith('#66'));
    assert.ok((await video.getAttribute('src')).endsWith(src));
    assert.equal(new URL(page.url()).hash, '#' + name);
    assert.equal(await play.getAttribute('aria-pressed'), 'true');
    assert.ok((await page.locator('#download').getAttribute('href')).endsWith(src));
    assert.ok((await page.locator('#save').getAttribute('href')).endsWith('/Baltym-66.blend'));
    if (mp4) {
      await page.waitForFunction((src) => {
        const v = document.querySelector('video');
        return !!v.error || (v.currentSrc.endsWith(src) && v.readyState >= 2 && v.currentTime > 0.04);
      }, src);
      const result = await video.evaluate((v) => [
        v.duration,
        v.videoWidth,
        v.error?.message || '',
        v.videoHeight,
        v.currentSrc,
        v.readyState,
      ]);
      assert.equal(result[2], '');
      if (!wk) assert.equal(result[1], width);
      assert.ok(result[1] > 0 && Math.abs(result[1] / result[3] - 16 / 9) < 0.02);
      assert.ok(result[4].endsWith(src) && result[5] >= 2);
      assert.ok(Math.abs(result[0] - 5) < 0.04);
    } else {
      await page.locator('#error').waitFor();
    }
    await page.setViewportSize({ width: 732, height: 360 });
    await screen('clip-' + name);
    await page.setViewportSize({ width: 320, height: 568 });
    await screen('clip-narrow-' + name);
  }
  await page.locator('[data-mode=studio]').tap();
  await waitImg();
  await page.waitForFunction(() => document.getElementById('photo').src.endsWith('2105-show.jpg'));
  assert.equal(new URL(page.url()).hash, '#2105');
  assert.ok((await page.locator('#jump').getAttribute('href')).endsWith('#2105'));
  assert.ok(await video.evaluate((v) => v.paused && !v.hasAttribute('src')));
  await page.locator('#film').tap();
  await page.locator('#movie').waitFor();
  await page.locator('[data-car="2104"]').tap();
  await page.waitForFunction(() => document.getElementById('photo').src.endsWith('2104-show.jpg'));
  assert.ok(await video.evaluate((v) => v.paused && !v.hasAttribute('src')));
  // A shared assembly short is available from every car, separate from
  // the two passes on the ice. Direct links wait for a play gesture.
  await page.goto(root + 'models/#assembly-2106');
  await page.locator('#start').waitFor();
  assert.equal(await video.getAttribute('src'), null);
  assert.equal(await page.locator('[data-mode=parts]').getAttribute('aria-pressed'), 'true');
  assert.ok((await page.locator('#jump').getAttribute('href')).endsWith('#assembly-2106'));
  assert.equal(await page.locator('#assembly-tools a').getAttribute('href'), 'assembly.mp4');
  await page.locator('#photos').tap();
  await waitImg();
  await page.locator('#next').tap();
  await page.waitForFunction(() => document.getElementById('photo').src.endsWith('2106-open.jpg'));
  await page.locator('#watch').tap();
  assert.equal(new URL(page.url()).hash, '#assembly-2106');
  assert.equal(await video.getAttribute('src'), 'assembly.mp4');
  if (mp4) {
    await page.waitForFunction(() => document.querySelector('video').currentTime > 0.04);
    assert.ok(Math.abs((await video.evaluate((v) => v.duration)) - 14) < 0.061);
    if (!wk) assert.equal(await video.evaluate((v) => v.videoWidth), 1600);
  } else await page.locator('#error').waitFor();
  await screen('build-film');
  await page.locator('#photos').tap();
  await waitImg();
  assert.ok((await page.locator('#photo').getAttribute('src')).endsWith('2106-open.jpg'));
  assert.ok(await video.evaluate((v) => v.paused && !v.hasAttribute('src')));
  await page.setViewportSize({ width: 568, height: 320 });
  await page.locator('[data-car="2105"]').tap();
  // Changing models keeps the selected view, including after video playback.
  await page.waitForFunction(() => document.getElementById('photo').src.endsWith('2105-open.jpg'));
  assert.equal(new URL(page.url()).hash, '#open-2105');
  await page.locator('#prev').tap();
  await page.waitForFunction(() => document.getElementById('photo').src.endsWith('2105-parts.jpg'));
  assert.equal(new URL(page.url()).hash, '#parts-2105');
  await screen('build-narrow');
  await page.goto(root + 'models/#compare-detail-2105');
  await page.locator('#split').waitFor();
  await page.locator('[data-car="2106"]').tap();
  await page.waitForFunction(() => document.getElementById('photo').src.endsWith('2106-face.jpg'));
  await waitImg();
  assert.equal(new URL(page.url()).hash, '#compare-detail-2106');
  assert.ok((await page.locator('#old').getAttribute('src')).endsWith('2106-old.jpg'));
  if (!base) {
    // Do this in a clean context so a decoded picture from the earlier
    // carousel cannot satisfy the request without visiting the network.
    const slow = await browser.newPage({
      viewport: { width: 320, height: 568 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    });
    slow.on('pageerror', (e) => issues.push(e.message));
    let failOlder;
    const blocked = new Promise((resolve) => (failOlder = resolve));
    const delayed = /\/2105-before\.jpg$/;
    await slow.route(delayed, async (route) => {
      await blocked;
      await route.abort();
    });
    await slow.goto(root + 'models/#compare-2105', { waitUntil: 'domcontentloaded' });
    try {
      await slow.waitForFunction(() => {
        const p = document.getElementById('photo');
        return p.src.endsWith('2105-game.jpg') && !p.hidden && p.complete && p.naturalWidth === 1600;
      });
      assert.equal(await slow.locator('#split').isVisible(), false);
      assert.equal(await slow.locator('#badge').isVisible(), false);
    } finally {
      failOlder();
    }
    await slow.locator('#retry').waitFor();
    assert.equal(await slow.locator('#photo').isVisible(), true);
    await slow.unroute(delayed);
    await slow.locator('#retry').tap();
    await slow.locator('#split').waitFor();
    assert.ok((await slow.locator('#photo').getAttribute('src')).endsWith('2105-game.jpg'));
    assert.ok((await slow.locator('#old').getAttribute('src')).includes('2105-before.jpg?retry='));
    await slow.close();
  }
  assert.deepEqual(issues, []);
  console.log(
    tag,
    'slow and damaged library fallback, studio access, photos and optional films passed',
    mp4 ? '(MP4 playback)' : '(MP4 download fallback)'
  );
} finally {
  await browser?.close();
  await server?.close();
}
