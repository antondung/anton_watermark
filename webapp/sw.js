const CACHE_NAME = 'gxtt-watermark-pwa-v63';
const PUBLIC_ROUTES = ['/lich-le', '/bai-doc', '/bang-tin'];
const CORE_ASSETS = [
  './',
  './index.html',
  './parish/theme.css',
  './parish/hub.css',
  './parish/coordination.css',
  './parish/members.js',
  './parish/account-matches.js',
  './parish/hub.js',
  './parish/public.js',
  './parish/views.js',
  './parish/dates.js',
  './parish/dates.css',
  './parish/readings.js?build=44',
  './parish/readings.css?build=44',
  './parish/forms.js',
  './parish/icons.svg',
  './parish/parish.webp',
  './parish/account-photo.webp',
  './parish/inter-vietnamese.woff2',
  './parish/inter-latin.woff2',
  './parish/inter-latin-ext.woff2',
  './parish/lora-vietnamese.woff2',
  './parish/lora-latin.woff2',
  './parish/lora-latin-ext.woff2',
  './parish/community.js',
  './parish/access.css',
  './parish/admin.js',
  './parish/wall.js',
  './parish/wall.css',
  './parish/mobile.css?build=46',
  './parish/entry.js',
  './styles.css',
  './manifest.webmanifest',
  './assets/logo-trimmed.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting()),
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
    event.waitUntil(
      caches
        .open(POLICY)
        .then((cache) => cache.put(DAYS, new Response(String(days))))
        .then(() => prune()),
    );
  }
  if (type === 'clean-cache') event.waitUntil(prune(true).then((count) => event.ports[0]?.postMessage(count)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (/^gxtt-watermark-pwa-v\d+$/.test(key) && key !== CACHE_NAME) {
          await caches.delete(key);
          await caches.delete(EXTRAS);
        }
      }
      await self.clients.claim();
      await prune();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  // Member-only modules and media always require a current server session.
  // Keep the same versioned keys as cache.addAll, ignoring unrelated navigation parameters.
  const key = CORE_ASSETS.includes('.' + url.pathname + url.search) ? url.pathname + url.search : url.pathname;
  const core = CORE_ASSETS.includes('.' + key) || PUBLIC_ROUTES.includes(key);
  const supplemental = /^\/assets\/[\w./-]+\.(?:ttf|woff2|otf|cube|webp|png)$/i.test(url.pathname);
  if (!core && !supplemental) return;
  if (request.mode === 'navigate' && Date.now() - checked > 3600000) {
    checked = Date.now();
    event.waitUntil(prune());
  }
  const cache = caches.open(core ? CACHE_NAME : EXTRAS);
  if (!core) {
    // Revalidate the session before reusing a cached font, LUT or illustration.
    event.respondWith(
      (async () => {
        const storage = await cache;
        const found = await storage.match(request);
        if (found) {
          const access = await fetch(request, { method: 'HEAD', cache: 'no-store' });
          return access.ok ? found : access;
        }
        const response = await fetch(request);
        if (response.status === 200 && response.type === 'basic') {
          const copy = response.clone();
          const headers = new Headers(copy.headers);
          headers.delete('content-encoding');
          headers.delete('content-length');
          headers.set(STAMP, String(Date.now()));
          await storage.put(request, new Response(copy.body, { headers })).catch(() => {});
        }
        return response;
      })(),
    );
    return;
  }
  const network = fetch(request);
  event.waitUntil(
    network
      .then(async (res) => {
        if (res.status !== 200 || res.type !== 'basic') return;
        const copy = res.clone();
        const storage = await cache;
        return storage.put(key, copy);
      })
      .catch(() => {}),
  );
  event.respondWith(network.catch(async () => (await cache).match(key)));
});

async function showPush(m) {
  const audience = await caches.match('/push-audience', { cacheName: POLICY })
    .then((response) => response?.text()).catch(() => 'off');
  // Already queued by the provider before logout. Never show someone else's details.
  const hidden = audience && (audience === 'off' || audience !== m.audience);
  return self.registration.showNotification(hidden ? 'Giới Trẻ Cecilia' : m.title, {
    body: hidden ? 'Mở ứng dụng để xem thông báo của bạn.' : m.body,
    tag: hidden ? 'gxtt-private' : 'gxtt-' + m.id,
    icon: './assets/icon-192.png',
    data: hidden ? {} : { massId: m.massId, taskId: m.taskId, postId: m.postId, readingKey: m.readingKey, day: m.day },
  });
}
self.addEventListener('push', (event) => {
  if (event.data) event.waitUntil(showPush(event.data.json()));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.notification.tag === 'gxtt-private') {
    event.waitUntil(self.clients.openWindow(new URL('./', self.location).href));
    return;
  }
  const link = new URL('./#masses', self.location);
  const { taskId, massId, postId, readingKey, day } = event.notification.data;
  link.hash = readingKey
    ? 'readings/' + [day, massId, readingKey].map(encodeURIComponent).join('/')
    : (postId ? 'community/' : taskId ? 'tasks/' : 'masses/') + encodeURIComponent(postId || taskId || massId);
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const tab = tabs.find(
        (t) => new URL(t.url).origin === link.origin && ['/', '/index.html', ...PUBLIC_ROUTES].includes(new URL(t.url).pathname),
      );
      if (!tab) return self.clients.openWindow(link.href);
      tab.postMessage({
        type: readingKey ? 'show-reading' : postId ? 'show-post' : taskId ? 'show-task' : 'show-mass',
        readingKey,
        id: postId || taskId || massId,
      });
      return tab.focus();
    })(),
  );
});
