import { chromium, webkit } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const safari = process.argv.includes('--webkit');
const name = safari ? 'webkit' : 'chrome';
const base = process.argv.slice(2).find((k) => !k.startsWith('--')) || 'http://127.0.0.1:4175/';
const shots = process.argv.includes('--shots');
if (shots) await mkdir('qa', { recursive: true });
const browser = safari
  ? await webkit.launch()
  : await chromium.launch({ channel: process.env.BALTYM_CHROME, args: ['--mute-audio'] });
const p = await browser.newPage({
  hasTouch: true,
  isMobile: true,
  viewport: { width: 844, height: 390 },
  deviceScaleFactor: 1.5,
});
const errors = [];
p.setDefaultTimeout(13000);
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => {
  if (
    /shader error|invalid_operation|failed to compile|gl_invalid|feedback loop|webgl.*error/i.test(m.text())
  )
    errors.push(m.text());
});
const tap = (id, v) =>
  p
    .locator('[data-action="' + id + '"]' + (v != null ? '[data-value="' + v + '"]' : '') + ':visible')
    .first()
    .tap();
const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('baltym-drift-v1')));
async function check(stage) {
  await p.waitForTimeout(320);
  if (shots)
    await p.screenshot({ path: 'qa/show-' + name + '-' + stage + '.jpg', scale: 'css', quality: 94 });
  const bad = await p.evaluate(() =>
    Array.from(document.querySelectorAll('.inspection button'))
      .filter((e) => {
        const { x, y, width, height, right, bottom } = e.getBoundingClientRect();
        return (
          x < -0.25 ||
          right > innerWidth + 0.25 ||
          y < -0.25 ||
          bottom > innerHeight + 0.25 ||
          !width ||
          document.elementFromPoint(x + width / 2, y + height / 2)?.closest('button') !== e
        );
      })
      .map((e) => e.dataset.action)
  );
  assert.deepEqual(bad, [], stage);
  // Inspect the actual WebGL canvas before the drawing buffer is discarded.
  return p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const cv = document.createElement('canvas');
        cv.width = 104;
        cv.height = 60;
        const ctx = cv.getContext('2d');
        let tries = 0;
        const inspect = () => {
          ctx.drawImage(document.getElementById('lake'), 0, 0, cv.width, cv.height);
          const bytes = ctx.getImageData(0, 0, cv.width, cv.height).data;
          let lo = 255,
            hi = 0,
            sum = 0;
          for (let k = 0; k < bytes.length; k += 4) {
            hi = Math.max(hi, bytes[k]);
            lo = Math.min(lo, bytes[k]);
            sum += bytes[k] + bytes[k + 1] * 2 + bytes[k + 2];
          }
          if (hi - lo > 65 && sum > 200000) return resolve(sum);
          if (++tries >= 24) return reject(Error('Empty canvas'));
          requestAnimationFrame(inspect);
        };
        requestAnimationFrame(inspect);
      })
  );
}
try {
  await p.addInitScript(() => {
    if (window !== top) return;
    if (!localStorage.getItem('baltym-results-v1'))
      localStorage.setItem(
        'baltym-results-v1',
        JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
      );
    if (!localStorage.getItem('baltym-drift-v1'))
      localStorage.setItem(
        'baltym-drift-v1',
        JSON.stringify({
          enrolled: true,
          credits: 1050,
          model: 0,
          owned: ['wheels:2'],
          garage: [{ number: 91 }, { paint: 2, wheels: 2, engine: 3, rack: 2, number: 96 }],
        })
      );
  });
  await p.goto(new URL('#2104', base).href);
  await p.locator('.inspection').waitFor();
  assert.match(await p.locator('.inspectModel').innerText(), /2104/);
  const initial = await state();
  for (const id of ['2105', '2106', '2104']) {
    await p.goto(new URL('#' + id, base).href);
    await p.locator('.inspectModel', { hasText: id }).waitFor();
  }
  assert.deepEqual(await state(), initial);
  const front = await check('estate');
  if (!safari) {
    const cdp = await p.context().newCDPSession(p);
    const touch = (type, ...xs) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: xs.map((x, id) => ({ x, y: 182, id: id + 1, radiusX: 8, radiusY: 8, force: 1 })),
      });
    await touch('touchStart', 338, 505);
    await touch('touchMove', 286, 558);
    await touch('touchMove', 228, 624);
    await touch('touchEnd');
    await check('pinch');
    assert.equal(await p.evaluate(() => visualViewport.scale), 1);
    await cdp.detach();
    await tap('inspect-reset');
    await p.waitForTimeout(520);
  }
  await tap('inspect-angle');
  await p.waitForTimeout(190);
  const profile = await check('side');
  assert.notEqual(front, profile);
  await tap('inspect-angle');
  await check('rear');
  await tap('inspect-next');
  await tap('inspect-reset');
  await check('five');
  await tap('inspect-next');
  await check('six');
  assert.equal(new URL(p.url()).hash, '#2106');
  await p.mouse.move(357, 210);
  await p.mouse.down();
  await p.mouse.move(601, 164, { steps: 12 });
  await p.mouse.up();
  await tap('inspect-zoom', 1);
  await check('zoom');
  await tap('inspect-reset');
  for (let i = 1; i <= 5; i++) {
    await tap('inspect-time');
    await check('time' + i);
  }
  await tap('inspect-look', 0);
  await check('livery');
  assert.deepEqual(await state(), initial);
  await tap('inspect-look', 1);
  for (const [width, height] of [
    [568, 320],
    [320, 568],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height });
    await check('size' + width);
  }
  await tap('inspect-apply');
  await p.locator('.garage').waitFor();
  const installed = await state();
  assert.equal(installed.model, 1);
  assert.equal(installed.credits, 1050);
  const car = installed.garage[1];
  assert.deepEqual([car.wheels, car.wing, car.vinyl, car.engine, car.rack], [4, 1, 2, 3, 2]);
  await p.reload();
  await tap('garage');
  await tap('inspect');
  await tap('inspect-look', 0);
  await tap('inspect-apply');
  await p.locator('.garage').waitFor();
  const restored = await state();
  assert.equal(restored.credits, 1050);
  const w = restored.garage[1];
  assert.deepEqual([w.wheels, w.wing, w.vinyl, w.engine, w.rack], [2, 0, 0, 3, 2]);
  await tap('inspect');
  await tap('inspect-prev');
  await tap('inspect-back');
  await p.locator('.garage').waitFor();
  assert.equal((await state()).model, 1);
  await tap('start');
  await p.locator('#hud:visible').waitFor();
  await p.keyboard.down('w');
  await p.waitForTimeout(840);
  await p.keyboard.up('w');
  assert.deepEqual(errors, []);
  console.log(
    name,
    '3 models, 5 light settings, orbit, zoom, 6 phone/tablet sizes, preview, reload, restore, race OK'
  );
} finally {
  await browser.close();
}
