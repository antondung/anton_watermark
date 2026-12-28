const CACHE_NAME = 'gxtt-watermark-pwa-v22';
const CORE_ASSETS = [
  './',
  './index.html',
  './video.html',
  './video/studio.css',
  './video/icons.svg',
  './video/studio.js',
  './video/ui.js',
  './video/draft.js',
  './video/timeline.js',
  './video/rail.js',
  './video/inspector.js',
  './video/grade.js',
  './video/media.js',
  './video/player.js',
  './video/render.js',
  './video/export.js',
  './vendor/mediabunny/mediabunny.min.mjs',
  './styles.css',
  './app.js',
  './engine.js',
  './photo-editor.js',
  './makeup-engine.js',
  './makeup-editor.js',
  './design-editor.js',
  './design-renderer.js',
  './assets/meitu-text/manifest.json',
  './editor-viewport.js',
  './manifest.webmanifest',
  './assets/logo-trimmed.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png',
  './assets/luts/manifest.json',
  './assets/luts/meitu-final/manifest.json'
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

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((networkRes) => {
        if (networkRes && networkRes.status === 200 && networkRes.type === 'basic') {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return networkRes;
      })
      .catch(() => caches.match(event.request))
  );
});
