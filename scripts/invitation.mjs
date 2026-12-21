// Exercise the actual share button in a private room. Never post to a
// messenger, touch the real clipboard, connect to the public plaza or send scores.
import { chromium, webkit } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { CODE } from '../src/netcode.js';
const base = process.argv[2] || 'http://127.0.0.1:4175/';
const mocked = base.startsWith('http://127.0.0.1') && process.argv.includes('--boot');
const url = mocked ? 'https://baltym.test/game/' : base;
const wk = process.argv.includes('--webkit');
const shots = process.argv.includes('--shots');
const down = process.argv.includes('--blocked');
const ios = process.argv.includes('--ios') || wk;
const method = process.argv.includes('--server')
  ? 'server'
  : process.argv.includes('--http')
    ? 'http'
    : 'auto';
const race = process.argv.includes('--race');
const b = await (wk ? webkit : chromium).launch(
  wk
    ? {}
    : {
        channel: process.env.BALTYM_CHROME,
        args: [
          '--disable-background-timer-throttling',
          '--disable-renderer-backgrounding',
          '--disable-backgrounding-occluded-windows',
        ],
      }
);
const model = ios ? 'ios' : 'android';
const ua = ios
  ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Telegram-iOS/11.0'
  : 'Mozilla/5.0 (Linux; Android 11; Mobile; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/105.0.5195.136 Mobile Safari/537.36 Telegram-Android/11.6';
const errors = [];
if (shots) await mkdir('qa', { recursive: true });
const shot = async (p, id) => {
  if (shots) await p.screenshot({ path: 'qa/inv-' + model + '-' + id + '.jpg', quality: 92 });
};
const press = (p, id) =>
  p
    .locator('[data-action="' + id + '"]:visible')
    .last()
    .tap();
