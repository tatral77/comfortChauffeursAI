'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { staffCall } from '@/lib/staffApi';
import { useDialogs } from '@/components/DialogProvider';

const gbp = (p?: number | null) => `£${((p || 0) / 100).toFixed(2)}`;
const hm = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }) : '-');
const toPence = (s: string) => Math.round((parseFloat(s) || 0) * 100);

const TYPE_LABEL: Record<string, string> = { extra_time: 'Extra time', extra_miles: 'Extra miles', waiting: 'Waiting', parking: 'Parking', toll: 'Tolls', service: 'Service', other: 'Other' };
const STATUS_STYLE: Record<string, { bg: string; fg: string; label: string }> = {
  pending: { bg: '#FEF3C7', fg: '#92400E', label: 'Needs approval' },
  approved: { bg: '#DBEAFE', fg: '#1E40AF', label: 'To pay' },
  paid: { bg: '#E6F4EC', fg: '#166534', label: 'Paid' },
  waived: { bg: '#E5E7EB', fg: '#374151', label: 'Waived' }
};

const panel: React.CSSProperties = { background: '#FFFFFF', border: '1px solid #E3E5E8', borderRadius: 12, padding: 22, color: '#192026' };
const tile: React.CSSProperties = { background: '#F7F5F0', border: '1px solid #E3E5E8', borderRadius: 10, padding: '12px 14px' };
const tileLabel: React.CSSProperties = { fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#5B6670' };
const tileValue: React.CSSProperties = { fontSize: '1.25rem', fontWeight: 700, color: '#192026', marginTop: 2 };
const th: React.CSSProperties = { textAlign: 'left', padding: '8px 10px', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#5B6670', background: '#F1F3F5', whiteSpace: 'nowrap' };
const td: React.CSSProperties = { padding: 10, borderTop: '1px solid #E3E5E8', fontSize: '0.84rem', color: '#192026', verticalAlign: 'top' };
const abtn: React.CSSProperties = { padding: '5px 12px', background: '#FFFFFF', border: '1px solid #C5CBD2', color: '#192026', borderRadius: 6, fontSize: '0.78rem', cursor: 'pointer' };
// Main action: the site's gold with dark text (high contrast on the white panel, same as the other primary buttons).
const pbtn: React.CSSProperties = { ...abtn, background: '#D7B65D', color: '#192026', border: '1px solid #C4A44E', fontWeight: 700 };
const ainp: React.CSSProperties = { padding: '8px 10px', background: '#FFFFFF', border: '1px solid #C5CBD2', color: '#192026', borderRadius: 6, width: '100%', boxSizing: 'border-box' };

function Pill({ status }: { status: string }) {
  const c = STATUS_STYLE[status] || { bg: '#E5E7EB', fg: '#374151', label: status };
  return <span style={{ background: c.bg, color: c.fg, borderRadius: 99, padding: '2px 10px', fontSize: '0.7rem', whiteSpace: 'nowrap' }}>{c.label}</span>;
}

/**
 * Office view of what happens after the trip: the chauffeur's mileage and times, the charges worked out from them (extra time, extra
 * miles, waiting, parking, tolls), approval, and the balance the customer still owes.
 */
export function AdminTripChargesPanel({ bookingId }: { bookingId: string }) {
  const dlg = useDialogs();
  const [data, setData] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [add, setAdd] = useState<{ type: string; description: string; amount: string } | null>(null);
  const [fix, setFix] = useState<{ jobId: string; start: string; end: string; reason: string } | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setData(await staffCall('GET', `admin/bookings/${bookingId}/trip-charges`)); } catch { /* shown empty */ }
  }, [bookingId]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try { await fn(); if (ok) dlg.notify(ok, 'success'); await load(); } catch (e: any) { dlg.notify(e.message || 'Something went wrong.', 'error'); } finally { setBusy(false); }
  };

  if (!data) return null;
  const pending = (data.charges || []).filter((c: any) => c.status === 'pending');
  const anyLog = (data.jobs || []).some((j: any) => j.startMileage != null);

  return (
    <section style={{ ...panel, marginTop: 24 }}>
      <h3 style={{ margin: '0 0 4px', fontSize: '1.1rem' }}>Trip mileage and charges after the trip</h3>
      <p style={{ margin: '0 0 14px', color: '#5B6670', fontSize: '0.85rem' }}>
        The chauffeur records start and end mileage and any parking or tolls. Extra time, extra miles and waiting are worked out from the vehicle&apos;s rates. Check them, then approve to send them to the customer.
      </p>

      {data.paymentPreference && (
        <p style={{ margin: '0 0 10px', fontSize: '0.88rem', color: data.paymentPreference === 'cash' ? '#B45309' : '#36404A' }}>
          The customer chose to pay: <strong>{({ card: 'by card now', link: 'by payment link', cash: 'in cash (record it when received)', later: 'later' } as Record<string, string>)[data.paymentPreference] || data.paymentPreference}</strong>.
        </p>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: 10, marginBottom: 14 }}>
        <div style={tile}><div style={tileLabel}>Booking fare (inc. VAT)</div><div style={tileValue}>{data.bookingFare ? gbp(data.bookingFare.totalPence) : '-'}</div></div>
        <div style={tile}><div style={tileLabel}>Total agreed</div><div style={tileValue}>{data.farePence != null ? gbp(data.farePence) : '-'}</div></div>
        <div style={tile}><div style={tileLabel}>Paid</div><div style={tileValue}>{gbp(data.paidPence)}</div></div>
        <div style={tile}><div style={tileLabel}>Still to pay</div><div style={{ ...tileValue, color: data.outstandingPence > 0 ? '#B45309' : '#166534' }}>{data.outstandingPence == null ? '-' : gbp(data.outstandingPence)}</div></div>
      </div>

      {(data.jobs || []).map((j: any) => (
        <div key={j.jobId} style={{ ...tile, marginBottom: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <strong>{j.vehicle || 'Vehicle'} · {j.kind === 'hourly' ? `Hourly, ${j.bookedHours || '?'} hours booked` : `By distance${j.quotedMiles ? `, ${j.quotedMiles} miles quoted` : ''}${j.returnJourney ? ', return journey' : ''}`}</strong>
            <button type="button" style={abtn} onClick={() => setFix({ jobId: j.jobId, start: j.startMileage ?? '', end: j.endMileage ?? '', reason: '' })}>Correct figures</button>
          </div>
          {j.startMileage == null ? (
            <p style={{ margin: '6px 0 0', color: '#5B6670' }}>The chauffeur has not recorded the start mileage yet.</p>
          ) : (
            <p style={{ margin: '6px 0 0', color: '#36404A' }}>
              Start {j.startMileage} ({hm(j.startedAt)}) → {j.endMileage != null ? <>end {j.endMileage} ({hm(j.endedAt)}), <strong>{(j.endMileage - j.startMileage).toFixed(1)} miles</strong></> : 'not ended yet'}
              {(j.parkingPence || j.tollPence) ? ` · parking ${gbp(j.parkingPence)}, tolls ${gbp(j.tollPence)}` : ''}
            </p>
          )}
          {j.varianceFlag && <p style={{ margin: '6px 0 0', color: '#B45309' }}>⚠ {j.varianceFlag} Check the route; add an extra-miles charge if it was the customer&apos;s change.</p>}
        </div>
      ))}

      {fix && (
        <div style={{ ...tile, marginBottom: 12, background: '#FFFBEB' }}>
          <strong>Correct the recorded figures</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(140px, 100%), 1fr))', gap: 10, marginTop: 8 }}>
            <div><div style={tileLabel}>Start mileage</div><input style={ainp} type="number" step="0.1" value={fix.start} onChange={(e) => setFix({ ...fix, start: e.target.value })} /></div>
            <div><div style={tileLabel}>End mileage</div><input style={ainp} type="number" step="0.1" value={fix.end} onChange={(e) => setFix({ ...fix, end: e.target.value })} /></div>
            <div style={{ gridColumn: 'span 2' }}><div style={tileLabel}>Reason (kept in the audit trail)</div><input style={ainp} value={fix.reason} onChange={(e) => setFix({ ...fix, reason: e.target.value })} /></div>
          </div>
          <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
            <button type="button" style={pbtn} disabled={busy} onClick={() => run(async () => {
              await staffCall('POST', `admin/jobs/${fix.jobId}/trip-log`, { start_mileage: fix.start === '' ? undefined : Number(fix.start), end_mileage: fix.end === '' ? undefined : Number(fix.end), reason: fix.reason });
              setFix(null);
            }, 'Figures corrected. Draft charges were worked out again.')}>Save correction</button>
            <button type="button" style={abtn} onClick={() => setFix(null)}>Cancel</button>
          </div>
        </div>
      )}

      {data.waitingAwaitingApproval > 0 && (
        <p style={{ color: '#92400E', background: '#FEF3C7', borderRadius: 8, padding: '8px 12px', fontSize: '0.84rem' }}>
          {data.waitingAwaitingApproval} waiting session{data.waitingAwaitingApproval === 1 ? ' is' : 's are'} waiting for approval in the Waiting panel below. Approve them, then work out the charges again.
        </p>
      )}

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
          <thead><tr><th style={th}>Charge</th><th style={th}>Before VAT</th><th style={th}>VAT</th><th style={th}>Total</th><th style={th}>Status</th><th style={th} /></tr></thead>
          <tbody>
            {(data.charges || []).map((c: any) => (
              <tr key={c.id}>
                <td style={td}><strong>{TYPE_LABEL[c.type] || c.type}</strong><div style={{ color: '#5B6670', fontSize: '0.78rem' }}>{c.description}{c.waivedReason ? ` (waived: ${c.waivedReason})` : ''}</div></td>
                <td style={td}>{gbp(c.netPence)}</td><td style={td}>{gbp(c.vatPence)}</td><td style={td}><strong>{gbp(c.totalPence)}</strong></td>
                <td style={td}><Pill status={c.status} /></td>
                <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {c.status === 'pending' && <button type="button" style={abtn} disabled={busy} onClick={async () => {
                    const v = await dlg.prompt({ title: 'Change the amount', message: `Amount before VAT, in pounds, for: ${c.description}`, inputLabel: 'Amount £', type: 'number', multiline: false, required: true, defaultValue: (c.netPence / 100).toFixed(2), confirmLabel: 'Save' });
                    if (v !== null && v !== undefined) run(() => staffCall('PUT', `admin/trip-charges/${c.id}`, { net_pence: toPence(String(v)) }), 'Charge changed.');
                  }}>Change</button>}{' '}
                  {c.status !== 'waived' && c.status !== 'paid' && <button type="button" style={abtn} disabled={busy} onClick={async () => {
                    const v = await dlg.prompt({ title: 'Waive this charge?', message: 'The customer will not be charged. Give a reason.', inputLabel: 'Reason', required: true, minLength: 3, confirmLabel: 'Waive', danger: true });
                    if (v) run(() => staffCall('POST', `admin/trip-charges/${c.id}/waive`, { reason: v }), 'Charge waived.');
                  }}>Waive</button>}
                </td>
              </tr>
            ))}
            {(data.charges || []).length === 0 && <tr><td style={td} colSpan={6}>{anyLog ? 'No extra charges so far.' : 'Nothing recorded yet.'}</td></tr>}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
        <button type="button" style={abtn} disabled={busy || !anyLog} onClick={() => run(() => staffCall('POST', `admin/bookings/${bookingId}/trip-charges/calculate`), 'Charges worked out from the trip log.')}>Work out charges again</button>
        <button type="button" style={abtn} disabled={busy} onClick={() => setAdd({ type: 'other', description: '', amount: '' })}>Add a charge</button>
        <button type="button" style={pbtn} disabled={busy || pending.length === 0} onClick={() => run(() => staffCall('POST', `admin/bookings/${bookingId}/trip-charges/approve`, {}), 'Approved. The customer has been told.')}>
          Approve {pending.length || ''} and notify customer
        </button>
        {data.outstandingPence > 0 && (
          <button type="button" style={abtn} disabled={busy} onClick={() => run(async () => { const l = await staffCall('POST', 'admin/payments/links', { booking_id: bookingId }); setLink(`${window.location.origin}${l.url}`); })}>Create payment link for the balance</button>
        )}
      </div>

      {link && (
        <p style={{ marginTop: 10, fontSize: '0.84rem' }}>
          Payment link (send it to the customer): <a href={link} style={{ color: '#1D4ED8', wordBreak: 'break-all' }}>{link}</a>
        </p>
      )}

      {add && (
        <div style={{ ...tile, marginTop: 12 }}>
          <strong>Add a charge</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: 10, marginTop: 8 }}>
            <div><div style={tileLabel}>Kind</div>
              <select style={ainp} value={add.type} onChange={(e) => setAdd({ ...add, type: e.target.value })}>
                {Object.entries(TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
            <div style={{ gridColumn: 'span 2' }}><div style={tileLabel}>What it is for</div><input style={ainp} value={add.description} onChange={(e) => setAdd({ ...add, description: e.target.value })} placeholder="e.g. Heathrow T5 car park, 2 hours" /></div>
            <div><div style={tileLabel}>Amount £ (before VAT)</div><input style={ainp} type="number" min="0" step="0.01" value={add.amount} onChange={(e) => setAdd({ ...add, amount: e.target.value })} /></div>
          </div>
          <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
            <button type="button" style={pbtn} disabled={busy} onClick={() => run(async () => {
              await staffCall('POST', `admin/bookings/${bookingId}/trip-charges`, { charge_type: add.type, description: add.description, net_pence: toPence(add.amount) });
              setAdd(null);
            }, 'Charge added. Approve it to send it to the customer.')}>Add</button>
            <button type="button" style={abtn} onClick={() => setAdd(null)}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Customer view: the fare, anything added after the trip, and a Pay button for the balance. */
export function CustomerChargesPanel({ reference, refreshKey = 0 }: { reference: string; refreshKey?: number }) {
  const dlg = useDialogs();
  const [data, setData] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData(await staffCall('GET', `customer/bookings/${encodeURIComponent(reference)}/charges`)); } catch { /* nothing to show */ }
  }, [reference]);
  useEffect(() => { load(); }, [load, refreshKey]);

  if (!data || data.farePence == null) return null;

  const pay = async () => {
    setBusy(true);
    try {
      const l = await staffCall('POST', `customer/bookings/${encodeURIComponent(reference)}/charges/pay`, {});
      window.location.href = `/pay/${l.token}`;
    } catch (e: any) {
      dlg.notify(e.message || 'Could not start the payment.', 'error');
      setBusy(false);
    }
  };

  return (
    <section style={{ ...panel, marginTop: 24 }}>
      <h3 style={{ margin: '0 0 10px', fontSize: '1.1rem' }}>Fare and payments</h3>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <tbody>
          {data.bookingFare && (
            <tr><td style={td}>Booking fare{data.bookingFare.vatPence != null ? <span style={{ color: '#5B6670' }}> (VAT {gbp(data.bookingFare.vatPence)} included)</span> : null}</td><td style={{ ...td, textAlign: 'right' }}>{gbp(data.bookingFare.totalPence)}</td></tr>
          )}
          {(data.charges || []).map((c: any) => (
            <tr key={c.id}>
              <td style={td}>{c.description}{c.vatPence > 0 ? <span style={{ color: '#5B6670' }}> (VAT {gbp(c.vatPence)} included)</span> : null}</td>
              <td style={{ ...td, textAlign: 'right' }}>{gbp(c.totalPence)} <Pill status={c.status} /></td>
            </tr>
          ))}
          <tr><td style={td}>Paid</td><td style={{ ...td, textAlign: 'right' }}>{gbp(data.paidPence)}</td></tr>
          <tr><td style={{ ...td, fontWeight: 700 }}>{data.outstandingPence > 0 ? 'To pay' : 'Balance'}</td><td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{gbp(data.outstandingPence)}</td></tr>
        </tbody>
      </table>
      {data.outstandingPence > 0 && (
        <button type="button" style={{ ...pbtn, padding: '10px 18px', marginTop: 12, fontSize: '0.9rem' }} disabled={busy} onClick={pay}>
          {busy ? 'Opening payment…' : `Pay ${gbp(data.outstandingPence)}`}
        </button>
      )}
      <p style={{ margin: '12px 0 0', color: '#5B6670', fontSize: '0.8rem' }}>
        Waiting time, parking, tolls and any extra time or miles are added after your journey, itemised here with VAT where it applies.
      </p>
    </section>
  );
}

