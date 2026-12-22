import { returning } from './returning.mjs';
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
const here = process.argv.includes('--here');
const direct = process.argv.includes('--direct');
const guest3d = process.argv.includes('--3d');
const interrupt = process.argv.includes('--interrupt');
let dropped = 0;
let attempts = 0;
let failedEntries = 0;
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
const mobile = ios
  ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.3 Mobile/15E148 Safari/604.1'
  : 'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36';
const mobileRoot = base.startsWith('http://127.0.0.1') ? 'https://baltym.test/game/' : base;
const errors = [];
const launchRequests = new WeakMap();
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
    userAgent: imitateApp && role !== 'messenger' ? ua : mobile,
  });
  p.setDefaultTimeout(45000);
  if (role === 'messenger' && !wk) {
    const launches = [];
    launchRequests.set(p, launches);
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Page.enable');
    cdp.on('Page.frameRequestedNavigation', ({ url }) => {
      if (/^(intent|x-safari-https):/.test(url)) launches.push(url);
    });
  }
  if (role === 'host' && process.argv.includes('--away')) await p.clock.install({ time: new Date() });
  // Storage denial also prevents reading the test-only opt-out setting.
  // Never let a simulated visitor write to the real leaderboard.
  await p.route('**/api/v1*', (r) => r.abort());
  if (interrupt && role === 'guest') {
    await p.route('**/api/radio', (r) => {
      const data = r.request().postDataJSON();
      if (data?.op === 'guest' && dropped === 0 && data.frames?.[2]?.some((m) => m.op === 'talk')) {
        dropped++;
        return r.abort();
      }
      return r.continue();
    });
  }
  if (mocked || (role === 'messenger' && mobileRoot !== base))
    await p.route(mobileRoot + '**', async (route) => {
      const target = new URL(route.request().url().slice(mobileRoot.length), base).href;
      await route.fulfill({ response: await route.fetch({ url: target }) });
    });
  if (role === 'preview')
    p.on('console', (m) => {
      if (m.type() === 'error' && !/Failed to load|Launch.*scheme|No longer/.test(m.text()))
        console.log('Preview', m.text().slice(0, 256));
    });
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(role, e.stack?.slice(0, 365));
  });
  await p.addInitScript(
    ({ block, mask, imitateApp, role, ios }) => {
      if (window !== top) return;
      if (role === 'messenger') {
        // Main Telegram browsers may identify exactly like Safari/Chrome.
        if (ios)
          Object.defineProperty(window, 'webkit', {
            value: {
              messageHandlers: {
                performAction: {},
                contentInterface: {},
                blobInterface: {},
              },
            },
          });
        else Object.defineProperty(window, 'TelegramWebviewProxy', { value: {} });
      }
      // Dummy boot links must never send a join to any live room.
      if (role === 'preview') Object.defineProperty(navigator, 'onLine', { value: false });
      if (role === 'guest')
        localStorage.setItem('baltym-drift-v1', JSON.stringify({ name: 'Штурман', enrolled: true }));
      window.micRequests = 0;
      if (navigator.mediaDevices)
        navigator.mediaDevices.getUserMedia = async () => {
          window.micRequests++;
          throw Error('Automatic microphone request');
        };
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
      if (mask === 'context') {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          const gl = original.call(this, type, ...args);
          if (this.id === 'lake' && type === 'webgl2' && gl) {
            gl.getExtension = () => {
              throw new Error('Broken mobile context');
            };
          }
          return gl;
        };
      }
      if (block) {
        window.RTCPeerConnection = undefined;
        window.webkitRTCPeerConnection = undefined;
      }
    },
    { block: method !== 'auto' && (role === 'guest' || down), mask, imitateApp, role, ios }
  );
  if (mask === 'three') await p.route(/\/three-[^\/]*\.js/, (r) => r.abort());
  if (mask === 'quick') await p.route(/\/three-[^\/]*\.js/, () => {});
  if (mask === 'wait')
    await p.route(/\/three-[^\/]*\.js/, async (r) => {
      await new Promise((resolve) => setTimeout(resolve, 8100));
      await r.fallback();
    });
  if (mask === 'entry')
    await p.route(/\/index-[^\/]*\.js/, (r) => {
      failedEntries++;
      return r.abort();
    });
  if (mask === 'retry')
    await p.route(/\/index-[^\/]*\.js/, (r) =>
      ++attempts === 1 ? r.fulfill({ status: 503, body: 'Unavailable' }) : r.fallback()
    );
  if (mask === 'slow') await p.route(/lake\.webp/, () => {});
  if (mask === 'css') await p.route(/\.css(\?|$)/, () => {});
  if (method !== 'auto' && (role === 'guest' || down)) {
    await p.route(/peerjs\.com/, (r) => r.abort());
    if (!wk) await p.routeWebSocket(method === 'http' ? /.*/ : /peerjs\.com/, (ws) => ws.close());
  }
  if (!imitateApp) await returning(p);
  await p.goto(path, { waitUntil: 'commit' });
  return p;
}
async function handoffLink(p, link) {
  await p.locator('#arrival-here').waitFor();
  assert.equal(new URL(p.url()).searchParams.get('via'), 'browser');
  const other = await p.locator('#arrival-open').getAttribute('href');
  if (launchRequests.has(p)) assert.deepEqual(launchRequests.get(p), [other]);
  const target = link + '&via=browser';
  if (ios) assert.equal(other, 'x-safari-' + target);
  else {
    assert.equal(other.split('#')[0], target.replace('https:', 'intent:'));
    assert.ok(other.includes('package=com.android.chrome;'));
    assert.ok(other.includes('S.browser_fallback_url=' + encodeURIComponent(target) + ';'));
  }
  assert.equal(await p.locator('script[type=module],.netWait,#roomForm').count(), 0);
  assert.equal(
    await p.evaluate(() => performance.getEntriesByType('resource').some((x) => x.name.includes('/assets/'))),
    false
  );
  return target;
}
// A messenger may expose neither storage nor a previous browser
// profile. Confirm the first-visit form before expecting the invitation.
async function enrollEmbedded(p) {
  await p
    .locator('.welcome')
    .waitFor({ timeout: 26000 })
    .catch(async (e) => {
      console.log('Entry state', await p.evaluate(() => document.body.innerText.slice(0, 320)));
      throw e;
    });
  await p.locator('#nickname').fill('Штурман');
  await p.locator('#pilotCountry').selectOption('KZ');
  await p.locator('#pilotPublish').selectOption('off');
  await p.locator('#pilotForm [type=submit]').tap();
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
    for (const scenario of [
      'entry',
      'retry',
      'css',
      'three',
      'canvas',
      'context',
      'old',
      'quick',
      'wait',
      'slow',
    ]) {
      if (process.argv.some((s) => s.startsWith('--only=')) && !process.argv.includes('--only=' + scenario))
        continue;
      const p = await open(
        'preview',
        scenario === 'old' ? url + '#room=RACER3&meet=1' : link,
        true,
        scenario
      );
      await handoffLink(p, link);
      if (scenario === 'entry') await shot(p, 'handoff');
      await p.locator('#arrival-here').tap();
      const playing = link + '&play=1';
      if (scenario === 'entry' || scenario === 'css') {
        if (scenario === 'entry') {
          await p.locator('#arrival-retry').waitFor();
          assert.equal(failedEntries, 2);
          assert.equal(p.url(), playing);
        }
        await p.locator('#arrival-open').waitFor();
        await p.locator('#arrival-copy').tap();
        await p.locator('#arrival-link').waitFor();
        assert.match(
          await p.locator('#arrival-open').getAttribute('href'),
          ios ? /^x-safari-https:/ : /^intent:/
        );
        assert.equal(await p.locator('#arrival-link').inputValue(), link);
        await shot(p, scenario);
      } else {
        if (scenario === 'quick' || scenario === 'wait') {
          await p.locator('#arrival-lite').waitFor();
          await shot(p, scenario + '-options');
          if (scenario === 'quick') await p.locator('#arrival-lite').tap();
        }
        await enrollEmbedded(p);
        await p.locator('#roomCode').waitFor();
        if (scenario === 'retry') {
          assert.equal(attempts, 2);
          assert.equal(p.url(), playing);
        }
        if (scenario === 'quick') assert.equal(p.url(), playing);
        assert.equal(await p.locator('#roomCode').inputValue(), 'RACER3');
        assert.equal(
          await p.locator('body.lightMode').count(),
          ['three', 'canvas', 'context', 'quick'].includes(scenario) ? 1 : 0
        );
        await press(p, 'copy-invite');
        assert.equal(await p.locator('.copyManually').inputValue(), link);
        await shot(p, scenario);
        await press(p, 'close');
        assert.equal(new URL(p.url()).search, scenario === 'context' ? '?lite=1' : '');
        assert.equal(new URL(p.url()).hash, '');
      }
      console.log(scenario, 'OK');
      await p.close();
    }
  } else {
    const host = await open(
      'host',
      url + (race ? '' : '#meet'),
      false,
      process.argv.includes('--away') || process.argv.includes('--light') ? 'canvas' : ''
    );
    if (race) {
      await press(host, 'online');
      await press(host, 'online-code');
    }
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
    if (process.argv.includes('--away')) {
      assert.ok(down && !wk && base.startsWith('http://127.0.0.1'));
      // Simulate a phone suspending the host while its share sheet is up.
      // Resume after the relay lease has expired. The old URL must still work.
      await host.clock.pauseAt(new Date(await host.evaluate(() => Date.now() + 600)));
      await new Promise((resolve) => setTimeout(resolve, 20300));
      const reopened = host.waitForResponse(
        (res) =>
          res.url().endsWith('/api/radio') &&
          res.request().postDataJSON()?.op === 'open' &&
          res.status() === 200,
        { timeout: 9000 }
      );
      await host.clock.resume();
      await reopened;
      assert.equal((await host.locator(race ? '.bigCode' : '.meetRoomCode').innerText()).trim(), code);
      console.log('Kept original invite after 20 s suspension');
    }
    if (!race) await press(host, 'continue-online');
    let target = share.url,
      messenger;
    if (!here && !direct) {
      // Simulate the OS opening the HTTPS target in another browser. Leave
      // the first view open to prove it never joins on behalf of the guest.
      const source = share.url.replace(base, mobileRoot);
      messenger = await open('messenger', source, true, 'canvas');
      target = (await handoffLink(messenger, source)).replace(mobileRoot, base);
      await shot(messenger, 'handoff');
      await messenger.locator('#arrival-prefs summary').tap();
      await shot(messenger, 'prefs');
      await messenger.reload({ waitUntil: 'commit' });
      await handoffLink(messenger, source);
    }
    const at = performance.now();
    const guest = await open('guest', target, here, guest3d ? '' : 'canvas');
    if (here && url.startsWith('https:')) {
      await handoffLink(guest, share.url);
      await guest.locator('#arrival-here').tap();
    }
    if (here) await enrollEmbedded(guest);
    await ready(guest);
    console.log(
      'Automatic join',
      race ? 'race' : 'arena',
      here ? 'embedded' : direct ? 'browser' : 'handoff',
      Math.round(performance.now() - at),
      'ms'
    );
    assert.equal(await guest.locator('#roomForm').count(), 0);
    assert.equal(await guest.evaluate(() => window.micRequests), 0);
    if (messenger) await handoffLink(messenger, share.url.replace(base, mobileRoot));
    assert.equal(await guest.locator('body.lightMode').count(), guest3d ? 0 : 1);
    await guest.waitForTimeout(340);
    await shot(guest, 'guest');
    await guest.setViewportSize({ width: 812, height: 375 });
    await guest.waitForTimeout(290);
    await shot(guest, 'guest-wide');
    if (method !== 'auto') {
      if (race) await guest.locator('.radioLabel').filter({ hasText: 'без голоса' }).waitFor();
      else await guest.locator('[data-action=mic]').first().waitFor();
    }
    if (race) {
      await host.locator('.roomRow b').nth(1).waitFor();
      assert.equal((await guest.locator('.bigCode').innerText()).trim(), code);
      assert.equal(await host.locator('.roomRow b').count(), 2);
      if (!here) assert.ok((await host.locator('.drivers').textContent()).includes('Штурман'));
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
      if (interrupt) {
        assert.equal(dropped, 1);
        await host.waitForTimeout(850);
        assert.equal(await host.locator('#chatLog').getByText('Всем привет!').count(), 1);
        console.log('Recovered a missed chat packet exactly once');
      }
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
    assert.equal(new URL(guest.url()).search, '');
    if (!race) await host.waitForFunction(() => document.querySelector('#progress')?.textContent === '1/20');
    else await host.waitForFunction(() => document.querySelectorAll('#rank div').length === 1);
    console.log('Left cleanly');
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
