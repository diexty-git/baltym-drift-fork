// Built by scripts/release.mjs. Only cache files that ship with this game,
// and keep other GitHub Pages projects on the same origin untouched.
const prefix = 'baltym-drift:' + self.registration.scope + ':';
const version = prefix + "80060c1e0bc829";
const files = ["assets/bundler-CyCwMtg6.js","assets/coachwork-at4IzDDx.bin","assets/golos-text-cyrillic-ext-wght-normal-hICkpzq7.woff2","assets/golos-text-cyrillic-wght-normal-mKek_fSS.woff2","assets/golos-text-latin-ext-wght-normal-B-I5lbAQ.woff2","assets/golos-text-latin-wght-normal-BS5oQT7X.woff2","assets/index-CgMBmlXN.css","assets/index-WScVe01i.js","assets/oswald-cyrillic-ext-wght-normal-DLWmRmaW.woff2","assets/oswald-cyrillic-wght-normal-C8sJyxwB.woff2","assets/oswald-latin-ext-wght-normal-Dj_1K-Kw.woff2","assets/oswald-latin-wght-normal-CzS3kehr.woff2","assets/oswald-vietnamese-wght-normal-Tdf5mmdl.woff2","assets/rolldown-runtime-BLXQ4ufn.js","assets/russo-one-cyrillic-400-normal-BXZIn0h3.woff2","assets/russo-one-cyrillic-400-normal-rRbrNFRA.woff","assets/russo-one-latin-400-normal-BfOuQF9V.woff2","assets/russo-one-latin-400-normal-CosRecV9.woff","assets/service-BZPbpJMj.js","assets/service-bay-C8p_0K9s.bin","assets/three-B6bvZCH6.js","assets/world-CWob1zPi.js","disp.webp","game.webmanifest","icon-180.png","icon-192.png","icon-512.png","index.html","lake.webp","mark.svg","nor_gl.webp"];
const lengths = [86853,204628,17508,22032,19180,37916,102781,325568,19404,15688,23952,28488,7576,779,4492,6288,7344,10128,40270,376263,576928,237786,29318,565,4246,4316,16997,16721,363020,375,339676];
const sizeByURL = new Map(files.map((file, i) => [new URL(file, self.registration.scope).href, lengths[i]]));
const immutable = (url) => /\/assets\/[\w.-]+-[\w-]{8}\.(?:js|css|bin|woff2?)$/.test(url);
const urls = new Set(files.map((path) => new URL(path, self.registration.scope).href));
const index = new URL('index.html', self.registration.scope).href;
// Detailed under-bonnet geometry is requested only by the showroom.
const kitBytes = Number(376263);
const panelBytes = Number(204628);
const onDemand = (url) => /\/assets\/service-bay-[\w-]+\.bin$/.test(url);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      // One transient response (even a secondary font) used to cancel the
      // entire install. Retry only that file and keep the old version active
      // until the new copy is complete.
      const entry = files.filter((name) => /^assets\/(index|world)-[\w-]+\.(css|js)$/.test(name));
      const store = async (url) => {
        const download = async (source) => {
          // The tab has usually fetched the hashed game files already.
          // Reuse that exact download. A cold retry always uses the network.
          const reuse = source === url && immutable(url);
          const control = typeof AbortController === 'function' ? new AbortController() : null;
          const limit = control && setTimeout(() => control.abort(), 22000);
          try {
            const response = await fetch(source, {
              cache: reuse ? 'force-cache' : 'reload',
              signal: control?.signal,
              priority: 'low',
            });
            if (response.status !== 200) throw new Error('Incomplete game download');
            // Check the decoded length (the compressed HTTP size may differ).
            // A truncated 200 must not replace the last usable offline copy.
            const expected = sizeByURL.get(url);
            if (
              Number.isInteger(expected) &&
              url !== index &&
              (await response.clone().arrayBuffer()).byteLength !== expected
            )
              throw new Error('Incomplete game asset');
            if (url === index) {
              // The CDN can still serve the previous HTML with status 200.
              // Only activate a complete shell for this exact release.
              const page = await response.clone().text();
              if (!page.includes('</html>') || !entry.every((name) => page.includes(name)))
                throw new Error('Game version changed during install');
              // Static hosts can redirect index.html to the directory URL.
              // A navigation cannot use that redirected response offline.
              // Cache the checked HTML at its canonical key with no redirect
              // history, preserving policy headers but not transport lengths.
              if (response.redirected) {
                if (new URL(response.url).origin !== new URL(index).origin)
                  throw new Error('Unexpected game origin');
                const headers = new Headers(response.headers);
                for (const key of ['content-encoding', 'content-length', 'transfer-encoding'])
                  headers.delete(key);
                await cache.put(url, new Response(page, { headers }));
                return;
              }
            }
            await cache.put(url, response);
          } finally {
            if (limit) clearTimeout(limit);
          }
        };
        try {
          await download(url);
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 500));
          // A fresh request still goes into the canonical cache slot.
          const retry = new URL(url);
          retry.searchParams.set('refresh', '1');
          await download(retry);
        }
      };
      try {
        // Keep room for the first invitation, drivers and voice setup on a
        // small connection. Failed installs cannot evict the previous build.
        const queue = [...urls].filter((url) => !onDemand(url));
        let next = 0,
          failure;
        const copy = async () => {
          while (!failure && next < queue.length) {
            const url = queue[next++];
            try {
              await store(url);
            } catch (e) {
              failure = e || new Error('Download failed');
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, queue.length) }, copy));
        if (failure) throw failure;
      } catch (error) {
        await caches.delete(version);
        throw error;
      }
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
        const load = async () => {
          const response = await fetch(request, { cache: 'no-cache', signal: control.signal });
          if (!response.ok) return cached || Response.error();
          if (!cached) return response;
          // fetch() resolves at the headers. Keep the timeout running while
          // reading the small document, or a partial 200 can hang forever.
          // Return the untouched response so its URL and headers survive.
          const html = await response.clone().text();
          return html.includes('id="lake"') && html.includes('</html>') ? response : cached;
        };
        if (!cached) return load();
        let deadline;
        const timeout = new Promise((resolve) => {
          deadline = setTimeout(() => {
            resolve(cached);
            control.abort();
          }, 3300);
        });
        // Use the cached document, retaining this navigation's room code.
        return Promise.race([load(), timeout])
          .catch(() => cached)
          .finally(() => clearTimeout(deadline));
      })()
    );
  } else if (urls.has(path.href)) {
    event.respondWith(
      caches
        .open(version)
        .then((cache) => cache.match(path.href))
        .catch(() => null)
        .then(async (asset) => {
          // A manually repeated inspection can repair a bad base download
          // without invalidating any other cached part of the game.
          const retry = path.href.endsWith('.bin') && new URL(request.url).searchParams.has('retry');
          if (asset && !retry) return asset;
          const response = await fetch(request).catch((error) => {
            if (asset) return asset;
            throw error;
          });
          if ((onDemand(path.href) || retry) && response.ok && response.status === 200) {
            // Do not pin a captive portal or a truncated 200 response
            // as the workshop kit. A subsequent opening can retry.
            try {
              const body = await response.clone().arrayBuffer();
              const bytes = new Uint8Array(body);
              if (
                bytes.length === (onDemand(path.href) ? kitBytes : panelBytes) &&
                bytes[0] === 31 &&
                bytes[1] === 139
              ) {
                const cache = await caches.open(version);
                await cache.put(path.href, response.clone());
              }
            } catch {
              /* No cache space or the browser cancelled the download. */
            }
          }
          return response;
        })
    );
  }
});
