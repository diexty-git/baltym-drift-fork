import { returning } from './returning.mjs';
import assert from 'node:assert/strict';
import { chromium, webkit } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { checkFrame } from './check-frame.mjs';

const url = process.argv.slice(2).find((x) => !x.startsWith('--')) || 'http://127.0.0.1:4175/';
const wk = process.argv.includes('--webkit');
const shots = process.argv.includes('--shots');
const convoy = process.argv.includes('--convoy');
const startMode = convoy ? 'meet-convoy' : 'meet-solo',
  course = convoy ? 'Колонна' : 'Большой лёд';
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
  if (shots) await page.waitForTimeout(370);
  if (
    id === 'bay' ||
    id === 'parked' ||
    id === 'slide' ||
    id.startsWith('home') ||
    id === 'panorama' ||
    id === 'join844'
  )
    await checkFrame(page, id, '', { refresh: id === 'join844' });
  if (!shots) return;
  await page.screenshot({
    path: (convoy ? 'qa/column-' : 'qa/venue-') + (wk ? 'wk' : 'chrome') + '-' + id + '.jpg',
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
  await returning(page);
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
    const button = page.locator('[data-action=meet-convoy]');
    assert.ok(await button.isVisible());
    const [cx, cy] = await box('[data-action=meet-convoy]');
    assert.ok(
      await button.evaluate((btn, [x, y]) => btn.contains(document.elementFromPoint(x, y)), [cx, cy]),
      'accessible meeting button at ' + width + 'x' + height
    );
    await tap('close');
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await tap('tracks');
  await page.locator('.meetLink').tap();
  await tap('meet-sun', 3);
  await tap(startMode);
  await wait('#kmh');
  assert.equal(await page.locator('#gear').textContent(), 'P');
  assert.equal(await page.locator('#gate').textContent(), 'Стоянка');
  if (convoy) {
    assert.equal(await page.locator('.trackTop b').textContent(), course);
    assert.equal(await page.locator('#progress').textContent(), '5 ботов');
    assert.equal(await page.locator('#hud [data-action=mic], #hud [data-action=meet-chat]').count(), 0);
  }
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
  await page.waitForFunction(
    (speed) => +document.querySelector('#kmh')?.textContent >= speed,
    convoy ? 50 : 43
  );
  assert.ok(!(await page.locator('#parkLook').isVisible()));
  if (session) await touch('touchStart', gas, right);
  else await page.keyboard.down('d');
  await page.waitForFunction(() => parseInt(document.querySelector('#total').textContent, 10) > 45);
  assert.ok(parseInt(await page.locator('#angle').textContent(), 10) > 12);
  if (convoy) {
    await page.waitForFunction(() => document.querySelector('#pairBonus').textContent === '×8,0');
    console.log(
      '×8 on ice',
      await page.evaluate(() =>
        ['kmh', 'angle', 'close', 'gap'].map((id) => document.getElementById(id).textContent)
      )
    );
  }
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
  const [saved, score] = await page.evaluate(
    (convoy) => [
      JSON.parse(localStorage.getItem('baltym-drift-v1')),
      JSON.parse(localStorage.getItem('baltym-results-v1')).local[convoy ? '4-pair' : '4-solo'],
    ],
    convoy
  );
  if (convoy) assert.ok(score.close >= 3950 && score.pair >= score.close);
  assert.equal(saved.credits, 650 + Math.floor(score.points / 10));
  assert.ok(score.drift > 0 && score.metres > 10);
  assert.equal(score.runs, 1);
  assert.equal(saved.laps, 0);
  assert.equal(saved.track, 0);
  assert.equal(score.laps, 0);
  assert.ok(!(await page.locator('.finishScore').innerText()).includes('Кругов'));
  await tap('replay');
  await wait('.director');
  if (convoy) {
    await tap('camera');
    await tap('camera');
    await page.locator('#replaySeek').fill('9');
    // Check the same paused frame so that changing tyre tracks or replay
    // progression cannot masquerade as a working pinch gesture.
    const view = () =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            const bar = document.querySelector('#replaySeek');
            bar.dispatchEvent(new Event('input', { bubbles: true }));
            requestAnimationFrame(() => {
              const sample = document.createElement('canvas');
              sample.width = 96;
              sample.height = 48;
              const ctx = sample.getContext('2d');
              ctx.drawImage(document.querySelector('#lake'), 0, 0, 96, 48);
              resolve(sample.toDataURL());
            });
          })
      );
    const before = await view();
    assert.ok(before.length > 2500, 'drone shot contains the ice');
    if (session) {
      await touch('touchStart', [305, 162], [531, 162]);
      await touch('touchMove', [370, 162], [466, 162]);
      await touch('touchEnd');
    }
    const wide = session ? await view() : before;
    if (session) assert.notEqual(before, wide, 'zoom while paused');
    await page.mouse.move(392, 161);
    await page.mouse.down();
    await page.mouse.move(528, 187, { steps: 6 });
    await page.mouse.up();
    assert.notEqual(wide, await view(), 'turn while paused');
    await shot('overview');
    await tap('replay-prev');
    await tap('camera');
    await tap('replay-toggle');
    await checkFrame(page, 'drone');
    assert.ok((await page.locator('#replayView').innerText()).toLowerCase().includes('дрон'));
  }
  await shot('replay');
  await tap('replay-close');
  await tap('home');
  await tap('stats');
  await tap('stats-scope', 1);
  await page.locator('[data-stats=track]').selectOption('t4');
  if (convoy) await page.locator('[data-stats=mode]').selectOption({ label: 'Колонна' });
  await page
    .locator('#boardBody')
    .getByText(/На большом льду/)
    .waitFor();
  await shot('career');
  await tap('close');
  await tap('clips');
  await wait('.savedReplay');
  assert.ok((await page.locator('.savedReplay').textContent()).includes(course));
  if (!wk) {
    await wait('#clipVideo');
    assert.ok((await page.locator('.clipList').textContent()).includes(course));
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
    await tap(startMode);
    await wait('#parkLook');
    await page.context().setOffline(false);
  }
  if (convoy) {
    if (isCached && !wk) await page.context().setOffline(true);
    await page.goto(url + '?training#convoy', { waitUntil: 'domcontentloaded' });
    await page.locator('#progress').filter({ hasText: '5 ботов' }).waitFor();
    if (isCached && !wk) await page.context().setOffline(false);
    await tap('pause');
    await tap('restart');
    await wait('#parkLook');
    assert.equal(await page.locator('#progress').textContent(), '5 ботов');
    await tap('pause');
    await tap('home');
    await wait('.home');
    assert.equal(new URL(page.url()).hash, '');
  }
  console.log(
    course,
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
