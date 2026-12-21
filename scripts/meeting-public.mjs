// Test the public-room takeover path with a random invitation. Substitute
// the rendezvous code *before* loading the game, so no tester can ever send
// a message, a voice call or a state update to an actual public gathering.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { roomCode } from '../src/netcode.js';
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
    '--disable-backgrounding-occluded-windows',
  ],
});
const key = roomCode();
assert.notEqual(key, PUBLIC_CODE);
const errors = [];
async function game(name, theme) {
  const page = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
    viewport: { width: 720, height: 365 },
  });
  page.setDefaultTimeout(21000);
  page.on('pageerror', (e) => errors.push(e.message));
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
  await page.goto(base + '#meet');
  await page.locator('#netName').fill(name);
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
  for (const p of [two, one]) {
    await act(p, 'exit');
    await act(p, 'leave');
    await p.locator('.home').waitFor();
  }
  assert.deepEqual(errors, []);
  console.log('Public meet flow with isolated code. One host, same room, chat, exit OK');
} finally {
  await browser.close();
}
