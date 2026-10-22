'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { getPublicLink, startPublicCheckout, sandboxComplete } from '@/lib/paymentsApi';

const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;

/**
 * Hosted payment page opened from a link. Coming back to this page, or pressing a button here, never marks a payment as
 * successful: only the payment provider's confirmation does. The page just keeps asking the server for the real status.
 */
export default function PayPage() {
  const params = useParams();
  const token = params?.token as string;
  const [view, setView] = useState<any | null>(null);
  const [error, setError] = useState('');
  const [session, setSession] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try { setView(await getPublicLink(token)); setError(''); } catch (e: any) { setError(e.message || 'This payment link was not found.'); }
  }, [token]);

  useEffect(() => {
    load();
    timer.current = setInterval(load, 5000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [load]);

  async function start() {
    setBusy(true);
    setError('');
    try { setSession(await startPublicCheckout(token)); } catch (e: any) { setError(e.message || 'Could not start the payment.'); await load(); } finally { setBusy(false); }
  }

  async function completeSandbox() {
    setBusy(true);
    try { await sandboxComplete(token); } catch (e: any) { setError('Online card payment is not switched on yet. Please contact Comfort Chauffeurs.'); } finally { setBusy(false); await load(); }
  }

  return (
    <div className="public-light" style={{ minHeight: '70vh' }}>
    <main style={{ maxWidth: 520, margin: '0 auto', padding: '48px 16px', fontFamily: 'Mulish, sans-serif' }}>
      <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.8rem', marginBottom: 4 }}>Secure payment</h1>
      <p style={{ opacity: 0.75, marginTop: 0 }}>Comfort Chauffeurs</p>
      {error && !view && <p role="alert">{error}</p>}
      {view && (
        <section style={{ border: '1px solid rgba(128,128,128,0.4)', borderRadius: 12, padding: 20 }}>
          <div style={{ opacity: 0.75 }}>{view.for}</div>
          <div style={{ fontSize: '2.2rem', fontWeight: 800, margin: '6px 0 12px 0' }}>{gbp(view.amountPence)}</div>
          <p role="status" style={{ margin: '0 0 14px 0' }}>{view.message}</p>
          {view.status === 'paid' && <p style={{ fontWeight: 700 }}>Payment received. A receipt has been sent to you.</p>}
          {view.payable && !session && (
            <button onClick={start} disabled={busy} className="btn btn-primary" style={{ width: '100%', padding: 12 }}>{busy ? 'Starting...' : `Pay ${gbp(view.amountPence)} by card`}</button>
          )}
          {view.payable && session && (
            <div>
              <p style={{ fontSize: '0.9rem' }}>Your card details are entered on the payment provider&apos;s own secure page. This test version has no real provider connected yet.</p>
              <button onClick={completeSandbox} disabled={busy} className="btn" style={{ width: '100%', padding: 12 }}>{busy ? 'Working...' : 'Test only: simulate a successful payment'}</button>
              <p style={{ fontSize: '0.8rem', opacity: 0.7 }}>Returning to this page does not complete the payment. We confirm it once the provider tells us it was taken.</p>
            </div>
          )}
          {error && <p role="alert" style={{ marginTop: 10 }}>{error}</p>}
          <p style={{ fontSize: '0.8rem', opacity: 0.7, marginBottom: 0 }}>Link valid until {new Date(view.expiresAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.</p>
        </section>
      )}
    </main>
    </div>
  );
}
