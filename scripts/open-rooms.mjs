// Integration with the local Sites worker on :8796. No public lobby or
// live leaderboard is touched. Use --mixed with real PeerJS to test RTC too.
import assert from 'node:assert/strict';
import { chromium, webkit } from '@playwright/test';
import { preview } from 'vite';
import { mkdir } from 'node:fs/promises';

const server = await preview({ preview: { host: '127.0.0.1', open: false, port: 4205 } });
const root = server.resolvedUrls.local[0];
const withMirror = process.argv.includes('--mirror');
const mirror = 'http://127.0.0.1:8796/play/';
const shots = process.argv.includes('--shots'),
  wk = process.argv.includes('--webkit'),
  mixed = process.argv.includes('--mixed');
let browsers = [],
  pages = [],
  errors = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const api = 'http://127.0.0.1:8796/api/radio';
const get = async (kind = 'all') => {
  const r = await fetch(api + '?kind=' + kind, {
    headers: { Origin: new URL(root).origin },
    signal: AbortSignal.timeout(5500),
  });
  assert.equal(r.status, 200);
  const { rooms } = await r.json();
  for (const room of rooms) {
    assert.deepEqual(Object.keys(room).sort(), ['code', 'direct', 'host', 'laps', 'light', 'seats', 'track']);
  }
  return rooms;
};
async function until(test, label) {
  const start = Date.now();
  let list;
  do {
    list = await get();
    if (test(list)) return list;
    await wait(230);
  } while (Date.now() - start < 9500);
  throw Error(label + ' · ' + JSON.stringify(list));
}
const click = (page, name) =>
  page
    .locator('[data-action="' + name + '"]')
    .first()
    .click();
