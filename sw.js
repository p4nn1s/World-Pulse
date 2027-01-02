const CACHE_NAME = 'world-pulse-v23';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/styles.css?v=23',
  './assets/wave.js?v=23',
  './assets/globe.js?v=23',
  './assets/explainer.js?v=23',
  './assets/app.js?v=23',
  './assets/world-land.json',
  './assets/icon.svg',
  './assets/apple-touch-icon.png',
  './assets/icon-192.png',
  './data/glossary.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Normalize cache keys for /data/*.json by stripping ?t=<timestamp> so refreshes overwrite
// a single offline entry instead of accumulating 3MB copies in iOS Safari CacheStorage.
function normalizeCacheKey(request) {
  const url = new URL(request.url);
  if (url.pathname.includes('/data/') && url.searchParams.has('t')) {
    url.searchParams.delete('t');
    return new Request(url.toString(), { method: 'GET' });
  }
  return request;
}

// Network-First for all same-origin assets: online users ALWAYS get latest UI/JS/data immediately; offline falls back to cache
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;

  const cacheKey = normalizeCacheKey(event.request);

  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy));
        }
        return res;
      })
      .catch(() => caches.match(cacheKey, { ignoreSearch: true }))
  );
});
