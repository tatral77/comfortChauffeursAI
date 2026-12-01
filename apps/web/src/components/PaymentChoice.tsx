'use client';

import React, { useState } from 'react';

const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;

/**
 * "How would you like to pay?" after a booking is made. Card goes to Stripe's secure page, the link is emailed, cash is noted for the
 * office, and later changes nothing. None of these marks the booking paid: only Stripe's confirmation (or the office recording cash) does.
 */
export default function PaymentChoice({ token, amountPence, email }: { token: string; amountPence: number; email: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ choice: string; message: string } | null>(null);
  const [error, setError] = useState('');

  async function choose(choice: 'card' | 'link' | 'cash' | 'later') {
    setBusy(choice);
    setError('');
    try {
      const res = await fetch(`/api/proxy/api/v1/pay/links/${encodeURIComponent(token)}/choose`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choice }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data?.error?.message === 'string' ? data.error.message : data?.message || 'Could not save your choice. Please try again.');
      if (choice === 'card') { window.location.href = `/pay/${token}`; return; }
      setResult({ choice, message: data.message });
    } catch (e: any) {
      setError(e.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  const btn = (choice: 'card' | 'link' | 'cash' | 'later', label: string, hint: string, primary = false) => (
    <button
      type="button"
      className={primary ? 'btn btn-primary' : 'btn btn-outline'}
      disabled={busy !== null}
      onClick={() => choose(choice)}
      style={{ textAlign: 'left', padding: '12px 16px', display: 'block', width: '100%' }}
    >
      <strong>{busy === choice ? 'Please wait…' : label}</strong>
      <span style={{ display: 'block', fontSize: '0.8rem', opacity: 0.8, fontWeight: 400 }}>{hint}</span>
    </button>
  );

  return (
    <div style={{ marginTop: 16 }} aria-live="polite">
      <p style={{ color: '#FFFFFF', fontWeight: 600, margin: '0 0 10px' }}>How would you like to pay the fare ({gbp(amountPence)})?</p>
      {result ? (
        <p role="status" style={{ color: '#CBD5E1', margin: 0 }}>{result.message}</p>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {btn('card', `Pay ${gbp(amountPence)} by card now`, 'Visa, Mastercard or debit card, on a secure Stripe page', true)}
          {btn('link', 'Email me a payment link', `Sent to ${email}. Pay when you are ready, or forward it to whoever is paying.`)}
          {btn('cash', 'I will pay cash', 'To your chauffeur or at our office. We record it when it is received.')}
          {btn('later', 'Pay later', 'From your customer account, or with the payment link in your email.')}
        </div>
      )}
      {error && <p role="alert" style={{ color: '#F87171', marginTop: 8 }}>{error}</p>}
    </div>
  );
}
