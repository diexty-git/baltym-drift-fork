import { returning } from './returning.mjs';
// Smoke-test the physics-to-control handoff in an isolated, local profile.
import { preview } from 'vite';
import { chromium, webkit } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const args = process.argv.slice(2);
const wk = args.includes('--webkit'),
  lite = args.includes('--lite');
const url = args.find((k) => k.startsWith('https://'));
const server = url ? null : await preview({ preview: { host: '127.0.0.1', port: 4214, open: false } });
const browser = await (wk ? webkit : chromium).launch(
  wk ? {} : { args: ['--mute-audio', '--enable-unsafe-swiftshader'] }
);
const p = await browser.newPage({
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
  viewport: { width: 844, height: 390 },
  deviceScaleFactor: 1,
  serviceWorkers: 'block',
});
p.setDefaultTimeout(28000);
const errors = [],
  downloads = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => {
  if (/shader error|gl_invalid|failed to compile|invalid_operation/i.test(m.text()))
    errors.push(m.text().slice(0, 460));
});
p.on('request', (r) => {
  if (r.url().endsWith('.mp4') || r.method() === 'POST') downloads.push(r.url());
});
const state = () =>
  p.evaluate(() => ['baltym-drift-v1', 'baltym-results-v1'].map((k) => localStorage.getItem(k)));
const name = (wk ? 'wk' : 'ch') + (lite ? '-lite' : '');
const tap = (a) =>
  p
    .locator('[data-action="' + a + '"]:visible')
    .first()
    .tap();
const seek = async (v) => {
  await p.locator('#replaySeek').evaluate((e, t) => {
    e.value = t;
    e.dispatchEvent(new Event('input', { bubbles: true }));
  }, v);
  await p.waitForTimeout(360);
};
const scene = (label) =>
  args.includes('--shots')
    ? p.screenshot({ path: 'qa/ride66-' + name + '-' + label + '.jpg', quality: 94 })
    : Promise.resolve();
async function driveByTouch() {
  const session = await p.context().newCDPSession(p);
  const press = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const gas = p.locator('[data-pad=gas]');
  const pedal = await gas.boundingBox();
  const wheel = await p.locator('#steer-pad').boundingBox();
  const foot = { x: pedal.x + pedal.width / 2, y: pedal.y + pedal.height * 0.3, id: 0 };
  const hand = { x: wheel.x + wheel.width * 0.78, y: wheel.y + wheel.height / 2, id: 1 };
  await press('touchStart', foot);
  await p.locator('#raceHint').waitFor({ state: 'hidden' });
  await p.locator('[data-pad=gas].pressed').waitFor();
  await press('touchStart', foot, hand);
  await p.locator('[data-pad=right].pressed').waitFor({ state: 'attached' });
  await p.waitForTimeout(250);
  await press('touchMove', { ...foot, y: foot.y + 7 + pedal.height / 4 }, hand);
  await p.waitForFunction(() => {
    const pct = parseFloat(document.querySelector('[data-pad=gas]').style.getPropertyValue('--pedal'));
    return pct > 30 && pct < 70;
  });
  await p.waitForTimeout(480);
  await press('touchEnd');
  await p.locator('[data-pad].pressed').first().waitFor({ state: 'detached' });
  await session.detach();
  console.log('Two fingers after handoff, full to half throttle, steering and release OK');
}
try {
  await mkdir('qa', { recursive: true });
  await returning(p);
  await p.goto((url || server.resolvedUrls.local[0]) + (lite ? '?lite=1' : '') + '#66', {
    waitUntil: 'domcontentloaded',
  });
  await p.locator('#replaySeek').waitFor();
  assert.equal(await p.locator('#replaySeek').getAttribute('max'), '5');
  assert.equal(await p.locator('#replayView').innerText(), lite ? 'Орбита' : 'Пролёт');
  const backup = await state();
  await seek(0);
  await scene('front');
  if (!lite) {
    const toggle = p.locator('[data-action=replay-toggle]');
    await p.touchscreen.tap(421, 172);
    await p.locator('.director.duringPass').waitFor({ state: 'attached' });
    assert.equal(await toggle.getAttribute('aria-label'), 'Пауза');
    await p.touchscreen.tap(421, 172);
    await p.locator('.director.duringPass').waitFor({ state: 'detached' });
    assert.equal(await toggle.getAttribute('aria-label'), 'Продолжить');
  }
  await seek(2.5);
  await scene('side');
  await p.setViewportSize({ width: 360, height: 800 });
  await seek(4.9);
  await scene('tall');
  await p.setViewportSize({ width: 320, height: 568 });
  await seek(1.25);
  await scene('small');
  await tap('drive-66');
  await p.waitForFunction(() => document.getElementById('kmh')?.textContent === '52');
  await p.locator('#prompt', { hasText: '№66' }).waitFor();
  assert.match(await p.locator('#raceHint .touchGuide').innerText(), /вправо/);
  assert.equal(await p.locator('#angle').innerText(), '44°');
  await scene('control');
  await p.setViewportSize({ width: 844, height: 390 });
  await scene('ready');
  if (wk) {
    await p.keyboard.down('w');
    await p.locator('#raceHint').waitFor({ state: 'hidden' });
    await p.waitForTimeout(840);
    await p.keyboard.up('w');
  } else await driveByTouch();
  await scene('drive');
  await tap('recover');
  await p.locator('#raceHint').waitFor();
  await p.waitForFunction(() => document.getElementById('kmh')?.textContent === '52');
  assert.equal(await p.locator('#angle').innerText(), '44°');
  await tap('pause');
  await tap('preview-66');
  await seek(0);
  await tap('drive-66');
  await p.waitForFunction(() => document.getElementById('kmh')?.textContent === '54');
  await p.keyboard.down('w');
  await p.locator('#raceHint').waitFor({ state: 'hidden' });
  await p.waitForTimeout(900);
  await p.keyboard.up('w');
  await tap('pause');
  await tap('finish');
  await p.locator('.result').waitFor();
  await scene('result');
  await tap('restart');
  await p.waitForFunction(() => document.getElementById('kmh')?.textContent === '54');
  await tap('pause');
  await tap('preview-66');
  await tap('replay-close');
  await p.waitForFunction(() => document.body.dataset.screen === 'home');
  assert.equal(new URL(p.url()).hash, '');
  assert.deepEqual(await state(), backup);
  assert.deepEqual(errors, []);
  assert.deepEqual(downloads, []);
  console.log(name, '5 s, 52 km/h at 44°, play, reset, seek, finish, restart, exit, storage untouched');
} catch (e) {
  await scene('failure').catch(() => {});
  console.log(
    'scene',
    await p
      .evaluate(() => [document.body.dataset.screen, document.body.innerText.slice(0, 320)])
      .catch(() => ''),
    errors.slice(0, 2)
  );
  throw e;
} finally {
  await browser.close();
  await server?.close();
}
