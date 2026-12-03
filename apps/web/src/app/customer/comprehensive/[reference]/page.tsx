'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { getComprehensiveBooking, acceptItineraryRevision, submitVariationRequest, submitPartialCancellation } from '@/lib/api';
import { Field, Notice, Panel, Pill, Stat, fmtDate, fmtWhen, input, poundsFromPence, td, th } from '@/components/EventUi';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { useDialogs } from '@/components/DialogProvider';
import { useLiveTick } from '@/lib/useLiveTick';

const TYPE_LABEL: Record<string, string> = { transfer: 'Transfer', standby: 'Standby', disposal: 'Disposal', tour_day: 'Tour day' };
const EVENT_LABEL: Record<string, string> = {
  corporate_event: 'Corporate event', wedding: 'Wedding', private_tour: 'Private tour', vip_delegation: 'VIP delegation', diplomatic: 'Diplomatic mission', sports_arts: 'Sports and cultural event'
};

export default function CustomerEventBookingPage() {
  const dlg = useDialogs();
  const params = useParams();
  const reference = params?.reference as string;
  const [b, setB] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [cancelReason, setCancelReason] = useState('');
  const [showChange, setShowChange] = useState(false);
  const [changeText, setChangeText] = useState('');
  const [showCancel, setShowCancel] = useState(false);
  const [showOld, setShowOld] = useState(false);

  const load = useCallback(async () => {
    try {
      setB(await getComprehensiveBooking(reference));
      setError('');
    } catch (e: any) {
      setError(e.message || 'We could not load this booking.');
    } finally {
      setLoading(false);
    }
  }, [reference]);
  const tick = useLiveTick();
  useEffect(() => { if (reference) load(); }, [reference, load, tick]);

  const revisions: any[] = useMemo(() => b?.revisions || [], [b]);
  const current = revisions.find((r) => r.status === 'issued') || revisions.find((r) => r.status === 'accepted');
  const older = revisions.filter((r) => r !== current && r.status !== 'draft');
  const jobs: any[] = b?.jobs || [];
  const active = jobs.filter((j) => !j.isCancelled);
  const pendingChange = (b?.variations || []).some((v: any) => v.status === 'pending');

  const run = async (key: string, fn: () => Promise<any>, success: string) => {
    setBusy(key); setError(''); setOk('');
    try { await fn(); setOk(success); await load(); } catch (e: any) { setError(e.message || 'Something went wrong.'); } finally { setBusy(''); }
  };

  if (loading) return <p style={{ padding: 40, color: '#5B6672' }}>Loading your event booking...</p>;
  if (!b) {
    return (
      <Panel title="Event booking not found">
        <p style={{ color: '#5B6672' }}>{error || 'We could not find that booking in your account.'}</p>
        <Link href="/customer/bookings" className="btn btn-outline">Back to My Bookings</Link>
      </Panel>
    );
  }
  const ev = b.eventDetails || {};

  return (
    <div>
      <p style={{ margin: '0 0 10px' }}><Link href="/customer/bookings" style={{ color: '#8A6A12', fontSize: '0.9rem' }}>&larr; My Bookings</Link></p>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 14, marginBottom: 22 }}>
        <div>
          <div style={{ fontFamily: 'monospace', color: '#8A6A12', fontSize: '0.95rem' }}>{b.reference}</div>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', margin: '2px 0 6px', color: '#1B2430' }}>{ev.eventName}</h1>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <Pill text={b.status} />
            <span style={{ color: '#5B6672', fontSize: '0.9rem' }}>{EVENT_LABEL[ev.eventType] || ev.eventType} · {fmtDate(ev.startDate)}{ev.endDate !== ev.startDate ? ` to ${fmtDate(ev.endDate)}` : ''}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link href={`/customer/payments/${encodeURIComponent(b.reference)}`} className="btn btn-outline" style={{ padding: '9px 18px', fontSize: '0.82rem' }}>Payments and receipts</Link>
          <a href={BUSINESS_INFO.phoneTel} className="btn btn-outline" style={{ padding: '9px 18px', fontSize: '0.82rem' }}>Call {BUSINESS_INFO.phone}</a>
        </div>
      </div>

      {error && <Notice kind="error" onClose={() => setError('')}>{error}</Notice>}
      {ok && <Notice kind="success" onClose={() => setOk('')}>{ok}</Notice>}

      {b.status === 'requested' && !current && (
        <Notice kind="info">We have your request. Our team is checking availability and will send you an itinerary and quotation to accept. Nothing is confirmed or charged yet.</Notice>
      )}

      {/* quotation */}
      {current && (
        <Panel accent title={`Itinerary and quotation, version ${current.revision_number}`} right={<Pill text={current.status} />}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Description</th><th style={{ ...th, textAlign: 'right' }}>Qty</th><th style={{ ...th, textAlign: 'right' }}>Price</th><th style={{ ...th, textAlign: 'right' }}>Total</th></tr></thead>
              <tbody>
                {(current.items || []).map((it: any) => (
                  <tr key={it.id}>
                    <td style={td}>{it.description}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{it.quantity}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{poundsFromPence(it.unit_price_pence)}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{poundsFromPence(it.total_price_pence)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td colSpan={3} style={{ ...td, textAlign: 'right', color: '#5B6672' }}>Subtotal</td><td style={{ ...td, textAlign: 'right' }}>{poundsFromPence(current.total_net_pence)}</td></tr>
                {Number(current.discount_pence) > 0 && <tr><td colSpan={3} style={{ ...td, textAlign: 'right', color: '#5B6672' }}>Discount</td><td style={{ ...td, textAlign: 'right' }}>-{poundsFromPence(current.discount_pence)}</td></tr>}
                <tr><td colSpan={3} style={{ ...td, textAlign: 'right', color: '#5B6672' }}>VAT</td><td style={{ ...td, textAlign: 'right' }}>{poundsFromPence(current.tax_pence)}</td></tr>
                <tr><td colSpan={3} style={{ ...td, textAlign: 'right', fontWeight: 700 }}>Total</td><td style={{ ...td, textAlign: 'right', fontWeight: 700, fontSize: '1.05rem' }}>{poundsFromPence(current.total_gross_pence)}</td></tr>
              </tfoot>
            </table>
          </div>
          {current.terms_snapshot && Object.keys(current.terms_snapshot).length > 0 && (
            <div style={{ background: '#F7F4EC', border: '1px solid #E3DED0', padding: '12px 14px', marginTop: 14, fontSize: '0.85rem', color: '#36404A' }}>
              {current.terms_snapshot.paymentPolicy && <div><strong>Payment:</strong> {current.terms_snapshot.paymentPolicy}</div>}
              {current.terms_snapshot.cancellationPolicy && <div style={{ marginTop: 4 }}><strong>Cancellation:</strong> {current.terms_snapshot.cancellationPolicy}</div>}
            </div>
          )}
          {current.status === 'issued' && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 18, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ color: '#5B6672', fontSize: '0.85rem', flex: '1 1 260px' }}>Accepting confirms the whole itinerary at this price. If you would like something different, use Request a change below instead.</span>
              <button type="button" className="btn btn-primary" disabled={busy === 'accept'} onClick={() => run('accept', () => acceptItineraryRevision(b.id, current.revision_number), 'Itinerary accepted. Your event booking is now confirmed.')}>
                {busy === 'accept' ? 'Confirming...' : 'Accept and confirm'}
              </button>
            </div>
          )}
          {current.status === 'accepted' && <p style={{ color: '#1F7A4A', margin: '14px 0 0', fontSize: '0.9rem' }}>Accepted {fmtWhen(current.accepted_at)}.</p>}
          {older.length > 0 && (
            <p style={{ margin: '14px 0 0' }}>
              <button type="button" onClick={() => setShowOld(!showOld)} style={{ background: 'none', border: 'none', color: '#8A6A12', cursor: 'pointer', textDecoration: 'underline', padding: 0 }}>{showOld ? 'Hide' : 'Show'} earlier versions ({older.length})</button>
            </p>
          )}
          {showOld && older.map((r) => (
            <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #EFEBDF', padding: '8px 0', fontSize: '0.88rem', color: '#5B6672' }}>
              <span>Version {r.revision_number} · {fmtDate(r.issued_at)}</span><span>{poundsFromPence(r.total_gross_pence)} · <Pill text={r.status} /></span>
            </div>
          ))}
        </Panel>
      )}

      {/* journeys */}
      <Panel title={`Your vehicles and journeys (${active.length}${jobs.length !== active.length ? ` active of ${jobs.length}` : ''})`}
        right={active.length > 0 && b.status !== 'cancelled' ? <button type="button" className="btn btn-outline" style={{ padding: '7px 14px', fontSize: '0.78rem' }} onClick={() => setShowCancel(!showCancel)}>{showCancel ? 'Close' : 'Cancel some journeys'}</button> : undefined}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
            <thead><tr>{showCancel && <th style={th} />}<th style={th}>#</th><th style={th}>Vehicle</th><th style={th}>Pickup</th><th style={th}>Drop-off</th><th style={th}>Passengers</th><th style={th}>Status</th></tr></thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id} style={{ opacity: j.isCancelled ? 0.55 : 1 }}>
                  {showCancel && <td style={td}>{!j.isCancelled && j.serviceStatus !== 'completed' && <input type="checkbox" aria-label={`Select journey ${j.sequence}`} checked={selected.includes(j.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, j.id] : selected.filter((x) => x !== j.id))} />}</td>}
                  <td style={td}>{j.sequence}</td>
                  <td style={td}>{j.vehicle?.name}<div style={{ color: '#5B6672', fontSize: '0.8rem' }}>Day {j.dayNumber} · {TYPE_LABEL[j.jobType] || j.jobType}</div></td>
                  <td style={td}>{j.pickupAddress}<div style={{ color: '#5B6672', fontSize: '0.8rem' }}>{fmtWhen(j.pickupAt)}</div></td>
                  <td style={td}>{j.dropoffAddress}<div style={{ color: '#5B6672', fontSize: '0.8rem' }}>{fmtWhen(j.dropoffAt)}</div></td>
                  <td style={td}>{j.passengers}<div style={{ color: '#5B6672', fontSize: '0.8rem' }}>{j.largeSuitcases} large, {j.cabinBags} cabin</div></td>
                  <td style={td}>{j.isCancelled ? <Pill text="cancelled" /> : j.assignedStatus === 'acknowledged' ? <Pill text="chauffeur confirmed" tone="good" /> : <Pill text="being arranged" tone="warn" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {showCancel && (
          <div style={{ marginTop: 16, background: '#FFF7F5', border: '1px solid #F2C7C2', padding: 16 }}>
            <Field label="Why are you cancelling?" hint="Cancellation charges, if any, follow the terms in your quotation. Our team confirms the amount with you.">
              <textarea style={{ ...input, minHeight: 64 }} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
            </Field>
            <button type="button" className="btn btn-primary" disabled={busy === 'cancel' || selected.length === 0 || cancelReason.trim().length < 3}
              onClick={async () => { if (await dlg.confirm({ title: 'Cancel journeys', message: `Cancel ${selected.length} journey(s)? This cannot be undone online. Our team confirms any cancellation charge with you.`, confirmLabel: 'Cancel journeys', cancelLabel: 'Keep them', danger: true })) run('cancel', async () => { await submitPartialCancellation(b.id, { cancelledJobIds: selected, reason: cancelReason.trim() }); setSelected([]); setCancelReason(''); setShowCancel(false); }, 'The selected journeys have been cancelled.'); }}>
              {busy === 'cancel' ? 'Cancelling...' : `Cancel ${selected.length || ''} selected`}
            </button>
          </div>
        )}
      </Panel>

      {/* change requests */}
      <Panel title="Changes" right={b.status !== 'cancelled' && current ? <button type="button" className="btn btn-outline" style={{ padding: '7px 14px', fontSize: '0.78rem' }} disabled={pendingChange} onClick={() => setShowChange(!showChange)}>{pendingChange ? 'A request is being reviewed' : showChange ? 'Close' : 'Request a change'}</button> : undefined}>
        {showChange && !pendingChange && (
          <div style={{ marginBottom: 16 }}>
            <Field label="What would you like to change?" hint="For example: add a vehicle on day 2, move the pickup to 08:00, change a drop-off address. We will review it and send a revised quotation if the price changes.">
              <textarea style={{ ...input, minHeight: 90 }} value={changeText} onChange={(e) => setChangeText(e.target.value)} />
            </Field>
            <button type="button" className="btn btn-primary" disabled={busy === 'change' || changeText.trim().length < 5}
              onClick={() => run('change', async () => { await submitVariationRequest(b.id, { baseRevisionId: current.id, customerReason: changeText.trim(), diffSummary: { note: changeText.trim() } }); setChangeText(''); setShowChange(false); }, 'Your change request has been sent to our team.')}>
              {busy === 'change' ? 'Sending...' : 'Send change request'}
            </button>
          </div>
        )}
        {(b.variations || []).length === 0 && !showChange && <p style={{ color: '#5B6672', margin: 0 }}>No change requests. Your itinerary stays as quoted until you ask for something different.</p>}
        {(b.variations || []).map((v: any) => (
          <div key={v.id} style={{ borderTop: '1px solid #EFEBDF', padding: '10px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}><span>{v.customer_reason}</span><Pill text={v.status} /></div>
            <div style={{ color: '#5B6672', fontSize: '0.8rem' }}>Sent {fmtWhen(v.created_at)}{v.admin_review_notes ? ` · Our reply: ${v.admin_review_notes}` : ''}</div>
          </div>
        ))}
        {(b.cancellations || []).map((c: any) => (
          <div key={c.id} style={{ borderTop: '1px solid #EFEBDF', padding: '10px 0', fontSize: '0.9rem' }}>
            Cancelled {JSON.parse(typeof c.cancelled_job_ids === 'string' ? c.cancelled_job_ids : JSON.stringify(c.cancelled_job_ids || [])).length} journey(s) on {fmtDate(c.created_at)}: {c.reason}
            {Number(c.cancellation_fee_pence) > 0 && <span> · Fee {poundsFromPence(c.cancellation_fee_pence)}</span>}
          </div>
        ))}
      </Panel>

      {/* summary */}
      <Panel title="Event details">
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
          <Stat k="Organiser" v={<>{ev.organiserName}<div style={{ color: '#5B6672', fontSize: '0.82rem' }}>{ev.organiserEmail} · {ev.organiserPhone}</div></>} />
          <Stat k="Passengers (approx.)" v={ev.planningPassengerTotal} />
          {ev.billingParty && <Stat k="Invoice to" v={ev.billingParty} />}
          {ev.onsiteCoordinatorName && <Stat k="On the day" v={<>{ev.onsiteCoordinatorName}<div style={{ color: '#5B6672', fontSize: '0.82rem' }}>{ev.onsiteCoordinatorPhone}</div></>} />}
          {b.payment && <Stat k="Payments" v={<>{poundsFromPence(b.payment.totalPaidPence)} paid{b.payment.balanceDuePence ? <div style={{ color: '#5B6672', fontSize: '0.82rem' }}>{poundsFromPence(b.payment.balanceDuePence)} still to pay</div> : null}</>} />}
        </div>
        {ev.specialInstructions && <p style={{ margin: '16px 0 0', color: '#36404A', fontSize: '0.9rem' }}><strong>Notes:</strong> {ev.specialInstructions}</p>}
      </Panel>
    </div>
  );
}
