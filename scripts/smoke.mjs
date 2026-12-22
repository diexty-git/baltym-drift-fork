import { returning } from './returning.mjs';
// npm run test:browser [-- https://…/]. No game internals or autoplay hooks.
import { chromium, webkit } from '@playwright/test';
import { preview } from 'vite';
import assert from 'node:assert/strict';
const server = process.argv[2]
  ? null
  : await preview({ preview: { port: 4175, host: '127.0.0.1', open: false } });
const url = process.argv[2] || server.resolvedUrls.local[0];

async function mobile(engine) {
  const chrome = engine === chromium;
  const browser = await engine.launch({
    headless: true,
    channel: chrome ? process.env.BALTYM_CHROME : undefined,
  });
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1.5,
  });
  const page = await context.newPage(),
    errors = [];
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.text().includes('Shader Error')) errors.push(msg.text());
  });
  const tap = (action) =>
    page
      .locator('[data-action="' + action + '"]')
      .first()
      .tap();
  const home = async () => {
    await page.locator('.home').waitFor();
    assert.equal(await page.evaluate(() => !!window.baltym), false);
  };
  try {
    await page.addInitScript(() => {
      if (window !== top || localStorage.getItem('baltym-results-v1')) return;
      localStorage.setItem(
        'baltym-results-v1',
        JSON.stringify({ policy: 'off', key: '', tag: '', lastName: '', pending: [], local: {} })
      );
    });
    await returning(page);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await home();
    await tap('garage');
    await page.locator('[data-action=upgrade][data-value=tires]').tap();
    await tap('home');
    await tap('settings');
    await page.locator('[data-action=steering][data-value="1"]').tap();
    await tap('close');
    if (chrome) {
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      const size = await page.evaluate(async () => {
        const keys = (await caches.keys()).filter((k) => k.startsWith('baltym-drift:'));
        return (await (await caches.open(keys[0])).keys()).length;
      });
      assert.ok(size > 10);
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await home();
      assert.match(await page.locator('.mainTop').textContent(), /200/);
      console.log('Offline cold reload, saved purchase and settings OK ·', size, 'files');
    }
    await tap('tracks');
    await page.locator('[data-action=mode][data-value="1"]').tap();
    await page.locator('[data-action=laps]').getByText('∞').tap();
    assert.equal(await page.locator('[data-action=daylight]').count(), 5);
    await page.locator('[data-action=daylight]').filter({ hasText: 'Сумерки' }).tap();
    assert.equal(await page.locator('[data-action=daylight][aria-pressed=true]').textContent(), 'Сумерки');
    await page.locator('[data-action=daylight]').filter({ hasText: 'Ночь' }).tap();
    assert.equal(await page.locator('[data-action=laps][aria-pressed=true]').textContent(), '∞');
    assert.equal(await page.locator('[data-action=daylight][aria-pressed=true]').textContent(), 'Ночь');
    assert.ok(await page.locator('.window.tracks').evaluate((el) => el.scrollHeight <= el.clientHeight + 2));
    await page.locator('#overlay [data-action=start]').tap();
    await page.locator('#kmh').waitFor();
    await page.locator('#gate').filter({ hasText: '1/∞' }).waitFor();
    assert.equal(await page.locator('#labels,#bonus').count(), 0);
    if (chrome) {
      const cdp = await context.newCDPSession(page);
      const point = async (sel, id, offset = 0.5) => {
        const box = await page.locator(sel).boundingBox();
        assert.ok(box && box.width > 0);
        return {
          id,
          x: box.x + box.width * offset,
          y: box.y + box.height * 0.5,
          radiusX: 9,
          radiusY: 9,
          force: 1,
        };
      };
      const press = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
      const gas = await point('.gas', 1),
        handle = await point('.handbrake', 1),
        steer = await point('#steer-pad', 2, 0.86);
      await press('touchStart', gas);
      await page.waitForFunction(() => +document.querySelector('#kmh').textContent >= 50);
      await press('touchStart', gas, steer);
      await page.waitForFunction(() => parseInt(document.querySelector('#angle').textContent) > 13);
      await page.waitForFunction(() => parseInt(document.querySelector('#total').textContent) > 0);
      await press('touchMove', { ...gas, y: gas.y + 32 }, steer);
      await page.waitForFunction(() => {
        const pct = parseFloat(document.querySelector('.gas').style.getPropertyValue('--pedal'));
        return pct > 10 && pct < 89;
      });
      assert.equal(await page.locator('.gas.pressed').count(), 1);
      await press('touchMove', handle, steer);
      // Wait for delivery of the pointer event, which can outlast a fixed
      // sleep on software 3D. Both pedals must be down at the same time.
      await page.locator('.handbrake.pressed').waitFor({ timeout: 2500 });
      assert.equal(await page.locator('.gas.pressed,.handbrake.pressed').count(), 2);
      await press('touchEnd');
      await page.waitForFunction(() => !document.querySelector('#controls .pressed'), null, {
        timeout: 2500,
      });
      assert.equal(await page.locator('.pressed').count(), 0);
      await tap('recover');
      await tap('pause');
      await tap('settings');
      await page.locator('[data-action=steering][data-value="0"]').tap();
      await tap('close');
      await tap('restart');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(320);
      const g2 = await point('.gas', 3),
        right = await point('[data-pad=right]', 4);
      await press('touchStart', g2);
      await page.waitForFunction(() => +document.querySelector('#kmh').textContent >= 46);
      await press('touchStart', g2, right);
      await page.waitForFunction(() => parseInt(document.querySelector('#angle').textContent) > 15);
      assert.equal(await page.locator('.pressed').count(), 2);
      await press('touchEnd');
    } else {
      await page.keyboard.down('ArrowUp');
      await page.waitForFunction(() => +document.querySelector('#kmh').textContent >= 20);
      await page.keyboard.up('ArrowUp');
    }
    for (let i = 0; i < 4; i++) {
      await tap('camera');
      await page.waitForTimeout(150);
    }
    await tap('pause');
    await tap('finish');
    await page.locator('.result').waitFor();
    await page.locator('.result [data-action=home]').first().tap();
    await home();
    const savedRules = await page.evaluate(() => JSON.parse(localStorage.getItem('baltym-drift-v1')));
    assert.equal(savedRules.daylight, 3);
    assert.equal(savedRules.lapLimit, 0);
    assert.equal(savedRules.laps, 0);
    console.log('Night session, open laps and early finish OK');
    const saved = await page.evaluate(() => localStorage.getItem('baltym-drift-v1'));
    await tap('how');
    await tap('practice');
    await page.locator('[data-cue="ready"]').waitFor();
    if (chrome) {
      const cdp = await context.newCDPSession(page);
      const gas = await page.locator('.gas').boundingBox();
      const pad = await page.locator('#steer-pad').boundingBox();
      const finger = (id, b, f = 0.5) => ({
        id,
        x: b.x + f * b.width,
        y: b.y + 0.5 * b.height,
        radiusX: 5,
        radiusY: 5,
        force: 1,
      });
      const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
      await touch('touchStart', finger(1, gas));
      await touch('touchStart', finger(1, gas), finger(2, pad, 0.86));
      await page.waitForFunction(() => document.querySelector('[data-cue="release"]'));
      await touch('touchMove', finger(1, gas), finger(2, pad));
      await page.waitForFunction(() => document.querySelector('[data-cue="caught"]'));
      assert.equal(await page.locator('.pressed').count(), 1);
      assert.equal(await page.locator('.gas.pressed').count(), 1);
      await touch('touchEnd');
    } else {
      await page.keyboard.down('ArrowUp');
      await page.keyboard.down('ArrowRight');
      await page.waitForFunction(() => document.querySelector('[data-cue="release"]'));
      await page.keyboard.up('ArrowRight');
      await page.waitForFunction(() => document.querySelector('[data-cue="caught"]'));
      await page.keyboard.up('ArrowUp');
    }
    const angles = page.locator('.lessonStats b');
    await angles.last().waitFor();
    const entry = parseInt(await angles.first().textContent()),
      exit = parseInt(await angles.last().textContent());
    assert.ok(entry > 26 && exit > 12 && exit < entry);
    console.log(engine.name(), 'steering release', entry, 'to', -exit);
    await tap('home');
    await home();
    assert.equal(await page.evaluate(() => localStorage.getItem('baltym-drift-v1')), saved);
    await page.goto(url.split('#')[0] + '#night');
    await page.locator('#gate').filter({ hasText: '1/∞' }).waitFor();
    await tap('pause');
    await tap('restart');
    await page.locator('#gate').filter({ hasText: '1/∞' }).waitFor();
    assert.equal(await page.locator('#proximity').count(), 1);
    await tap('pause');
    await tap('home');
    await home();
    assert.equal(await page.evaluate(() => location.hash), '');
    assert.equal(await page.evaluate(() => localStorage.getItem('baltym-drift-v1')), saved);
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'mobile OK');
  } finally {
    await browser.close();
  }
}

try {
  await mobile(chromium);
  await mobile(webkit);
} finally {
  await server?.close();
}
