import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

// CATALOG_FILE lets the tests build with a fixture catalog. The real app always uses src/ikea-catalog.json.
const catalog = process.env.CATALOG_FILE
  ? fileURLToPath(new URL(process.env.CATALOG_FILE, import.meta.url))
  : fileURLToPath(new URL('./src/ikea-catalog.json', import.meta.url));

// Writes sw.js after the build, with the exact list of files to keep for offline use.
function serviceWorker() {
  return {
    name: 'offline-sw',
    apply: 'build',
    generateBundle(_, bundle) {
      const extra = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
      const files = ['./', ...[...Object.keys(bundle).filter(f => !f.endsWith('.woff')), ...extra].map(f => './' + f)];
      const version = createHash('sha1').update(files.join()).update(String(Date.now())).digest('hex').slice(0, 10);
      const src = `// Generated at build time. Keeps the app working without internet.
const CACHE = 'apt3d-${version}';
const FILES = ${JSON.stringify(files)};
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
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
    }
  };
}

export default defineConfig({
  base: './',
  resolve: { alias: { '@catalog': catalog } },
  build: { outDir: process.env.OUT_DIR || 'dist', chunkSizeWarningLimit: 900 },
  plugins: [serviceWorker()]
});
