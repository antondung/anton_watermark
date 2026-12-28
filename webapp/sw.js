const CACHE_NAME = 'gxtt-watermark-pwa-v23';
const CORE_ASSETS = [
  './',
  './index.html',
  './video.html',
  './video/studio.css',
  './video/icons.svg',
  './video/studio.js',
  './video/ai.js',
  './video/ai-audio.js',
  './video/ai.css',
  './video/ui.js',
  './video/draft.js',
  './video/timeline.js',
  './video/rail.js',
  './video/inspector.js',
  './video/grade.js',
  './video/mask.js',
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

const EXTRAS = 'gxtt-video-assets-v1';
const POLICY = 'gxtt-cache-policy-v1';
const DAYS = './cache-days';
const STAMP = 'x-gxtt-cached-at';
let checked = 0;

async function prune(all = false) {
  const saved = await (await caches.open(POLICY)).match(DAYS);
  const days = saved ? Number(await saved.text()) : 30;
  if (!all && !days) return 0;
  const before = Date.now() - days * 86400000;
  const cache = await caches.open(EXTRAS);
  let count = 0;
  for (const key of await cache.keys()) {
    const entry = await cache.match(key);
    if (entry && (all || Number(entry.headers.get(STAMP)) < before)) {
      if (await cache.delete(key)) count++;
    }
  }
  return count;
}

self.addEventListener('message', (event) => {
  const { type, days } = event.data || {};
  if (type === 'cache-days' && [0, 1, 7, 30, 90].includes(days)) {
    event.waitUntil(caches.open(POLICY).then(cache => cache.put(DAYS, new Response(String(days)))).then(() => prune()));
  }
  if (type === 'clean-cache') event.waitUntil(prune(true).then(count => event.ports[0]?.postMessage(count)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (/^gxtt-watermark-pwa-v\d+$/.test(key) && key !== CACHE_NAME) await caches.delete(key);
    }
    await self.clients.claim();
    await prune();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  const core = CORE_ASSETS.includes('.' + url.pathname) ||
    url.pathname.startsWith('/vendor/mediapipe/') || url.pathname.startsWith('/assets/models/');
  if (!core && !url.pathname.startsWith('/assets/')) return;
  if (request.mode === 'navigate' && Date.now() - checked > 3600000) {
    checked = Date.now();
    event.waitUntil(prune());
  }
  const cache = caches.open(core ? CACHE_NAME : EXTRAS);
  const network = fetch(request);
  event.waitUntil(network.then(async res => {
    if (res.status !== 200 || res.type !== 'basic') return;
    const copy = res.clone();
    const storage = await cache;
    if (core) return storage.put(url.pathname, copy);
    const headers = new Headers(copy.headers);
    headers.delete('content-encoding');
    headers.delete('content-length');
    headers.set(STAMP, String(Date.now()));
    return storage.put(request, new Response(copy.body, { headers }));
  }).catch(() => {}));
  event.respondWith(network.catch(async () => (await cache).match(core ? url.pathname : request)));
});
