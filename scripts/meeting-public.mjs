import { returning } from './returning.mjs';
// Test the public-room takeover path with a random invitation. Substitute
// the rendezvous code *before* loading the game, so no tester can ever send
// a message, a voice call or a state update to an actual public gathering.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { icePage, fillSeats } from './ice-page.mjs';
import { roomCode } from '../src/netcode.js';
import { setupVoice, leftVoice } from './voice-check.mjs';
import { PUBLIC_CODE } from '../src/meetnet.js';

const base = process.argv[2] || 'http://127.0.0.1:4175/';
const origin = new URL(base).origin;
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
const browser = await chromium.launch({
  channel: process.env.BALTYM_CHROME,
  args: [
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--mute-audio',
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--disable-backgrounding-occluded-windows',
  ],
});
const key = roomCode();
assert.notEqual(key, PUBLIC_CODE);
const errors = [];
const crowd = process.argv.includes('--crowd');
const light = process.argv.includes('--light');
const http = process.argv.includes('--http');
const firstHttp = process.argv.includes('--first-http');
assert.ok(!crowd || !firstHttp);
let other;
const full = async (n) => {
  if (!other) return;
  await other.waitForFunction(
    (n) => Ice.report().every((c) => c.live && c.roster === n && c.fresh === n - 1),
    n,
    { timeout: 27000 }
  );
  console.log('All participants after room change', n);
};
async function game(name, theme) {
  const page = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
    viewport: { width: 720, height: 365 },
  });
  page.setDefaultTimeout(41000);
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.log('PAGE', name, e.message);
  });
  if (light)
    await page.addInitScript(() => {
      window.WebGL2RenderingContext = undefined;
    });
  if (http || (firstHttp && name === 'Арка'))
    await page.addInitScript(() => {
      window.RTCPeerConnection = undefined;
    });
  await setupVoice(page);
  await page.addInitScript(() =>
    localStorage.setItem(
      'baltym-results-v1',
      JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
    )
  );
  let replacements = 0;
  await page.route('**/*', async (r) => {
    const req = r.request();
    if (new URL(req.url()).origin !== origin || req.resourceType() !== 'script') return r.continue();
    const response = await r.fetch();
    const source = await response.text();
    if (!source.includes(PUBLIC_CODE)) return r.fulfill({ response });
    replacements++;
    await r.fulfill({ response, body: source.replaceAll(PUBLIC_CODE, key) });
  });
  await returning(page);
  await page.goto(base + '#meet');
  try {
    await page.locator('#netName').fill(name);
  } catch (e) {
    console.log(name, (await page.locator('body').innerText()).slice(0, 350));
    throw e;
  }
  assert.ok(replacements > 0);
  await page.locator('[data-action=meet-sun][data-value="' + theme + '"]').tap();
  return page;
}
const enter = (p) => p.locator('[data-action=meet-public]').tap();
const count = (p, n) =>
  p.waitForFunction((n) => document.getElementById('progress')?.textContent === n + '/20', n);
const act = (p, a) =>
  p
    .locator('[data-action="' + a + '"]:visible')
    .last()
    .tap();
