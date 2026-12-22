// Use the live HUD and touch controls with a seven-digit score. The same
// space must fit long lap counts, online rankings and a full tandem bonus.
import { createServer } from 'vite';
import { chromium, webkit } from '@playwright/test';
import assert from 'node:assert/strict';
const server = await createServer({
  configFile: false,
  server: { host: '127.0.0.1', port: 5191, open: false, hmr: false },
});
await server.listen();
const wk = process.argv.includes('--webkit');
let b;
const issues = [];
try {
  b = await (wk ? webkit : chromium).launch();
  const p = await b.newPage({ isMobile: true, hasTouch: true, viewport: { width: 844, height: 390 } });
  await p.route('**/panel-test', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body data-screen="drive"><div id=hud></div><div id=controls></div></body>',
    })
  );
  await p.goto(server.resolvedUrls.local[0] + 'panel-test');
  await p.evaluate(async () => {
    for (const css of ['main', 'hud', 'extras', 'cabin', 'meeting', 'online'])
      await import('/src/' + css + '.css');
    const { Controls } = await import('/src/controls.js');
    const { Hud } = await import('/src/hud.js');
    const { Run } = await import('/src/session.js');
    const { PLACES } = await import('/src/tracks.js');
    new Controls(
      document.getElementById('controls'),
      { controls: 'keys' },
      () => {},
      () => {}
    ).enable(true);
    const ui = new Hud(document.getElementById('hud'));
    const roster = [0, 1, 2, 3].map((slot) => ({
      me: slot === 0,
      slot,
      place: slot + 1,
      name: 'Механик клуба',
      score: 253902 + slot * 15,
    }));
    const world = { lastMode: 0, driver: { windscreen: { motor: { phase: -1 } } } };
    window.setup = (mode, area, view) => {
      const run = new Run(PLACES[area ? 4 : 2], {}, 0, mode, false, 0);
      run.started = true;
      run.score = 1288934;
      run.combo = 3.9;
      run.pairBoost = 8;
      run.closeTime = 12.7;
      run.time = 62.7;
      run.pairGap = 0.18;
      run.car.parked = false;
      run.car.gear = 2;
      run.car.speed = 16.2;
      run.angle = 43;
      run.drifting = true;
      run.completed = 12;
      world.lastMode = view;
      ui.start(run, 2);
      ui.update(run, [], world, 0, mode === 'online' && !area ? roster : []);
    };
    window.test = () => {
      const fails = [],
        selector = '.raceInfo,.points,.mapBox,.meter,.hudTools button,#rank,#controls button';
      const rects = [...document.querySelectorAll(selector)]
        .map((el) => [
          el.dataset.action || el.dataset.pad || el.className || el.id,
          el.getBoundingClientRect(),
        ])
        .filter(([, r]) => r.width > 1 && r.height > 1);
      for (const [i, [name, r]] of rects.entries()) {
        if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
          fails.push(name + ' outside');
        for (const [other, z] of rects.slice(i + 1)) {
          const dx = Math.min(r.right, z.right) - Math.max(r.left, z.left),
            dy = Math.min(r.bottom, z.bottom) - Math.max(r.top, z.top);
          if (dx > 2 && dy > 2) fails.push([name, other, Math.round(dx), Math.round(dy)].join(' '));
        }
      }
      for (const key of ['.scoreLine', '#proximity', '.lapInfo']) {
        const el = document.querySelector(key);
        if (el && el.scrollWidth > el.clientWidth + 1)
          fails.push(key + ' overflow ' + (el.scrollWidth - el.clientWidth));
      }
      const pts = document.querySelector('.points').getBoundingClientRect();
      if (pts.right >= innerWidth * 0.49 || pts.width < 70 || pts.height > 70)
        fails.push('points ' + [pts.x, pts.y, pts.width, pts.height].join('/'));
      return fails;
    };
    setup('pair', false, 3);
    await document.fonts.ready;
  });
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [375, 812],
    [390, 844],
    [430, 932],
    [540, 900],
    [768, 1024],
    [568, 320],
    [640, 360],
    [667, 375],
    [740, 360],
    [812, 375],
    [844, 390],
    [896, 414],
    [932, 430],
    [1024, 768],
    [1280, 720],
    [1920, 1080],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForFunction((v) => innerWidth === v, width);
    const result = await p.evaluate(() => {
      const list = [];
      for (const [mode, arena] of [
        ['solo', false],
        ['pair', false],
        ['online', false],
        ['online', true],
      ])
        for (const view of [0, 3]) {
          setup(mode, arena, view);
          const f = test();
          if (f.length) list.push([arena ? 'meet' : mode, view, ...f]);
        }
      return list;
    });
    if (result.length) issues.push([width, result]);
  }
  assert.deepEqual(issues, []);
  console.log(
    wk ? 'webkit' : 'chromium',
    'HUD checks passed for 18 sizes, solo, pair, online and meeting, chase and cockpit'
  );
} finally {
  await b?.close();
  await server.close();
}
