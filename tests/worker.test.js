import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const worker = readFileSync(new URL('../scripts/worker.js', import.meta.url), 'utf8');
const scope = 'https://game.test/baltym-drift/';
const invite = scope + '?room=RACER3&meet=1';
const cached = new Response('previous complete version');

test('only the missing file is retried and an incomplete install never replaces a working copy', async () => {
  for (const persistent of [false, true]) {
    const listeners = {};
    const attempts = [];
    let removed,
      ready = false,
      result;
    const add = async ({ url }) => {
      attempts.push(url);
      if (url.endsWith('.woff') && (persistent || attempts.length === 2)) throw new Error('503');
    };
    runInNewContext(worker.replace("['ASSETS']", "['index.html', 'font.woff']"), {
      self: {
        registration: { scope },
        addEventListener: (name, fn) => (listeners[name] = fn),
        skipWaiting: () => (ready = true),
      },
      caches: {
        open: async () => ({ add }),
        delete: async (key) => (removed = key),
      },
      URL,
      Request,
      setTimeout: (fn) => fn(),
    });
    listeners.install({ waitUntil: (promise) => (result = promise) });
    if (persistent) await assert.rejects(result, /503/);
    else await result;
    assert.deepEqual(attempts, [scope + 'index.html', scope + 'font.woff', scope + 'font.woff']);
    assert.equal(ready, !persistent);
    assert.equal(removed, persistent ? 'baltym-drift:' + scope + ':BUILD_ID' : undefined);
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
