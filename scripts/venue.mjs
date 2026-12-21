import assert from 'node:assert/strict';
import { chromium, webkit } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const url = process.argv[2] || 'http://127.0.0.1:4175/';
const wk = process.argv.includes('--webkit');
const shots = process.argv.includes('--shots');
if (shots) await mkdir('qa', { recursive: true });
const browser = wk
  ? await webkit.launch()
  : await chromium.launch({ channel: process.env.BALTYM_CHROME, args: ['--mute-audio'] });
const errors = [];
const page = await browser.newPage({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 1.5,
});
page.setDefaultTimeout(wk ? 31500 : 12000);
page.on('pageerror', (e) => {
  console.log(e.message);
  errors.push(e.message);
});
page.on('console', (m) => {
  if (
    /shader error|invalid_operation|failed to compile|gl_invalid|feedback loop|webgl.*error/i.test(m.text())
  )
    errors.push(m.text().slice(-240));
});
const shot = async (id) => {
  if (!shots) return;
  await page.waitForTimeout(370);
  await page.screenshot({
    path: 'qa/venue-' + (wk ? 'wk' : 'chrome') + '-' + id + '.jpg',
    quality: 94,
    scale: 'css',
  });
};
const tap = (action, val) =>
  page
    .locator(
      '[data-action="' + action + '"]' + (val == null ? '' : '[data-value="' + val + '"]') + ':visible'
    )
    .last()
    .tap();
const wait = (s) => page.locator(s).first().waitFor();
const session = wk ? null : await page.context().newCDPSession(page);
const touch = (type, ...coords) =>
  session.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: coords.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 6, radiusY: 6, force: 1 })),
  });
await page.addInitScript(() => {
  if (top !== window || localStorage.getItem('baltym-results-v1')) return;
  localStorage.setItem(
    'baltym-results-v1',
    JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
  );
});
const box = async (selector) => {
  const b = await page.locator(selector).first().boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};
try {
  await page.goto(url + '#meet');
  await wait('.meetJoin');
  await tap('close');
  await wait('.home');
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [430, 932],
    [568, 320],
    [844, 390],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(125);
    const target = await page.evaluate(() => {
      const el = (s) => document.querySelector(s);
      const rect = (s) => el(s).getBoundingClientRect();
      const button = el('.meetEntry');
      const b = rect('.meetEntry');
      return {
        visible:
          b.x > 0 &&
          b.y > 0 &&
          b.bottom <= innerHeight + 1 &&
          button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)),
        gap: rect('.selectRoute').top - rect('.homeCar').bottom,
      };
    });
    assert.ok(target.visible, width + '×' + height + ' meet CTA');
    if (width < height) assert.ok(target.gap > 0, width + '×' + height + ' car picker gap ' + target.gap);
    await shot('home' + width);
    await tap('meet');
    await wait('.meetJoin');
    await shot('join' + width);
    await tap('close');
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await tap('tracks');
  await page.locator('.meetLink').tap();
  await tap('meet-sun', 3);
  await tap('meet-solo');
  await wait('#kmh');
  assert.equal(await page.locator('#gear').textContent(), 'P');
  assert.equal(await page.locator('#gate').textContent(), 'Стоянка');
  await shot('bay');
  await tap('meet-look');
  await page.locator('#lookText').getByText('К машине').waitFor();
  await shot('panorama');
  if (session) {
    await touch('touchStart', [375, 185], [476, 185]);
    await touch('touchMove', [290, 185], [568, 185]);
    await touch('touchMove', [195, 185], [635, 185]);
    await touch('touchEnd');
  }
  await page.mouse.move(389, 178);
  await page.mouse.down();
  await page.mouse.move(596, 180, { steps: 11 });
  await page.mouse.up();
  await shot('parked');
  if (!wk) await tap('record');
  const gas = await box('[data-pad=gas]'),
    right = await box('[data-pad=right]');
  if (session) await touch('touchStart', gas);
  else await page.keyboard.down('w');
  await page.waitForFunction(() => +document.querySelector('#kmh')?.textContent > 42);
  assert.ok(!(await page.locator('#parkLook').isVisible()));
  if (session) await touch('touchStart', gas, right);
  else await page.keyboard.down('d');
  await page.waitForFunction(() => parseInt(document.querySelector('#total').textContent, 10) > 45);
  assert.ok(parseInt(await page.locator('#angle').textContent(), 10) > 12);
  await shot('slide');
  if (session) await touch('touchEnd');
  else {
    await page.keyboard.up('w');
    await page.keyboard.up('d');
  }
  if (!wk) await tap('record');
  await tap('recover');
  await wait('#parkLook');
  assert.equal(await page.locator('#gear').textContent(), 'P');
  await tap('pause');
  await tap('finish');
  await wait('.finishScore');
  const [saved, score] = await page.evaluate(() => [
    JSON.parse(localStorage.getItem('baltym-drift-v1')),
    JSON.parse(localStorage.getItem('baltym-results-v1')).local['4-solo'],
  ]);
  assert.equal(saved.credits, 650 + Math.floor(score.points / 10));
  assert.ok(score.drift > 0 && score.metres > 10);
  assert.equal(score.runs, 1);
  assert.equal(saved.laps, 0);
  assert.equal(saved.track, 0);
  assert.equal(score.laps, 0);
  assert.ok(!(await page.locator('.finishScore').innerText()).includes('Кругов'));
  await tap('replay');
  await wait('.director');
  await shot('replay');
  await tap('replay-close');
  await tap('home');
  await tap('stats');
  await tap('stats-scope', 1);
  await page.locator('[data-stats=track]').selectOption('t4');
  await page
    .locator('#boardBody')
    .getByText(/На большом льду/)
    .waitFor();
  await shot('career');
  await tap('close');
  await tap('clips');
  await wait('.savedReplay');
  assert.ok((await page.locator('.savedReplay').textContent()).includes('Большой лёд'));
  if (!wk) {
    await wait('#clipVideo');
    assert.ok((await page.locator('.clipList').textContent()).includes('Большой лёд'));
    await shot('film');
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await wait('.home');
  await tap('clips');
  await wait('.savedReplay');
  await tap('replay');
  await wait('.director');
  await tap('replay-close');
  await tap('close');
  const isCached = await page.evaluate(() => !!navigator.serviceWorker?.controller);
  if (!wk && isCached) {
    await page.context().setOffline(true);
    await page.goto(url + 'index.html#meet');
    await wait('.meetJoin');
    await tap('meet-public');
    await wait('.warning');
    await tap('meet-solo');
    await wait('#parkLook');
    await page.context().setOffline(false);
  }
  console.log(
    wk ? 'WebKit' : 'Chromium',
    '6 layouts, park, orbit, drift, recover, reward, stats, replay after reload OK',
    { isCached, points: score.points, metres: score.metres }
  );
  assert.deepEqual(errors, []);
} catch (e) {
  await shot('fail').catch(() => {});
  console.log((await page.locator('body').innerText()).slice(-490), errors.slice(0, 2));
  throw e;
} finally {
  await browser.close();
}
