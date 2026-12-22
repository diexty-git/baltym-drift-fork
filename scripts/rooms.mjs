import { returning } from './returning.mjs';
import { otherGame } from '../src/hosts.js';
import { setupVoice, checkVoice, drivingVoice, leftVoice } from './voice-check.mjs';
const voiceTest = process.argv.includes('--voice');
const mixed = process.argv.includes('--mixed');
const http = process.argv.includes('--http');
const light = process.argv.includes('--light');
const relayVoice = process.argv.includes('--relay-voice');
const signalLost = process.argv.includes('--signal') || relayVoice;
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
const b = await chromium.launch({
  channel: process.env.BALTYM_CHROME,
  headless: true,
  args: [
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    ...(voiceTest
      ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio']
      : []),
    '--disable-backgrounding-occluded-windows',
  ],
});
const url = process.argv[2] || 'http://127.0.0.1:4175/';
const alternate = process.argv.includes('--mirror') ? otherGame(new URL(url)) : '';
if (process.argv.includes('--mirror')) assert.ok(alternate, 'Expected one of the two published game URLs');
const pages = [],
  errors = [];
async function open(i, hash = '') {
  const p = await b.newPage({ viewport: { width: 812, height: 390 }, isMobile: true, hasTouch: true });
  p.setDefaultTimeout(39500);
  if (light)
    await p.addInitScript(() => {
      window.WebGL2RenderingContext = undefined;
    });
  if (relayVoice)
    await p.addInitScript(() => {
      window.WebSocket = undefined;
    });
  if (http || (mixed && (i === 2 || i === 4))) {
    await p.addInitScript(() => {
      window.RTCPeerConnection = undefined;
    });
    await p.routeWebSocket(/.*/, (ws) => ws.close());
  } else if (mixed && i === 3) {
    // Signalling works but all candidate pairs are unusable.
    await p.addInitScript(() => {
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor(config, ...rest) {
          super({ ...config, iceServers: [], iceTransportPolicy: 'relay' }, ...rest);
        }
      };
    });
  } else if (signalLost && i) {
    await p.routeWebSocket(/peerjs\.com/, (ws) => ws.close());
    await p.route(/peerjs\.com/, (route) => route.abort());
  }
  p.on('request', (r) => {
    if (!r.url().endsWith('/api/radio')) return;
    if (/candidate:|m=audio|ice-ufrag|ice-pwd/.test(r.postData() || '')) errors.push('Plaintext call setup');
  });
  p.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('favicon')) console.log('ERR', i, m.text().slice(0, 250));
  });
  p.on('pageerror', (e) => {
    errors.push(e);
    console.log('PAGE', e.stack?.slice(0, 450));
  });
  await p.addInitScript(() => {
    if (window !== top || localStorage.getItem('baltym-results-v1')) return;
    localStorage.setItem(
      'baltym-results-v1',
      JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
    );
  });
  if (voiceTest) await setupVoice(p);
  if (hash)
    await p.addInitScript(
      (name) => localStorage.setItem('baltym-drift-v1', JSON.stringify({ name, enrolled: true })),
      'Пилот ' + (i + 1)
    );
  await returning(p);
  const source = alternate && i % 2 ? alternate : url;
  await p.goto(source + hash, { waitUntil: 'domcontentloaded' });
  assert.equal(new URL(p.url()).origin, new URL(source).origin);
  if (!hash) {
    await p.locator('.home').waitFor();
    await p.locator('[data-action=online]').click();
    await p.locator('[data-action=online-code]').click();
    await p.locator('#netName').fill('Пилот ' + (i + 1));
  }
  pages[i] = p;
  return p;
}
async function join(i, code) {
  const p = await open(i, i === 1 ? '#room=' + code : '');
  if (i !== 1) {
    await p.locator('#roomCode').fill(code);
    await p.locator('#roomForm [type="submit"]').click();
  }
  await p.locator('.lobby,.warning').first().waitFor({ timeout: 22000 });
  if (await p.locator('.warning').count()) {
    console.log('warning', i, await p.locator('.warning').textContent());
    return false;
  }
  if (i === 1) assert.equal((await p.locator('.bigCode').innerText()).trim(), code);
  return true;
}
try {
  const host = await open(0);
  await host.locator('[data-action=host]').click();
  await host.locator('.lobby,.warning').first().waitFor({ timeout: 21000 });
  if (await host.locator('.warning').count()) throw new Error(await host.locator('.warning').textContent());
  const code = (await host.locator('.bigCode').innerText()).trim();
  console.log('Host created', code.length);
  const joined = await Promise.all([join(1, code), join(2, code), join(3, code)]);
  console.log('joined', joined);
  assert.ok(joined.every(Boolean));
  await host.locator('.drivers .roomRow b').nth(3).waitFor();
  const routes = await Promise.all(
    pages.map(async (p) => (/сервер/i.test(await p.locator('.radioLabel').innerText()) ? 'http' : 'direct'))
  );
  console.log('Room connections', routes);
  if (http) assert.deepEqual(routes, ['http', 'http', 'http', 'http']);
  if (mixed) assert.deepEqual(routes, ['direct', 'direct', 'http', 'http']);
  if (signalLost) assert.deepEqual(routes, [relayVoice ? 'http' : 'direct', 'http', 'http', 'http']);

  assert.equal(await join(4, code), false);
  assert.match(await pages[4].locator('.warning').innerText(), /места заняты/);
  await pages[4].close();
  const all = pages.slice(0, 4);
  if (voiceTest) await checkVoice(all);
  await pages[2].locator('[data-action=lobby-car]').click();
  await Promise.all(all.map((p) => p.locator('.drivers').getByText('ВАЗ-2106').waitFor()));
  console.log('Vehicle change received by all four peers');
  await host.locator('[data-action=lobby-laps]').click();
  await host.locator('[data-action=lobby-day]').click();
  await Promise.all(
    all.map(async (p) => {
      await p.locator('.roomRules').getByText('2 круга').waitFor();
      await p.locator('.roomRules').getByText('День').waitFor();
      if (p !== host) assert.ok(await p.locator('[data-action=lobby-laps]').isDisabled());
    })
  );
  for (const light of ['Закат', 'Сумерки']) {
    await host.locator('[data-action=lobby-day]').click();
    await Promise.all(all.map((p) => p.locator('.roomRules').getByText(light).waitFor()));
  }
  console.log('Twilight and laps synchronized to four peers');
  await host.locator('[data-action=launch]').click();
  await Promise.all(all.map((p) => p.locator('#countdown').waitFor({ state: 'attached' })));
  await host.waitForTimeout(1450);
  if (voiceTest) await drivingVoice(all);

  await Promise.all(all.map((p) => p.keyboard.down('w')));
  await host.waitForTimeout(4950);

  console.log(
    'clients',
    await Promise.all(
      all.map((p) =>
        p.evaluate(() => [
          document.querySelector('#kmh')?.textContent,
          document.querySelector('#timer')?.textContent,
          document.querySelectorAll('#rank div').length,
          document.querySelector('#gate')?.textContent,
        ])
      )
    )
  );
  for (const p of all) {
    assert.equal(await p.locator('#rank div').count(), 4);
    assert.ok(Number(await p.locator('#kmh').textContent()) > 2);
    assert.equal(await p.locator('#gate').textContent(), 'Круг 1/2');
    assert.equal(await p.locator('#labels,#bonus').count(), 0);
  }
  await Promise.all(all.map((p) => p.keyboard.up('w')));
  for (const p of all) {
    await p.locator('[data-action=exit]').click();
    await p.locator('[data-action=lobby]').click();
    await p.locator('.lobby').waitFor();
  }
  await host.waitForFunction(() => !document.querySelector('[data-action=launch]')?.disabled);
  const slots = await host.locator('.drivers .roomRow b').allTextContents();
  const drivers = slots.map((name) => all[Number(name.match(/\d+/)?.[0]) - 1]);
  await host.locator('[data-action=lobby-course]').click();
  for (let i = 0; i < 4; i++) await host.locator('[data-action=lobby-laps]').click();
  await host.locator('[data-action=lobby-day]').click();
  await Promise.all(all.map((p) => p.locator('.roomRules').getByText('Без лимита').waitFor()));
  await Promise.all(all.map((p) => p.locator('.roomRules').getByText('Ночь').waitFor()));
  await Promise.all(all.map((p) => p.locator('.roomSetup').getByText('Змейка').waitFor()));
  await host.locator('[data-action=lobby-car]').click();
  await Promise.all(
    all.map((p) =>
      p.waitForFunction(() => document.querySelector('.drivers').textContent.match(/2106/g)?.length === 2)
    )
  );
  await host.locator('[data-action=launch]').click();
  await Promise.all(all.map((p) => p.locator('.trackTop').getByText('Змейка').waitFor()));
  console.log('Started second race with a new course and car in the same room');
  // Only the back row accelerates. Front-row wheels must be moved by the bump.
  await Promise.all(drivers.slice(2).map((p) => p.keyboard.down('w')));
  await Promise.all(
    drivers
      .slice(0, 2)
      .map((p) => p.waitForFunction(() => Number(document.querySelector('#kmh')?.textContent) > 2))
  );
  await Promise.all(drivers.slice(2).map((p) => p.keyboard.up('w')));
  console.log(
    'Contact pushed both stationary cars',
    await Promise.all(drivers.map((p) => p.locator('#kmh').textContent()))
  );
  for (const p of all) assert.equal(await p.locator('#gate').textContent(), 'Круг 1/∞');
  for (const p of all) {
    await p.locator('[data-action=exit]').click();
    await p.locator('[data-action=finish]').click();
    await p.locator('.result [data-action=lobby]').first().click();
    await p.locator('.lobby').waitFor();
  }
  await host.waitForFunction(() => document.querySelector('[data-action=launch]')?.disabled === false);
  await pages[3].locator('.leaveBtn').click();
  if (voiceTest) await leftVoice(pages[3]);
  await host.waitForFunction(() => document.querySelectorAll('.drivers b').length === 3);
  console.log('rejoin lobby, remove player OK');
  await host.locator('.leaveBtn').click();
  await pages[1].locator('.warning').waitFor();
  console.log('host left', await pages[1].locator('.warning').innerText());
  assert.equal(errors.length, 0);
} catch (e) {
  console.error(e);
  for (const [i, p] of pages.entries())
    if (p && !p.isClosed()) {
      console.log(i, (await p.locator('body').innerText()).slice(0, 350));
    }
  process.exitCode = 1;
} finally {
  await b.close();
}
