import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const worker = readFileSync(new URL('../scripts/worker.js', import.meta.url), 'utf8');
const scope = 'https://game.test/baltym-drift/';
const invite = scope + '?room=RACER3&meet=1';
const cached = new Response('previous complete version');

function install(files, request, lengths = []) {
  const listeners = {};
  const state = { attempts: [], stored: new Map(), ready: false, redirects: new Map() };
  const source = worker
    .replace("['ASSETS']", JSON.stringify(files))
    .replace("['FILE_SIZES']", JSON.stringify(lengths));
  runInNewContext(source, {
    self: {
      registration: { scope },
      addEventListener: (name, fn) => (listeners[name] = fn),
      skipWaiting: () => (state.ready = true),
    },
    Headers,
    Response,
    caches: {
      open: async () => ({
        put: async (url, response) => {
          state.redirects.set(url, response.redirected);
          state.stored.set(url, await response.text());
        },
      }),
      delete: async (key) => (state.removed = key),
    },
    URL,
    fetch: async (url, options) => {
      state.attempts.push(String(url));
      return request(new URL(url), options);
    },
    setTimeout: (fn) => fn(),
  });
  listeners.install({ waitUntil: (promise) => (state.result = promise) });
  return state;
}

test('offline installation reuses immutable files, limits transfers and replaces a truncated response', async () => {
  const files = Array.from({ length: 24 }, (_, i) => 'assets/pack' + i + '-a7234bcd.js');
  const late = files[0];
  const order = [];
  let active = 0,
    peak = 0;
  const s = install(
    files,
    async (url, opts) => {
      order.push([url.pathname, url.search, opts.cache]);
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setImmediate(resolve));
      active--;
      return new Response(url.pathname.endsWith(late) && !url.search ? 'cut' : 'okay');
    },
    files.map(() => 4)
  );
  await s.result;
  assert.ok(peak >= 2 && peak <= 4);
  assert.equal(order.filter((r) => r[2] === 'force-cache').length, 24);
  assert.equal(order.filter((r) => r[1] && r[2] === 'reload').length, 1);
  assert.equal(s.stored.get(scope + late), 'okay');
  assert.equal(s.stored.size, 24);
  assert.ok(s.ready);
});

test('a same-origin directory redirect is saved as a usable offline document', async () => {
  const html = '<html><main id="lake">Лёд</main></html>';
  const make = (url) => {
    const r = new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    Object.defineProperties(r, { redirected: { value: true }, url: { value: url } });
    return r;
  };
  const state = install(['index.html'], () => make(scope));
  await state.result;
  assert.equal(state.stored.get(scope + 'index.html'), html);
  assert.equal(state.redirects.get(scope + 'index.html'), false);
  const external = install(['index.html'], () => make('https://portal.test/'));
  await assert.rejects(external.result, /Unexpected game origin/);
  assert.equal(external.ready, false);
});

test('only the missing file is retried and an incomplete install never replaces a working copy', async () => {
  for (const persistent of [false, true]) {
    const s = install(['index.html', 'font.woff'], (url, options) => {
      assert.equal(options.cache, 'reload');
      if (url.pathname.endsWith('.woff')) {
        if (persistent || !url.search) throw new Error('503');
        return new Response('glyphs');
      }
      return new Response('<html></html>');
    });
    if (persistent) await assert.rejects(s.result, /503/);
    else {
      await s.result;
      assert.equal(s.stored.get(scope + 'font.woff'), 'glyphs');
      assert.equal(s.stored.size, 2);
    }
    assert.deepEqual(s.attempts, [scope + 'index.html', scope + 'font.woff', scope + 'font.woff?refresh=1']);
    assert.equal(s.ready, !persistent);
    assert.equal(s.removed, persistent ? 'baltym-drift:' + scope + ':BUILD_ID' : undefined);
  }
});

test('a stale 200 with old bundle names cannot replace an offline 3D release', async () => {
  const files = ['index.html', 'assets/index-a.js', 'assets/index-b.css', 'assets/world-c.js'];
  const current = '<html><canvas id="lake"></canvas>' + files.slice(1).join(' ') + '</html>';
  for (const persistent of [false, true]) {
    const state = install(files, (url) => {
      if (!url.pathname.endsWith('index.html')) return new Response('file');
      const outOfDate = persistent || !url.search;
      return new Response(outOfDate ? current.replace('world-c', 'world-old') : current);
    });
    if (persistent) {
      await assert.rejects(state.result, /version changed/);
      assert.equal(state.removed, 'baltym-drift:' + scope + ':BUILD_ID');
      assert.equal(state.stored.has(scope + 'index.html'), false);
    } else {
      await state.result;
      assert.equal(state.stored.get(scope + 'index.html'), current);
      assert.equal(state.stored.size, files.length);
    }
    assert.equal(state.ready, !persistent);
    assert.equal(state.attempts.length, files.length + 1);
    assert.equal(state.attempts.at(-1), scope + 'index.html?refresh=1');
  }
});

