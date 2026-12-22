// Verify actual first entry before the rest of the suite tests returning
// profiles. With a public URL, do not create any real profiles or rooms.
import { preview } from 'vite';
import { chromium, webkit } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const args = process.argv.slice(2),
  wk = args.includes('--webkit');
const publicUrl = args.find((x) => x.startsWith('https://'));
const server = publicUrl ? null : await preview({ preview: { host: '127.0.0.1', port: 4202, open: false } });
const url = publicUrl || server.resolvedUrls.local[0];
const browser = await (wk ? webkit : chromium).launch(
  wk ? {} : { args: ['--mute-audio', '--enable-unsafe-swiftshader'] }
);
try {
  const page = await browser.newPage({
    locale: 'ru-RU',
    isMobile: true,
    hasTouch: true,
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  });
  const errors = [],
    requests = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/v1*', async (r) => {
    requests.push(r.request().method());
    return r.fulfill({
      status: 200,
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { ok: true, tag: '0123456789ab' },
    });
  });
  const shots = args.includes('--shots');
  if (shots) await mkdir('qa', { recursive: true });
  const capture = async (label) => {
    if (shots)
      await page.screenshot({ path: 'qa/pilot-' + (wk ? 'wk' : 'ch') + '-' + label + '.jpg', quality: 90 });
  };
  const pilot = page.locator('.welcome');
  const nick = page.locator('#nickname');
  const country = page.locator('#pilotCountry');
  const submit = page.locator('#pilotForm [type=submit]');
  await page.goto(url + '#ice');
  await pilot.waitFor({ timeout: 35000 });
  await page.evaluate(() => document.fonts.ready);
  await page.keyboard.press('Escape');
  assert(await pilot.isVisible());
  for (const [w, h] of [
    [844, 390],
    [640, 320],
    [390, 844],
    [320, 568],
    [1280, 760],
    [740, 360],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(330);
    await capture(w);
    const m = await pilot.evaluate((el) => ({
      overflow: el.scrollWidth - el.clientWidth,
      bottom: el.querySelector('[type=submit]').getBoundingClientRect().bottom,
    }));
    assert(m.overflow < 3, JSON.stringify(m));
    assert(m.bottom < h + 1, JSON.stringify(m));
  }
  assert.deepEqual(requests, []);
  await nick.fill('...');
  await country.selectOption('KZ');
  await submit.click();
  assert(await pilot.isVisible());
  await nick.fill('  Север 7! ');
  await page.locator('#pilotPublish').selectOption('off');
  await submit.click();
  await page.locator('body[data-screen=drive]').waitFor();
  await page.waitForTimeout(310);
  await capture('drive');
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('baltym-drift-v1')));
  let p = await read();
  assert(p.enrolled && p.name === 'Север 7' && p.country === 'KZ');
  await page.goto(url.split('#')[0] + '?lite=1');
  await page.locator('body[data-screen=home] .profile').waitFor();
  assert.equal(await pilot.count(), 0);
  await page.locator('.profile').click();
  await country.selectOption('skip');
  await nick.fill('Норд');
  await submit.click();
  p = await read();
  assert.equal(p.country, '');
  assert.equal(p.name, 'Норд');
  await page.reload();
  await page.locator('body[data-screen=home] .profile').waitFor();
  assert.equal(await pilot.count(), 0);
  assert.deepEqual(requests, []);
  await page.evaluate(() => localStorage.clear());
  await page.goto(url.split('#')[0] + '?lite=1&room=ABC234');
  await pilot.waitFor();
  assert.match(await pilot.innerText(), /ABC234/);
  await capture('invited');
  assert.deepEqual(errors, []);
  console.log(
    (wk ? 'WebKit' : 'Chromium') +
      ' first registration • 6 viewports, input validation, direct race, opt-out, edit, persistence, invite'
  );
} finally {
  await browser.close();
  await server?.httpServer.close();
}