async function open(role, path, imitateApp = false, mask = '') {
  const p = await b.newPage({
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    viewport: imitateApp ? { width: 390, height: 735 } : { width: 844, height: 390 },
    ...(imitateApp ? { userAgent: ua } : {}),
  });
  p.setDefaultTimeout(23500);
  if (mocked)
    await p.route(url + '**', async (route) => {
      const target = new URL(route.request().url().slice(url.length), base).href;
      await route.fulfill({ response: await route.fetch({ url: target }) });
    });
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(role, e.stack?.slice(0, 365));
  });
  await p.addInitScript(
    ({ block, mask, imitateApp }) => {
      if (window !== top) return;
      Object.defineProperty(navigator, 'share', {
        value(opts) {
          window.invitation = opts;
          return Promise.resolve();
        },
      });
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
      localStorage.setItem(
        'baltym-results-v1',
        JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
      );
      if (imitateApp) {
        const denied = () => {
          throw new DOMException('Storage denied', 'SecurityError');
        };
        for (const prop of ['localStorage', 'indexedDB'])
          Object.defineProperty(window, prop, { get: denied });
        Object.defineProperty(navigator, 'serviceWorker', { get: denied });
        Object.defineProperty(window, 'AudioContext', {
          value: class {
            constructor() {
              denied();
            }
          },
        });
        Object.defineProperty(CanvasRenderingContext2D.prototype, 'roundRect', { value: undefined });
        Object.defineProperty(Array.prototype, 'at', { value: undefined });
      }
      if (mask === 'canvas') Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined });
      if (block) {
        window.RTCPeerConnection = undefined;
        window.webkitRTCPeerConnection = undefined;
      }
    },
    { block: method !== 'auto' && (role === 'guest' || down), mask, imitateApp }
  );
  if (mask === 'three') await p.route(/\/three-[^\/]*\.js/, (r) => r.abort());
  if (mask === 'entry') await p.route(/\/index-[^\/]*\.js/, (r) => r.abort());
  if (mask === 'slow') await p.route(/lake\.webp/, () => {});
  if (mask === 'css') await p.route(/\.css(\?|$)/, () => {});
  if (method !== 'auto' && (role === 'guest' || down)) {
    await p.route(/peerjs\.com/, (r) => r.abort());
    if (!wk) await p.routeWebSocket(method === 'http' ? /.*/ : /peerjs\.com/, (ws) => ws.close());
  }
  await p.goto(path, { waitUntil: 'commit' });
  return p;
}
const ready = async (p) => {
  await p
    .locator('.warning,' + (race ? '.lobby' : '#kmh'))
    .first()
    .waitFor();
  if (await p.locator('.warning').count()) throw Error(await p.locator('.warning').first().innerText());
};
try {
  if (process.argv.includes('--boot')) {
    const link = url + '?room=RACER3&meet=1';
    for (const scenario of ['entry', 'css', 'three', 'canvas', 'old', 'slow']) {
      const p = await open(
        'preview',
        scenario === 'old' ? url + '#room=RACER3&meet=1' : link,
        true,
        scenario
      );
      if (scenario === 'entry' || scenario === 'css') {
        await p.locator('#arrival-open').waitFor();
        await p.locator('#arrival-copy').tap();
        await p.locator('#arrival-link').waitFor();
        assert.match(
          await p.locator('#arrival-open').getAttribute('href'),
          ios ? /^x-safari-https:/ : /^intent:/
        );
        assert.equal(await p.locator('#arrival-link').inputValue(), link);
        if (scenario === 'entry') await p.locator('#arrival-retry').waitFor();
        await shot(p, scenario);
      } else {
        await p.locator('#roomCode').waitFor();
        assert.equal(await p.locator('#roomCode').inputValue(), 'RACER3');
        assert.equal(
          await p.locator('body.lightMode').count(),
          ['three', 'canvas'].includes(scenario) ? 1 : 0
        );
        await press(p, 'copy-invite');
        assert.equal(await p.locator('.copyManually').inputValue(), link);
        await shot(p, scenario);
        await press(p, 'close');
        assert.equal(new URL(p.url()).search, '');
        assert.equal(new URL(p.url()).hash, '');
      }
      console.log(scenario, 'OK');
      await p.close();
    }
  } else {
    const host = await open('host', url + (race ? '' : '#meet'));
    if (race) await press(host, 'online');
    await host.locator('#netName').fill('Лидер');
    await press(host, race ? 'host' : 'meet-private');
    await ready(host);
    if (!race) await press(host, 'exit');
    const code = (await host.locator(race ? '.bigCode' : '.meetRoomCode').innerText()).trim();
    assert.match(code, CODE);
    await press(host, 'invite');
    const share = await host.evaluate(() => window.invitation);
    assert.equal(share.url, url + '?room=' + code + (race ? '' : '&meet=1'));
    assert.ok(share.text.includes(code));
    if (!race) await press(host, 'continue-online');
    const guest = await open('guest', share.url, true, 'canvas');
    await guest.locator('#roomCode').waitFor();
    assert.equal(await guest.locator('#roomCode').inputValue(), code);
    assert.ok(await guest.locator('body.lightMode').count());
    await guest.locator('#netName').fill('Пилот');
    await guest.waitForTimeout(340);
    await shot(guest, 'guest');
    await guest.setViewportSize({ width: 812, height: 375 });
    await guest.waitForTimeout(290);
    await shot(guest, 'guest-wide');
    const at = performance.now();
    await guest.locator('#roomForm [type=submit]').tap();
    await ready(guest);
    console.log('joined', race ? 'race' : 'arena', method, Math.round(performance.now() - at), 'ms');
    if (race) {
      await host.locator('.roomRow b').nth(1).waitFor();
      await press(host, 'launch');
      for (const p of [host, guest]) await p.locator('#kmh').waitFor();
    } else {
      for (const p of [host, guest])
        await p.waitForFunction(() => document.querySelector('#progress')?.textContent === '2/20');
      await press(guest, 'meet-chat');
      await guest.locator('[data-action=meet-fast]').first().tap();
      await host.locator('#meetAlert').waitFor();
      await press(host, 'meet-chat');
      await host.locator('#chatLog').getByText('Всем привет!').waitFor();
      for (const p of [host, guest]) await press(p, 'continue-online');
    }
    await shot(guest, 'onice');
    await guest.keyboard.down('w');
    await guest.waitForFunction(() => Number(document.querySelector('#kmh')?.textContent) > 29);
    await guest.keyboard.up('w');
    await shot(guest, 'drive');
    if (!race) {
      await press(host, 'meet-list');
      await host.waitForFunction(() => parseInt(document.querySelector('#range1')?.textContent) > 10);
      console.log('Remote driver moved', await host.locator('#range1').textContent());
      await press(host, 'continue-online');
    } else assert.equal(await guest.locator('#rank div').count(), 2);
    await press(guest, 'exit');
    await press(guest, 'leave');
    await guest.locator('.home').waitFor();
    if (!race) await host.waitForFunction(() => document.querySelector('#progress')?.textContent === '1/20');
    else await host.waitForFunction(() => document.querySelectorAll('#rank div').length === 1);
    console.log('Left cleanly');
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
