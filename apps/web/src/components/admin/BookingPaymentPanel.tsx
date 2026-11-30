'use client';

import React, { useRef, useState } from 'react';
import { Banknote, CreditCard, Link2, Clock, Copy, MessageCircle, Mail, Smartphone, CheckCircle2 } from 'lucide-react';
import { useDialogs } from '@/components/DialogProvider';
import { staffCall } from '@/lib/staffApi';

type Method = 'cash' | 'card' | 'link' | 'later';

const METHODS: { value: Method; label: string; help: string; icon: React.ReactNode }[] = [
  { value: 'cash', label: 'Cash', help: 'Customer pays cash now. A receipt is issued.', icon: <Banknote size={18} aria-hidden="true" /> },
  { value: 'card', label: 'Card now', help: 'Customer pays by card on this screen or their own phone.', icon: <CreditCard size={18} aria-hidden="true" /> },
  { value: 'link', label: 'Send payment link', help: 'Share a secure link by WhatsApp, text or email.', icon: <Link2 size={18} aria-hidden="true" /> },
  { value: 'later', label: 'Pay later', help: 'Agree the fare now; take payment afterwards.', icon: <Clock size={18} aria-hidden="true" /> }
];

const box: React.CSSProperties = { backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: '20px', marginTop: 18 };
const label: React.CSSProperties = { display: 'block', fontSize: '0.78rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 6 };
const input: React.CSSProperties = { width: '100%', padding: '10px 12px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '1rem' };

/** Digits only, with the UK country code, as WhatsApp links and texts need. */
function intlPhone(raw: string): string {
  const d = String(raw || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) return d.slice(1);
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('0')) return `44${d.slice(1)}`;
  return d;
}

/**
 * The last step of taking a booking for a customer who phoned, messaged or walked in: agree the fare, then take payment
 * (cash, card now, a payment link, or later). It uses the normal quotation and payment records, so the booking, receipts
 * and accounts all stay consistent.
 */
export function BookingPaymentPanel({ reference, bookingId, customerName, customerPhone, customerEmail, suggestedFarePence }: {
  reference: string; bookingId?: string; customerName: string; customerPhone: string; customerEmail: string;
  /** The calculated estimate, offered as the starting fare; staff can change it. */
  suggestedFarePence?: number | null;
}) {
  const dlg = useDialogs();
  const [fare, setFare] = useState(suggestedFarePence ? (suggestedFarePence / 100).toFixed(2) : '');
  const [method, setMethod] = useState<Method>('cash');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ method: Method; text: string; url?: string; receipt?: string } | null>(null);
  // Progress is kept so a retry after a failure never creates a second quotation or payment.
  const progress = useRef<{ id?: string; quoteId?: string; accepted?: boolean }>({ id: bookingId });

  const totalPence = Math.round((parseFloat(fare) || 0) * 100);

  const run = async () => {
    if (busy) return;
    if (totalPence < 100) return dlg.notify('Enter the total fare in pounds, including VAT.', 'error');
    setBusy(true);
    try {
      const p = progress.current;
      if (!p.id) p.id = (await staffCall('GET', `admin/bookings/${encodeURIComponent(reference)}`)).id;
      if (!p.quoteId) {
        // The fare entered is the all-in total; split off 20% VAT so the quotation adds up to exactly that.
        const net = Math.round(totalPence / 1.2);
        const q = await staffCall('POST', 'admin/quotes/draft', {
          bookingId: p.id,
          currency: 'GBP',
          lines: [{ lineType: 'base_fare', description: 'Executive Chauffeur Service', unitPricePence: net, quantity: 1, totalPricePence: net }],
          vatPence: totalPence - net
        });
        const issued = await staffCall('POST', `admin/quotes/${q.id}/issue`);
        p.quoteId = issued.id || q.id;
      }
      if (!p.accepted) {
        await staffCall('POST', `api/v1/customer/quotes/${p.quoteId}/accept`, {});
        p.accepted = true;
      }
      const key = `pay-${p.quoteId}-${method}`;
      if (method === 'cash') {
        const r = await staffCall('POST', 'admin/payments/cash', { booking_id: p.id, amount_pence: totalPence, note: 'Cash taken when the booking was made', idempotency_key: key });
        setResult({ method, text: `Cash of £${(totalPence / 100).toFixed(2)} recorded.`, receipt: r.receiptNumber });
      } else if (method === 'card' || method === 'link') {
        const l = await staffCall('POST', 'admin/payments/links', { booking_id: p.id, amount_pence: totalPence, idempotency_key: key });
        const url = `${window.location.origin}${l.url}`;
        setResult({ method, text: method === 'card' ? 'Open the payment page and hand the device to the customer.' : 'Payment link ready to send.', url });
      } else {
        setResult({ method, text: `Fare of £${(totalPence / 100).toFixed(2)} agreed. Payment is still to collect.` });
      }
    } catch (e: any) {
      dlg.notify(e.message || 'Could not complete this step.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    const msg = result.url ? `Hello ${customerName}, here is your secure payment link for Comfort Chauffeurs booking ${reference} (£${(totalPence / 100).toFixed(2)}): ${result.url}` : '';
    const phone = intlPhone(customerPhone);
    return (
      <div style={{ ...box, borderColor: 'var(--color-gold)' }} role="status">
        <CheckCircle2 size={26} color="#4ADE80" aria-hidden="true" />
        <p style={{ color: '#FFF', margin: '8px 0 4px', fontSize: '1.05rem' }}>{result.text}</p>
        {result.receipt && <p style={{ color: '#CCC', margin: 0 }}>Receipt {result.receipt}</p>}
        {result.url && (
          <>
            <input readOnly value={result.url} style={{ ...input, marginTop: 12 }} onFocus={(e) => e.currentTarget.select()} aria-label="Payment link" />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              {result.method === 'card' && <a className="btn btn-primary" href={result.url} target="_blank" rel="noreferrer"><CreditCard size={16} aria-hidden="true" /> Open payment page</a>}
              <button type="button" className="btn btn-outline" onClick={() => { navigator.clipboard?.writeText(result.url!).then(() => dlg.notify('Link copied.', 'success')).catch(() => undefined); }}><Copy size={16} aria-hidden="true" /> Copy</button>
              {phone && <a className="btn btn-outline" href={`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden="true" /> WhatsApp</a>}
              {phone && <a className="btn btn-outline" href={`sms:+${phone}?&body=${encodeURIComponent(msg)}`}><Smartphone size={16} aria-hidden="true" /> Text</a>}
              {customerEmail && <a className="btn btn-outline" href={`mailto:${customerEmail}?subject=${encodeURIComponent(`Payment for booking ${reference}`)}&body=${encodeURIComponent(msg)}`}><Mail size={16} aria-hidden="true" /> Email</a>}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <section style={box} aria-label="Payment">
      <h2 style={{ fontFamily: 'var(--font-serif)', color: '#FFF', fontSize: '1.2rem', margin: '0 0 4px' }}>Fare and payment</h2>
      <p style={{ color: 'var(--color-text-muted)', margin: '0 0 14px', fontSize: '0.9rem' }}>
        Agree the fare with the customer and choose how they pay. This issues and accepts the quotation for you.
      </p>
      <label htmlFor="bp-fare" style={label}>Total fare, £ (including VAT) *</label>
      <input id="bp-fare" type="number" min="1" step="0.01" inputMode="decimal" style={input} value={fare} onChange={(e) => setFare(e.target.value)} placeholder="e.g. 185.00" />
      <div role="radiogroup" aria-label="Payment method" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10, margin: '16px 0' }}>
        {METHODS.map((m) => (
          <button key={m.value} type="button" role="radio" aria-checked={method === m.value} onClick={() => setMethod(m.value)}
            style={{ textAlign: 'left', padding: '12px 14px', cursor: 'pointer', background: method === m.value ? 'rgba(215,182,93,0.12)' : 'transparent', border: `1px solid ${method === m.value ? 'var(--color-gold)' : 'var(--color-border)'}`, color: '#FFF' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>{m.icon}{m.label}</span>
            <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: 4 }}>{m.help}</span>
          </button>
        ))}
      </div>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={run}>
        {busy ? 'Working…' : method === 'cash' ? 'Confirm fare and record cash' : method === 'later' ? 'Confirm fare' : 'Confirm fare and create payment link'}
      </button>
    </section>
  );
}
