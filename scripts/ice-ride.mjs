// Check the public dusk link in a fresh phone profile. No room or network
// account is required, and the optional screenshots stay under qa/.
import { preview } from 'vite';
import { chromium, webkit } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const args = process.argv.slice(2);
const wk = args.includes('--webkit'),
  lite = args.includes('--lite');
const url = args.find((k) => k.startsWith('https://'));
const server = url ? null : await preview({ preview: { host: '127.0.0.1', port: 4197, open: false } });
let browser;
try {
  browser = await (wk ? webkit : chromium).launch(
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
  p.setDefaultTimeout(36000);
  const issues = [];
  p.on('pageerror', (e) => issues.push(e.message));
  p.on('console', (m) => {
    if (/shader error|gl_invalid|failed to compile|invalid_operation/i.test(m.text()))
      issues.push(m.text().slice(0, 520));
  });
  p.on('request', (r) => {
    if (/\.mp4(\?|$)/.test(r.url()) || r.method() === 'POST')
      issues.push(r.method() + ' ' + new URL(r.url()).pathname);
  });
  if (args.includes('--shots')) await mkdir('qa', { recursive: true });
  const shot = async (label) => {
    const box = await p.locator('.points').boundingBox();
    assert.ok(
      box && box.x + box.width < p.viewportSize().width * 0.5 && box.height < 77,
      JSON.stringify(box)
    );
    if (args.includes('--shots'))
      await p.screenshot({
        path: 'qa/ice-' + (wk ? 'wk' : 'ch') + (lite ? '-lite' : '') + '-' + label + '.jpg',
        quality: 95,
      });
  };
  const base = url || server.resolvedUrls.local[0];
  await p.goto(base + (lite ? '?lite=1' : '') + '#ice', { waitUntil: 'domcontentloaded' });
  await p.locator('#proximity').waitFor();
  const initial = await p.locator('.raceInfo').innerText();
  assert.match(initial, /Змейка/);
  assert.match(initial, /∞/);
  await shot('start');
  await p.keyboard.down('w');
  await p.locator('#raceHint').waitFor({ state: 'hidden' });
  await p.waitForFunction(() => Number(document.getElementById('kmh')?.textContent) > 28);
  await p.keyboard.down('d');
  await p.waitForTimeout(940);
  await shot('drive');
  await p.keyboard.up('d');
  await p.keyboard.up('w');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForFunction(() => innerWidth === 390);
  await p.waitForTimeout(280);
  await shot('portrait');
  await p.setViewportSize({ width: 568, height: 320 });
  await p.waitForFunction(() => innerWidth === 568);
  await p.waitForTimeout(270);
  await shot('small');
  if (lite) {
    await p.locator('[data-action=camera]:visible').first().tap();
    await p.getByText('Общий план', { exact: true }).first().waitFor();
    await shot('overhead');
  } else {
    for (let i = 0; i < 3; i++) await p.locator('[data-action=camera]:visible').first().tap();
    await p.locator('#hud.inCabin').waitFor();
    await shot('inside');
  }
  await p.locator('[data-action=pause]:visible').first().tap();
  await p.locator('.frameRate').waitFor();
  assert.match(await p.locator('.frameRate').innerText(), /\d+ FPS/);
  if (args.includes('--shots')) {
    await p.waitForTimeout(310);
    await p.screenshot({ path: 'qa/ice-' + (wk ? 'wk' : 'ch') + '-pause.jpg', quality: 95 });
  }
  assert.deepEqual(issues, []);
  console.log(
    wk ? 'webkit' : 'chromium',
    lite ? 'lite' : '3D',
    'dusk tandem opened, drove, rotated, changed view and paused'
  );
} finally {
  await browser?.close();
  await server?.close();
}
