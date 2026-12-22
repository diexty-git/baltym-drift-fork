import { returning } from './returning.mjs';
import { chromium, webkit } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const args = process.argv.slice(2),
  safari = args.includes('--webkit');
const base = args.find((a) => !a.startsWith('--')) || 'http://127.0.0.1:4175/';
const dir = 'qa/assembly-' + (safari ? 'webkit' : 'chrome'),
  shots = args.includes('--shots');
const browser = safari
  ? await webkit.launch()
  : await chromium.launch({ channel: process.env.BALTYM_CHROME, args: ['--mute-audio'] });
try {
  if (shots) await mkdir(dir, { recursive: true });
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const errors = [],
    requests = [];
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (
      /shader error|invalid_operation|failed to compile|gl_invalid|feedback loop|webgl.*error/i.test(m.text())
    )
      errors.push(m.text());
  });
  page.on('request', (r) => {
    if (/service-bay.*\.bin/.test(r.url())) requests.push(r.url());
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      'baltym-results-v1',
      JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
    );
  });
  const tap = (key, v) =>
    page
      .locator(
        '[data-action="inspect-' + key + '"]' + (v == null ? '' : '[data-value="' + v + '"]') + ':visible'
      )
      .first()
      .tap();
  const check = async (key, extra = 0) => {
    await page.waitForFunction(
      () => document.querySelector('.openParts')?.getAttribute('aria-busy') === 'false'
    );
    assert.equal(await page.locator('.openParts output').textContent(), '');
    await page.evaluate(async (n) => {
      for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
    }, extra + 9);
    await page.waitForTimeout(extra ? 980 : 320);
    const bad = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.inspection button'))
        .filter((btn) => {
          let r = btn.getBoundingClientRect();
          return (
            !r.height ||
            r.left < -0.3 ||
            r.top < -0.3 ||
            r.right > innerWidth + 0.3 ||
            r.bottom > innerHeight + 0.3 ||
            document.elementFromPoint(r.x + r.width * 0.5, r.y + r.height * 0.5)?.closest('button') !== btn
          );
        })
        .map((btn) => btn.dataset.action)
    );
    assert.deepEqual(bad, [], key);
    if (shots) await page.screenshot({ path: dir + '/' + key + '.jpg', quality: 95 });
    assert.deepEqual(errors, [], key);
  };
  const state = () => page.evaluate(() => localStorage.getItem('baltym-drift-v1'));
  const hash = () => new URL(page.url()).hash;
  await returning(page);
  await page.goto(new URL('#2105', base).href);
  await page.locator('.inspection').waitFor();
  const initial = await state();
  await check('start');
  assert.equal(requests.length, 0);
  await tap('assembly');
  await check('assembly', 42);
  assert.equal(hash(), '#assembly-2105');
  assert.equal(await page.locator('[data-action=inspect-assembly]').innerText(), 'Собрать');
  await tap('assembly');
  await check('whole', 42);
  assert.equal(hash(), '#2105');
  await tap('bonnet');
  await check('engine', 18);
  assert.equal(hash(), '#engine-2105');
  assert.equal(requests.length, 1);
  await tap('doors');
  await check('parts', 18);
  assert.equal(hash(), '#parts-2105');
  await tap('bonnet');
  await check('doors', 16);
  await tap('boot');
  assert.equal(hash(), '#boot-doors-2105');
  await check('boot-doors', 14);
  await tap('doors');
  await check('boot-2105', 14);
  assert.equal(hash(), '#boot-2105');
  await tap('boot');
  await tap('doors');
  assert.equal(hash(), '#doors-2105');
  await tap('look', 0);
  await check('sport', 3);
  for (const id of ['2106', '2104']) {
    await tap('next');
    await check('doors-' + id);
    assert.equal(hash(), '#doors-' + id);
    await tap('bonnet');
    await check('parts-' + id, 15);
    await tap('boot');
    await check('boot-parts-' + id, 14);
    assert.equal(hash(), '#boot-parts-' + id);
    await tap('boot');
    await tap('doors');
    await check('engine-' + id, 15);
    await tap('assembly');
    await check('assembly-' + id, 64);
    await tap('bonnet');
    await check('restored-' + id, 64);
    await tap('doors');
    await tap('bonnet');
  }
  await tap('look', 1);
  await tap('bonnet');
  for (const [width, height] of [
    [568, 320],
    [320, 568],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await check('phone-' + width, width === 568 ? 15 : 0);
  }
  await tap('zoom', 1);
  await tap('angle');
  await tap('time');
  await check('night', 7);
  await tap('reset');
  assert.equal(requests.length, 1);
  assert.equal(await state(), initial);
  await tap('doors');
  await tap('bonnet');
  await check('closed', 14);
  assert.equal(hash(), '#2104');
  await tap('back');
  await page.locator('.garage').waitFor();
  assert.equal(await state(), initial);
  await page.goto(new URL('#assembly-2105', base).href);
  await page.locator('.inspectModel', { hasText: '2105' }).waitFor();
  await check('assembly-link', 45);
  assert.equal(await page.locator('.openParts [aria-pressed=true]').count(), 1);
  await tap('assembly');
  await tap('assembly');
  await tap('doors');
  await check('reverse', 63);
  assert.equal(hash(), '#doors-2105');
  await page.goto(new URL('#parts-2106', base).href);
  await page.locator('.inspectModel', { hasText: '2106' }).waitFor();
  await check('direct', 13);
  assert.equal(await page.locator('.openParts [aria-pressed=true]').count(), 2);
  await page.goto(new URL('#boot-2104', base).href);
  await page.locator('.inspectModel', { hasText: '2104' }).waitFor();
  await check('tailgate', 23);
  assert.equal(await page.locator('.modelGallery').getAttribute('href'), './models/#boot-2104');
  await page.touchscreen.tap(421, 232);
  await page.locator('#ui.inspectDetail').waitFor({ state: 'attached' });
  await check('spare', 14);
  await page.touchscreen.tap(421, 204);
  await page.locator('#ui.inspectDetail').waitFor({ state: 'detached' });
  await tap('chassis');
  await check('cutaway', 28);
  assert.equal(hash(), '#chassis-2104');
  assert.equal(await page.locator('.modelGallery').getAttribute('href'), './models/#chassis-2104');
  await tap('assembly');
  await check('cutaway-open', 47);
  assert.equal(hash(), '#chassis-assembly-2104');
  await tap('chassis');
  await check('cutaway-restored', 22);
  assert.equal(hash(), '#assembly-2104');
  await tap('back');
  await page.locator('.garage').waitFor();
  await page.locator('[data-action="start"]:visible').first().tap();
  await page.locator('#hud:visible').waitFor();
  await page.keyboard.down('w');
  await page.waitForTimeout(1100);
  await page.keyboard.up('w');
  assert.deepEqual(errors, []);
  console.log(
    'Assembly smoke',
    safari ? 'WebKit' : 'Chromium',
    '3 models, street and drift, 6 viewports, deep link, lazy load, close, settings and race OK'
  );
} finally {
  await browser.close();
}
