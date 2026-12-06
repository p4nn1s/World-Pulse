const CACHE_NAME = 'world-pulse-v13';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/styles.css?v=13',
  './assets/wave.js?v=13',
  './assets/globe.js?v=13',
  './assets/explainer.js?v=13',
  './assets/app.js?v=13',
  './assets/world-land.json',
  './assets/icon.svg',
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

// Network-First for all same-origin assets: online users ALWAYS get latest UI/JS/data immediately; offline falls back to cache
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;

  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});
