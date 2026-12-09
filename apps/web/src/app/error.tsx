'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { reportClientError } from '@/lib/analytics';

/** Segment-level error boundary: keeps the header and footer, shows a calm retry screen. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Only the opaque digest is logged; never page data, which can contain personal details.
    console.error('Page error', error.digest);
    // The message and a short stack go to the server log (no page data), so a fault is found without waiting for a customer to call.
    reportClientError('render', error.message || 'Render error', error.stack);
  }, [error]);

  return (
    <section className="section tone-white public-light" style={{ minHeight: '60vh', display: 'flex', alignItems: 'center' }}>
      <div className="container" style={{ textAlign: 'center', maxWidth: '680px' }} role="alert">
        <span className="badge-gold" style={{ marginBottom: '16px' }}>Something went wrong</span>
        <h1 style={{ marginBottom: '16px' }}>We hit a bump in the road</h1>
        <p style={{ color: '#94A3B8', fontSize: '1.1rem', lineHeight: 1.7, marginBottom: '28px' }}>
          Something unexpected happened. Please try again. If you were sending a booking or message, check with us
          before resubmitting: call {BUSINESS_INFO.phone}.
        </p>
        {error.digest && <p style={{ color: '#94A3B8', fontSize: '0.8rem', marginBottom: '24px' }}>Reference: {error.digest}</p>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', justifyContent: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={() => reset()}>Try again</button>
          <Link href="/" className="btn btn-outline">Back to home</Link>
        </div>
      </div>
    </section>
  );
}
