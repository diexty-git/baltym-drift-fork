// A cold start on a poor connection must still let a player enter a
// race. The next inspection retries the same build without a page reload.
import assert from 'node:assert/strict';
import { chromium, webkit } from '@playwright/test';
import { preview } from 'vite';
const safari = process.argv.includes('--webkit');
const server = await preview({ preview: { host: '127.0.0.1', port: 4206, open: false } });
let browser;
try {
  browser = await (safari ? webkit : chromium).launch(
    safari ? {} : { args: ['--mute-audio', '--enable-unsafe-swiftshader'] }
  );
  const url = server.resolvedUrls.local[0];
  const page = await browser.newPage({
    viewport: { width: 668, height: 360 },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(45000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const requests = { body: 0, kit: 0, import: 0 };
  const maps = {
    body: /\/assets\/coachwork-[\w-]+\.bin/,
    kit: /\/assets\/service-bay-[\w-]+\.bin/,
    import: /\/assets\/service-[\w-]+\.js/,
  };
  for (const [key, re] of Object.entries(maps)) {
    await page.route(re, (route) => {
      const n = ++requests[key];
      if (n > 1) return route.continue();
      if (key === 'import') return route.abort('failed');
      return route.fulfill({
        status: 200,
        contentType: 'application/octet-stream',
        body: Buffer.from([31, 139, 8, 0]),
      });
    });
  }
  await page.goto(url + '#assembly-2106');
  const parts = page.locator('.openParts[aria-busy=false]');
  await parts.locator('output').filter({ hasText: 'Не удалось' }).waitFor();
  assert.equal(new URL(page.url()).hash, '#2106');
  assert.equal(await parts.locator('[aria-pressed=true]').count(), 0);
  await page.waitForFunction(() => performance.getEntriesByType('navigation').length === 1);
  await parts.locator('[data-action=inspect-assembly]').tap();
  await parts.locator('[data-action=inspect-assembly][aria-pressed=true]').waitFor();
  await page.waitForTimeout(450);
  assert.equal(new URL(page.url()).hash, '#assembly-2106');
  assert.equal(await parts.locator('output').textContent(), '');
  assert.equal(requests.body, 2);
  assert.equal(requests.kit, 2);
  assert.equal(requests.import, 2);
  await page.locator('[data-action=inspect-back]').tap();
  // A shared 3D assembly opens first. On an empty device ask for the
  // profile once, at the point where the pilot enters the game.
  await page.locator('#nickname').fill('Лёд');
  await page.locator('#pilotCountry').selectOption('skip');
  await page.locator('#pilotPublish').selectOption('off');
  await page.locator('#pilotForm button[type=submit]').tap();
  await page.locator('.garage').waitFor();
  assert.deepEqual(errors, []);
  console.log(safari ? 'WebKit' : 'Chromium', 'workshop download recovery OK', requests);
} finally {
  await browser?.close();
  await server.close();
}
