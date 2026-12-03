'use client';

import { useEffect } from 'react';

/**
 * Pressing any "Book now" style link starts a fresh booking: the saved, unfinished form is cleared first. A page refresh still
 * keeps the form (that is not a click on a link). When the visitor is already on the booking page the form is reloaded empty.
 */
export function BookNowReset() {
  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.('a') as HTMLAnchorElement | null;
      if (!a || !a.href || (a.target && a.target !== '_self')) return;
      let url: URL;
      try { url = new URL(a.href, window.location.href); } catch { return; }
      // Only the single-vehicle booking page, not the event page (/book/comprehensive).
      if (url.origin !== window.location.origin || url.pathname.replace(/\/+$/, '') !== '/book') return;
      try { sessionStorage.removeItem('cc_booking_draft'); } catch { /* storage unavailable */ }
      if (window.location.pathname.replace(/\/+$/, '') === '/book') {
        e.preventDefault();
        window.location.assign(url.pathname + url.search);
      }
    }
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  return null;
}
