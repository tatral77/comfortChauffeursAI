'use client';

import { ChauffeurBalance } from '@/components/ChauffeurBalance';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  listSupplierAccounts, getSupplierAccount, getSupplierStatement, listSupplierSettlements, listCollections, decideCollection,
  createSettlement, completeSettlement, payViaStripe, postAdjustment, postOpeningBalance, holdSupplier, releaseSupplier, reviewHolds
} from '@/lib/ledgerApi';
import { getChauffeurBalance } from '@/lib/api';
import { getStoredUser } from '@/lib/auth';
import { useDialogs } from '@/components/DialogProvider';
import { useLiveTick } from '@/lib/useLiveTick';

const panel: React.CSSProperties = { background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '16px' };
const btn: React.CSSProperties = { padding: '4px 10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer' };
const gold: React.CSSProperties = { ...btn, background: '#D7B65D', color: '#0E1217', border: 'none', fontWeight: 700 };
const inp: React.CSSProperties = { padding: '6px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', width: '100%' };
const gbp = (p?: number | null) => `£${(Math.abs(p || 0) / 100).toFixed(2)}`;
const signed = (p: number) => `${p >= 0 ? '+' : '-'}${gbp(p)}`;
const when = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-GB') : '-');

export default function SupplierAccountsPage() {
  const dlg = useDialogs();
  const isAdmin = useMemo(() => !!getStoredUser()?.roles?.includes('admin'), []);
  const [list, setList] = useState<any[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [acct, setAcct] = useState<any | null>(null);
  const [stmt, setStmt] = useState<any | null>(null);
  const [cols, setCols] = useState<any[]>([]);
  const [setts, setSetts] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [sForm, setSForm] = useState({ kind: 'supplier_pays_company_pending', pounds: '', method: 'bank_transfer', ref: '', notes: '', job: '', key: `ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` });
  const [bookingOptions, setBookingOptions] = useState<Array<{ jobId: string; bookingReference: string; balancePence: number; owes: string }>>([]);
  useEffect(() => {
    if (!sel) { setBookingOptions([]); return; }
    let live = true;
    getChauffeurBalance(sel).then((d: any) => live && setBookingOptions(d?.bookings || [])).catch(() => live && setBookingOptions([]));
    return () => { live = false; };
  }, [sel, setts.length]);
  const [aForm, setAForm] = useState({ effect: 'supplier_owes_less', pounds: '', reason: '' });
  const [oForm, setOForm] = useState({ direction: 'supplier_owes', pounds: '', asOf: new Date().toISOString().slice(0, 10), reason: '' });

  const loadList = useCallback(async () => { try { setList(await listSupplierAccounts()); } catch (e: any) { setMsg(e.message); } }, []);
  const tick = useLiveTick();
  useEffect(() => { loadList(); }, [loadList, tick]);

  const open = useCallback(async (id: string) => {
    setSel(id);
    try {
      const [a, s, c, st] = await Promise.all([getSupplierAccount(id), getSupplierStatement(id), listCollections(id), listSupplierSettlements(id)]);
      setAcct(a); setStmt(s); setCols(c); setSetts(st);
    } catch (e: any) { setMsg(e.message); }
  }, []);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg('');
    try { await fn(); setMsg(ok); await loadList(); if (sel) await open(sel); return true; } catch (e: any) { setMsg(e.message || 'Failed.'); return false; }
  };
  const ask = async (q: string, o: Record<string, unknown> = {}) => (await dlg.prompt({ title: 'Details needed', message: q, inputLabel: 'Your answer', required: true, ...o })) || '';
  const pence = (v: string) => Math.round(Number(v) * 100);

  function submitSettlement(e: React.FormEvent) {
    e.preventDefault();
    if (!sel) return;
    const amount = pence(sForm.pounds);
    if (!(amount > 0)) { setMsg('Enter an amount in pounds.'); return; }
    const map: Record<string, Record<string, unknown>> = {
      supplier_pays_company_pending: { direction: 'supplier_pays_company', completed: false, due_in_days: 7 },
      supplier_pays_company: { direction: 'supplier_pays_company', completed: true },
      company_pays_supplier: { direction: 'company_pays_supplier', completed: true },
      company_pays_supplier_pending: { direction: 'company_pays_supplier', completed: false, method: 'stripe' },
      offset: { direction: 'offset' }
    };
    if (sForm.kind === 'offset') { setMsg('For an offset, use the API with allocations naming each booking (owed and earned sides).'); return; }
    run(() => createSettlement(sel, { ...map[sForm.kind], amount_pence: amount, ...(sForm.kind === 'company_pays_supplier_pending' ? {} : { method: sForm.method }), external_reference: sForm.ref || undefined, notes: sForm.notes || undefined, allocations: sForm.job ? [{ job_id: sForm.job, amount_pence: amount }] : undefined, idempotency_key: sForm.key }), 'Saved.').then((done) => done && setSForm((f) => ({ ...f, pounds: '', ref: '', notes: '', key: `ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` })));
  }

  return (
    <div>
      <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#F3F4F6', margin: 0 }}>Supplier Accounts</h1>
      <p style={{ color: '#9CA3AF', margin: '4px 0 16px 0' }}>Who owes what between Comfort Chauffeurs and each supplier, worked out from an append-only journal. Corrections are reversals, never edits.</p>
      {msg && <div role="status" style={{ color: '#FBBF24', marginBottom: '10px' }}>{msg}</div>}
      <div style={{ marginBottom: '12px' }}><button style={btn} onClick={() => run(async () => { const r = await reviewHolds(); setMsg(`${r.flagged.length} account(s) overdue or over the limit${r.autoHold ? ' (holds placed)' : ' (not held automatically)'}.`); }, '')}>Check overdue accounts</button></div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) minmax(460px, 2.4fr)', gap: '16px' }}>
        <div style={{ ...panel, alignSelf: 'start' }}>
          {list.length === 0 && <div style={{ color: '#9CA3AF' }}>No supplier has a balance, a collection to check or a hold.</div>}
          {list.map((s) => (
            <button key={s.supplier.id} onClick={() => open(s.supplier.id)} style={{ ...btn, display: 'block', width: '100%', textAlign: 'left', padding: '10px', marginBottom: '8px', borderColor: sel === s.supplier.id ? '#D7B65D' : '#374151' }}>
              <strong>{s.supplier.name}</strong>
              <div style={{ color: s.position === 'Supplier owes company' ? '#FBBF24' : s.position === 'Settled' ? '#9CA3AF' : '#34D399' }}>{s.position} {s.netPositionPence ? gbp(s.netPositionPence) : ''}</div>
              {s.awaitingVerification.count > 0 && <div style={{ color: '#38BDF8' }}>{s.awaitingVerification.count} collection(s) to check</div>}
              {s.overdue.isOverdue && <div style={{ color: '#F87171' }}>Overdue {gbp(s.overdue.overduePence)}</div>}
              {s.hold && <div style={{ color: '#F87171' }}>On hold</div>}
            </button>
          ))}
        </div>

        <div style={panel}>
          {!acct ? <div style={{ color: '#9CA3AF' }}>Select a supplier.</div> : (
            <div style={{ display: 'grid', gap: '16px' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.2rem' }}>{acct.supplier.name}</h2>
                <div style={{ fontSize: '1.5rem', fontWeight: 800, color: acct.position === 'Supplier owes company' ? '#FBBF24' : '#34D399' }}>{acct.position} {acct.netPositionPence ? gbp(acct.netPositionPence) : ''}</div>
                <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>{acct.explanation}</div>
                <div style={{ color: '#E5E7EB', fontSize: '0.8rem', marginTop: '6px' }}>
                  Earned (company owes) {gbp(acct.companyOwesSupplierPence)} • Customer money held (supplier owes) {gbp(acct.supplierOwesCompanyPence)} • Disputed, not in balance {gbp(acct.disputed.collectionsDisputedPence)} • To verify {gbp(acct.awaitingVerification.pence)}
                </div>
                <details style={{ margin: '10px 0' }}>
                  <summary style={{ cursor: 'pointer', color: '#D7B65D' }}>Booking-by-booking balance (agreed rate, expenses, collections, payments)</summary>
                  <div style={{ marginTop: '8px' }}><ChauffeurBalance providerId={acct.supplier.id} /></div>
                </details>
                <div style={{ color: '#9CA3AF', fontSize: '0.78rem', marginTop: '4px' }}>
                  Opening {signed(acct.lines.openingBalance)} • Earnings {signed(acct.lines.supplierEarnings)} • Waiting {signed(acct.lines.waitingCompensation)} • Customer money collected {signed(acct.lines.customerFundsCollected)} • Remittances {signed(acct.lines.supplierRemittances)} • Payments to supplier {signed(acct.lines.companyPayments)} • Adjustments {signed(acct.lines.adjustments)}
                </div>
                {acct.overdue.isOverdue && <div style={{ color: '#F87171', marginTop: '4px' }}>{gbp(acct.overdue.overduePence)} of customer money held longer than {acct.overdue.overdueDays} days.</div>}
                <div style={{ marginTop: '8px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {acct.hold
                    ? <button style={btn} onClick={async () => { const r = await ask('Reason for releasing the hold:'); if (r) run(() => releaseSupplier(acct.supplier.id, r), 'Hold released.'); }}>Release hold ({acct.hold.rule}: {acct.hold.reason})</button>
                    : <button style={btn} onClick={async () => { const r = await ask('Reason for putting this account on hold (no new work until released):'); if (r) run(() => holdSupplier(acct.supplier.id, r), 'Account on hold.'); }}>Put on hold</button>}
                </div>
              </div>

              <div>
                <h3 style={{ color: '#D7B65D', fontSize: '0.85rem', letterSpacing: '0.1em', margin: '0 0 6px 0' }}>COLLECTIONS BY THE SUPPLIER</h3>
                {cols.length === 0 && <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>None.</div>}
                {cols.map((c) => (
                  <div key={c.id} style={{ borderTop: '1px solid #28313E', padding: '6px 0', display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', fontSize: '0.85rem' }}>
                    <div>{c.bookingReference} • {gbp(c.amountPence)} • {String(c.method).replace('_', ' ')}{c.method === 'card_terminal' ? ' (supplier-held)' : ''} • {when(c.collectedOn)} • <strong style={{ color: c.status === 'verified' ? '#34D399' : '#FBBF24' }}>{c.status}</strong>{c.receiptReference ? ` • ${c.receiptReference}` : ''}{c.note ? <div style={{ color: '#9CA3AF' }}>{c.note}</div> : null}</div>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      {['declared', 'disputed'].includes(c.status) && <button style={gold} onClick={() => run(() => decideCollection(c.id, 'verify'), 'Verified and added to the account.')}>Verify</button>}
                      {c.status === 'declared' && <button style={btn} onClick={async () => { const r = await ask('Why reject?'); if (r) run(() => decideCollection(c.id, 'reject', r), 'Rejected.'); }}>Reject</button>}
                      {c.status === 'declared' && <button style={btn} onClick={async () => { const r = await ask('What is disputed?'); if (r) run(() => decideCollection(c.id, 'dispute', r), 'Marked disputed.'); }}>Dispute</button>}
                      {c.status === 'verified' && <button style={btn} onClick={async () => { const r = await ask('Why reverse this verified collection?'); if (r) run(() => decideCollection(c.id, 'reverse', r), 'Reversed.'); }}>Reverse</button>}
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <h3 style={{ color: '#D7B65D', fontSize: '0.85rem', letterSpacing: '0.1em', margin: '0 0 6px 0' }}>SETTLEMENTS</h3>
                {setts.map((s) => (
                  <div key={s.id} style={{ borderTop: '1px solid #28313E', padding: '6px 0', fontSize: '0.85rem', display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                    <div>{s.reference} • {s.direction.replace(/_/g, ' ')} • {gbp(s.amountPence)} • {s.status}{s.allocations.length ? ` • for ${s.allocations.map((a: any) => a.bookingReference).filter(Boolean).join(', ')}` : ''}</div>
                    {s.status === 'pending' && s.direction === 'company_pays_supplier' && (
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button style={gold} onClick={async () => { if (await dlg.confirm({ title: `Pay ${gbp(s.amountPence)} now?`, message: "The money is sent to the chauffeur's payout account through Stripe and cannot be taken back from here.", confirmLabel: 'Pay now' })) run(() => payViaStripe(s.id), 'Paid through Stripe.'); }}>Pay now (Stripe)</button>
                        <button style={btn} onClick={() => run(() => completeSettlement(s.id, { method: 'bank_transfer' }), 'Recorded as paid.')}>Paid by bank</button>
                      </div>
                    )}
                    {s.status === 'pending' && s.direction !== 'company_pays_supplier' && <button style={gold} onClick={() => run(() => completeSettlement(s.id, { method: 'bank_transfer' }), 'Recorded as received.')}>Money received</button>}
                  </div>
                ))}
                <form onSubmit={submitSettlement} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(140px, 100%), 1fr))', gap: '8px', marginTop: '8px', alignItems: 'end' }}>
                  <label style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Action
                    <select style={inp} value={sForm.kind} onChange={(e) => setSForm({ ...sForm, kind: e.target.value })}>
                      <option value="supplier_pays_company_pending">Ask supplier to send money</option>
                      <option value="supplier_pays_company">Record money received</option>
                      <option value="company_pays_supplier_pending">Prepare payment to supplier (pay by Stripe)</option>
                      <option value="company_pays_supplier">Record payment to supplier</option>
                      <option value="offset">Offset (API only)</option>
                    </select>
                  </label>
                  <label style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Amount (£)<input style={inp} value={sForm.pounds} onChange={(e) => setSForm({ ...sForm, pounds: e.target.value })} /></label>
                  <label style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Method
                    <select style={inp} value={sForm.method} onChange={(e) => setSForm({ ...sForm, method: e.target.value })}>
                      <option value="bank_transfer">Online transfer</option>
                      <option value="cash">Cash</option>
                    </select>
                  </label>
                  <label style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Booking (optional)
                    <select style={inp} value={sForm.job} onChange={(e) => setSForm({ ...sForm, job: e.target.value })}>
                      <option value="">Account level, no booking</option>
                      {bookingOptions.map((b) => <option key={b.jobId} value={b.jobId}>{b.bookingReference}: {b.owes === 'settled' ? 'settled' : `${gbp(b.balancePence)} ${b.owes === 'comfort_owes_chauffeur' ? 'Comfort owes' : 'chauffeur owes'}`}</option>)}
                    </select>
                  </label>
                  <label style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Reference<input style={inp} value={sForm.ref} onChange={(e) => setSForm({ ...sForm, ref: e.target.value })} /></label>
                  <button style={gold} type="submit">Save</button>
                </form>
              </div>

              <div>
                <h3 style={{ color: '#D7B65D', fontSize: '0.85rem', letterSpacing: '0.1em', margin: '0 0 6px 0' }}>MANUAL ADJUSTMENT (REASON REQUIRED, AUDITED)</h3>
                <form onSubmit={(e) => { e.preventDefault(); run(() => postAdjustment(acct.supplier.id, { effect: aForm.effect, amount_pence: pence(aForm.pounds), reason: aForm.reason }), 'Adjustment posted.'); }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: '8px', alignItems: 'end' }}>
                  <label style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Effect
                    <select style={inp} value={aForm.effect} onChange={(e) => setAForm({ ...aForm, effect: e.target.value })}>
                      <option value="supplier_owes_less">Supplier owes less</option><option value="supplier_owes_more">Supplier owes more</option>
                      <option value="company_owes_more">Company owes more</option><option value="company_owes_less">Company owes less</option>
                    </select>
                  </label>
                  <label style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Amount (£)<input style={inp} value={aForm.pounds} onChange={(e) => setAForm({ ...aForm, pounds: e.target.value })} /></label>
                  <label style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Reason<input style={inp} value={aForm.reason} onChange={(e) => setAForm({ ...aForm, reason: e.target.value })} /></label>
                  <button style={gold} type="submit">Post adjustment</button>
                </form>
                {isAdmin && (
                  <form onSubmit={(e) => { e.preventDefault(); run(() => postOpeningBalance(acct.supplier.id, { direction: oForm.direction, amount_pence: pence(oForm.pounds), as_of: oForm.asOf, reason: oForm.reason }), 'Opening balance posted.'); }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: '8px', alignItems: 'end', marginTop: '10px' }}>
                    <label style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Opening balance (once)
                      <select style={inp} value={oForm.direction} onChange={(e) => setOForm({ ...oForm, direction: e.target.value })}><option value="supplier_owes">Supplier owes company</option><option value="company_owes">Company owes supplier</option></select>
                    </label>
                    <label style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Amount (£)<input style={inp} value={oForm.pounds} onChange={(e) => setOForm({ ...oForm, pounds: e.target.value })} /></label>
                    <label style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>As of<input style={inp} type="date" value={oForm.asOf} onChange={(e) => setOForm({ ...oForm, asOf: e.target.value })} /></label>
                    <label style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Reason<input style={inp} value={oForm.reason} onChange={(e) => setOForm({ ...oForm, reason: e.target.value })} /></label>
                    <button style={btn} type="submit">Post opening balance</button>
                  </form>
                )}
              </div>

              <div style={{ overflowX: 'auto' }}>
                <h3 style={{ color: '#D7B65D', fontSize: '0.85rem', letterSpacing: '0.1em', margin: '0 0 6px 0' }}>STATEMENT</h3>
                <p style={{ color: '#9CA3AF', fontSize: '0.75rem', margin: '0 0 6px 0' }}>{stmt?.note}</p>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                  <thead><tr style={{ color: '#9CA3AF', textAlign: 'left' }}>{['Date', 'Booking', 'What', 'Change', 'Position after'].map((h) => <th key={h} style={{ padding: '4px' }}>{h}</th>)}</tr></thead>
                  <tbody>
                    {stmt?.lines.map((l: any) => (
                      <tr key={l.entryId} style={{ borderTop: '1px solid #28313E', verticalAlign: 'top' }}>
                        <td style={{ padding: '4px' }}>{when(l.date)}</td>
                        <td style={{ padding: '4px' }}>{l.bookingReference || '-'}</td>
                        <td style={{ padding: '4px' }}>{l.description}{l.reversal ? ' (reversal)' : ''}
                          <button style={{ ...btn, marginLeft: '6px', padding: '1px 6px' }} onClick={async () => { const r = await ask('Reverse this entry? Reason:'); if (r) run(async () => { await (await import('@/lib/api')).dispatchRequest('POST', `/admin/finance/journal/${l.entryId}/reverse`, { reason: r }); }, 'Reversed.'); }}>Reverse</button></td>
                        <td style={{ padding: '4px', color: l.companyOwesSupplierChangePence >= 0 ? '#34D399' : '#FBBF24' }}>{signed(l.companyOwesSupplierChangePence)}</td>
                        <td style={{ padding: '4px' }}>{l.runningPosition} {l.runningNetPence ? gbp(l.runningNetPence) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
