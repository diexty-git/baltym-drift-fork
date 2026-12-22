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
try {
  await mkdir('qa', { recursive: true });
  await p.goto((url || server.resolvedUrls.local[0]) + (lite ? '?lite=1' : '') + '#66', {
    waitUntil: 'domcontentloaded',
  });
  await p.locator('#replaySeek').waitFor();
  assert.equal(await p.locator('#replaySeek').getAttribute('max'), '5');
  assert.equal(await p.locator('#replayView').innerText(), lite ? 'Орбита' : 'Пролёт');
  const backup = await state();
  await seek(0);
  await scene('front');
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
  assert.equal(await p.locator('#angle').innerText(), '44°');
  await scene('control');
  await p.setViewportSize({ width: 844, height: 390 });
  await scene('ready');
  await p.keyboard.down('w');
  await p.locator('#raceHint').waitFor({ state: 'hidden' });
  await p.waitForTimeout(840);
  await p.keyboard.up('w');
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
