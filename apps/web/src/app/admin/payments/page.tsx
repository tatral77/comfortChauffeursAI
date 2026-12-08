'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  listRefunds, refundSettings, bookingPaymentSources, createRefund, approveRefund, rejectRefund, confirmRefundReturn, refundSupplierShare, refundCreditNote,
  listPaymentLinks, createPaymentLink, cancelPaymentLink, recordCash, listCashReceipts, markCashBanked, reconcilePayments, listPaymentExceptions, findBookings
} from '@/lib/paymentsApi';
import { getStoredUser } from '@/lib/auth';
import { useDialogs } from '@/components/DialogProvider';
import { useLiveTick } from '@/lib/useLiveTick';

const panel: React.CSSProperties = { background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '16px' };
const btn: React.CSSProperties = { padding: '4px 10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer' };
const gold: React.CSSProperties = { ...btn, background: '#D7B65D', color: '#0E1217', border: 'none', fontWeight: 700 };
const inp: React.CSSProperties = { padding: '6px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', width: '100%' };
const gbp = (p?: number | null) => `£${((p || 0) / 100).toFixed(2)}`;
const when = (v?: string | null) => (v ? new Date(v).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const TABS = ['refunds', 'links', 'cash', 'reconcile'] as const;

export default function PaymentsPage() {
  const dlg = useDialogs();
  const roles = useMemo(() => getStoredUser()?.roles || [], []);
  const canCash = roles.includes('admin') || roles.includes('finance');
  const [tab, setTab] = useState<(typeof TABS)[number]>('refunds');
  const [msg, setMsg] = useState('');
  const run = async (fn: () => Promise<unknown>, ok: string, reload: () => Promise<unknown>) => {
    setMsg('');
    try { await fn(); setMsg(ok); await reload(); } catch (e: any) { setMsg(e.message || 'Failed.'); }
  };

  // ---- refunds
  const [refunds, setRefunds] = useState<any[]>([]);
  const [settings, setSettings] = useState<any | null>(null);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<any[]>([]);
  const [src, setSrc] = useState<any | null>(null);
  const [rf, setRf] = useState({ source: '', pounds: '', reason: '', evidence: '', method: 'company_funded' });
  const loadRefunds = useCallback(async () => { try { setRefunds(await listRefunds()); setSettings(await refundSettings()); } catch (e: any) { setMsg(e.message); } }, []);
  const tick = useLiveTick();
  useEffect(() => { loadRefunds(); }, [loadRefunds, tick]);
  const pick = src?.sources.find((s: any) => `${s.type}:${s.id}` === rf.source);

  // ---- links
  const [links, setLinks] = useState<any[]>([]);
  const [lf, setLf] = useState({ booking: '', pounds: '', hours: '72' });
  const loadLinks = useCallback(async () => { try { setLinks(await listPaymentLinks()); } catch (e: any) { setMsg(e.message); } }, []);
  useEffect(() => { if (tab === 'links') loadLinks(); }, [tab, loadLinks]);

  // ---- cash
  const [cash, setCash] = useState<any | null>(null);
  const [cf, setCf] = useState({ booking: '', pounds: '', ref: '' });
  const loadCash = useCallback(async () => { try { setCash(await listCashReceipts()); } catch (e: any) { setMsg(e.message); } }, []);
  useEffect(() => { if (tab === 'cash' && canCash) loadCash(); }, [tab, canCash, loadCash]);

  // ---- reconcile
  const [recText, setRecText] = useState('[\n  {"external_reference": "pi_test_...", "amount_pence": 10000, "status": "succeeded"}\n]');
  const [recResult, setRecResult] = useState<any | null>(null);
  const [exceptions, setExceptions] = useState<any[]>([]);
  useEffect(() => { if (tab === 'reconcile' && canCash) listPaymentExceptions().then(setExceptions).catch(() => undefined); }, [tab, canCash]);

  const lookup = async (text: string, cb: (b: any[]) => void) => { if (text.trim().length >= 3) { try { cb((await findBookings(text.trim())).slice(0, 8)); } catch (e: any) { setMsg(e.message); } } };
  const ask = async (q: string, o: Record<string, unknown> = {}) => (await dlg.prompt({ title: 'Details needed', message: q, inputLabel: 'Your answer', required: true, ...o })) || '';

  return (
    <div>
      <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#F3F4F6', margin: 0 }}>Payments and Refunds</h1>
      <p style={{ color: '#9CA3AF', margin: '4px 0 14px 0' }}>Card links, cash, reconciliation and refunds. Where the money first went decides how it is returned.</p>
      {msg && <div role="status" style={{ color: '#FBBF24', marginBottom: '10px' }}>{msg}</div>}
      <div role="tablist" style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
        {TABS.filter((t) => canCash || t === 'refunds' || t === 'links').map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} style={{ ...btn, borderColor: tab === t ? '#D7B65D' : '#374151', color: tab === t ? '#D7B65D' : '#E5E7EB' }}>
            {{ refunds: 'Refunds', links: 'Payment links', cash: 'Cash', reconcile: 'Reconciliation' }[t]}
          </button>
        ))}
      </div>

      {tab === 'refunds' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) minmax(360px, 1.4fr)', gap: '16px' }}>
          <div style={panel}>
            <h2 style={{ margin: '0 0 8px 0', fontSize: '1rem' }}>New refund</h2>
            {!src ? (
              <>
                <input style={inp} placeholder="Booking reference or customer" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') lookup(search, setFound); }} />
                <button style={{ ...btn, marginTop: '6px' }} onClick={() => lookup(search, setFound)}>Find</button>
                {found.map((b) => (
                  <button key={b.id} style={{ ...btn, display: 'block', width: '100%', textAlign: 'left', marginTop: '6px' }} onClick={async () => { try { setSrc(await bookingPaymentSources(b.id)); setFound([]); } catch (e: any) { setMsg(e.message); } }}>
                    {b.publicReference || b.public_reference} • {b.bookerName || b.booker_name}
                  </button>
                ))}
              </>
            ) : (
              <div style={{ display: 'grid', gap: '8px' }}>
                <div><strong>{src.bookingReference}</strong> <span style={{ color: '#9CA3AF' }}>paid {gbp(src.totalPaidPence)}, refunded {gbp(src.totalRefundedPence)}</span></div>
                <label style={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Original payment
                  <select style={inp} value={rf.source} onChange={(e) => setRf({ ...rf, source: e.target.value })}>
                    <option value="">Choose...</option>
                    {src.sources.map((s: any) => <option key={`${s.type}:${s.id}`} value={`${s.type}:${s.id}`}>{s.label} — {gbp(s.refundablePence)} refundable of {gbp(s.amountPence)}</option>)}
                  </select>
                </label>
                {pick?.type === 'collection' && (
                  <label style={{ fontSize: '0.78rem', color: '#9CA3AF' }}>How the customer gets it back
                    <select style={inp} value={rf.method} onChange={(e) => setRf({ ...rf, method: e.target.value })}>
                      <option value="company_funded">The company pays the customer</option>
                      <option value="supplier_return">The supplier returns it to the customer</option>
                    </select>
                  </label>
                )}
                <label style={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Amount (£)<input style={inp} value={rf.pounds} onChange={(e) => setRf({ ...rf, pounds: e.target.value })} /></label>
                <label style={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Reason<input style={inp} value={rf.reason} onChange={(e) => setRf({ ...rf, reason: e.target.value })} /></label>
                {pick?.origin === 'company_cash' && <label style={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Evidence (signed slip or payout reference)<input style={inp} value={rf.evidence} onChange={(e) => setRf({ ...rf, evidence: e.target.value })} /></label>}
                {pick && <div style={{ color: '#9CA3AF', fontSize: '0.78rem' }}>
                  {pick.origin === 'company_card' ? 'Goes back to the customer through the original card payment.' : pick.origin === 'company_cash' ? 'A cash refund is recorded here. The card provider is not used.' : 'The supplier still holds this money. It is returned by the supplier, or paid by the company.'}
                  {settings && ` Above ${gbp(settings.approvalThresholdPence)} a second person approves.`}
                </div>}
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button style={gold} disabled={!pick} onClick={() => run(() => createRefund({ booking_id: src.bookingId, ...(pick.type === 'transaction' ? { transaction_id: pick.id } : { collection_id: pick.id, method: rf.method }), amount_pence: Math.round(Number(rf.pounds) * 100), reason: rf.reason, evidence_reference: rf.evidence || undefined, idempotency_key: `w-${Date.now()}` }), 'Refund saved.', async () => { setSrc(null); setRf({ source: '', pounds: '', reason: '', evidence: '', method: 'company_funded' }); await loadRefunds(); })}>Create refund</button>
                  <button style={btn} onClick={() => setSrc(null)}>Other booking</button>
                </div>
              </div>
            )}
          </div>
          <div style={panel}>
            <h2 style={{ margin: '0 0 8px 0', fontSize: '1rem' }}>Refunds</h2>
            {refunds.length === 0 && <div style={{ color: '#9CA3AF' }}>None yet.</div>}
            {refunds.map((r) => (
              <div key={r.id} style={{ borderTop: '1px solid #28313E', padding: '8px 0', fontSize: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <div><strong>{r.bookingReference}</strong> • {gbp(r.amountPence)} • {String(r.method || r.origin || '').replace(/_/g, ' ')} • <span style={{ color: r.status === 'processed' ? '#34D399' : r.status === 'failed' || r.status === 'rejected' ? '#F87171' : '#FBBF24' }}>{r.status.replace(/_/g, ' ')}</span></div>
                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                    {['pending_approval', 'pending'].includes(r.status) && <button style={gold} onClick={() => run(() => approveRefund(r.id), 'Approved.', loadRefunds)}>Approve</button>}
                    {['pending_approval', 'pending'].includes(r.status) && <button style={btn} onClick={async () => { const x = await ask('Why reject?'); if (x) run(() => rejectRefund(r.id, x), 'Rejected.', loadRefunds); }}>Reject</button>}
                    {r.status === 'awaiting_return' && <button style={gold} onClick={async () => { const x = await ask('Evidence: bank reference or receipt number'); if (x) run(() => confirmRefundReturn(r.id, x), 'Confirmed.', loadRefunds); }}>Confirm it happened</button>}
                    {r.status === 'processed' && !r.creditNoteIssued && <button style={btn} onClick={() => run(() => refundCreditNote(r.id), 'Credit note issued.', loadRefunds)}>Credit note</button>}
                    {r.supplierLiability === 'undecided' && r.origin === 'supplier_held' || (r.supplierLiability === 'undecided' && r.jobId) ? <button style={btn} onClick={async () => { const d = await dlg.prompt({ title: 'Supplier share of this refund', message: 'Decide once. A supplier share reduces the supplier\'s earnings, never the customer\'s refund.', inputLabel: 'How much should the supplier bear?', choices: [{ value: 'none', label: 'None', hint: 'The company bears the refund' }, { value: 'partial', label: 'Part of it', hint: 'You will enter the amount' }, { value: 'full', label: 'All of it' }], confirmLabel: 'Continue' }); if (!d) return; const why = await ask('Reason (kept on record)', { title: 'Reason for the decision' }); if (!why) return; const amount = d === 'partial' ? await dlg.prompt({ title: 'Supplier share amount', inputLabel: 'Amount in pounds', type: 'number', multiline: false, required: true, confirmLabel: 'Save decision' }) : null; if (d === 'partial' && !amount) return; const pence = d === 'partial' ? Math.round(Number(amount) * 100) : undefined; run(() => refundSupplierShare(r.id, { supplier_liability: d, supplier_liability_pence: pence, liability_reason: why }), 'Decision saved.', loadRefunds); }}>Supplier share</button> : null}
                  </div>
                </div>
                <div style={{ color: '#9CA3AF' }}>{r.reason}{r.failureReason ? ` — ${r.failureReason}` : ''}{r.supplierLiability && r.supplierLiability !== 'undecided' ? ` • supplier share: ${r.supplierLiability}${r.supplierShareApplied ? ' (applied)' : ''}` : ''}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'links' && (
        <div style={{ ...panel }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: '8px', alignItems: 'end', marginBottom: '12px' }}>
            <label style={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Booking reference
              <input style={inp} value={lf.booking} onChange={(e) => setLf({ ...lf, booking: e.target.value })} placeholder="e.g. CC-BK-..." />
            </label>
            <label style={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Amount £ (blank = all that is unpaid)<input style={inp} value={lf.pounds} onChange={(e) => setLf({ ...lf, pounds: e.target.value })} /></label>
            <label style={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Valid for (hours)<input style={inp} value={lf.hours} onChange={(e) => setLf({ ...lf, hours: e.target.value })} /></label>
            <button style={gold} onClick={() => run(async () => { const b = (await findBookings(lf.booking.trim())).find((x: any) => (x.publicReference || x.public_reference) === lf.booking.trim()); if (!b) throw new Error('Booking not found.'); const l = await createPaymentLink({ booking_id: b.id, amount_pence: lf.pounds ? Math.round(Number(lf.pounds) * 100) : undefined, expires_in_hours: Number(lf.hours) || undefined }); setMsg(`Link created: ${window.location.origin}${l.url}`); }, 'Created.', loadLinks)}>Create link</button>
          </div>
          {links.map((l) => (
            <div key={l.id} style={{ borderTop: '1px solid #28313E', padding: '8px 0', fontSize: '0.85rem', display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <div>{l.bookingReference || 'Supplier remittance'} • {gbp(l.amountPence)} • <strong style={{ color: l.status === 'paid' ? '#34D399' : l.status === 'active' ? '#38BDF8' : '#F87171' }}>{l.status}</strong> • until {when(l.expiresAt)}
                <div style={{ color: '#9CA3AF', wordBreak: 'break-all' }}>{l.status === 'active' ? `${typeof window !== 'undefined' ? window.location.origin : ''}${l.url}` : ''}</div></div>
              {l.status === 'active' && <button style={btn} onClick={async () => { const x = await ask('Why cancel this link?'); if (x) run(() => cancelPaymentLink(l.id, x), 'Cancelled.', loadLinks); }}>Cancel</button>}
            </div>
          ))}
        </div>
      )}

      {tab === 'cash' && canCash && (
        <div style={panel}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: '8px', alignItems: 'end', marginBottom: '12px' }}>
            <label style={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Booking reference<input style={inp} value={cf.booking} onChange={(e) => setCf({ ...cf, booking: e.target.value })} /></label>
            <label style={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Cash received (£)<input style={inp} value={cf.pounds} onChange={(e) => setCf({ ...cf, pounds: e.target.value })} /></label>
            <label style={{ fontSize: '0.78rem', color: '#9CA3AF' }}>Receipt book reference<input style={inp} value={cf.ref} onChange={(e) => setCf({ ...cf, ref: e.target.value })} /></label>
            <button style={gold} onClick={() => run(async () => { const b = (await findBookings(cf.booking.trim())).find((x: any) => (x.publicReference || x.public_reference) === cf.booking.trim()); if (!b) throw new Error('Booking not found.'); await recordCash({ booking_id: b.id, amount_pence: Math.round(Number(cf.pounds) * 100), receipt_reference: cf.ref || undefined, idempotency_key: `c-${Date.now()}` }); }, 'Cash recorded and a receipt emailed.', loadCash)}>Record cash</button>
          </div>
          {cash && <div style={{ color: '#FBBF24', marginBottom: '8px' }}>Not yet banked: {gbp(cash.unbankedPence)} in {cash.unbankedCount} receipt(s)</div>}
          {cash?.receipts.map((c: any) => (
            <div key={c.id} style={{ borderTop: '1px solid #28313E', padding: '6px 0', fontSize: '0.85rem', display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <div>{c.bookingReference} • {gbp(c.amountPence)} • {c.receiptNumber} • {c.status}{c.bankReference ? ` (${c.bankReference})` : ''}</div>
              {c.status === 'recorded' && <button style={btn} onClick={async () => { const x = await ask('Bank paying-in reference'); if (x) run(() => markCashBanked(c.id, x), 'Marked as banked.', loadCash); }}>Mark banked</button>}
            </div>
          ))}
        </div>
      )}

      {tab === 'reconcile' && canCash && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) minmax(300px, 1fr)', gap: '16px' }}>
          <div style={panel}>
            <h2 style={{ margin: '0 0 8px 0', fontSize: '1rem' }}>Compare with the provider&apos;s records</h2>
            <p style={{ color: '#9CA3AF', fontSize: '0.8rem', margin: '0 0 6px 0' }}>Paste the provider&apos;s payments as JSON: external_reference, amount_pence, status, and type (payment or refund).</p>
            <textarea style={{ ...inp, minHeight: '160px', fontFamily: 'monospace' }} value={recText} onChange={(e) => setRecText(e.target.value)} />
            <button style={{ ...gold, marginTop: '8px' }} onClick={async () => { try { setRecResult(await reconcilePayments(JSON.parse(recText))); setMsg(''); } catch (e: any) { setMsg(e.message || 'Check the JSON.'); } }}>Reconcile</button>
            {recResult && (
              <div style={{ marginTop: '10px', fontSize: '0.85rem' }}>
                <div style={{ color: '#34D399' }}>{recResult.matched} matched</div>
                {recResult.mismatched.map((m: any) => <div key={m.reference} style={{ color: '#FBBF24' }}>Different: {m.reference} (provider {gbp(m.providerAmountPence)} {m.providerStatus}, ours {gbp(m.localAmountPence)} {m.localStatus})</div>)}
                {recResult.missingLocally.map((m: any) => <div key={m.reference} style={{ color: '#F87171' }}>Unknown to us: {m.reference} {gbp(m.amountPence)}</div>)}
                {recResult.missingAtProvider.map((m: any) => <div key={m.reference} style={{ color: '#F87171' }}>Not in the provider list: {m.reference} {gbp(m.amountPence)}</div>)}
              </div>
            )}
          </div>
          <div style={panel}>
            <h2 style={{ margin: '0 0 8px 0', fontSize: '1rem' }}>Needs attention</h2>
            {exceptions.length === 0 && <div style={{ color: '#9CA3AF' }}>Nothing.</div>}
            {exceptions.map((e) => <div key={`${e.kind}${e.id}`} style={{ borderTop: '1px solid #28313E', padding: '6px 0', fontSize: '0.85rem' }}>{e.bookingReference} • {gbp(e.amountPence)} • {e.kind}<div style={{ color: '#9CA3AF' }}>{e.detail}</div></div>)}
          </div>
        </div>
      )}
    </div>
  );
}
