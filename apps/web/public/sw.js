/*
 * Comfort Chauffeurs service worker. Deliberately small and safe:
 * - Only shows a friendly offline page when a page cannot be reached.
 * - Keeps the logo, icons and fonts for speed.
 * - Never stores pages, API answers, accounts, bookings or payments, so nothing private is kept on the device
 *   and nobody ever sees a stale price or booking.
 */
const VERSION = 'cc-v2';
const STATIC = 'cc-static-' + VERSION;
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/images/logo-small.png', '/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('cc-') && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Pages: always go to the network; only if that fails show the offline page.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // Fonts and images that never change: serve from the device, refresh in the background.
  if (url.pathname.startsWith('/fonts/') || /^\/(icon-|apple-touch-icon)/.test(url.pathname) || url.pathname === '/images/logo-small.png') {
    event.respondWith(
      caches.open(STATIC).then((cache) =>
        cache.match(req).then((hit) => {
          const fresh = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
          return hit || fresh;
        })
      )
    );
  }
  // Everything else (API, accounts, bookings, payments) is left to the browser untouched.
});
