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

const abtn: React.CSSProperties = { padding: '5px 12px', background: '#FFFFFF', border: '1px solid #C5CBD2', color: '#192026', borderRadius: '6px', fontSize: '0.78rem', cursor: 'pointer' };
const ainp: React.CSSProperties = { padding: '8px 10px', background: '#FFFFFF', border: '1px solid #C5CBD2', color: '#192026', borderRadius: '6px', width: '100%', boxSizing: 'border-box' };
const panel: React.CSSProperties = { background: '#FFFFFF', border: '1px solid #E3E5E8', borderRadius: '12px', padding: '22px', color: '#192026' };
const tile: React.CSSProperties = { background: '#F7F5F0', border: '1px solid #E3E5E8', borderRadius: '10px', padding: '12px 14px' };
const tileLabel: React.CSSProperties = { fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#5B6670' };
const tileValue: React.CSSProperties = { fontSize: '1.25rem', fontWeight: 700, color: '#192026', marginTop: '2px' };
const chip: React.CSSProperties = { background: '#FFFFFF', border: '1px solid #D5DAE0', borderRadius: '99px', padding: '3px 10px', fontSize: '0.75rem', color: '#36404A', whiteSpace: 'nowrap' };
const fieldLabel: React.CSSProperties = { display: 'block', fontSize: '0.75rem', color: '#5B6670', marginBottom: '4px' };
const th: React.CSSProperties = { textAlign: 'left', padding: '8px 10px', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#5B6670', background: '#F1F3F5', whiteSpace: 'nowrap' };
const td: React.CSSProperties = { padding: '10px', borderTop: '1px solid #E3E5E8', fontSize: '0.84rem', color: '#192026', verticalAlign: 'top' };
const statusColours: Record<string, { bg: string; fg: string }> = {
  approved: { bg: '#E6F4EC', fg: '#166534' },
  confirmed: { bg: '#E6F4EC', fg: '#166534' },
  ended: { bg: '#FEF3C7', fg: '#92400E' },
  active: { bg: '#DBEAFE', fg: '#1E40AF' },
  disputed: { bg: '#FEE2E2', fg: '#991B1B' },
  waived: { bg: '#E5E7EB', fg: '#374151' }
};

function Pill({ status }: { status: string }) {
  const c = statusColours[status] || { bg: '#E5E7EB', fg: '#374151' };
  return <span style={{ background: c.bg, color: c.fg, borderRadius: '99px', padding: '2px 10px', fontSize: '0.7rem', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{String(status).replace(/_/g, ' ')}</span>;
}

/** Staff view of waiting for one booking: every vehicle's rule and sessions, with approval and correction. */
export function AdminWaitingPanel({ bookingId, canRecalculate }: { bookingId: string; canRecalculate: boolean }) {
  const dlg = useDialogs();
  const [data, setData] = useState<any | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const [form, setForm] = useState<any>({});

  const load = useCallback(async () => {
    try { setData(await getBookingWaiting(bookingId)); } catch (e: any) { setMsg({ text: e.message, bad: true }); }
  }, [bookingId]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg({ text: ok, bad: false }); await load(); return true; } catch (e: any) { setMsg({ text: e.message || 'Failed.', bad: true }); return false; }
  };

  if (!data) return <div style={{ ...panel, color: '#5B6670' }}>{msg?.text || 'Loading waiting time...'}</div>;
  const bt = data.bookingTotals;

  const openRule = (j: any) => {
    setEdit(edit === j.jobId ? null : j.jobId);
    setForm({
      free: j.rule.free_allowance_minutes, scope: j.rule.allowance_scope,
      cust: (j.rule.customer_rate_pence_per_hour / 100).toFixed(2), supp: (j.rule.supplier_rate_pence_per_hour / 100).toFixed(2),
      inc: j.rule.billing_increment_minutes, rounding: j.rule.rounding,
      max: j.rule.max_customer_charge_pence != null ? (j.rule.max_customer_charge_pence / 100).toFixed(2) : '', approval: j.rule.requires_approval
    });
  };

  const saveRule = (j: any) => run(() => saveWaitingRule(j.jobId, {
    free_allowance_minutes: Number(form.free), allowance_scope: form.scope,
    customer_rate_pence_per_hour: Math.round(Number(form.cust) * 100), supplier_rate_pence_per_hour: Math.round(Number(form.supp) * 100),
    billing_increment_minutes: Number(form.inc), rounding: form.rounding, requires_approval: form.approval,
    ...(form.max === '' ? { remove_maximum: true } : { max_customer_charge_pence: Math.round(Number(form.max) * 100) })
  }), 'Rule saved. Earlier waits keep their figures until you recalculate.').then((ok) => { if (ok) setEdit(null); });

  return (
    <div style={panel}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', alignItems: 'baseline' }}>
        <h3 style={{ color: '#7A5F14', margin: 0, fontSize: '1.2rem' }}>Waiting time</h3>
        {data.flagged ? <span style={{ ...chip, background: '#FEF3C7', borderColor: '#F5D58A', color: '#92400E' }}>⚑ {data.flagged} session(s) flagged for review</span> : null}
      </div>
      <p style={{ color: '#5B6670', fontSize: '0.82rem', margin: '4px 0 14px' }}>Waits recorded by the chauffeur, what the customer is charged and what the chauffeur or supplier is paid.</p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: '10px' }}>
        <div style={tile}><div style={tileLabel}>Sessions</div><div style={tileValue}>{bt.sessions}</div></div>
        <div style={tile}><div style={tileLabel}>Time waited</div><div style={tileValue}>{mins(bt.totalWaitedSeconds)}</div><div style={{ fontSize: '0.72rem', color: '#5B6670' }}>{bt.billableMinutes} min billable</div></div>
        <div style={tile}><div style={tileLabel}>Customer charge</div><div style={{ ...tileValue, color: '#166534' }}>{gbp(bt.customerChargeConfirmedPence)}</div>
          <div style={{ fontSize: '0.72rem', color: '#5B6670' }}>{gbp(bt.customerChargeAwaitingApprovalPence)} awaiting approval{bt.customerChargeDisputedPence ? ` · ${gbp(bt.customerChargeDisputedPence)} disputed` : ''}</div></div>
        <div style={tile}><div style={tileLabel}>Chauffeur / supplier</div><div style={{ ...tileValue, color: '#5B21B6' }}>{gbp(bt.supplierCompensationConfirmedPence)}</div>
          <div style={{ fontSize: '0.72rem', color: '#5B6670' }}>{gbp(bt.supplierCompensationAwaitingApprovalPence)} awaiting approval</div></div>
      </div>

      {msg && <div role="status" style={{ marginTop: '12px', padding: '10px 12px', borderRadius: '8px', fontSize: '0.85rem', background: msg.bad ? '#FEE2E2' : '#E6F4EC', color: msg.bad ? '#991B1B' : '#166534', border: `1px solid ${msg.bad ? '#FCA5A5' : '#A7D7B8'}` }}>{msg.text}</div>}

      {data.jobs.map((j: any) => (
        <div key={j.jobId} style={{ ...tile, marginTop: '16px', padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <strong style={{ color: '#192026' }}>{j.vehicle || 'Vehicle'}{j.registration ? ` (${j.registration})` : ''}{j.chauffeur ? ` · ${j.chauffeur}` : ''}</strong>
            <span style={{ color: '#5B6670', fontSize: '0.78rem' }}>Journey: <Pill status={String(j.rideStatus)} /></span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', margin: '12px 0 4px' }}>
            <span style={{ ...tileLabel, marginRight: '4px' }}>Rule v{j.rule.version}</span>
            <span style={chip}>{j.rule.free_allowance_minutes} min free {j.rule.allowance_scope === 'per_job' ? 'per job' : 'per wait'}</span>
            <span style={chip}>Customer {gbp(j.rule.customer_rate_pence_per_hour)}/h</span>
            <span style={chip}>Chauffeur {gbp(j.rule.supplier_rate_pence_per_hour)}/h</span>
            <span style={chip}>{j.rule.billing_increment_minutes}-min steps, rounded {j.rule.rounding}</span>
            {j.rule.max_customer_charge_pence != null && <span style={chip}>Max {gbp(j.rule.max_customer_charge_pence)}</span>}
            <span style={chip}>{j.rule.requires_approval ? 'Staff approve each wait' : 'Automatic'}</span>
            <button style={{ ...abtn, marginLeft: 'auto' }} onClick={() => openRule(j)}>{edit === j.jobId ? 'Close' : 'Edit rule'}</button>
          </div>
          {!j.rule.configured && <div style={{ color: '#92400E', fontSize: '0.8rem', margin: '4px 0 8px' }}>No rate is set for this vehicle, so nothing is charged yet.</div>}

          {edit === j.jobId && (
            <div style={{ background: '#FFFFFF', border: '1px solid #E3E5E8', borderRadius: '10px', padding: '16px', margin: '10px 0' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: '12px' }}>
                <div><label style={fieldLabel} htmlFor={`wf-${j.jobId}`}>Free minutes</label><input id={`wf-${j.jobId}`} style={ainp} type="number" min={0} value={form.free} onChange={(e) => setForm({ ...form, free: e.target.value })} /></div>
                <div><label style={fieldLabel} htmlFor={`ws-${j.jobId}`}>Free time applies</label><select id={`ws-${j.jobId}`} style={ainp} value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}><option value="per_job">once per job</option><option value="per_session">to each wait</option></select></div>
                <div><label style={fieldLabel} htmlFor={`wc-${j.jobId}`}>Customer rate (£ per hour)</label><input id={`wc-${j.jobId}`} style={ainp} inputMode="decimal" value={form.cust} onChange={(e) => setForm({ ...form, cust: e.target.value })} /></div>
                <div><label style={fieldLabel} htmlFor={`wp-${j.jobId}`}>Chauffeur / supplier rate (£ per hour)</label><input id={`wp-${j.jobId}`} style={ainp} inputMode="decimal" value={form.supp} onChange={(e) => setForm({ ...form, supp: e.target.value })} /></div>
                <div><label style={fieldLabel} htmlFor={`wi-${j.jobId}`}>Billing step (minutes)</label><input id={`wi-${j.jobId}`} style={ainp} type="number" min={1} value={form.inc} onChange={(e) => setForm({ ...form, inc: e.target.value })} /></div>
                <div><label style={fieldLabel} htmlFor={`wr-${j.jobId}`}>Rounding</label><select id={`wr-${j.jobId}`} style={ainp} value={form.rounding} onChange={(e) => setForm({ ...form, rounding: e.target.value })}><option value="up">up to the next step</option><option value="nearest">to the nearest step</option><option value="down">down</option></select></div>
                <div><label style={fieldLabel} htmlFor={`wm-${j.jobId}`}>Customer maximum (£, blank = none)</label><input id={`wm-${j.jobId}`} style={ainp} inputMode="decimal" value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} /></div>
                <div><label style={fieldLabel} htmlFor={`wa-${j.jobId}`}>Approval</label><select id={`wa-${j.jobId}`} style={ainp} value={String(form.approval)} onChange={(e) => setForm({ ...form, approval: e.target.value === 'true' })}><option value="true">Staff approve each wait</option><option value="false">Automatic</option></select></div>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px' }}>
                <button style={{ ...abtn, background: '#D7B65D', color: '#192026', border: 'none', fontWeight: 700, padding: '8px 16px' }} onClick={() => saveRule(j)}>Save rule</button>
                {canRecalculate && <button style={{ ...abtn, padding: '8px 16px' }} onClick={async () => { const r = await dlg.prompt({ title: 'Recalculate every wait', message: 'Every wait on this vehicle is recalculated with the current rule.', inputLabel: 'Why?', required: true, confirmLabel: 'Recalculate' }); if (r) run(() => recalculateWaiting(j.jobId, r), 'Recalculated.'); }}>Recalculate all waits</button>}
              </div>
            </div>
          )}

          {j.sessions.length === 0 ? (
            <div style={{ color: '#5B6670', fontSize: '0.84rem', padding: '14px 0 4px' }}>No waiting recorded for this vehicle.</div>
          ) : (
            <div style={{ overflowX: 'auto', marginTop: '10px', border: '1px solid #E3E5E8', borderRadius: '10px', background: '#FFFFFF' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Time', 'Waited', 'Free', 'Billable', 'Customer', 'Chauffeur', 'Status', ''].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                <tbody>
                  {j.sessions.map((s: any) => (
                    <tr key={s.id}>
                      <td style={td}>{hm(s.startedAt)}–{hm(s.endedAt)}<div style={{ color: '#5B6670', fontSize: '0.75rem' }}>{s.stopReference || s.reason || ''}</div>{s.reviewFlag && <div style={{ color: '#92400E', fontSize: '0.75rem' }}>⚑ {s.reviewFlag}</div>}</td>
                      <td style={td}>{mins(s.durationSeconds)}</td>
                      <td style={td}>{s.allowanceAppliedMinutes ?? '-'} min</td>
                      <td style={td}>{s.billableMinutes ?? '-'} min{s.waived ? ' (waived)' : ''}</td>
                      <td style={td}>{gbp(s.customerChargePence)}</td>
                      <td style={td}>{gbp(s.supplierCompensationPence)}</td>
                      <td style={td}><Pill status={s.status} />{s.disputeReason ? <div style={{ color: '#5B6670', fontSize: '0.75rem', marginTop: 4 }}>{s.disputeReason}</div> : null}{s.adjustmentReason ? <div style={{ color: '#5B6670', fontSize: '0.75rem', marginTop: 4 }}>{s.adjustmentReason}</div> : null}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>
                        {['ended', 'disputed'].includes(s.status) && <button style={{ ...abtn, background: '#166534', color: '#FFFFFF', border: 'none' }} onClick={() => run(() => approveWaitingSession(s.id), 'Approved.')}>Approve</button>}{' '}
                        {s.status !== 'active' && <button style={abtn} onClick={async () => { const r = await dlg.prompt({ title: 'Dispute this wait', inputLabel: 'Why is it disputed?', required: true, confirmLabel: 'Mark disputed' }); if (r) run(() => disputeWaitingSession(s.id, r), 'Marked disputed.'); }}>Dispute</button>}{' '}
                        {s.status !== 'active' && <button style={abtn} onClick={async () => { const r = await dlg.prompt({ title: 'Waive this wait', message: 'No charge to the customer and no compensation to the chauffeur.', inputLabel: 'Reason for the record', required: true, confirmLabel: 'Waive', danger: true }); if (r) run(() => adjustWaitingSession(s.id, { reason: r, waive: true }), 'Waived.'); }}>Waive</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ background: '#F1F3F5', fontWeight: 600 }}>
                    <td style={td}>Vehicle total</td>
                    <td style={td}>{mins(j.totals.totalWaitedSeconds)}</td>
                    <td style={td} />
                    <td style={td}>{j.totals.billableMinutes} min</td>
                    <td style={td}>{gbp(j.totals.customerChargeConfirmedPence + j.totals.customerChargeAwaitingApprovalPence)}</td>
                    <td style={td}>{gbp(j.totals.supplierCompensationConfirmedPence + j.totals.supplierCompensationAwaitingApprovalPence)}</td>
                    <td style={td} colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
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
