// A single page runs the extra physics and network clients with no renderer.
import assert from 'node:assert/strict';
import { build } from 'vite';
import { resolve } from 'node:path';
import { setupVoice } from './voice-check.mjs';
import { PUBLIC_CODE } from '../src/meetnet.js';
export async function icePage(b, url, errors, sharedRoom = '', http = false) {
  const output = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    build: {
      lib: { entry: resolve('scripts/ice-clients.js'), formats: ['iife'], name: 'Ice' },
      minify: false,
      write: false,
      target: 'es2022',
    },
  });
  const codeJS = [output]
    .flat()
    .flatMap((x) => x.output)
    .find((x) => x.type === 'chunk' && x.isEntry).code;
  const thin = await b.newPage();
  if (http)
    await thin.addInitScript(() => {
      window.RTCPeerConnection = undefined;
    });
  thin.on('response', (r) => {
    if (r.url().endsWith('/api/radio') && !r.ok() && r.status() !== 410)
      console.log('Backup', r.request().postDataJSON()?.op, r.status());
  });
  thin.on('requestfailed', (r) => {
    if (r.url().endsWith('/api/radio'))
      console.log('Request failed', r.postDataJSON()?.op, r.failure()?.errorText);
  });
  thin.on('pageerror', (e) => {
    errors.push(e.message);
    console.log('CLIENT', e.message);
  });
  await setupVoice(thin);
  thin.on('console', (m) => {
    if (m.type() === 'error' && m.text().includes('/api/radio'))
      console.log('Radio client', m.text().slice(0, 300));
  });
  // Use a real response from the build so the browser knows the network
  // address space. An intercepted initial document has no server address.
  await thin.goto(new URL('credits.txt', url).href);
  await thin.setContent(
    '<!doctype html><html lang="ru"><body><button>Подключить тест</button></body></html>'
  );
  await thin.locator('button').click();
  if (sharedRoom) {
    assert.ok(['127.0.0.1', 'localhost'].includes(new URL(url).hostname));
    assert.notEqual(sharedRoom, PUBLIC_CODE);
    assert.ok(codeJS.includes(PUBLIC_CODE));
  }
  await thin.addScriptTag({ content: sharedRoom ? codeJS.replaceAll(PUBLIC_CODE, sharedRoom) : codeJS });
  return thin;
}
export async function fillSeats(thin, code, count, check) {
  for (let i = 3; i < count; i += 4) {
    const n = Math.min(count - i, 4);
    await thin.evaluate(([key, index, howMany]) => Ice.join(key, index, howMany), [code, i, n]);
    await thin.waitForFunction((n) => Ice.report().filter((v) => v.live || v.error).length >= n, i + n - 3, {
      timeout: 27500,
    });
    assert.deepEqual(
      await thin.evaluate(() =>
        Ice.report()
          .filter((c) => c.error)
          .map((c) => c.error)
      ),
      []
    );
    await check(i + n);
    if (count > 6) await thin.waitForTimeout(1050);
  }
}
