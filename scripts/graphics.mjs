// Compare identical two-car bends across revisions on the same machine.
// Render the real world in a local tab. Nothing is added to the shipped game.
import { createServer } from 'vite';
import { chromium, webkit } from '@playwright/test';
import assert from 'node:assert/strict';

const wk = process.argv.includes('--webkit');
const server = await createServer({
  server: { host: '127.0.0.1', port: 5195, hmr: false, open: false },
});
let browser;
try {
  await server.listen();
  browser = wk
    ? await webkit.launch()
    : await chromium.launch({ channel: process.env.BALTYM_CHROME, args: ['--mute-audio'] });
  const page = await browser.newPage({
    viewport: { width: 780, height: 360 },
    locale: 'ru-RU',
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 700));
  });
  await page.route('**/graphics-test', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0"><canvas style="position:fixed;inset:0;width:100%;height:100%"></canvas>',
    })
  );
  await page.goto(server.resolvedUrls.local[0] + 'graphics-test');
  const result = await page.evaluate(async () => {
    let seed = 17448;
    Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const { World } = await import('/src/world.js');
    const { Coach, Run } = await import('/src/session.js');
    const { TRACKS } = await import('/src/tracks.js');
    const world = new World(document.querySelector('canvas'), 'medium');
    const track = TRACKS[1];
    const config = { model: 0, tires: 1, rack: 1, engine: 1, springs: 1 };
    await world.init();
    await world.panelsReady;
    world.setLocation(track, true, 0);
    world.setCar(config);
    if (!world.driver.coachbuilt) throw new Error('Missing Blender panels');
    const r = world.renderer,
      gl = r.getContext();
    const startSize = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const pixel = new Uint8Array(4);
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(performance.now())));
    const results = [];
    for (const mode of [0, 3]) {
      // Both views start at the same point of a tandem, driven by the
      // regular physics at 120 Hz. Draw one frame every two simulation steps.
      const run = new Run(track, config, 0, 'pair', false, 0);
      const driver = new Coach(track, 0);
      const other = new Coach(track, 1.15, config, false);
      driver.car = run.car;
      other.car.id = 'buddy';
      const leaders = [other.car];
      let step = 0;
      function advance() {
        if (step++ % 6 === 0) {
          driver.near = run.near;
          driver.plan(1.03);
        }
        other.tandem(run);
        run.step(driver, 2, leaders);
      }
      while (step < 1240) advance();
      world.setLocation(track, false, 0);
      if (!world.foes.size) world.introduce('buddy', { model: 1, paint: 2 });
      world.spray.reset();
      world.traces.clear();
      world.first = true;
      world.age = 0;
      world.lastRear = -1;
      const frames = [];
      let last = await frame();
      for (let i = -8; i < 32; i++) {
        advance();
        advance();
        world.render(1 / 60, run.car, leaders, mode);
        // Synchronize the GPU. The measured interval also includes the browser
        // frame scheduler and readback. It is not a prediction of phone FPS.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        const now = await frame();
        if (i >= 0)
          frames.push({ ms: now - last, calls: r.info.render.calls, triangles: r.info.render.triangles });
        last = now;
      }
      const mean = (key) => +(frames.reduce((s, x) => s + x[key], 0) / frames.length).toFixed(2);
      const times = frames.map((f) => f.ms).sort((a, b) => a - b);
      results.push({
        camera: mode === 3 ? 'cabin' : 'chase',
        ms: mean('ms'),
        median: +((times[15] + times[16]) / 2).toFixed(2),
        p90: +times[28].toFixed(2),
        calls: mean('calls'),
        triangles: mean('triangles'),
      });
    }
    return {
      renderer,
      startSize,
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      results,
      error: gl.getError(),
    };
  });
  console.log(result.renderer, result.width + 'x' + result.height, 'medium · 8 warmup + 32 measured frames');
  console.table(result.results);
  assert.deepEqual(errors, []);
  assert.deepEqual([result.width, result.height], result.startSize, 'Resolution changed during benchmark');
  assert.equal(result.error, 0);
  for (const { ms, calls, triangles } of result.results) {
    assert.ok(ms > 0 && calls > 0 && triangles > 0);
  }
} finally {
  await browser?.close();
  await server.close();
}
