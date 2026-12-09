'use client';

import { useEffect } from 'react';
import { useReportWebVitals } from 'next/web-vitals';
import { reportClientError, track } from '@/lib/analytics';

/**
 * Watches the visit: reports unexpected browser errors, records how fast the page felt (LCP, CLS, INP), and counts clicks on
 * the phone and WhatsApp links. Renders nothing.
 */
export function SiteMonitor() {
  useReportWebVitals((m) => {
    if (m.name !== 'LCP' && m.name !== 'CLS' && m.name !== 'INP') return;
    track('web-vital', { metric: m.name, rating: (m as { rating?: string }).rating || 'unknown', value: Math.round(m.name === 'CLS' ? m.value * 1000 : m.value) });
  });

  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      // Cross-origin script noise has no message or file; skip it.
      if (!e.message || e.message === 'Script error.') return;
      reportClientError('error', e.message, e.error?.stack);
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason as { message?: string; stack?: string } | undefined;
      reportClientError('promise', (r && (r.message || String(r))) || 'Unhandled rejection', r?.stack);
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a');
      const href = a?.getAttribute('href') || '';
      if (href.startsWith('tel:')) track('call-click');
      else if (/wa\.me|whatsapp/i.test(href)) track('whatsapp-click');
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      document.removeEventListener('click', onClick, true);
    };
  }, []);

  return null;
}
