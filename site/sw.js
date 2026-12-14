// SPDX-License-Identifier: GPL-3.0-or-later
// Service worker: keeps a copy of the whole app so it works offline.
//
// Strategy: stale-while-revalidate. Each request is answered from the cache
// at once (so the app starts instantly and offline), and the copy is
// refreshed from the network in the background. After a new deploy, the
// first visit still shows the previous version and the next one shows the new.
//
// Bump CACHE when the list of files changes.
const CACHE = 'chess-utils-v1';
const FILES = [
  './',
  'index.html',
  'css/style.css',
  'js/chess960.js',
  'js/timecontrol.js',
  'js/clock.js',
  'js/random.js',
  'js/random-view.js',
  'js/app.js',
  'favicon.svg',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });
    // 'no-cache' revalidates with the server instead of trusting the HTTP cache.
    // Fetch by URL: a navigation request can't be re-fetched with options in Chromium.
    const network = fetch(req.url, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
      .catch(() => null);
    if (cached) {
      event.waitUntil(network);
      return cached;
    }
    const res = await network;
    if (res) return res;
    if (req.mode === 'navigate') {
      const shell = await cache.match('index.html');
      if (shell) return shell;
    }
    return Response.error();
  })());
});
