'use client';

import { useEffect } from 'react';

/** Registers the small service worker that makes the site installable and shows an offline page. Production only. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' && !window.location.search.includes('sw=1')) return;
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
      /* installing as an app is optional; the site works the same without it */
    });
  }, []);
  return null;
}
