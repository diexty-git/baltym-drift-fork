// Private disposable room. No real audio devices, public messages or scores.
import { chromium } from '@playwright/test';
import { icePage, fillSeats } from './ice-page.mjs';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { setupVoice, leftVoice } from './voice-check.mjs';
import { PLAZA_SIZE, VOICES } from '../src/plaza.js';
import { CODE } from '../src/netcode.js';
const url = process.argv[2] || 'http://127.0.0.1:4175/';
const shots = process.argv.includes('--shots');
const relayVoice = process.argv.includes('--relay-voice');
if (relayVoice) assert.ok(['127.0.0.1', 'localhost'].includes(new URL(url).hostname));
const quick = process.argv.includes('--quick');
const count = quick ? 6 : PLAZA_SIZE;
if (shots) await mkdir('qa', { recursive: true });
const b = await chromium.launch({
  channel: process.env.BALTYM_CHROME,
  headless: true,
  args: [
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--mute-audio',
  ],
});
const errors = [],
  games = [];
const action = (p, id, v) =>
  p
    .locator('[data-action="' + id + '"]' + (v == null ? '' : '[data-value="' + v + '"]') + ':visible')
    .last()
    .tap();
const ready = async (p) => {
  await p.locator('#kmh,.warning').first().waitFor({ timeout: 24000 });
  if (await p.locator('.warning').count()) throw Error(await p.locator('.warning').innerText());
};
async function page(i, hash = '#meet') {
  const p = await b.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: i === 0 && shots ? 1.75 : 1,
  });
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => {
    console.log('PAGE', i, e.stack.slice(0, 345));
    errors.push(e.message);
  });
  p.on('console', (m) => {
    if (m.type() === 'error' && !/favicon/.test(m.text())) console.log('ERR', i, m.text().slice(0, 150));
  });
  await p.addInitScript((i) => {
    if (window !== top) return;
    localStorage.setItem(
      'baltym-results-v1',
      JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
    );
    localStorage.setItem(
      'baltym-drift-v1',
      JSON.stringify({
        enrolled: true,
        name: i === 1 ? 'Юля' : 'Пилот',
        model: i % 3,
        settings: { quality: i ? 'low' : 'auto', sound: i === 0 },
      })
    );
    window.timings = [];
    function frame(t) {
      window.timings.push(t);
      if (window.timings.length > 540) window.timings.shift();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }, i);
  p.on('websocket', (ws) => {
    if (ws.url().includes('peerjs'))
      ws.on('close', () => {
        if (!p.isClosed()) console.log('signalling socket closed', i);
      });
  });
  if (relayVoice)
    await p.addInitScript(() => {
      window.WebSocket = undefined;
    });
  await setupVoice(p);
  await p.goto(url + hash, { waitUntil: 'domcontentloaded' });
  if (!hash.startsWith('#room=')) await p.locator('#netName').fill(['Север', 'Юля', 'Рыжий'][i] || 'Гость');
  games.push(p);
  return p;
}
const shot = async (p, name) => {
  if (shots) {
    await p.waitForTimeout(300);
    await p.screenshot({ path: 'qa/meet-' + name + '.jpg', quality: 94 });
  }
};
const size = (p, n) =>
  p.waitForFunction((n) => document.querySelector('#progress')?.textContent === n + '/20', n, {
    timeout: 20000,
  });
const audio = (p, n) =>
  p.waitForFunction(
    (n) => {
      const els = Array.from(document.querySelectorAll('[data-radio]'));
      return els.length === n && els.every((a) => !a.paused && a.currentTime > 0.08 && a.readyState >= 2);
    },
    n,
    { timeout: 22000 }
  );
