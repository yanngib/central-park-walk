// Offline mode: keeps the game's files in the browser, so the page (and the solo game) loads
// without internet once it has been opened online. Online rooms still need the game server.
// Not bundled with the app: the build (see vite.config.js) fills in VERSION and FILES (every
// file of that build) and writes this out as /sw.js.
const VERSION = __VERSION__;
const FILES = __FILES__;
const CACHE = `cpc-${VERSION}`;

// Keep every file of this build before taking over, so even the first visit works offline.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting())
  );
});

// Drop the files of older builds.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('cpc-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return; // game server, analytics: untouched

  // The page itself: the latest when online; offline, the kept one (from the same build as the
  // kept scripts, so they always match).
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/index.html', { cacheName: CACHE })));
    return;
  }

  // Everything else (scripts, styles, the map, sounds): kept copy first, else the network.
  event.respondWith(caches.match(request, { cacheName: CACHE, ignoreSearch: true }).then((hit) => hit ?? fetch(request)));
});