/** The chauffeur's mileage card on the job page: start mileage, parking and tolls, end mileage. */
export function ChauffeurTripPanel({ jobId, status }: { jobId: string; status: string }) {
  const [trip, setTrip] = useState<any | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [parking, setParking] = useState('');
  const [toll, setToll] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const t = await staffCall('GET', `chauffeur/jobs/${jobId}/trip`);
      setTrip(t);
      setLoaded(true);
      setParking((p) => p || (t.parkingPence ? (t.parkingPence / 100).toFixed(2) : ''));
      setToll((p) => p || (t.tollPence ? (t.tollPence / 100).toFixed(2) : ''));
    } catch { /* offline */ }
  }, [jobId]);
  useEffect(() => { load(); }, [load, status]);

  const call = async (action: string, body: Record<string, unknown>, ok?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      setTrip(await staffCall('POST', `chauffeur/jobs/${jobId}/trip/${action}`, { ...body, occurred_at: new Date().toISOString() }));
      setLoaded(true);
      if (ok) setMsg({ text: ok, bad: false });
      return true;
    } catch (e: any) {
      setMsg({ text: e.message || 'Could not save.', bad: true });
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!['arrived', 'passenger_onboard', 'in_progress', 'completed'].includes(status)) return null;
  const inp: React.CSSProperties = { width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: 6, marginTop: 4, boxSizing: 'border-box' };
  const lab: React.CSSProperties = { fontSize: '0.8rem', color: '#9CA3AF' };
  const gold: React.CSSProperties = { width: '100%', padding: 10, background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', borderRadius: 6, cursor: 'pointer', marginTop: 10 };
  const pence = (v: string) => Math.round((parseFloat(v) || 0) * 100);

  return (
    <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: 10, padding: 20, marginTop: 16 }}>
      <h4 style={{ color: '#D7B65D', margin: '0 0 8px', fontSize: '0.9rem', textTransform: 'uppercase' }}>Trip mileage</h4>
      {!loaded ? (
        <p style={{ color: '#9CA3AF', fontSize: '0.85rem', margin: 0 }}>Mileage could not be loaded. It needs a connection.</p>
      ) : trip?.startMileage == null ? (
        <>
          <p style={{ color: '#9CA3AF', fontSize: '0.85rem', margin: '0 0 8px' }}>Read the vehicle mileage and enter it before you start the journey.</p>
          <label style={lab}>Start mileage (miles)</label>
          <input style={inp} type="number" min="0" step="0.1" value={start} onChange={(e) => setStart(e.target.value)} />
          <button type="button" style={{ ...gold, opacity: busy || !start ? 0.5 : 1 }} disabled={busy || !start} onClick={async () => { if (await call('start', { start_mileage: Number(start) }, 'Start mileage recorded.')) setStart(''); }}>Record start mileage</button>
        </>
      ) : (
        <>
          <p style={{ color: '#E5E7EB', fontSize: '0.88rem', margin: '0 0 8px' }}>Start mileage: <strong>{trip.startMileage}</strong>{trip.startedAt ? ` (${new Date(trip.startedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })})` : ''}</p>
          {trip.endMileage != null ? (
            <p style={{ color: '#E5E7EB', fontSize: '0.88rem', margin: 0 }}>End mileage: <strong>{trip.endMileage}</strong> · distance driven <strong>{trip.miles} miles</strong>. Recorded; contact the office to correct a figure.</p>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div><label style={lab}>Parking £</label><input style={inp} type="number" min="0" step="0.01" value={parking} onChange={(e) => setParking(e.target.value)} /></div>
                <div><label style={lab}>Tolls £</label><input style={inp} type="number" min="0" step="0.01" value={toll} onChange={(e) => setToll(e.target.value)} /></div>
              </div>
              <button type="button" style={{ ...gold, background: 'transparent', color: '#D7B65D', border: '1px solid #D7B65D' }} disabled={busy} onClick={() => call('costs', { parking_pence: pence(parking), toll_pence: pence(toll) }, 'Parking and tolls saved.')}>Save parking and tolls</button>
              <div style={{ marginTop: 14 }}>
                <label style={lab}>End mileage (miles), at the end of the journey</label>
                <input style={inp} type="number" min="0" step="0.1" value={end} onChange={(e) => setEnd(e.target.value)} />
              </div>
              <button type="button" style={{ ...gold, opacity: busy || !end ? 0.5 : 1 }} disabled={busy || !end} onClick={async () => { if (await call('end', { end_mileage: Number(end), parking_pence: pence(parking), toll_pence: pence(toll) }, 'End mileage recorded.')) setEnd(''); }}>Record end mileage</button>
            </>
          )}
        </>
      )}
      {msg && <p style={{ margin: '10px 0 0', fontSize: '0.84rem', color: msg.bad ? '#FCA5A5' : '#86EFAC' }}>{msg.text}</p>}
    </div>
  );
}
