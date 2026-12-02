// Offline shell: the app opens instantly on repeat visits, even when the connection is dying.
// HTML: network first (fresh deploys win), fall back to cache. Hashed assets & OUI data: cache first.
// Test traffic (Cloudflare, M-Lab, etc.) is cross-origin and never touched.
const VERSION = 'lw-v2';
const SHELL = ['/', '/app/', '/icon.svg', '/manifest.webmanifest'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      await cache.addAll(SHELL);
      // Pre-cache every hashed asset the lab page references (JS islands, fonts), so a single visit
      // to the lite page is enough for the full lab to open offline later.
      try {
        const html = await (await cache.match('/app/')).text();
        const assets = [...new Set(html.match(/\/_astro\/[^"'\s)>]+/g) ?? [])];
        await Promise.allSettled(assets.map((a) => cache.add(a)));
      } catch {}
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Clone synchronously: the page consumes the body as soon as we return it.
const store = (req, res) => {
  if (res.ok) {
    const copy = res.clone();
    caches.open(VERSION).then((c) => c.put(req, copy));
  }
  return res;
};

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;

  if (url.pathname.startsWith('/_astro/') || url.pathname.startsWith('/oui/') || url.pathname.startsWith('/vendor/') || url.pathname === '/icon.svg') {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => store(e.request, res))));
    return;
  }

  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then((res) => store(e.request, res))
        .catch(() =>
          caches
            .match(e.request, { ignoreSearch: true })
            .then((hit) => hit || caches.match(url.pathname.startsWith('/app') ? '/app/' : '/')),
        ),
    );
  }
});
