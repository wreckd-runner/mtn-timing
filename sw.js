// MTN Service Worker v11 — lets the app open with NO signal.
// Must be deployed next to index.html (same folder, same site). Do NOT deploy the old v3 sw.js.
const CACHE = 'mtn-v11';
const CDN = [
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js',
  'https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      // allSettled: one failed download must not block install
      .then(cache => Promise.allSettled([cache.add('./'), ...CDN.map(u => cache.add(u))]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('mtn-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Live data and fonts are never cached here
  if (url.hostname.endsWith('supabase.co') || url.hostname.includes('fonts.g')) return;

  // Opening the app: try the network briefly (so new versions arrive), else use the saved copy.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await Promise.race([
          fetch(req),
          new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 3500)),
        ]);
        if (res && res.status === 200) cache.put('./', res.clone());
        return res;
      } catch (err) {
        return (await cache.match('./')) || (await cache.match(req, { ignoreSearch: true })) ||
          new Response('MTN is offline and has not been saved on this device yet. Open it once with signal.',
            { status: 503, headers: { 'Content-Type': 'text/plain' } });
      }
    })());
    return;
  }

  // Everything else: saved copy instantly, refreshed in the background
  e.respondWith(
    caches.open(CACHE).then(cache =>
      cache.match(req).then(cached => {
        const fresh = fetch(req).then(res => {
          if (res && res.status === 200) cache.put(req, res.clone());
          return res;
        }).catch(() => null);
        return cached || fresh;
      })
    )
  );
});
