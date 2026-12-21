// Built by scripts/release.mjs. Only cache files that ship with this game,
// and keep other GitHub Pages projects on the same origin untouched.
const prefix = 'baltym-drift:' + self.registration.scope + ':';
const version = prefix + 'BUILD_ID';
const files = ['ASSETS'];
const urls = new Set(files.map((path) => new URL(path, self.registration.scope).href));
const index = new URL('index.html', self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      await cache.addAll([...urls].map((url) => new Request(url, { cache: 'reload' })));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith(prefix) && k !== version).map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const path = new URL(request.url);
  path.search = '';
  path.hash = '';
  if (request.mode === 'navigate' && (path.href === self.registration.scope || path.href === index)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(version);
        try {
          const response = await fetch(request, { cache: 'no-cache' });
          if (response.ok) return response;
        } catch {}
        return (await cache.match(index)) || Response.error();
      })()
    );
  } else if (urls.has(path.href)) {
    event.respondWith(
      caches.open(version).then(async (cache) => (await cache.match(path.href)) || fetch(request))
    );
  }
});
