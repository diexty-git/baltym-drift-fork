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
    wk ? {} : { args: ['--mute-audio', '--enable-unsafe-swiftshader'] }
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
  page.setDefaultTimeout(18000);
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
    await page.locator('[data-mode=game]').tap();
    await page.locator('#split').waitFor();
    for (const name of ['before', 'old']) {
      if (name === 'old') await page.locator('#next').tap();
      await page.waitForFunction((name) => document.getElementById('old').src.endsWith(name + '.jpg'), name);
      await waitImg();
      await page.locator('#split').press('ArrowRight');
      assert.equal(await page.locator('#old').evaluate((e) => e.naturalWidth), 1600);
    }
    assert.ok((await page.locator('#drive').getAttribute('href')).endsWith('#' + id));
    assert.ok((await page.locator('#save').getAttribute('href')).endsWith(id + '.blend'));
    await page.locator('[data-mode=studio]').tap();
    await waitImg();
  }
  await page.setViewportSize({ width: 844, height: 390 });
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
  assert.deepEqual(issues, []);
  console.log(
    tag,
    'slow and damaged library fallback, studio access, all 21 images and four viewports passed'
  );
} finally {
  await browser?.close();
  await server?.close();
}
