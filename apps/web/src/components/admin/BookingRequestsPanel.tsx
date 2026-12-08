'use client';

import React, { useEffect, useState } from 'react';
import { Check, Pencil, X, XCircle } from 'lucide-react';
import { useDialogs } from '@/components/DialogProvider';
import { isoToLondonLocal, londonLocalToIso, penceFromPounds, poundsFromPence, staffCall } from '@/lib/staffApi';
import { isAirportService } from '@/lib/bookingLabels';
import { DateTimeInput } from '@/components/DateTimeInput';

const box: React.CSSProperties = { backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: '24px', marginBottom: '24px' };
const h2: React.CSSProperties = { fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: 'var(--color-gold)', marginBottom: '14px' };
const label: React.CSSProperties = { display: 'block', fontSize: '0.78rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '4px' };
const input: React.CSSProperties = { width: '100%', padding: '10px 12px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid var(--color-border)', color: '#FFF' };
const pill = (s: string): React.CSSProperties => ({
  fontSize: '0.72rem', textTransform: 'uppercase', padding: '2px 8px', border: '1px solid currentColor',
  color: s === 'approved' ? '#4ADE80' : s === 'rejected' ? '#F87171' : 'var(--color-gold)'
});
const kind = (t: string) => String(t || '').replace(/_/g, ' ');

/**
 * Staff tools on a booking: decide the customer's change and cancellation requests, change the journey itself,
 * or cancel it. Each change asks for a reason, is audited, and the chauffeur is told.
 */
export default function BookingRequestsPanel({ booking, onChanged }: { booking: any; onChanged: () => void }) {
  const dlg = useDialogs();
  const job = booking.job || {};
  const open = !['cancelled', 'completed'].includes(booking.status);
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ when: '', pickup: '', dropoff: '', pax: '', notes: '', childSeats: '0', parking: false, vehicle: '', reason: '' });
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [busy, setBusy] = useState('');
  const [formError, setFormError] = useState('');

  const run = async (key: string, fn: () => Promise<any>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      dlg.notify(ok, 'success');
      onChanged();
      return true;
    } catch (e: any) {
      dlg.notify(e.message, 'error');
      return false;
    } finally {
      setBusy('');
    }
  };

  const decideChange = async (r: any, approve: boolean) => {
    const note = await dlg.prompt({
      title: approve ? 'Approve this change request' : 'Decline this change request',
      message: approve
        ? 'Approving records your decision. Make the change itself with "Change this journey" below.'
        : 'Say why, for the record.',
      inputLabel: 'Note',
      required: !approve,
      minLength: approve ? 0 : 5,
      confirmLabel: approve ? 'Approve' : 'Decline'
    });
    if (note === null) return;
    await run('c' + r.id, () => staffCall('PATCH', `requests/change/${r.id}/review`, { approve, staffNotes: note }), approve ? 'Change request approved.' : 'Change request declined.');
  };

  const decideCancellation = async (r: any, approve: boolean) => {
    let fee = 0;
    if (approve) {
      const feeText = await dlg.prompt({
        title: 'Approve cancellation',
        message: 'The booking is cancelled now. Enter any cancellation fee to charge (£), or leave it at 0.',
        inputLabel: 'Cancellation fee (£)',
        defaultValue: '0',
        type: 'number',
        confirmLabel: 'Approve and cancel'
      });
      if (feeText === null) return;
      fee = penceFromPounds(feeText || '0');
      if (Number.isNaN(fee)) return dlg.notify('Enter the fee in pounds, for example 25.00.', 'error');
    }
    const note = await dlg.prompt({ title: approve ? 'Note for the record' : 'Decline this cancellation', inputLabel: 'Note', required: !approve, minLength: approve ? 0 : 5, confirmLabel: approve ? 'Save' : 'Decline' });
    if (note === null) return;
    await run('x' + r.id, () => staffCall('PATCH', `requests/cancellation/${r.id}/review`, { approve, cancellationFeePence: fee, staffNotes: note }), approve ? 'Booking cancelled.' : 'Cancellation declined.');
  };

  useEffect(() => {
    if (editing && vehicles.length === 0) staffCall('GET', 'api/v1/vehicles').then((v) => { const list = Array.isArray(v) ? v : v?.vehicles || []; setVehicles(list); setF((p) => ({ ...p, vehicle: p.vehicle || list.find((x: any) => x.id === job.vehicleId)?.slug || '' })); }).catch(() => undefined);
  }, [editing, vehicles.length]);

  const currentSlug = vehicles.find((v) => v.id === job.vehicleId)?.slug || '';
  const chosen = vehicles.find((v) => v.slug === f.vehicle);
  const seats: number | null = chosen?.verifiedPassengerCapacity || job.vehicleSeats || null;

  const startEdit = () => {
    // Start from what the booking says now, so staff change only what needs changing.
    setF({
      when: isoToLondonLocal(job.pickupAt),
      pickup: job.pickupAddress || '',
      dropoff: job.dropoffAddress || '',
      pax: job.passengers != null ? String(job.passengers) : '',
      notes: job.notes || '',
      childSeats: String(job.childSeats || 0),
      parking: !!job.airportParking,
      vehicle: vehicles.find((v) => v.id === job.vehicleId)?.slug || '',
      reason: ''
    });
    setFormError('');
    setEditing(true);
  };

  const saveEdit = async () => {
    setFormError('');
    const body: Record<string, unknown> = { reason: f.reason.trim() };
    if (f.pickup.trim() && f.pickup.trim() !== (job.pickupAddress || '')) body.pickup_address = f.pickup.trim();
    if (f.dropoff.trim() && f.dropoff.trim() !== (job.dropoffAddress || '')) body.dropoff_address = f.dropoff.trim();
    if (f.pax.trim() && Number(f.pax) !== job.passengers) {
      const n = Number(f.pax);
      if (!Number.isInteger(n) || n < 1) return setFormError('Passengers must be a whole number, at least 1.');
      if (seats && n > seats) return setFormError(`${chosen?.displayName || job.vehicleName} seats up to ${seats} passengers.`);
      body.passengers = n;
    }
    if (f.vehicle && f.vehicle !== currentSlug) {
      const n = Number(f.pax || job.passengers);
      if (seats && n > seats) return setFormError(`${chosen?.displayName} seats up to ${seats} passengers. Lower the passengers or pick a larger vehicle.`);
      body.vehicle_slug = f.vehicle;
    }
    if (f.notes.trim() !== (job.notes || '').trim()) body.notes = f.notes.trim();
    if (Number(f.childSeats) !== (job.childSeats || 0)) body.child_seats = Number(f.childSeats);
    if (isAirportService(job.serviceType) && f.parking !== !!job.airportParking) body.airport_parking = f.parking;
    if (f.when && f.when !== isoToLondonLocal(job.pickupAt)) {
      const iso = londonLocalToIso(f.when);
      if (!iso) return setFormError('Enter the pickup date and time.');
      body.pickup_at = iso;
    }
    if (Object.keys(body).length < 2) return setFormError('Nothing has changed yet. Edit a field, then save.');
    setBusy('edit');
    try {
      const r = await staffCall('PATCH', `admin/jobs/${job.id}`, body);
      const gm = r?.groupMove;
      const posted = gm?.moved
        ? ` The job posted to suppliers moved to the "${gm.group}" group.`
        : gm?.withdrawn
          ? ' The job posted to suppliers was taken down because no eligible supplier group fits the new vehicle. Publish it again from Dispatch.'
          : r?.opportunitiesWithdrawn ? ' The job posted to suppliers was taken down because the journey details changed. Publish it again.' : '';
      dlg.notify('Booking details saved. The chauffeur has been told and must confirm again if the time moved.' + posted, gm?.withdrawn ? 'info' : 'success');
      setEditing(false);
      onChanged();
    } catch (e: any) {
      setFormError(e?.message || 'The change could not be saved.');
    } finally {
      setBusy('');
    }
  };

  const cancelJourney = async () => {
    const reason = await dlg.prompt({
      title: 'Cancel this journey',
      message: 'The chauffeur and any supplier are told, the car is freed, and the booking is cancelled. Refunds and fees are handled separately.',
      inputLabel: 'Reason',
      required: true,
      minLength: 5,
      confirmLabel: 'Cancel journey'
    });
    if (reason === null) return;
    await run('cancel', () => staffCall('POST', `admin/jobs/${job.id}/cancel`, { reason }), 'Journey cancelled.');
  };

  const changes: any[] = booking.changeRequests || [];
  const cancellations: any[] = booking.cancellationRequests || [];
  const pendingCount = [...changes, ...cancellations].filter((r) => r.status === 'pending').length;

  return (
    <>
      {(changes.length > 0 || cancellations.length > 0) && (
        <section style={{ ...box, borderColor: pendingCount ? 'var(--color-gold)' : 'var(--color-border)' }} aria-label="Customer requests">
          <h2 style={h2}>Customer requests{pendingCount ? ` (${pendingCount} waiting)` : ''}</h2>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '14px' }}>
            {changes.map((r) => (
              <li key={r.id} style={{ borderTop: '1px solid var(--color-border)', paddingTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <strong style={{ color: '#FFF', textTransform: 'capitalize' }}>Change: {kind(r.request_type)}</strong>
                  <span style={pill(r.status)}>{r.status}</span>
                </div>
                <div style={{ color: '#CCC', margin: '6px 0' }}>{r.details}</div>
                {r.staff_notes && <div style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>Staff note: {r.staff_notes}</div>}
                {r.status === 'pending' && open && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button type="button" className="btn btn-primary" disabled={busy === 'c' + r.id} style={{ padding: '8px 16px', fontSize: '0.82rem' }} onClick={() => decideChange(r, true)}><Check size={14} aria-hidden="true" /> Approve</button>
                    <button type="button" className="btn btn-outline" disabled={busy === 'c' + r.id} style={{ padding: '8px 16px', fontSize: '0.82rem' }} onClick={() => decideChange(r, false)}><X size={14} aria-hidden="true" /> Decline</button>
                  </div>
                )}
              </li>
            ))}
            {cancellations.map((r) => (
              <li key={r.id} style={{ borderTop: '1px solid var(--color-border)', paddingTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <strong style={{ color: '#FFF' }}>Cancellation request</strong>
                  <span style={pill(r.status)}>{r.status}</span>
                </div>
                <div style={{ color: '#CCC', margin: '6px 0' }}>{r.reason}</div>
                {r.status === 'approved' && <div style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>Fee charged: {poundsFromPence(r.cancellation_fee_pence)}</div>}
                {r.staff_notes && <div style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>Staff note: {r.staff_notes}</div>}
                {r.status === 'pending' && open && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button type="button" className="btn btn-primary" disabled={busy === 'x' + r.id} style={{ padding: '8px 16px', fontSize: '0.82rem' }} onClick={() => decideCancellation(r, true)}><Check size={14} aria-hidden="true" /> Approve and cancel</button>
                    <button type="button" className="btn btn-outline" disabled={busy === 'x' + r.id} style={{ padding: '8px 16px', fontSize: '0.82rem' }} onClick={() => decideCancellation(r, false)}><X size={14} aria-hidden="true" /> Decline</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {open && job.id && (
        <section style={box} aria-label="Change or cancel the journey">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <h2 style={{ ...h2, marginBottom: 0 }}>Booking details</h2>
            {!editing && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-outline" style={{ padding: '8px 16px', fontSize: '0.82rem' }} onClick={startEdit}><Pencil size={14} aria-hidden="true" /> Edit booking details</button>
                <button type="button" className="btn btn-outline" style={{ padding: '8px 16px', fontSize: '0.82rem', color: '#F87171', borderColor: '#F87171' }} disabled={busy === 'cancel'} onClick={cancelJourney}><XCircle size={14} aria-hidden="true" /> Cancel journey</button>
              </div>
            )}
          </div>
          {editing && (
            <div style={{ display: 'grid', gap: 14, marginTop: 16 }}>
              <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem', margin: 0 }}>The fields show what the booking says now. Change what needs changing. Times are London time. Moving the pickup keeps the journey the same length. The chauffeur is told, and must confirm again if the time moves.</p>
              <div><label htmlFor="je-when" style={label}>Pickup date and time</label><DateTimeInput id="je-when" style={input} value={f.when} onChange={(e) => setF({ ...f, when: e.target.value })} /></div>
              <div><label htmlFor="je-pickup" style={label}>New pickup address</label><input id="je-pickup" style={input} value={f.pickup} onChange={(e) => setF({ ...f, pickup: e.target.value })} /></div>
              <div><label htmlFor="je-drop" style={label}>New drop-off address</label><input id="je-drop" style={input} value={f.dropoff} onChange={(e) => setF({ ...f, dropoff: e.target.value })} /></div>
              <div><label htmlFor="je-veh" style={label}>Vehicle</label>
                <select id="je-veh" style={input} value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value })} disabled={vehicles.length === 0}>
                  {vehicles.length === 0 && <option value="">{job.vehicleName || 'Loading vehicles...'}</option>}
                  {vehicles.map((v) => <option key={v.slug} value={v.slug}>{v.displayName || v.display_name || v.slug}{v.verifiedPassengerCapacity ? ` (up to ${v.verifiedPassengerCapacity} passengers)` : ''}</option>)}
                </select>
                {f.vehicle && f.vehicle !== currentSlug && <div style={{ fontSize: '0.78rem', color: '#FBBF24', marginTop: 4 }}>The chauffeur is told, any published supplier offer is withdrawn, and the quotation price is not changed. Issue a revised quotation if the price changes.</div>}</div>
              <div><label htmlFor="je-pax" style={label}>Passengers</label><input id="je-pax" type="number" min={1} max={seats || 60} style={input} value={f.pax} onChange={(e) => setF({ ...f, pax: e.target.value })} />{seats ? <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginTop: 4 }}>This vehicle seats up to {seats}.</div> : null}</div>
              <div><label htmlFor="je-child" style={label}>Child seats</label><select id="je-child" style={input} value={f.childSeats} onChange={(e) => setF({ ...f, childSeats: e.target.value })}><option value="0">None</option><option value="1">1 child seat</option><option value="2">2 child seats</option></select></div>
              {isAirportService(job.serviceType) && <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: '#E5E7EB', fontSize: '0.9rem' }}><input type="checkbox" checked={f.parking} onChange={(e) => setF({ ...f, parking: e.target.checked })} /> Airport parking requested</label>}
              <div><label htmlFor="je-notes" style={label}>Notes</label><input id="je-notes" style={input} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
              <div><label htmlFor="je-reason" style={label}>Why is it changing? * (at least 5 characters, kept in the audit record)</label><input id="je-reason" style={input} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></div>
              {formError && <div role="alert" style={{ color: '#F87171', border: '1px solid #7f1d1d', background: 'rgba(127,29,29,0.25)', padding: '10px 12px', fontSize: '0.88rem' }}>{formError}</div>}
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-primary" disabled={busy === 'edit'} onClick={saveEdit} style={{ padding: '10px 20px' }}>{busy === 'edit' ? 'Saving...' : 'Save changes'}</button>
                <button type="button" className="btn btn-outline" onClick={() => setEditing(false)} style={{ padding: '10px 20px' }}>Close</button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
