import { chromium, webkit } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const safari = process.argv.includes('--webkit');
const browser = safari
  ? await webkit.launch()
  : await chromium.launch({ channel: process.env.BALTYM_CHROME, args: ['--mute-audio'] });
const label = safari ? 'webkit' : 'chrome';
const address = process.argv.slice(2).find((x) => !x.startsWith('--')) || 'http://127.0.0.1:4175/';
const p = await browser.newPage({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 1.6,
});
const shots = process.argv.includes('--shots');
if (shots) await mkdir('qa', { recursive: true });
p.setDefaultTimeout(16000);
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => {
  if (
    /shader error|invalid_operation|failed to compile|gl_invalid|feedback loop|webgl.*error/i.test(m.text())
  )
    errs.push(m.text());
});
const act = (name, num) =>
  p
    .locator('[data-action="' + name + '"]' + (num == null ? '' : '[data-value="' + num + '"]') + ':visible')
    .first()
    .tap();
const frame = async (name) => {
  if (name === 'settings' || name === 'options') await p.waitForTimeout(250);
  if (shots)
    await p.screenshot({ path: 'qa/cabin-' + label + '-' + name + '.jpg', quality: 94, scale: 'css' });
  if (name === 'settings' || name === 'options') return;
  // The Windows port of WebKit can omit resized WebGL canvases from
  // page.screenshot (microsoft/playwright#42885). Test the actual frame
  // during requestAnimationFrame on every platform, before buffer discard.
  const image = await p.evaluate(
    (keep) =>
      new Promise((resolve) => {
        let attempts = 0;
        const inspect = () => {
          const src = document.getElementById('lake');
          const cv = document.createElement('canvas');
          cv.width = keep ? innerWidth : 128;
          cv.height = keep ? innerHeight : 64;
          const ctx = cv.getContext('2d');
          ctx.drawImage(src, 0, 0, cv.width, cv.height);
          const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
          let lo = 255,
            hi = 0,
            sum = 0;
          for (let i = 0; i < data.length; i += 16) {
            const l = (data[i] + data[i + 1] + data[i + 2]) / 3;
            lo = Math.min(lo, l);
            hi = Math.max(hi, l);
            sum += l;
          }
          const range = hi - lo,
            avg = (sum * 16) / data.length;
          if ((avg < 3 || range < 36) && ++attempts < 4) return requestAnimationFrame(inspect);
          resolve({ range, avg, raw: keep ? cv.toDataURL('image/jpeg', 0.93).split(',')[1] : null });
        };
        requestAnimationFrame(inspect);
      }),
    shots
  );
  if (shots) await writeFile('qa/glframe-' + label + '-' + name + '.jpg', Buffer.from(image.raw, 'base64'));
  assert.ok(
    image.range > 36 && image.avg > 3 && image.avg < 249,
    label + ' blank frame ' + name + ' ' + image.avg
  );
};
const sweep = async (button = false) => {
  const wiper = p.locator('.inCabin [data-action=wiper]');
  await wiper.waitFor();
  await p.waitForFunction(
    () => !document.querySelector('[data-action=wiper]')?.classList.contains('sweeping')
  );
  if (button) await act('wiper');
  else await p.keyboard.press('b');
  await p.waitForFunction(() =>
    document.querySelector('[data-action=wiper]')?.classList.contains('sweeping')
  );
  await p.waitForTimeout(315);
  await frame('sweep');
  await p.waitForFunction(
    () => !document.querySelector('[data-action=wiper]')?.classList.contains('sweeping')
  );
};
const clean = async () => {
  const overlaps = await p.evaluate(() => {
    let items = [
      ...document.querySelectorAll(
        '#hud .hudTools button,#hud .raceInfo,#hud .points,#hud .meter,#hud .mapBox,#controls button'
      ),
    ]
      .map((el) => [el.dataset.action || el.className, el.getBoundingClientRect()])
      .filter((q) => q[1].width && q[1].height);
    let bad = [];
    for (let i = 0; i < items.length; i++) {
      const [a, r] = items[i];
      if (r.left < -0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5 || r.right > innerWidth + 0.5)
        bad.push(a + ' is offscreen');
      for (const [b, s] of items.slice(i + 1)) {
        const dx = Math.min(r.right, s.right) - Math.max(r.left, s.left),
          dy = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top);
        if (dx > 2 && dy > 2) bad.push([a, b, dx, dy]);
      }
    }
    return bad;
  });
  return overlaps;
};
try {
  await p.addInitScript(() => {
    if (window !== top || localStorage.getItem('baltym-results-v1')) return;
    localStorage.setItem(
      'baltym-results-v1',
      JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
    );
  });
  await p.goto(new URL('#salon', address).href);
  await p.locator('#hud.inCabin [data-action=wiper]').waitFor();
  await p.waitForTimeout(500);
  await frame('start');
  await act('pause');
  await act('settings');
  await frame('settings');
  await act('cabin');
  await frame('options');
  await act('cab-wipers');
  await act('cab-hands');
  await act('cab-motion');
  await act('cab-tint', 2);
  await act('cab-seat', 2);
  await act('cab-start');
  await p.waitForTimeout(510);
  await frame('far');
  const pref = await p.evaluate(() => JSON.parse(localStorage.getItem('baltym-drift-v1')).settings);
  assert.deepEqual(
    [pref.camera, pref.seat, pref.tint, pref.hands, pref.wipers, pref.motion],
    [3, 2, 2, false, false, false]
  );
  await sweep(true);
  await act('camera');
  await p.locator('#hud:not(.inCabin)').waitFor();
  assert.equal(await p.locator('[data-action=wiper]').isVisible(), false);
  for (let j = 0; j < 3; j++) await act('camera');
  await p.locator('#hud.inCabin').waitFor();
  await sweep();
  await p.mouse.move(240, 195);
  await p.mouse.down();
  await p.mouse.move(48, 54, { steps: 4 });
  await p.waitForTimeout(380);
  await frame('door');
  await p.mouse.up();
  await p.keyboard.down('q');
  await p.waitForTimeout(415);
  await frame('left');
  await p.keyboard.up('q');
  await act('pause');
  await act('settings');
  await act('quality', 3);
  await act('cabin');
  await act('cab-hands');
  await act('cab-motion');
  await act('cab-tint', 1);
  await act('cab-seat', 0);
  await act('cab-start');
  await p.waitForTimeout(400);
  await frame('near');
  await p.keyboard.down('w');
  await p.waitForTimeout(1920);
  await p.keyboard.up('w');
  await p.waitForFunction(() => +document.getElementById('kmh').textContent > 0);
  const ui = [];
  for (const [width, height] of [
    [844, 390],
    [740, 360],
    [667, 375],
    [568, 320],
    [390, 844],
    [320, 568],
    [1024, 768],
    [932, 430],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(305);
    await frame(width);
    const overlaps = await clean();
    if (overlaps.length) ui.push([width, overlaps]);
  }
  await act('pause');
  await act('settings');
  await act('quality', 1);
  await act('cabin');
  await act('cab-seat', 1);
  await act('cab-tint', 0);
  await act('cab-start');
  await p.waitForTimeout(500);
  await frame('eco');
  await sweep();
  await p.goto(address);
  await p.reload();
  await p.locator('#ui .home').waitFor();
  await act('settings');
  await act('cabin');
  assert.equal(await p.locator('[data-action=cab-wipers]').getAttribute('aria-pressed'), 'false');
  await act('cab-start');
  await p.locator('#hud.inCabin').waitFor();
  console.log(label, 'camera, wiper, quality, saved settings and mobile layout', { ui, errors: errs.length });
  assert.deepEqual(errs, []);
  assert.deepEqual(ui, []);
} finally {
  if (errs.length) console.log(errs.slice(0, 3).map((x) => x.slice(0, 620)));
  await browser.close();
}
