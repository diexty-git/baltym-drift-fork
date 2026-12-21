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
        const cached = await caches
          .open(version)
          .then((c) => c.match(index))
          .catch(() => null);
        // Embedded browsers can remain "online" while a navigation hangs.
        // Fall back only when a complete local entry is available.
        const control = new AbortController();
        const deadline = cached && setTimeout(() => control.abort(), 3300);
        try {
          const response = await fetch(request, { cache: 'no-cache', signal: control.signal });
          if (response.ok) return response;
        } catch {
          // An offline invitation retains its query string in location.
        } finally {
          clearTimeout(deadline);
        }
        return cached || Response.error();
      })()
    );
  } else if (urls.has(path.href)) {
    event.respondWith(
      caches
        .open(version)
        .then((cache) => cache.match(path.href))
        .catch(() => null)
        .then((asset) => asset || fetch(request))
    );
  }
});
