/* Wasla service worker.
 * Makes the site installable as a phone app and lets the app shell open
 * offline. API calls are NEVER cached: orders, prices and notifications
 * always come live from the server.
 *
 * - Page navigations: network first, fall back to the cached app shell.
 * - /assets/* (hashed by Vite, never change): cache first.
 * - Icons/images/manifest: stale-while-revalidate.
 * - /api/* and other origins (fonts, maps): not touched.
 * - Push: shows Wasla notifications and opens the related page on tap.
 */
// Bumped to v3: drops asset caches that may hold an HTML page saved under a
// script's name (left behind by a deploy) and blanked the app.
const VERSION = 'wasla-v3';
const SHELL_CACHE = `${VERSION}-shell`;
const ASSET_CACHE = `${VERSION}-assets`;
const SHELL_URLS = ['/', '/manifest.webmanifest', '/images/icon-192.png', '/images/wasla-logo-icon.png', '/images/wasla-logo-full.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/api') return;

  // App pages: always try the network so users get the latest version.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/', copy));
          }
          return response;
        })
        .catch(() => caches.match('/').then((cached) => cached || Response.error()))
    );
    return;
  }

  // Vite build output is content-hashed, so a cached copy is always correct,
  // as long as it really is the file: an HTML page (a missing file answered
  // by the site's fallback) is never cached or served for /assets/.
  if (url.pathname.startsWith('/assets/')) {
    const isHtml = (response) => (response.headers.get('content-type') || '').includes('text/html');
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached && !isHtml(cached)) return cached;
        return fetch(request).then((response) => {
          if (response.ok && !isHtml(response)) {
            const copy = response.clone();
            caches.open(ASSET_CACHE).then((cache) => cache.put(request, copy));
          } else if (cached) {
            caches.open(ASSET_CACHE).then((cache) => cache.delete(request));
          }
          return response;
        });
      })
    );
    return;
  }

  // Icons, logos, manifest: serve fast from cache, refresh in the background.
  if (url.pathname.startsWith('/images/') || /\.(png|jpg|jpeg|svg|ico|webmanifest)$/.test(url.pathname)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const network = fetch(request)
            .then((response) => {
              if (response.ok) cache.put(request, response.clone());
              return response;
            })
            .catch(() => cached);
          return cached || network;
        })
      )
    );
  }
});

// ── Push notifications ──
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const url = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/notifications';
  event.waitUntil(
    self.registration.showNotification(data.title || 'وصلة', {
      body: data.body || 'عندك إشعار جديد في وصلة.',
      icon: '/images/icon-192.png',
      badge: '/images/icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const same = clients.find((c) => c.url === target);
      if (same) return same.focus();
      const any = clients.find((c) => new URL(c.url).origin === self.location.origin);
      if (any) return any.focus().then((c) => (c && 'navigate' in c ? c.navigate(target) : self.clients.openWindow(target)));
      return self.clients.openWindow(target);
    })
  );
});