// Exercise the actual fetch handler, including the time between headers and EOF.
function navigate(fetch, cache = cached) {
  const listeners = {};
  const state = {};
  runInNewContext(worker, {
    self: { registration: { scope }, addEventListener: (name, fn) => (listeners[name] = fn) },
    caches: { open: async () => ({ match: (path) => (path === scope + 'index.html' ? cache : null) }) },
    URL,
    Response,
    AbortController,
    fetch,
    setTimeout(fn, delay) {
      state.expire = fn;
      state.delay = delay;
      return 1;
    },
    clearTimeout() {
      state.expire = null;
    },
  });
  listeners.fetch({
    request: { url: invite, mode: 'navigate', method: 'GET' },
    respondWith: (promise) => (state.result = promise),
  });
  return state;
}

test('a stalled HTTP 200 cannot hide an invitation when the game is cached', async () => {
  let signal, reading;
  const started = new Promise((resolve) => (reading = resolve));
  const state = navigate(async (request, options) => {
    assert.equal(request.url, invite);
    signal = options.signal;
    return {
      ok: true,
      clone: () => ({
        text: () => {
          reading();
          return new Promise(() => {});
        },
      }),
    };
  });
  await Promise.race([started, state.result]);
  assert.equal(state.delay, 3300);
  state.expire();
  assert.equal(await state.result, cached);
  assert.ok(signal.aborted);
  assert.equal(state.expire, null);
});

test('reject an incomplete page or captive portal, prefer the untouched complete game', async () => {
  for (const body of ['<html><canvas id="lake">', '<html>Sign in to Wi-Fi</html>']) {
    const state = navigate(async () => new Response(body));
    assert.equal(await state.result, cached);
    assert.equal(state.expire, null);
  }
  const response = new Response(readFileSync(new URL('../index.html', import.meta.url)));
  const state = navigate(async () => response);
  assert.equal(await state.result, response);
  assert.equal(response.bodyUsed, false);
  assert.equal(state.expire, null);
});

test('without a cached copy a slow navigation can finish normally', async () => {
  const response = new Response('streaming');
  const state = navigate(async () => response, null);
  assert.equal(await state.result, response);
  assert.equal(state.delay, undefined);
});

test('workshop is opt-in and only a full matching binary is cached for offline reopening', async () => {
  const file = 'assets/service-bay-H4_q-1.bin';
  const installed = install(['index.html', file], () => new Response('<html></html>'));
  await installed.result;
  assert.equal(installed.ready, true);
  assert.deepEqual(installed.attempts, [scope + 'index.html']);
  const listeners = {},
    saved = new Map();
  const content = Uint8Array.of(31, 139, 8, 0, 1, 2, 3);
  const replies = [
    new Response('failed', { status: 503 }),
    new Response('<html/>'),
    new Response(content.slice(0, 3)),
    new Response(content),
  ];
  let calls = 0;
  runInNewContext(
    worker.replace("['ASSETS']", JSON.stringify([file])).replace("'KIT_BYTES'", String(content.length)),
    {
      self: { registration: { scope }, addEventListener: (name, fn) => (listeners[name] = fn) },
      URL,
      caches: {
        open: async () => ({
          match: async (name) => saved.get(name)?.clone(),
          put: async (name, r) => saved.set(name, r),
        }),
      },
      fetch: async () => replies[calls++],
    }
  );
  function visit(path) {
    let pending;
    listeners.fetch({
      request: { url: scope + path, method: 'GET', mode: 'cors' },
      respondWith: (p) => (pending = p),
    });
    return pending;
  }
  assert.equal(visit('assets/service-bay-unknown.bin'), undefined);
  for (let i = 0; i < 3; i++) {
    const response = await visit(file);
    await response.arrayBuffer();
    assert.equal(saved.size, 0);
  }
  for (let i = 0; i < 2; i++)
    assert.deepEqual(
      new Uint8Array(await (await visit(i === 0 ? file + '?retry=1' : file)).arrayBuffer()),
      content
    );
  assert.equal(calls, 4);
  assert.equal(saved.size, 1);
});
