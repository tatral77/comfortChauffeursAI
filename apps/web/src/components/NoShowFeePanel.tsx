'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { dispatchRequest } from '@/lib/api';

interface Detail {
  jobId: string; isNoShow: boolean; decided: boolean; decision: string | null; feePence: number | null; reason: string | null;
  farePence: number | null; paidPence: number; outstandingPence: number | null; defaultFeePence: number | null; manualOnly: boolean; note: string | null;
}
interface Result { feePence: number; writtenOffPence: number; outstandingPence: number; refundDuePence: number; paymentUrl: string | null; paymentError: string | null; message?: string }

const gbp = (p?: number | null) => (p == null ? '-' : `£${(p / 100).toFixed(2)}`);
const field: React.CSSProperties = { padding: '8px 10px', background: '#0F1318', border: '1px solid #374151', borderRadius: 4, color: '#FFF', width: '100%' };

/**
 * Staff decide the fee for a passenger no-show: the full fare (default), a reduced fee, or waived. Shown only for a journey the
 * chauffeur marked as a no-show. A reduction or waiver needs a reason; the customer is then sent a payment link for what is still owed.
 */
export function NoShowFeePanel({ jobId, onChanged }: { jobId: string; onChanged?: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [decision, setDecision] = useState<'charge_full' | 'reduce' | 'waive'>('charge_full');
  const [pounds, setPounds] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);

  const load = useCallback(() => {
    dispatchRequest('GET', `/admin/jobs/${jobId}/no-show`).then((r) => setD(r as Detail)).catch(() => setD(null));
  }, [jobId]);
  useEffect(load, [load]);

  if (!d || !d.isNoShow) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const fee = decision === 'reduce' ? Math.round(Number(pounds) * 100) : undefined;
      if (decision === 'reduce' && !(fee && fee > 0)) throw new Error('Enter the reduced fee in pounds, for example 80.00.');
      const r = (await dispatchRequest('POST', `/admin/jobs/${jobId}/no-show`, { decision, fee_pence: fee, reason: reason.trim() || undefined })) as Result;
      setResult(r);
      load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not save the decision.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Passenger no-show fee" style={{ display: 'grid', gap: '10px', padding: '14px', border: '1px solid #7F1D1D', borderRadius: 8, background: '#12171B', margin: '12px 0' }}>
      <h3 style={{ margin: 0, color: '#FCA5A5' }}>Passenger no-show: decide the fee</h3>
      {d.decided ? (
        <div style={{ color: '#F3F4F6' }}>
          Decided: <strong>{d.decision === 'charge_full' ? 'full fare' : d.decision === 'reduce' ? 'reduced fee' : 'waived'}</strong>, fee {gbp(d.feePence)}.{d.reason ? ` Reason: ${d.reason}` : ''}
          {result && (
            <div style={{ marginTop: 8, color: '#9CA3AF' }}>
              {result.outstandingPence > 0 ? `The customer still owes ${gbp(result.outstandingPence)}${result.paymentError ? `, but the payment link could not be sent: ${result.paymentError}` : '; a payment link has been emailed.'}` : 'Nothing further is owed.'}
              {result.message && <div style={{ color: '#FBBF24' }}>{result.message}</div>}
            </div>
          )}
        </div>
      ) : d.manualOnly ? (
        <div style={{ color: '#FBBF24' }}>{d.note}</div>
      ) : (
        <form onSubmit={submit} style={{ display: 'grid', gap: '10px' }}>
          <div style={{ color: '#9CA3AF' }}>Fare {gbp(d.farePence)}, already paid {gbp(d.paidPence)}. The chauffeur is still paid the agreed rate.</div>
          <div role="radiogroup" aria-label="Fee decision" style={{ display: 'grid', gap: '6px', color: '#F3F4F6' }}>
            <label><input type="radio" name="ns" checked={decision === 'charge_full'} onChange={() => setDecision('charge_full')} /> Charge the full fare ({gbp(d.defaultFeePence)})</label>
            <label><input type="radio" name="ns" checked={decision === 'reduce'} onChange={() => setDecision('reduce')} /> Charge a reduced fee</label>
            <label><input type="radio" name="ns" checked={decision === 'waive'} onChange={() => setDecision('waive')} /> Waive the fee</label>
          </div>
          {decision === 'reduce' && (
            <div>
              <label htmlFor="ns-fee" style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>Reduced fee (£)</label>
              <input id="ns-fee" inputMode="decimal" value={pounds} onChange={(e) => setPounds(e.target.value)} placeholder="80.00" style={field} />
            </div>
          )}
          {decision !== 'charge_full' && (
            <div>
              <label htmlFor="ns-reason" style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>Reason (kept on record) *</label>
              <input id="ns-reason" value={reason} onChange={(e) => setReason(e.target.value)} style={field} />
            </div>
          )}
          {error && <div role="alert" style={{ color: '#FCA5A5' }}>{error}</div>}
          <button type="submit" disabled={busy} style={{ justifySelf: 'start', padding: '10px 18px', background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: 4, fontWeight: 700, cursor: busy ? 'not-allowed' : 'pointer' }}>
            {busy ? 'Saving...' : decision === 'waive' ? 'Waive the fee' : 'Confirm and email the customer'}
          </button>
        </form>
      )}
    </section>
  );
}