const shot = async (page, label) => {
  if (shots) await page.waitForTimeout(265);
  if (shots)
    await page.screenshot({ path: 'qa/open-' + (wk ? 'wk' : 'ch') + '-' + label + '.jpg', quality: 91 });
};
async function tab(name, first = false, hash = '#rooms', direct = false, index = 0) {
  const p = await browsers[index].newPage({
    viewport: { width: 812, height: 375 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
    serviceWorkers: 'block',
  });
  p.setDefaultTimeout(18000);
  p.on('pageerror', (e) => {
    console.log('pageerror', e.message);
    errors.push(e.message);
  });
  p.on('request', (r) => {
    if (/chatgpt\.site/.test(r.url())) errors.push('unexpected remote server');
  });
  pages.push(p);
  await p.addInitScript(
    ({ name, first, direct }) => {
      if (!direct) window.RTCPeerConnection = undefined;
      if (!first)
        localStorage.setItem('baltym-drift-v1', JSON.stringify({ name, country: 'BY', enrolled: true }));
      localStorage.setItem(
        'baltym-results-v1',
        JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
      );
    },
    { name, first, direct }
  );
  const address = withMirror && pages.length > 1 ? mirror : root;
  await p.goto(address + '?lite=1' + hash);
  if (withMirror && pages.length > 1) assert.equal(new URL(p.url()).pathname, '/play/');
  if (first) {
    await p.locator('#nickname').fill(name);
    await p.locator('#pilotCountry').selectOption('RU');
    await p.locator('#pilotForm button').click();
  }
  return p;
}
async function refresh(p, code) {
  await p.locator('#openList').waitFor();
  if (!(await p.locator('[data-value="' + code + '"]').count())) {
    const done = p.waitForResponse((r) => r.url().startsWith(api + '?') && r.request().method() === 'GET', {
      timeout: 10500,
    });
    await click(p, 'rooms-reload');
    await done;
  }
  await p.locator('[data-value="' + code + '"]').waitFor();
}
async function send(p, msg) {
  await p.locator('#chatText').fill(msg);
  await p.locator('#chatForm button').click();
}
try {
  if (shots) await mkdir('qa', { recursive: true });
  browsers.push(
    await chromium.launch({
      executablePath: process.env.BALTYM_CHROMIUM,
      args: [
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
        '--mute-audio',
      ],
    })
  );
  if (wk) browsers.push(await webkit.launch());
  const host = await tab('Урал', true, '', mixed);
  await click(host, 'online');
  await host.locator('#openList').waitFor();
  await wait(315);
  await shot(host, 'browse');
  await click(host, 'rooms-create');
  await host.locator('#openTrack').selectOption('2');
  await host.locator('#openLaps').selectOption('3');
  await host.locator('#openLight').selectOption('4');
  await shot(host, 'setup');
  await click(host, 'host-open');
  await host.locator('.lobby').waitFor();
  const code = (await host.locator('.bigCode').innerText()).trim();
  const room = (rs) => rs.find((r) => r.code === code);
  await until((rs) => room(rs)?.seats === 1, 'Open race not advertised');
  assert.deepEqual(room(await get('race')), {
    code,
    host: 'Урал',
    seats: 1,
    track: 2,
    light: 4,
    laps: 3,
    direct: mixed,
  });
  assert(!room(await get('meet')));
  const pilot = await tab('Пурга', true, '#rooms', mixed, wk ? 1 : 0);
  await refresh(pilot, code);
  await wait(280);
  await shot(pilot, 'open-race');
  await pilot.locator('[data-value="' + code + '"]').click();
  await pilot.locator('.lobby').waitFor();
  await until((rs) => room(rs)?.seats === 2, 'Missing guest');
  await shot(host, 'lobby');
  await click(pilot, 'race-chat');
  await send(pilot, 'Стартуем?');
  await host.locator('#roomUnread').getByText('1', { exact: true }).waitFor();
  await click(host, 'race-chat');
  await host.locator('#chatLog').getByText('Стартуем?').waitFor();
  await send(host, 'Погнали!');
  await pilot.locator('#chatLog').getByText('Погнали!').waitFor();
  await shot(pilot, 'chat');
  await click(pilot, 'continue-online');
  await click(host, 'continue-online');
  await click(host, 'lobby-course');
  await until((rs) => room(rs)?.track === 3, 'Course stale');
  await click(host, 'launch');
  await Promise.all([host, pilot].map((p) => p.locator('body[data-screen=drive]').waitFor()));
  await until((rs) => !room(rs), 'Racing lobby still listed');
  console.log('Public race → filtered list → guest chat and synchronized course → running (hidden)');
  await click(pilot, 'exit');
  await click(pilot, 'lobby');
  await click(host, 'exit');
  await click(host, 'lobby');
  await until((rs) => room(rs)?.seats === 2, 'Finished lobby did not reappear');
  await click(pilot, 'leave');
  await until((rs) => room(rs)?.seats === 1, 'Seat not freed');
  await click(host, 'leave');
  await until((rs) => !room(rs), 'Closed room still visible');
  await click(host, 'online');
  await click(host, 'online-code');
  await click(host, 'host');
  await host.locator('.lobby').waitFor();
  const privateCode = (await host.locator('.bigCode').innerText()).trim();
  await wait(900);
  assert(!(await get()).some((x) => x.code === privateCode));
  const invite = await tab('Север', true, '&room=' + privateCode, false);
  await invite.locator('.lobby').waitFor();
  assert.equal((await invite.locator('.bigCode').innerText()).trim(), privateCode);
  assert(!(await get()).some((x) => x.code === privateCode));
  await click(invite, 'leave');
  await invite.close();
  await click(host, 'leave');
  console.log('Private room invisible · invitation survived registration');
  await click(host, 'online');
  await click(host, 'rooms-create');
  await host.locator('[data-action=open-type][data-value="1"]').click();
  await shot(host, 'setup-meet');
  await click(host, 'host-open');
  await host.locator('body[data-screen=drive]').waitFor();
  const entry = (
    await until((rs) => rs.some((x) => x.host === 'Урал' && x.track === 4), 'Open meet missing')
  ).find((x) => x.host === 'Урал' && x.track === 4);
  await pilot.setViewportSize({ width: 390, height: 844 });
  await click(pilot, 'online');
  await refresh(pilot, entry.code);
  await wait(310);
  await shot(pilot, 'phone');
  await pilot.setViewportSize({ width: 812, height: 375 });
  await click(pilot, 'join-open');
  await pilot.locator('body[data-screen=drive]').waitFor();
  await until((rs) => rs.find((x) => x.code === entry.code)?.seats === 2, 'Meet count stale');
  await click(host, 'meet-chat');
  await send(host, 'Собираемся у флага');
  await click(pilot, 'meet-chat');
  await pilot.locator('#chatLog').getByText('Собираемся у флага').waitFor();
  await click(pilot, 'continue-online');
  await click(pilot, 'exit');
  await click(pilot, 'leave');
  await click(host, 'continue-online');
  await click(host, 'exit');
  await shot(host, 'meet-exit');
  await click(host, 'leave');
  await until((rs) => !rs.some((x) => x.code === entry.code), 'Closed meet still listed');
  console.log(
    'Drop-in meet → parking → chat → listing removed',
    wk ? 'Chromium + WebKit' : 'Chromium',
    mixed ? 'RTC' : 'relay'
  );
  assert.deepEqual(errors, []);
} catch (error) {
  for (const [i, p] of pages.entries())
    if (!p.isClosed()) {
      console.log(
        i,
        (
          await p
            .locator('#overlay')
            .innerText()
            .catch(() => '')
        ).slice(-295)
      );
      await shot(p, 'fail' + i);
    }
  throw error;
} finally {
  for (const b of browsers) await b.close();
  await server.httpServer.close();
}
