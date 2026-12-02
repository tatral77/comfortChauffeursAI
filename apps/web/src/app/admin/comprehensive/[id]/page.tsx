'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { getComprehensiveBooking, issueItineraryQuote, decideComprehensiveVariation, submitPartialCancellation } from '@/lib/api';
import { Field, Notice, Panel, Pill, Stat, fmtDate, fmtWhen, input, poundsFromPence, td, th } from '@/components/EventUi';
import { useDialogs } from '@/components/DialogProvider';
import { useLiveTick } from '@/lib/useLiveTick';
import CountInput from '@/components/CountInput';

interface Line { key: string; jobId?: string; description: string; quantity: number; price: string }

const TYPE_LABEL: Record<string, string> = { transfer: 'Transfer', standby: 'Standby', disposal: 'Disposal', tour_day: 'Tour day' };
const toPence = (v: string) => Math.round((Number(v) || 0) * 100);
let k = 0;
const key = () => `l${Date.now()}${k++}`;

export default function AdminEventBookingPage() {
  const dlg = useDialogs();
  const params = useParams();
  const id = params?.id as string;
  const [b, setB] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState('');

  const [lines, setLines] = useState<Line[]>([]);
  const [discount, setDiscount] = useState('');
  const [vatMode, setVatMode] = useState<'auto' | 'none' | 'custom'>('auto');
  const [vatCustom, setVatCustom] = useState('');
  const [payTerms, setPayTerms] = useState('50% deposit on acceptance, balance 14 days before the first journey.');
  const [cancelTerms, setCancelTerms] = useState('Cancellations within 48 hours of a journey may incur 50% of that vehicle fee.');
  const [showBuilder, setShowBuilder] = useState(false);

  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelFee, setCancelFee] = useState('');
  const [showCancel, setShowCancel] = useState(false);

  const jobs: any[] = b?.jobs || [];
  const revisions: any[] = b?.revisions || [];
  const issued = revisions.find((r) => r.status === 'issued');

  const buildLines = useCallback((data: any) => {
    const latest = (data.revisions || []).find((r: any) => r.status === 'issued' || r.status === 'accepted') || (data.revisions || [])[0];
    const existing: any[] = latest?.items?.filter((i: any) => Number(i.unit_price_pence) > 0) || [];
    if (existing.length) {
      setLines(existing.map((i: any) => ({ key: key(), jobId: i.job_id || undefined, description: i.description, quantity: i.quantity, price: (Number(i.unit_price_pence) / 100).toFixed(2) })));
      if (latest) setDiscount(Number(latest.discount_pence) ? (Number(latest.discount_pence) / 100).toFixed(2) : '');
    } else {
      setLines((data.jobs || []).filter((j: any) => !j.isCancelled).map((j: any) => ({
        key: key(), jobId: j.id, quantity: 1, price: '',
        description: `Vehicle ${j.sequence} (day ${j.dayNumber}): ${j.vehicle?.name}, ${j.pickupAddress} to ${j.dropoffAddress}`
      })));
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await getComprehensiveBooking(id);
      setB(data);
      buildLines(data);
      setError('');
    } catch (e: any) {
      setError(e.message || 'Failed to load this event booking.');
    } finally {
      setLoading(false);
    }
  }, [id, buildLines]);
  const tick = useLiveTick();
  useEffect(() => { if (id) load(); }, [id, load, tick]);

  const totals = useMemo(() => {
    const net = lines.reduce((a, l) => a + toPence(l.price) * (Number(l.quantity) || 0), 0);
    const disc = Math.min(toPence(discount), net);
    const vat = vatMode === 'none' ? 0 : vatMode === 'custom' ? toPence(vatCustom) : Math.round((net - disc) * 0.2);
    return { net, disc, vat, gross: Math.max(0, net - disc + vat) };
  }, [lines, discount, vatMode, vatCustom]);

  const run = async (name: string, fn: () => Promise<any>, success: string) => {
    setBusy(name); setError(''); setOk('');
    try { await fn(); setOk(success); await load(); } catch (e: any) { setError(e.message || 'Something went wrong.'); } finally { setBusy(''); }
  };

  const issue = async () => {
    const bad = lines.find((l) => !l.description.trim() || toPence(l.price) <= 0 || !(Number(l.quantity) >= 1));
    if (lines.length === 0) { setError('Add at least one line.'); return; }
    if (bad) { setError('Every line needs a description, a quantity of at least 1 and a price above zero.'); return; }
    if (!(await dlg.confirm({ title: 'Issue this quotation', message: `Issue this quotation (${poundsFromPence(totals.gross)} including VAT) to the customer? Any earlier issued version is replaced.`, confirmLabel: 'Issue to customer' }))) return;
    run('issue', async () => {
      await issueItineraryQuote(b.id, {
        items: lines.map((l) => ({ jobId: l.jobId, itemType: l.jobId ? 'vehicle_service' : 'extra', description: l.description.trim(), quantity: Number(l.quantity), unitPricePence: toPence(l.price), totalPricePence: toPence(l.price) * Number(l.quantity) })),
        discountPence: totals.disc, taxPence: totals.vat, termsSnapshot: { paymentPolicy: payTerms.trim(), cancellationPolicy: cancelTerms.trim() }
      });
      setShowBuilder(false);
    }, 'Quotation issued. The customer has been notified.');
  };

  if (loading) return <p style={{ padding: 40, color: '#5B6672' }}>Loading event booking...</p>;
  if (!b) return <Panel title="Event booking not found"><p style={{ color: '#5B6672' }}>{error}</p><Link href="/admin/comprehensive" className="btn btn-outline">Back to event bookings</Link></Panel>;
  const ev = b.eventDetails || {};
  const activeJobs = jobs.filter((j) => !j.isCancelled);
  const unassigned = activeJobs.filter((j) => j.dispatchState !== 'assigned' && !j.assignedChauffeur).length;

  return (
    <div>
      <p style={{ margin: '0 0 10px' }}><Link href="/admin/comprehensive" style={{ color: '#8A6A12', fontSize: '0.9rem' }}>&larr; Event bookings</Link></p>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 14, marginBottom: 20 }}>
        <div>
          <div style={{ fontFamily: 'monospace', color: '#8A6A12' }}>{b.reference} · version {b.itineraryVersion}</div>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', margin: '2px 0 6px', color: '#1B2430' }}>{ev.eventName}</h1>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <Pill text={b.status} />
            {b.payment?.status && <Pill text={String(b.payment.status)} />}
            <span style={{ color: '#5B6672', fontSize: '0.9rem' }}>{fmtDate(ev.startDate)}{ev.endDate !== ev.startDate ? ` to ${fmtDate(ev.endDate)}` : ''} · {activeJobs.length} vehicle movement(s) · {ev.planningPassengerTotal} passengers</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link href="/admin/dispatch" className="btn btn-primary" style={{ padding: '9px 18px', fontSize: '0.82rem' }}>Open Dispatch Console{unassigned ? ` (${unassigned} to assign)` : ''}</Link>
          <Link href={`/admin/bookings/${b.id}`} className="btn btn-outline" style={{ padding: '9px 18px', fontSize: '0.82rem' }}>Messages and notes</Link>
          <Link href="/admin/payments" className="btn btn-outline" style={{ padding: '9px 18px', fontSize: '0.82rem' }}>Payments</Link>
        </div>
      </div>

      {error && <Notice kind="error" onClose={() => setError('')}>{error}</Notice>}
      {ok && <Notice kind="success" onClose={() => setOk('')}>{ok}</Notice>}

      <Panel title="Event and organiser">
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
          <Stat k="Organiser" v={<>{ev.organiserName}<div style={{ color: '#5B6672', fontSize: '0.82rem' }}>{ev.organiserEmail} · {ev.organiserPhone}</div></>} />
          {ev.billingParty && <Stat k="Invoice to" v={ev.billingParty} />}
          {ev.onsiteCoordinatorName && <Stat k="On the day" v={<>{ev.onsiteCoordinatorName}<div style={{ color: '#5B6672', fontSize: '0.82rem' }}>{ev.onsiteCoordinatorPhone}</div></>} />}
          {b.payment && <Stat k="Money" v={<>{poundsFromPence(b.payment.totalPaidPence)} paid{b.payment.totalRefundedPence ? ` · ${poundsFromPence(b.payment.totalRefundedPence)} refunded` : ''}{b.payment.balanceDuePence ? <div style={{ color: '#5B6672', fontSize: '0.82rem' }}>{poundsFromPence(b.payment.balanceDuePence)} due</div> : null}</>} />}
        </div>
        {ev.specialInstructions && <p style={{ margin: '14px 0 0', fontSize: '0.9rem', color: '#36404A' }}><strong>Notes:</strong> {ev.specialInstructions}</p>}
      </Panel>

      <Panel title={`Journeys (${activeJobs.length} active${jobs.length !== activeJobs.length ? `, ${jobs.length - activeJobs.length} cancelled` : ''})`}
        right={activeJobs.length > 0 ? <button type="button" className="btn btn-outline" style={{ padding: '7px 14px', fontSize: '0.78rem' }} onClick={() => setShowCancel(!showCancel)}>{showCancel ? 'Close' : 'Cancel journeys'}</button> : undefined}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 820 }}>
            <thead><tr>{showCancel && <th style={th} />}<th style={th}>#</th><th style={th}>Vehicle</th><th style={th}>Pickup</th><th style={th}>Drop-off</th><th style={th}>Pax</th><th style={th}>Chauffeur</th><th style={th}>Status</th></tr></thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id} style={{ opacity: j.isCancelled ? 0.55 : 1 }}>
                  {showCancel && <td style={td}>{!j.isCancelled && j.serviceStatus !== 'completed' && <input type="checkbox" aria-label={`Select journey ${j.sequence}`} checked={selected.includes(j.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, j.id] : selected.filter((x) => x !== j.id))} />}</td>}
                  <td style={td}>{j.sequence}</td>
                  <td style={td}>{j.vehicle?.name}<div style={{ color: '#5B6672', fontSize: '0.8rem' }}>Day {j.dayNumber} · {TYPE_LABEL[j.jobType] || j.jobType}</div></td>
                  <td style={td}>{j.pickupAddress}<div style={{ color: '#5B6672', fontSize: '0.8rem' }}>{fmtWhen(j.pickupAt)}</div></td>
                  <td style={td}>{j.dropoffAddress}<div style={{ color: '#5B6672', fontSize: '0.8rem' }}>{fmtWhen(j.dropoffAt)}</div></td>
                  <td style={td}>{j.passengers}<div style={{ color: '#5B6672', fontSize: '0.8rem' }}>{j.largeSuitcases} / {j.cabinBags} bags</div></td>
                  <td style={td}>{j.assignedChauffeur ? <>{j.assignedChauffeur}<div style={{ color: '#5B6672', fontSize: '0.8rem' }}>{j.assignedChauffeurCallsign} {j.assignedVehicleReg}</div></> : <span style={{ color: '#9A6A0B' }}>Not assigned</span>}</td>
                  <td style={td}>{j.isCancelled ? <Pill text="cancelled" /> : <Pill text={j.serviceStatus || 'planned'} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {showCancel && (
          <div style={{ marginTop: 16, background: '#FFF7F5', border: '1px solid #F2C7C2', padding: 16 }}>
            <div className="grid-2" style={{ gap: 14 }}>
              <Field label="Reason (recorded in the audit log)"><input style={input} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} /></Field>
              <Field label="Cancellation fee charged (£)"><input style={input} inputMode="decimal" value={cancelFee} onChange={(e) => setCancelFee(e.target.value)} placeholder="0.00" /></Field>
            </div>
            <button type="button" className="btn btn-primary" disabled={busy === 'cancel' || selected.length === 0 || cancelReason.trim().length < 3}
              onClick={async () => { if (await dlg.confirm({ title: 'Cancel journeys', message: `Cancel ${selected.length} journey(s)? Assigned chauffeurs are released.`, confirmLabel: 'Cancel journeys', cancelLabel: 'Keep them', danger: true })) run('cancel', async () => { await submitPartialCancellation(b.id, { cancelledJobIds: selected, reason: cancelReason.trim(), cancellationFeePence: toPence(cancelFee) }); setSelected([]); setCancelReason(''); setCancelFee(''); setShowCancel(false); }, 'Journeys cancelled.'); }}>
              {busy === 'cancel' ? 'Cancelling...' : `Cancel ${selected.length || ''} selected`}
            </button>
          </div>
        )}
      </Panel>

      <Panel accent title="Quotation" right={b.status !== 'cancelled' ? <button type="button" className="btn btn-primary" style={{ padding: '8px 16px', fontSize: '0.8rem' }} onClick={() => setShowBuilder(!showBuilder)}>{showBuilder ? 'Close' : issued ? 'Revise and reissue' : 'Create quotation'}</button> : undefined}>
        {showBuilder && (
          <div style={{ marginBottom: 20, border: '1px solid #E3DED0', padding: 16, background: '#FBF9F4' }}>
            <p style={{ color: '#5B6672', margin: '0 0 12px', fontSize: '0.88rem' }}>This is the customer quotation. It is separate from anything suppliers charge us, and customers never see supplier prices.</p>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
                <thead><tr><th style={th}>Description</th><th style={{ ...th, width: 70 }}>Qty</th><th style={{ ...th, width: 120 }}>Price each (£)</th><th style={{ ...th, width: 110, textAlign: 'right' }}>Line</th><th style={{ ...th, width: 40 }} /></tr></thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.key}>
                      <td style={td}><input aria-label="Description" style={input} value={l.description} onChange={(e) => setLines(lines.map((x) => (x.key === l.key ? { ...x, description: e.target.value } : x)))} /></td>
                      <td style={td}><CountInput id={`qty-${l.key}`} ariaLabel="Quantity" style={input} min={1} value={Number(l.quantity) || 1} onChange={(n) => setLines(lines.map((x) => (x.key === l.key ? { ...x, quantity: n } : x)))} /></td>
                      <td style={td}><input aria-label="Price each" style={input} inputMode="decimal" value={l.price} onChange={(e) => setLines(lines.map((x) => (x.key === l.key ? { ...x, price: e.target.value } : x)))} placeholder="0.00" /></td>
                      <td style={{ ...td, textAlign: 'right' }}>{poundsFromPence(toPence(l.price) * (Number(l.quantity) || 0))}</td>
                      <td style={td}><button type="button" aria-label="Remove line" onClick={() => setLines(lines.filter((x) => x.key !== l.key))} style={{ background: 'none', border: 'none', color: '#B42318', cursor: 'pointer', fontSize: '1.1rem' }}>&times;</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button type="button" className="btn btn-outline" style={{ padding: '6px 14px', fontSize: '0.78rem', marginTop: 10 }} onClick={() => setLines([...lines, { key: key(), description: '', quantity: 1, price: '' }])}>+ Add a line (waiting, parking, extras)</button>
            <div className="grid-2" style={{ gap: 14, marginTop: 18 }}>
              <Field label="Discount (£)"><input style={input} inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0.00" /></Field>
              <Field label="VAT">
                <select style={input} value={vatMode} onChange={(e) => setVatMode(e.target.value as any)}>
                  <option value="auto">20% of the total after discount</option>
                  <option value="none">No VAT</option>
                  <option value="custom">Enter the VAT amount</option>
                </select>
                {vatMode === 'custom' && <input style={{ ...input, marginTop: 6 }} inputMode="decimal" value={vatCustom} onChange={(e) => setVatCustom(e.target.value)} placeholder="VAT in £" />}
              </Field>
              <Field label="Payment terms shown to the customer"><textarea style={{ ...input, minHeight: 60 }} value={payTerms} onChange={(e) => setPayTerms(e.target.value)} /></Field>
              <Field label="Cancellation terms"><textarea style={{ ...input, minHeight: 60 }} value={cancelTerms} onChange={(e) => setCancelTerms(e.target.value)} /></Field>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, borderTop: '1px solid #E3DED0', paddingTop: 14 }}>
              <div style={{ fontSize: '0.92rem', color: '#36404A' }}>Subtotal {poundsFromPence(totals.net)}{totals.disc ? ` · discount -${poundsFromPence(totals.disc)}` : ''} · VAT {poundsFromPence(totals.vat)} · <strong style={{ fontSize: '1.1rem' }}>Total {poundsFromPence(totals.gross)}</strong></div>
              <button type="button" className="btn btn-primary" disabled={busy === 'issue'} onClick={issue}>{busy === 'issue' ? 'Issuing...' : 'Issue to customer'}</button>
            </div>
          </div>
        )}
        {revisions.filter((r) => r.status !== 'draft').length === 0 ? <p style={{ color: '#5B6672', margin: 0 }}>No quotation has been issued yet. The customer is waiting for one.</p> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Version</th><th style={th}>Status</th><th style={th}>Issued</th><th style={{ ...th, textAlign: 'right' }}>Total</th></tr></thead>
            <tbody>
              {revisions.filter((r) => r.status !== 'draft').map((r) => (
                <tr key={r.id}><td style={td}>{r.revision_number}</td><td style={td}><Pill text={r.status} /></td><td style={td}>{fmtWhen(r.issued_at)}</td><td style={{ ...td, textAlign: 'right' }}>{poundsFromPence(r.total_gross_pence)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel title={`Change requests (${(b.variations || []).filter((v: any) => v.status === 'pending').length} pending)`}>
        {(b.variations || []).length === 0 && <p style={{ color: '#5B6672', margin: 0 }}>None.</p>}
        {(b.variations || []).map((v: any) => (
          <div key={v.id} style={{ borderTop: '1px solid #EFEBDF', padding: '12px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}><strong>{v.customer_reason}</strong><Pill text={v.status} /></div>
            <div style={{ color: '#5B6672', fontSize: '0.8rem', marginBottom: 8 }}>Requested {fmtWhen(v.created_at)}{v.admin_review_notes ? ` · Reply: ${v.admin_review_notes}` : ''}</div>
            {v.status === 'pending' && (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div style={{ flex: '1 1 280px' }}><span style={{ display: 'block', fontSize: '0.74rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: '#5B6672', marginBottom: 4 }}>Reply to the customer</span><input style={input} value={decisionNotes[v.id] || ''} onChange={(e) => setDecisionNotes({ ...decisionNotes, [v.id]: e.target.value })} /></div>
                <button type="button" className="btn btn-primary" style={{ padding: '9px 16px', fontSize: '0.8rem' }} disabled={busy === `a${v.id}` || (decisionNotes[v.id] || '').trim().length < 3} onClick={() => run(`a${v.id}`, () => decideComprehensiveVariation(b.id, v.id, 'approved', decisionNotes[v.id]), 'Approved. Now revise and reissue the quotation.')}>Approve</button>
                <button type="button" className="btn btn-outline" style={{ padding: '9px 16px', fontSize: '0.8rem' }} disabled={busy === `r${v.id}` || (decisionNotes[v.id] || '').trim().length < 3} onClick={() => run(`r${v.id}`, () => decideComprehensiveVariation(b.id, v.id, 'rejected', decisionNotes[v.id]), 'Declined and the customer told.')}>Decline</button>
              </div>
            )}
          </div>
        ))}
      </Panel>

      {(b.cancellations || []).length > 0 && (
        <Panel title="Cancellations">
          {(b.cancellations || []).map((c: any) => (
            <div key={c.id} style={{ borderTop: '1px solid #EFEBDF', padding: '10px 0', fontSize: '0.9rem' }}>
              {fmtWhen(c.created_at)}: {c.reason} · fee {poundsFromPence(c.cancellation_fee_pence)} · revised total {poundsFromPence(c.revised_total_pence)}
            </div>
          ))}
        </Panel>
      )}
    </div>
  );
}