const drive = (p, gas) => p.keyboard[gas ? 'down' : 'up']('w');
async function join(i, code) {
  const p = await page(i, i === 1 ? '#room=' + code + '&meet=1' : '#meet');
  if (i !== 1) {
    await p.locator('#roomCode').fill(code.toLowerCase());
    await p.locator('#roomForm button[type=submit]').tap();
  }
  await ready(p);
  return p;
}
let thin;
try {
  const host = await page(0);
  await action(host, 'meet-sun', process.argv.includes('--night') ? 3 : 2);
  await action(host, 'meet-private');
  await ready(host);
  assert.equal(await host.locator('#gear').innerText(), 'P');
  await action(host, 'exit');
  const code = (await host.locator('.meetRoomCode').innerText()).trim();
  assert.match(code, CODE);
  await shot(host, 'invitation');
  await action(host, 'continue-online');
  const guest = await join(1, code);
  await size(host, 2);
  await action(host, 'meet-chat');
  await host.locator('#chatText').fill('Привет! <i>Лёд</i>  красивый');
  await host.locator('#chatForm button').tap();
  await guest.locator('#meetAlert').waitFor();
  assert.equal(await guest.locator('#meetAlert').innerText(), '1');
  await guest.keyboard.press('t');
  await guest.locator('#chatLog').getByText('Привет! <i>Лёд</i> красивый', { exact: true }).waitFor();
  assert.equal(await guest.locator('#chatLog i').count(), 0);
  await action(guest, 'meet-fast', 1);
  await host.locator('#chatLog').getByText('В пару?', { exact: true }).waitFor();
  await shot(guest, 'chat');
  await guest.setViewportSize({ width: 390, height: 844 });
  await shot(guest, 'chat-mobile');
  await action(guest, 'meet-list');
  await shot(guest, 'list-mobile');
  await action(guest, 'meet-scale', 1);
  await shot(guest, 'bays-mobile');
  await action(guest, 'meet-mute', 0);
  await host.waitForTimeout(720);
  await action(host, 'meet-fast', 2);
  await host.locator('#chatLog').getByText('Жду на стоянке', { exact: true }).waitFor();
  await action(guest, 'meet-chat');
  assert.equal(await guest.locator('#chatLog').getByText('Жду на стоянке').count(), 0);
  await action(guest, 'meet-list');
  await action(guest, 'meet-mute', 0);
  await action(guest, 'meet-find', 0);
  await guest.setViewportSize({ width: 844, height: 390 });
  await action(host, 'continue-online');
  console.log('Private guest, quick replies, plain text, local mute and map pin OK');
  await action(host, 'mic');
  await audio(guest, 1);
  assert.equal(await guest.evaluate(() => testMics.length), 0);
  await drive(host, true);
  await host.waitForFunction(() => +document.querySelector('#kmh').textContent >= 36);
  const third = await join(2, code);
  await audio(third, 1);
  await drive(host, false);
  await action(host, 'meet-chat');
  await host.waitForFunction(() => document.querySelector('#gear')?.textContent === 'P', null, {
    timeout: 14500,
  });
  await action(host, 'continue-online');
  await action(host, 'recover');
  await size(guest, 3);
  await shot(host, 'trio');
  await host.setViewportSize({ width: 320, height: 568 });
  await shot(host, 'narrow');
  await action(host, 'camera');
  await action(host, 'camera');
  await action(host, 'camera');
  await shot(host, 'narrow-cabin');
  await host.setViewportSize({ width: 568, height: 320 });
  await shot(host, 'small-cabin');
  await action(host, 'camera');
  await host.setViewportSize({ width: 844, height: 390 });
  await action(guest, 'mic');
  await audio(third, 2);
  console.log('Late join during a drive, audio, chat brake, park OK');
  thin = await icePage(b, url, errors);
  if (relayVoice)
    await thin.evaluate(() => {
      window.WebSocket = undefined;
    });
  await fillSeats(thin, code, count, (n) => size(host, n));
  await Promise.all(games.map((p) => size(p, count)));
  await thin.waitForFunction(
    (n) => Ice.report().every((c) => c.received === n - 1 && c.roster === n),
    count,
    { timeout: 15000 }
  );
  const list = await thin.evaluate(() => Ice.report());
  if (relayVoice) assert.ok(list.every((c) => c.route === 'relay'));
  assert.equal(new Set(list.map((c) => c.slot)).size, count - 3);
  assert.equal(new Set(list.map((c) => [c.x, c.z].join(','))).size, count - 3);
  console.log(
    count,
    'participants, 3 rendered,',
    list.length,
    'headless, each headless received',
    count - 1,
    'other drivers,',
    list.filter((c) => c.route === 'relay').length,
    'on fallback'
  );
  await shot(host, 'full');
  await action(host, 'meet-look');
  await shot(host, 'panorama');
  await host.mouse.move(392, 199);
  await host.mouse.wheel(0, -145);
  await shot(host, 'zoom');
  await host.keyboard.press('o');
  await host.mouse.move(435, 189);
  await host.mouse.down();
  await host.mouse.move(550, 199, { steps: 10 });
  await host.mouse.up();
  await shot(host, 'orbit');
  await host.locator('.openRadar').tap();
  await host.waitForFunction((n) => document.querySelectorAll('.meetPerson').length === n, count);
  await shot(host, 'list');
  await action(host, 'meet-scale', 1);
  await shot(host, 'bays');
  await action(host, 'continue-online');
  await action(third, 'mic');
  await audio(guest, 2);
  await thin.evaluate(() => Ice.mic(0));
  await Promise.all(games.map((p) => audio(p, VOICES - 1)));
  await thin.waitForFunction(
    (n) => Ice.report().every((c, i) => c.sources === n && c.listening === n - (i === 0 ? 1 : 0)),
    VOICES,
    { timeout: 28000 }
  );
  await thin.evaluate(() => Ice.mic(1));
  assert.ok(await thin.evaluate(() => Ice.report()[1].notice?.includes('заняты') && testMics.length === 1));
  console.log('Four simultaneous synthetic speakers, each listener receives four streams. Fifth mic blocked');
  await thin.evaluate(() => Ice.mic(0));
  await Promise.all(games.map((p) => action(p, 'mic')));
  await Promise.all(games.map((p) => audio(p, 0)));
  await thin.evaluate(() => Ice.chat(0, 'Встретимся на змейке'));
  await guest.locator('#meetAlert').waitFor();
  await action(guest, 'meet-chat');
  await guest.locator('#chatLog').getByText('Встретимся на змейке', { exact: true }).waitFor();
  await action(guest, 'meet-fast', 6);
  await thin.waitForFunction(() => Ice.report().every((c) => c.last === 'Еду следом'));
  await action(guest, 'continue-online');
  if (!quick) {
    await thin.evaluate(([key, n]) => Ice.join(key, n, 1), [code, count]);
    await thin.waitForFunction(() => Ice.report().at(-1).error.includes('заняты'), null, { timeout: 23000 });
    console.log('Full venue refused participant 21');
  }
  await action(host, 'exit');
  await action(host, 'meet-list');
  host.once('dialog', (d) => d.accept());
  const slot = list[0].slot;
  await action(host, 'meet-kick', slot);
  await thin.waitForFunction(() => Ice.report()[0].error.includes('исключил'));
  await action(host, 'continue-online');
  await size(host, count - 1);
  await thin.evaluate(([key, n]) => Ice.join(key, n + 2, 1), [code, count]);
  await size(host, count);
  await thin.waitForFunction(
    ([slot, n]) => Ice.report().at(-1).slot === slot && Ice.report().at(-1).received === n - 1,
    [slot, count]
  );
  console.log('Host moderation, live replacement and fresh slot OK');
  await action(host, 'exit');
  await action(host, 'meet-signal');
  await Promise.all(
    games.map((p) => p.waitForFunction(() => document.getElementById('goLights')?.dataset.step === '2'))
  );
  await shot(host, 'red');
  await Promise.all(
    games.map((p) => p.waitForFunction(() => document.getElementById('goLights')?.dataset.step === '5'))
  );
  await shot(host, 'green');
  const times = await thin.evaluate(() =>
    Ice.report()
      .filter((c) => c.live)
      .map((c) => [c.green, c.signal, c.roundTrip, c.clockOffset])
  );
  const spread = Math.max(...times.map((t) => t[0])) - Math.min(...times.map((t) => t[0]));
  console.log('Green light spread in ms', spread, 'across', times.length, 'guest clocks');
  if (spread > 80) console.log('Signal, RTT and offset', JSON.stringify(times));
  if (relayVoice) assert.ok(spread <= 100, 'relay green lights must fit a 100 ms window in the local test');
  await thin.waitForFunction(
    () =>
      Ice.report()
        .filter((c) => c.live)
        .every((c) => c.signal === 5),
    null,
    { timeout: 125 }
  );
  assert.ok(
    await thin.evaluate(() =>
      Ice.report()
        .filter((c) => c.live)
        .every((c) => c.signal === 5 && c.metres === 0)
    )
  );
  console.log('Starter signal confirmed with ' + count + ' parked drivers');
  await thin.evaluate(() => Ice.start());
  await Promise.all(games.map((p) => drive(p, true)));
  await host.waitForFunction(() => +document.querySelector('#kmh').textContent >= 36);
  await host.keyboard.down('a');
  await guest.keyboard.down('a');
  await host.waitForTimeout(4750);
  await shot(host, 'action');
  const live = await thin.evaluate(() => Ice.report().filter((c) => c.live));
  assert.equal(live.length, count - 3);
  assert.ok(live.every((c) => c.metres > 1));
  assert.ok(live.some((c) => c.points > 1));
  assert.ok(live.every((c) => c.fresh === count - 1));
  console.log(
    'Moving field, clients scoring',
    live.filter((c) => c.points > 1).length,
    'most recent fps',
    await host.evaluate(() => Math.round(((timings.length - 1) * 1000) / (timings.at(-1) - timings[0])))
  );
  await Promise.all(games.map((p) => drive(p, false)));
  await host.keyboard.up('a');
  await guest.keyboard.up('a');
  await action(guest, 'exit');
  await action(guest, 'meet-park');
  await guest.waitForFunction(() => document.getElementById('gear')?.textContent === 'P');
  await guest.keyboard.press('l');
  await action(guest, 'meet-find', 0);
  await guest.waitForFunction(() => document.getElementById('gate')?.textContent === 'Стоянка');
  await action(third, 'exit');
  await action(third, 'leave');
  await third.locator('.home').waitFor();
  await size(host, count - 1);
  await action(host, 'exit');
  await action(host, 'leave');
  await guest.locator('.warning').filter({ hasText: 'закрыл' }).waitFor();
  await Promise.all(games.map((p) => leftVoice(p)));
  assert.deepEqual(errors, []);
  console.log('Leave, close, audio cleanup OK');
} catch (e) {
  for (const p of games)
    if (!p.isClosed()) {
      console.log('screen', await p.evaluate(() => document.body.innerText.slice(-160)).catch(() => '-'));
      await shot(p, 'fail' + games.indexOf(p)).catch(() => {});
    }
  if (thin)
    console.log(
      'clients',
      await thin
        .evaluate(() =>
          Ice.report().map(
            (c) =>
              c.error ||
              [c.slot, c.received, c.route, c.sources, c.audioCalls, c.listening, c.fresh].join('/')
          )
        )
        .catch(() => '-')
    );
  throw e;
} finally {
  await thin?.evaluate(() => Ice.stop()).catch(() => {});
  await b.close();
}
