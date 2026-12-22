import { returning } from './returning.mjs';
import { chromium, webkit } from '@playwright/test';
import assert from 'node:assert/strict';
const safari = process.argv.includes('--webkit');
const b = safari
  ? await webkit.launch()
  : await chromium.launch({ channel: process.env.BALTYM_CHROME, args: ['--mute-audio'] });
const label = safari ? 'wk' : 'ch';
const url = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'http://127.0.0.1:4175/';
const p = await b.newPage({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 1.7,
});
p.setDefaultTimeout(11500);
const tap = (id) =>
  p
    .locator('[data-action="' + id + '"]:visible')
    .first()
    .tap();

const errors = [];
p.on('pageerror', (e) => {
  errors.push(e.message);
  console.log('ERROR', e.message, e.stack?.slice(0, 200));
});
p.on('console', (m) => {
  if (m.type() === 'error') console.log('ERR', m.text().slice(0, 190));
});
const scrub = (v) =>
  p.evaluate((f) => {
    let q = document.getElementById('replaySeek');
    q.value = q.max * f;
    q.dispatchEvent(new Event('input', { bubbles: true }));
  }, v);
try {
  await p.addInitScript(() => {
    if (window !== top || localStorage.getItem('baltym-results-v1')) return;
    localStorage.setItem(
      'baltym-results-v1',
      JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
    );
  });
  await returning(p);
  await p.goto(url + '#night');
  await p.locator('#kmh').waitFor();
  await p.keyboard.down('w');
  await p.waitForFunction(() => Number(document.querySelector('#kmh')?.textContent) > 42);
  await p.keyboard.down('d');
  await p.waitForTimeout(440);
  await p.keyboard.up('d');
  await p.waitForTimeout(1920);
  await p.keyboard.down('d');
  await p.waitForTimeout(1850);
  await p.waitForTimeout(205);
  await p.keyboard.up('d');
  await p.keyboard.up('w');
  await tap('pause');
  await tap('finish');
  await p.locator('.result').waitFor();
  await p.waitForTimeout(205);
  const storage = () =>
    p.evaluate(() => ['baltym-drift-v1', 'baltym-results-v1'].map((k) => localStorage.getItem(k)));
  const stats = await storage();
  await tap('replay');
  await p.locator('.director').waitFor();
  console.log('duration', await p.locator('#replaySeek').getAttribute('max'));
  await scrub(0.92);
  await p.waitForTimeout(205);
  await p.mouse.move(310, 260);
  await p.mouse.down();
  await p.mouse.move(510, 250, { steps: 7 });
  await p.mouse.up();
  await p.waitForTimeout(205);
  let cameras = ['Орбита'];
  for (let i = 0; i < 7; i++) {
    await p.keyboard.press('c');
    cameras.push(await p.locator('#replayView').textContent());
    if (i < 2) await p.waitForTimeout(205);
  }
  console.log(cameras);
  assert.equal(new Set(cameras).size, 8);
  assert.ok(cameras.includes('Пролёт'));
  await tap('camera');
  await tap('replay-speed');
  await scrub(0.65);
  await tap('replay-toggle');
  const recording = await p.evaluate(
    () => typeof MediaRecorder !== 'undefined' && typeof lake.captureStream === 'function'
  );
  if (recording) await tap('record');
  await p.waitForTimeout(1300);
  if (recording) await tap('record');
  await tap('replay-close');
  await p.locator('.result').waitFor();
  assert.deepEqual(await storage(), stats);
  await tap('clips');
  if (recording) {
    await p.locator('video').waitFor();
    await p.waitForFunction(() => document.querySelector('video')?.readyState > 0);
    const played = await p.locator('video').evaluate(async (v) => {
      v.muted = true;
      await v.play();
      await new Promise((ok) => setTimeout(ok, 550));
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(v, 0, 0, 100, 50);
      const pixels = ctx.getImageData(0, 0, 100, 50).data;
      let max = 0;
      for (let i = 0; i < pixels.length; i += 4) max = Math.max(max, pixels[i], pixels[i + 1]);
      return v.currentTime > 0 && max > 100;
    });
    assert.ok(played, 'Recorded movie decodes with visible pixels');
  }
  await p.waitForTimeout(205);
  await tap('close');
  await p.locator('.result').waitFor();
  await tap('home');
  await p.waitForTimeout(320);
  await p.reload();
  await p.locator('.home').waitFor();
  await tap('clips');
  assert.match(await p.locator('.savedReplay small').innerText(), /8 камер$/);
  await tap('replay');
  await p.locator('.director').waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  await scrub(0.9);
  await p.waitForTimeout(205);
  await p.keyboard.press('Escape');
  await p.locator('.clips').waitFor();
  await tap('clip-forget');
  await tap('clip-forget');
  await p.locator('.savedReplay').waitFor({ state: 'detached' });
  assert.deepEqual(await storage(), stats);
  console.log(label, 'reload, render, 8 cameras, deletion, unchanged profile and scores');
  assert.deepEqual(errors, []);
} catch (e) {
  console.log('FAIL', e.stack.slice(0, 520), (await p.locator('body').innerText()).slice(-370));
  await p.waitForTimeout(205);
  process.exitCode = 1;
} finally {
  await b.close();
}
