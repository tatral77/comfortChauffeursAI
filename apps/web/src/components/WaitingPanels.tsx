'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  getBookingWaiting,
  getCustomerWaiting,
  saveWaitingRule,
  approveWaitingSession,
  disputeWaitingSession,
  adjustWaitingSession,
  recalculateWaiting
} from '@/lib/waitingApi';
import { useDialogs } from '@/components/DialogProvider';

const gbp = (p?: number | null) => `£${((p || 0) / 100).toFixed(2)}`;
const hm = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }) : '-');
const mins = (s?: number | null) => `${Math.floor((s || 0) / 60)} min`;
const box: React.CSSProperties = { border: '1px solid #28313E', borderRadius: '8px', padding: '14px', marginTop: '10px' };
const btn: React.CSSProperties = { padding: '4px 10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer' };
const inp: React.CSSProperties = { padding: '6px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', width: '100%' };

/** Staff view of waiting for one booking: every vehicle's rule and sessions, with approval and correction. */
export function AdminWaitingPanel({ bookingId, canRecalculate }: { bookingId: string; canRecalculate: boolean }) {
  const dlg = useDialogs();
  const [data, setData] = useState<any | null>(null);
  const [msg, setMsg] = useState('');
  const [edit, setEdit] = useState<string | null>(null);
  const [form, setForm] = useState<any>({});

  const load = useCallback(async () => {
    try { setData(await getBookingWaiting(bookingId)); } catch (e: any) { setMsg(e.message); }
  }, [bookingId]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg('');
    try { await fn(); setMsg(ok); await load(); } catch (e: any) { setMsg(e.message || 'Failed.'); }
  };

  if (!data) return <div style={{ color: '#9CA3AF' }}>{msg || 'Loading waiting...'}</div>;
  const bt = data.bookingTotals;

  return (
    <div>
      <h3 style={{ color: '#D7B65D', margin: '0 0 4px 0' }}>Waiting time</h3>
      <div style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>
        Whole booking: {bt.sessions} session(s), {mins(bt.totalWaitedSeconds)} waited, {bt.billableMinutes} billable min. Customer charge: {gbp(bt.customerChargeConfirmedPence)} confirmed,
        {' '}{gbp(bt.customerChargeAwaitingApprovalPence)} awaiting approval{bt.customerChargeDisputedPence ? `, ${gbp(bt.customerChargeDisputedPence)} disputed` : ''}. Supplier/chauffeur compensation: {gbp(bt.supplierCompensationConfirmedPence)} confirmed, {gbp(bt.supplierCompensationAwaitingApprovalPence)} awaiting.
        {data.flagged ? ` ${data.flagged} session(s) flagged for review.` : ''}
      </div>
      {msg && <div role="status" style={{ color: '#FBBF24', fontSize: '0.8rem', margin: '6px 0' }}>{msg}</div>}

      {data.jobs.map((j: any) => (
        <div key={j.jobId} style={box}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <strong>{j.vehicle || 'Vehicle'} {j.registration ? `(${j.registration})` : ''} {j.chauffeur ? `• ${j.chauffeur}` : ''}</strong>
            <span style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>ride: {String(j.rideStatus).replace(/_/g, ' ')}</span>
          </div>
          <div style={{ color: '#9CA3AF', fontSize: '0.78rem', margin: '4px 0' }}>
            Rule v{j.rule.version}: {j.rule.free_allowance_minutes} min free {j.rule.allowance_scope === 'per_job' ? 'per job' : 'per wait'}, customer {gbp(j.rule.customer_rate_pence_per_hour)}/h, supplier {gbp(j.rule.supplier_rate_pence_per_hour)}/h,
            {' '}{j.rule.billing_increment_minutes}-min steps rounded {j.rule.rounding}{j.rule.max_customer_charge_pence != null ? `, max ${gbp(j.rule.max_customer_charge_pence)}` : ''}{j.rule.requires_approval ? ', approval needed' : ''}.
            {!j.rule.configured && <span style={{ color: '#FBBF24' }}> No rate set, so nothing is charged yet.</span>}
            {' '}<button style={btn} onClick={() => { setEdit(edit === j.jobId ? null : j.jobId); setForm({ free: j.rule.free_allowance_minutes, scope: j.rule.allowance_scope, cust: (j.rule.customer_rate_pence_per_hour / 100).toFixed(2), supp: (j.rule.supplier_rate_pence_per_hour / 100).toFixed(2), inc: j.rule.billing_increment_minutes, rounding: j.rule.rounding, max: j.rule.max_customer_charge_pence != null ? (j.rule.max_customer_charge_pence / 100).toFixed(2) : '', approval: j.rule.requires_approval }); }}>Edit rule</button>
          </div>

          {edit === j.jobId && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px', margin: '8px 0' }}>
              <label>Free minutes<input style={inp} type="number" min={0} value={form.free} onChange={(e) => setForm({ ...form, free: e.target.value })} /></label>
              <label>Allowance<select style={inp} value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}><option value="per_job">once per job</option><option value="per_session">each wait</option></select></label>
              <label>Customer £/hour<input style={inp} value={form.cust} onChange={(e) => setForm({ ...form, cust: e.target.value })} /></label>
              <label>Chauffeur/supplier £/hour<input style={inp} value={form.supp} onChange={(e) => setForm({ ...form, supp: e.target.value })} /></label>
              <label>Step (minutes)<input style={inp} type="number" min={1} value={form.inc} onChange={(e) => setForm({ ...form, inc: e.target.value })} /></label>
              <label>Rounding<select style={inp} value={form.rounding} onChange={(e) => setForm({ ...form, rounding: e.target.value })}><option value="up">up</option><option value="nearest">nearest</option><option value="down">down</option></select></label>
              <label>Customer maximum £ (blank = none)<input style={inp} value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} /></label>
              <label>Approval<select style={inp} value={String(form.approval)} onChange={(e) => setForm({ ...form, approval: e.target.value === 'true' })}><option value="true">staff approve each wait</option><option value="false">automatic</option></select></label>
              <div style={{ alignSelf: 'end' }}>
                <button style={{ ...btn, background: '#D7B65D', color: '#0E1217' }} onClick={() => run(() => saveWaitingRule(j.jobId, {
                  free_allowance_minutes: Number(form.free), allowance_scope: form.scope,
                  customer_rate_pence_per_hour: Math.round(Number(form.cust) * 100), supplier_rate_pence_per_hour: Math.round(Number(form.supp) * 100),
                  billing_increment_minutes: Number(form.inc), rounding: form.rounding, requires_approval: form.approval,
                  ...(form.max === '' ? { remove_maximum: true } : { max_customer_charge_pence: Math.round(Number(form.max) * 100) })
                }), 'Rule saved. Earlier waits keep their figures until you recalculate.').then(() => setEdit(null))}>Save rule</button>
                {canRecalculate && <button style={{ ...btn, marginLeft: '6px' }} onClick={async () => { const r = await dlg.prompt({ title: 'Recalculate every wait', message: 'Every wait on this vehicle is recalculated with the current rule.', inputLabel: 'Why?', required: true, confirmLabel: 'Recalculate' }); if (r) run(() => recalculateWaiting(j.jobId, r), 'Recalculated.'); }}>Recalculate all</button>}
              </div>
            </div>
          )}

          {j.sessions.length === 0 ? <div style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>No waiting recorded.</div> : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', marginTop: '6px' }}>
              <thead><tr style={{ color: '#9CA3AF', textAlign: 'left' }}>{['Time', 'Waited', 'Free', 'Billable', 'Customer', 'Chauffeur', 'Status', ''].map((h) => <th key={h} style={{ padding: '4px' }}>{h}</th>)}</tr></thead>
              <tbody>
                {j.sessions.map((s: any) => (
                  <tr key={s.id} style={{ verticalAlign: 'top', borderTop: '1px solid #28313E' }}>
                    <td style={{ padding: '4px' }}>{hm(s.startedAt)}–{hm(s.endedAt)}<div style={{ color: '#9CA3AF' }}>{s.stopReference || s.reason || ''}</div>{s.reviewFlag && <div style={{ color: '#FBBF24' }}>⚑ {s.reviewFlag}</div>}</td>
                    <td style={{ padding: '4px' }}>{mins(s.durationSeconds)}</td>
                    <td style={{ padding: '4px' }}>{s.allowanceAppliedMinutes ?? '-'} min</td>
                    <td style={{ padding: '4px' }}>{s.billableMinutes ?? '-'} min{s.waived ? ' (waived)' : ''}</td>
                    <td style={{ padding: '4px' }}>{gbp(s.customerChargePence)}</td>
                    <td style={{ padding: '4px' }}>{gbp(s.supplierCompensationPence)}</td>
                    <td style={{ padding: '4px' }}>{s.status}{s.disputeReason ? <div style={{ color: '#9CA3AF' }}>{s.disputeReason}</div> : ''}{s.adjustmentReason ? <div style={{ color: '#9CA3AF' }}>{s.adjustmentReason}</div> : ''}</td>
                    <td style={{ padding: '4px', whiteSpace: 'nowrap' }}>
                      {['ended', 'disputed'].includes(s.status) && <button style={btn} onClick={() => run(() => approveWaitingSession(s.id), 'Approved.')}>Approve</button>}{' '}
                      {s.status !== 'active' && <button style={btn} onClick={async () => { const r = await dlg.prompt({ title: 'Dispute this wait', inputLabel: 'Why is it disputed?', required: true, confirmLabel: 'Mark disputed' }); if (r) run(() => disputeWaitingSession(s.id, r), 'Marked disputed.'); }}>Dispute</button>}{' '}
                      {s.status !== 'active' && <button style={btn} onClick={async () => { const r = await dlg.prompt({ title: 'Waive this wait', message: 'No charge to the customer and no compensation to the chauffeur.', inputLabel: 'Reason for the record', required: true, confirmLabel: 'Waive', danger: true }); if (r) run(() => adjustWaitingSession(s.id, { reason: r, waive: true }), 'Waived.'); }}>Waive</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div style={{ fontSize: '0.78rem', color: '#E5E7EB', marginTop: '6px' }}>
            Vehicle total: {mins(j.totals.totalWaitedSeconds)} waited, {j.totals.billableMinutes} billable min, customer {gbp(j.totals.customerChargeConfirmedPence + j.totals.customerChargeAwaitingApprovalPence)}, supplier {gbp(j.totals.supplierCompensationConfirmedPence + j.totals.supplierCompensationAwaitingApprovalPence)}.
          </div>
        </div>
      ))}
    </div>
  );
}

/** What the customer sees: each wait, the free time, the charge and how it was worked out. */
export function CustomerWaitingPanel({ reference }: { reference: string }) {
  const [data, setData] = useState<any | null>(null);
  useEffect(() => { getCustomerWaiting(reference).then(setData).catch(() => setData(null)); }, [reference]);
  if (!data || data.bookingTotals.sessions === 0) return null;
  const t = data.bookingTotals;
  return (
    <section aria-label="Waiting time" style={{ marginTop: '24px' }}>
      <h3 style={{ margin: '0 0 6px 0' }}>Waiting time</h3>
      {data.jobs.map((j: any, i: number) => j.sessions.length > 0 && (
        <div key={i} style={{ border: '1px solid rgba(128,128,128,0.35)', borderRadius: '8px', padding: '12px', marginBottom: '10px' }}>
          <strong>{j.vehicle}</strong>
          <p style={{ margin: '4px 0', fontSize: '0.85rem', opacity: 0.8 }}>{j.howItIsCalculated}</p>
          <table style={{ width: '100%', fontSize: '0.85rem', borderCollapse: 'collapse' }}>
            <thead><tr style={{ textAlign: 'left' }}><th>Time</th><th>Waited</th><th>Free</th><th>Charged for</th><th>Charge</th><th>Status</th></tr></thead>
            <tbody>
              {j.sessions.map((s: any, k: number) => (
                <tr key={k}><td>{hm(s.startedAt)}–{hm(s.endedAt)}{s.stop ? ` (${s.stop})` : ''}</td><td>{s.waitedMinutes} min</td><td>{s.freeMinutesApplied ?? 0} min</td><td>{s.billableMinutes ?? 0} min</td><td>{gbp(s.chargePence)}</td><td>{s.status}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <p style={{ fontWeight: 700 }}>
        Total waiting charge: {gbp(t.customerChargeConfirmedPence)} confirmed
        {t.customerChargeAwaitingApprovalPence ? `, ${gbp(t.customerChargeAwaitingApprovalPence)} awaiting approval` : ''}
        {t.customerChargeDisputedPence ? `, ${gbp(t.customerChargeDisputedPence)} under review` : ''}.
      </p>
      <p style={{ fontSize: '0.8rem', opacity: 0.75 }}>{data.note}</p>
    </section>
  );
}
