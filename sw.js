// Generated at build time. Keeps the app working without internet.
const CACHE = 'apt3d-a3e709ac7d';
const FILES = ["./","./assets/index-DqhtxMY-.js","./assets/assistant-hebrew-400-normal-BaQtOmbn.woff2","./assets/assistant-hebrew-600-normal-DM_XHISn.woff2","./assets/assistant-hebrew-700-normal-DbcUQTwo.woff2","./assets/assistant-latin-400-normal-CDF-mh-3.woff2","./assets/assistant-latin-600-normal-DQhO4fCi.woff2","./assets/assistant-latin-700-normal-Bh4ZScKg.woff2","./assets/assistant-latin-ext-400-normal-CJRdOknU.woff2","./assets/assistant-latin-ext-600-normal-BRc8ZhdA.woff2","./assets/assistant-latin-ext-700-normal-BKDtlU5N.woff2","./assets/index-DYhrRnmE.css","./manifest.webmanifest","./icon.svg","./icon-192.png","./icon-512.png","./apple-touch-icon.png"];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // Pages: try the network for the newest version, fall back to the saved copy.
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put('./', copy)); return r; })
      .catch(() => caches.match('./')));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return r;
  })));
});
