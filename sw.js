// App-shell cache so the app opens fast and installs. Data always comes live from Dropbox.
const VERSION = 'attic-v8';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/store.js', 'js/dropbox.js', 'js/config.js', 'js/vendor/qrcode.js', 'js/ui/icons.js', 'js/ui/sheets.js', 'js/ai/pricing.js', 'js/ai/budget.js', 'js/ai/settings.js', 'js/ai/guard.js', 'js/ai/claude.js', 'js/ai/identify.js', 'js/ai/research.js', 'js/ai/images.js', 'js/ai/flow.js', 'js/ui/addflow.js', 'js/ui/progress.js', 'js/vault.js', 'js/ui/batchui.js', 'js/ai/batch.js', 'js/ai/table.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

// Network first for our own files (so updates show right away), cache as fallback offline.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./'))),
  );
});