try {
  const one = await game('Арка', 3),
    two = await game('Лёд', 0);
  await enter(one);
  await count(one, 1);
  await enter(two);
  await Promise.all([count(one, 2), count(two, 2)]);
  await act(two, 'exit');
  assert.equal((await two.locator('.meetRoomCode').innerText()).trim(), key);
  assert.equal((await two.locator('.leaveBtn').innerText()).trim(), 'Покинуть встречу');
  await act(two, 'continue-online');
  await act(two, 'meet-chat');
  await act(two, 'meet-fast');
  await one.locator('#meetAlert').waitFor();
  await act(one, 'meet-chat');
  await one.locator('#chatLog span').getByText('Красиво!', { exact: true }).waitFor();
  await act(one, 'continue-online');
  await act(two, 'continue-online');
  console.log('Public meet with isolated code, same room and chat OK');
  const three = await game('Иней', 2);
  await enter(three);
  await Promise.all([one, two, three].map((p) => count(p, 3)));
  if (crowd) {
    other = await icePage(browser, base, errors, key, http);
    await fillSeats(other, key, 20, (n) => count(one, n));
    await full(20);
  }
  await Promise.all(
    [one, two, three].map((p) =>
      p.evaluate(() => {
        const el = document.getElementById('goLights');
        const mark = new MutationObserver(() => {
          if (el.dataset.step === '5') {
            window.greenTime = Date.now();
            mark.disconnect();
          }
        });
        mark.observe(el, { attributes: true, attributeFilter: ['data-step'] });
      })
    )
  );
  await act(one, 'exit');
  await act(one, 'meet-signal');
  const wave = await Promise.all(
    [one, two, three].map(async (p) => {
      await p.locator('#goLights[data-step="2"]:visible').waitFor();
      await p.locator('#goLights[data-step="5"]:visible').waitFor();
      assert.equal(await p.locator('#gear').innerText(), 'P');
      return p.evaluate(() => window.greenTime);
    })
  );
  const lag = Math.max(...wave) - Math.min(...wave);
  assert.ok(lag < 750);
  console.log('Voluntary signal shown. All cars still parked. Green spread', lag, 'ms');
  await act(two, 'mic');
  if (http || firstHttp) assert.equal(await two.evaluate(() => testMics.length), 0);
  else await three.waitForFunction(() => document.querySelector('[data-radio]')?.currentTime > 0);
  await act(two, 'meet-list');
  const mute = (p) => p.locator('.meetPerson').filter({ hasText: 'Иней' }).locator('[data-action=meet-mute]');
  await mute(two).tap();
  await act(two, 'continue-online');

  // Emulate a host whose graphics thread no longer receives animation frames.
  await one.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, value: true }));
  await act(three, 'meet-list');
  const moving = three.locator('#range1');
  await moving.waitFor();
  await two.keyboard.down('w');
  await two.waitForFunction(() => Number(document.getElementById('kmh').textContent) > 52);
  await two.keyboard.down('a');
  await two.waitForFunction(
    () => Number(document.getElementById('total').textContent.replace(/\D/g, '')) > 80
  );
  await three.waitForFunction(() => parseInt(document.querySelector('#range1')?.textContent) > 32);
  await two.keyboard.up('w');
  await two.keyboard.up('a');
  await act(three, 'continue-online');
  await one.evaluate(() => delete document.hidden);
  console.log('Host render suspended, other drivers still receive motion');

  await act(one, 'exit');
  await act(one, 'leave');
  await one.locator('.home').waitFor();
  await Promise.all([two, three].map((p) => p.locator('.regroup').waitFor()));
  await Promise.all([two, three].map((p) => count(p, crowd ? 19 : 2)));
  await full(19);
  await Promise.all([two, three].map((p) => leftVoice(p)));
  assert.equal(await two.evaluate(() => testMics.length), http || firstHttp ? 0 : 1);
  const [credits, score] = await two.evaluate(() => [
    JSON.parse(localStorage.getItem('baltym-drift-v1')).credits,
    JSON.parse(localStorage.getItem('baltym-results-v1')).local['4-online'],
  ]);
  assert.ok(score.points > 40 && score.runs === 1 && credits === 650 + Math.floor(score.points / 10));
  await act(two, 'exit');
  assert.equal((await two.locator('.meetRoomCode').innerText()).trim(), key);
  await two
    .locator('.meetPause')
    .getByText(/Ты ведущий/)
    .waitFor();
  await act(two, 'meet-list');
  assert.equal(await mute(two).getAttribute('aria-pressed'), 'true');
  await mute(two).tap();
  await act(two, 'continue-online');
  await act(three, 'meet-chat');
  await act(three, 'meet-fast');
  await two.locator('#meetAlert').waitFor();
  await act(three, 'continue-online');
  console.log('New leader, same public code, credits, local mute, fresh chat, released mic OK');

  // Abrupt tab closure also leaves a working rally and allows a new arrival.
  if (other) {
    await other.evaluate(() => Ice.stop());
    await count(two, 2);
  }
  await two.close();
  await three.locator('.regroup').waitFor();
  await count(three, 1);
  await act(three, 'exit');
  await three
    .locator('.meetPause')
    .getByText(/Ты ведущий/)
    .waitFor();
  await act(three, 'continue-online');
  const four = await game('Озеро', 1);
  await enter(four);
  await Promise.all([three, four].map((p) => count(p, 2)));
  await act(three, 'exit');
  await act(three, 'leave');
  await four.locator('.regroup [data-action="close"].secondary').tap();
  await four.locator('.home').waitFor();
  await four.waitForTimeout(1700);
  assert.equal(await four.locator('.window:visible, #kmh:visible, .warning:visible').count(), 0);
  assert.equal(await four.locator('body').getAttribute('data-screen'), 'home');
  assert.deepEqual(errors, []);
  console.log('Tab closure, replacement, new visitor, cancel rejoin and no unwanted reconnect OK');
} catch (err) {
  if (other)
    console.log(
      await other
        .evaluate(() => Ice.report().map((c) => c.error || [c.slot, c.live, c.roster, c.fresh]))
        .catch(() => [])
    );
  throw err;
} finally {
  await other?.evaluate(() => Ice.stop()).catch(() => {});
  await browser.close();
}
