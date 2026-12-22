import { returning } from './returning.mjs';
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
const density = Number(args.find((k) => k.startsWith('--dpr='))?.slice(6) || 1);
assert.ok([1, 2, 3].includes(density), '--dpr=1, --dpr=2 or --dpr=3');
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
    deviceScaleFactor: density,
    serviceWorkers: 'block',
  });
  p.setDefaultTimeout(36000);
  // An ordinary paired run can upload anonymous checkpoints on the public
  // site. Keep this disposable pilot out of the shared leaderboard.
  await p.addInitScript(() => {
    if (window !== top) return;
    localStorage.setItem(
      'baltym-results-v1',
      JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
    );
  });
  const issues = [];
  const recovery = args.includes('--retry-scene');
  const requests = [];
  if (recovery) {
    assert.ok(!lite, 'Scene recovery requires 3D');
    // A cached 404 for one content-hashed module must not put a capable
    // phone into the overhead renderer for the entire session.
    await p.route(/\/world-[\w-]+\.js(?:\?|$)/, (route) => {
      const url = new URL(route.request().url());
      requests.push(url.search);
      if (!url.search) return route.fulfill({ status: 404, body: 'Not ready' });
      return route.continue();
    });
  }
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
  await returning(p);
  await p.goto(base + (lite ? '?lite=1' : '') + '#ice', { waitUntil: 'domcontentloaded' });
  await p.locator('#proximity').waitFor();
  if (recovery) {
    assert.deepEqual(requests, ['', '?retry=1']);
    assert.equal(await p.locator('body.lightMode').count(), 0);
    assert.equal(new URL(p.url()).hash, '#ice');
  }
  const initial = await p.locator('.raceInfo').innerText();
  assert.match(initial, /Змейка/);
  assert.match(initial, /∞/);
  await shot('start');
  await p.keyboard.down('w');
  await p.locator('#raceHint').waitFor({ state: 'hidden' });
  if (args.includes('--sample')) {
    await p.waitForFunction(() => Number(document.getElementById('kmh')?.textContent) > 14);
    await sampleDrive(p);
    await shot('drive');
  } else {
    await p.waitForFunction(() => Number(document.getElementById('kmh')?.textContent) > 28);
    await p.keyboard.down('d');
    await p.waitForTimeout(940);
    await shot('drive');
    await p.keyboard.up('d');
  }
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

// Measure the app including composition and controls, without forcing a
// synchronous framebuffer read. Keep phone emulation and real hardware apart.
async function sampleDrive(p) {
  const result = await p.evaluate(async () => {
    const canvas = document.getElementById('lake');
    const sizes = [],
      times = [];
    const turns = [
      [1100, 'D', 1],
      [1720, 'D', 0],
      [3500, 'A', 1],
      [4070, 'A', 0],
      [5700, 'D', 1],
      [6380, 'D', 0],
      [7200, 'A', 1],
      [7960, 'A', 0],
      [9300, 'D', 1],
      [9950, 'D', 0],
      [11600, 'A', 1],
      [12260, 'A', 0],
      [13400, 'D', 1],
      [14020, 'D', 0],
    ];
    let last, start, width;
    await new Promise((resolve) => {
      function tick(t) {
        start ??= t;
        const elapsed = t - start;
        if (elapsed > 4500 && last !== undefined) times.push(t - last);
        last = t;
        if (width !== canvas.width) {
          width = canvas.width;
          sizes.push([Math.round(elapsed), width, canvas.height]);
        }
        while (turns.length && elapsed >= turns[0][0]) {
          const [, letter, down] = turns.shift();
          document.dispatchEvent(
            new KeyboardEvent(down ? 'keydown' : 'keyup', {
              code: 'Key' + letter,
              key: letter.toLowerCase(),
              bubbles: true,
              cancelable: true,
            })
          );
        }
        if (elapsed < 16500) requestAnimationFrame(tick);
        else resolve();
      }
      requestAnimationFrame(tick);
    });
    times.sort((a, b) => a - b);
    return {
      dpr: devicePixelRatio,
      sizes,
      frames: times.length,
      fps: Math.round((10000 * times.length) / times.reduce((s, t) => s + t, 0)) / 10,
      p95ms: Math.round(10 * times[Math.floor(times.length * 0.95)]) / 10,
      over50ms: times.filter((dt) => dt > 50).length,
    };
  });
  console.log(wk ? 'WebKit' : 'Chromium', '844×390 emulation', JSON.stringify(result));
  assert.ok(result.frames > 0 && result.fps > 0);
}
