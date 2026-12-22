// End-to-end check with a real collision, local garage ledger and a
// second browser receiving only the negotiated damage event. No production
// host or leaderboard is used. Needs the local worker for --room.
import { createServer } from 'vite';
import { chromium, webkit } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const wk = process.argv.includes('--webkit'),
  room = process.argv.includes('--room'),
  shots = process.argv.includes('--shots');
const server = await createServer({ server: { host: '127.0.0.1', port: 5179, open: false, hmr: false } });
await server.listen();
const browser = await (wk ? webkit : chromium).launch(
  wk
    ? {}
    : {
        args: [
          '--mute-audio',
          '--disable-background-timer-throttling',
          '--disable-renderer-backgrounding',
          '--disable-backgrounding-occluded-windows',
        ],
      }
);
const url = server.resolvedUrls.local[0],
  errors = [];
const shot = async (p, label) => {
  if (!shots) return;
  await p.waitForTimeout(330);
  await p.screenshot({ path: 'qa/repair-' + (wk ? 'wk' : 'ch') + '-' + label + '.jpg', quality: 93 });
};
const click = (p, action, n) =>
  p
    .locator('[data-action="' + action + '"]' + (n == null ? '' : '[data-value="' + n + '"]') + ':visible')
    .first()
    .click();
async function tab(leader) {
  const p = await browser.newPage({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 1.5,
    locale: 'ru-RU',
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
  });
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (/GL_INVALID|shader error|failed to compile/i.test(m.text())) errors.push(m.text().slice(0, 440));
  });
  p.setDefaultTimeout(27000);
  await p.addInitScript((leader) => {
    window.RTCPeerConnection = undefined;
    if (!localStorage.getItem('baltym-drift-v1'))
      localStorage.setItem(
        'baltym-drift-v1',
        JSON.stringify({
          name: leader ? 'Тайга' : 'Снег',
          enrolled: true,
          country: 'RU',
          track: 0,
          mode: 'solo',
          lapLimit: 0,
          repairPoints: 2500,
          dents: leader ? [0, 1, 0] : [0, 0, 0],
        })
      );
    if (!localStorage.getItem('baltym-results-v1'))
      localStorage.setItem(
        'baltym-results-v1',
        JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
      );
  }, leader);
  return p;
}
const ready = (p) => p.waitForFunction(() => window.baltym?.world?.driver);
const profile = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('baltym-drift-v1')));
let p;
try {
  if (shots) await mkdir('qa', { recursive: true });
  p = await tab(true);
  await p.goto(url);
  await ready(p);
  await click(p, 'start');
  await p.locator('#kmh').waitFor();
  // Drive the side into the packed bank and let normal 120 Hz physics score it.
  await p.evaluate(() => {
    const r = window.baltym.run;
    const q = r.track.at(47, r.track.half - 0.55);
    r.car.reset(q);
    r.near = r.track.nearest(q.x, q.z);
    r.started = true;
    r.car.vx = Math.cos(q.yaw) * 13;
    r.car.vz = Math.sin(q.yaw) * 13;
    r.car.speed = 13;
    r.car.v = 13;
  });
  await p.waitForFunction(() => window.baltym.world.driver.dents?.bits > 0);
  const after = await profile(p);
  assert(after.dents[0] > 0 && after.dents[1] === 1);
  await shot(p, 'impact');
  await click(p, 'recover');
  await p.waitForTimeout(610);
  assert.equal((await profile(p)).dents[0], after.dents[0]);
  await click(p, 'pause');
  await click(p, 'finish');
  await p.locator('.repairSummary').waitFor();
  await shot(p, 'finish');
  await click(p, 'body-shop');
  await p.locator('.bodyShop').waitFor();
  await shot(p, 'garage');
  await click(p, 'next-car');
  assert.equal(await p.evaluate(() => window.baltym.p.model), 1);
  await click(p, 'prev-car');
  await p.reload();
  await ready(p);
  await click(p, 'garage');
  await click(p, 'category', 2);
  await p.waitForFunction(() => window.baltym.world.driver.dents?.bits > 0);
  for (const [width, height] of [
    [1280, 720],
    [390, 844],
    [320, 568],
    [640, 320],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height });
    await shot(p, width);
    const over = await p.locator('.garagePanel').evaluate((el) => el.scrollWidth - el.clientWidth);
    assert(over < 3, width + ' px · overflow ' + over);
    const startInsidePanel = await p.locator('.garagePanel').evaluate((el) => {
      const start = el.querySelector('[data-action=start]').getBoundingClientRect();
      return start.bottom <= el.getBoundingClientRect().bottom + 1 && start.bottom <= innerHeight;
    });
    assert.ok(startInsidePanel, width + ' px · start button cropped');
  }
  const bill = await p
    .locator('[data-action=fix-body][data-value="-1"]')
    .evaluate((el) => parseInt(el.textContent.replace(/\D/g, '')));
  await click(p, 'fix-body', -1);
  await p.locator('.allFixed').waitFor();
  const fixed = await profile(p);
  assert.equal(fixed.dents[0], 0);
  assert.equal(fixed.dents[1], 1);
  assert.equal(fixed.repairPoints, after.repairPoints - bill);
  assert.equal(fixed.credits, after.credits);
  await p.waitForFunction(() => window.baltym.world.driver.dents?.bits === 0);
  await p.reload();
  await ready(p);
  assert.deepEqual((await profile(p)).dents, fixed.dents);
  console.log('Real snowbank dent, recovery, per-model persistence, repair price', bill, 'and reload OK');
  if (room) {
    await click(p, 'online');
    await click(p, 'online-code');
    await click(p, 'host');
    await p.locator('.lobby').waitFor();
    const code = (await p.locator('.bigCode').innerText()).trim();
    const friend = await tab(false);
    await friend.goto(url + '?lite=1&room=' + code);
    await friend.locator('.lobby').waitFor();
    await click(p, 'launch');
    await p.locator('#kmh').waitFor();
    await p.waitForTimeout(3750);
    await friend.evaluate(() => {
      const r = window.baltym.run;
      r.car.dents = 6 << 9;
    });
    await p.waitForFunction(() => window.baltym.world.foes.get('player1')?.dents?.bits === 6 << 9);
    await p.evaluate(() => {
      window.baltym.run.car.dents = 3 << 21;
    });
    await friend.waitForFunction(() => window.baltym.network.drivers.get(0)?.pose.dents === 3 << 21);
    assert.equal((await profile(p)).dents[0], 3 << 21);
    assert.equal((await profile(friend)).dents[0], 6 << 9);
    await click(friend, 'exit');
    await click(friend, 'leave');
    await click(p, 'exit');
    await click(p, 'leave');
    console.log('Live dent reception in both directions (WebGL ↔ overhead). Separate local balances.');
  }
  assert.deepEqual(errors, []);
} catch (e) {
  if (p) {
    await shot(p, 'issue');
    console.log('screen', await p.locator('body').getAttribute('data-screen'), errors.slice(0, 2));
  }
  throw e;
} finally {
  await browser.close();
  await server.close();
}
