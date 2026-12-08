'use client';

import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useDialogs } from '@/components/DialogProvider';
import { dispatchRequest } from '@/lib/api';
import { staffCall } from '@/lib/staffApi';

const gbp = (p?: number | null) => `£${((p || 0) / 100).toFixed(2)}`;
const box: React.CSSProperties = { backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: '24px', marginBottom: '24px' };
const lbl: React.CSSProperties = { display: 'block', fontSize: '0.78rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '4px' };
const inp: React.CSSProperties = { width: '100%', padding: '10px 12px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid var(--color-border)', color: '#FFF' };

/**
 * Add another vehicle to a booking (staff or the customer). Vehicles are listed without photos; choose passengers, luggage and
 * child seats, see the extra fare for the same journey, then add it. What is owed (any earlier unpaid balance included) is
 * paid with one secure card link, and the receipt is emailed.
 */
export default function AddVehiclePanel({ mode, bookingId, reference, onChanged }: {
  mode: 'admin' | 'customer'; bookingId?: string; reference?: string; onChanged: () => void;
}) {
  const [outstandingPence, setOutstanding] = useState<number | null>(null);
  const dlg = useDialogs();
  const [open, setOpen] = useState(false);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [f, setF] = useState({ slug: '', pax: '1', large: '0', cabin: '0', child: '0', reason: '', email: true });
  const [fare, setFare] = useState<any | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState<any | null>(null);

  const call = (path: string, body: Record<string, unknown>) =>
    mode === 'admin' ? staffCall('POST', `admin/bookings/${bookingId}/${path}`, body) : dispatchRequest('POST', `/customer/bookings/${encodeURIComponent(reference || '')}/${path}`, body);

  useEffect(() => {
    if (!open || vehicles.length) return;
    (mode === 'admin' ? staffCall('GET', 'api/v1/vehicles') : dispatchRequest('GET', '/api/v1/vehicles'))
      .then((v: any) => setVehicles((Array.isArray(v) ? v : v?.vehicles || []).filter((x: any) => x.active !== false)))
      .catch(() => setVehicles([]));
  }, [open, vehicles.length, mode]);

  useEffect(() => {
    if (mode === 'admin' && bookingId) staffCall('GET', `admin/bookings/${bookingId}/payments`).then((p: any) => setOutstanding(p?.outstanding?.outstandingPence ?? null)).catch(() => undefined);
  }, [mode, bookingId, done]);

  const chosen = vehicles.find((v) => v.slug === f.slug);
  const body = (preview: boolean) => ({
    vehicle_slug: f.slug, passengers: Number(f.pax) || 1, large_suitcases: Number(f.large) || 0, cabin_bags: Number(f.cabin) || 0, child_seats: Number(f.child) || 0,
    reason: f.reason.trim() || undefined, preview, send_payment_link: mode === 'admin' ? f.email : true
  });
  const maxLarge: number | null = chosen?.maxLargeSuitcases ?? null;
  const maxCabin: number | null = chosen?.maxCabinBags ?? null;
  const clamp = (v: string, max: number | null) => (max != null && Number(v) > max ? String(max) : v);
  const change = (patch: Partial<typeof f>) => {
    const next = { ...f, ...patch };
    const v = vehicles.find((x) => x.slug === next.slug);
    if (v) { next.large = clamp(next.large, v.maxLargeSuitcases ?? null); next.cabin = clamp(next.cabin, v.maxCabinBags ?? null); }
    setF(next); setFare(null); setErr('');
  };

  const check = async () => {
    setErr(''); setBusy('check');
    try { setFare(await call(mode === 'admin' ? 'jobs' : 'vehicles', body(true))); } catch (e: any) { setErr(e.message || 'Could not work out the fare.'); } finally { setBusy(''); }
  };
  const add = async () => {
    setErr(''); setBusy('add');
    try {
      const r = await call(mode === 'admin' ? 'jobs' : 'vehicles', body(false));
      setDone(r); setFare(null); setOpen(false); setVehicles([]);
      dlg.notify(r.fare ? `Vehicle added. Extra fare ${gbp(r.farePence)}. ${r.paymentUrl ? 'A payment link has been emailed.' : ''}` : 'Vehicle added. The office will confirm its price.', 'success');
      onChanged();
    } catch (e: any) { setErr(e.message || 'The vehicle could not be added.'); } finally { setBusy(''); }
  };
  const makeLink = async () => {
    setBusy('link');
    try { const r = await staffCall('POST', `admin/bookings/${bookingId}/payment-link`, {}); setDone({ ...done, paymentUrl: r.url, paymentToken: r.token, outstandingPence: r.amountPence }); dlg.notify(`Payment link for ${gbp(r.amountPence)} created and emailed to the customer.`, 'success'); }
    catch (e: any) { dlg.notify(e.message, 'error'); } finally { setBusy(''); }
  };
  const canAdd = !!f.slug && (mode === 'customer' || f.reason.trim().length >= 5);

  return (
    <section style={box} aria-label="Add a vehicle">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: 'var(--color-gold)', margin: 0 }}>{mode === 'admin' ? 'Add a vehicle' : 'Need another vehicle?'}</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          {!open && <button type="button" className="btn btn-outline" style={{ padding: '8px 16px', fontSize: '0.82rem' }} onClick={() => { setOpen(true); setDone(null); }}><Plus size={14} aria-hidden="true" /> Add vehicle</button>}
          {mode === 'admin' && (outstandingPence ?? 0) > 0 && <button type="button" className="btn btn-outline" disabled={busy === 'link'} style={{ padding: '8px 16px', fontSize: '0.82rem' }} onClick={makeLink}>{busy === 'link' ? 'Creating...' : `Create payment link (${gbp(outstandingPence)})`}</button>}
        </div>
      </div>

      {done && (
        <div role="status" style={{ marginTop: 14, color: '#E5E7EB', fontSize: '0.92rem' }}>
          {done.fare ? <>Extra fare added: <strong>{gbp(done.farePence)}</strong> including VAT. </> : <>{done.fareProblem || 'No fare was added.'} </>}
          Now due: <strong>{gbp(done.outstandingPence)}</strong>.{' '}
          {done.paymentUrl && <a href={done.paymentUrl} target="_blank" rel="noreferrer" className="btn btn-primary" style={{ marginLeft: 8, padding: '6px 14px', fontSize: '0.82rem' }}>{mode === 'customer' ? 'Pay now' : 'Open payment page'}</a>}
        </div>
      )}

      {open && (
        <div style={{ display: 'grid', gap: 14, marginTop: 16 }}>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem', margin: 0 }}>The new vehicle follows the same journey. Its fare is worked out from its own rates for the same distance or hours and added to the booking.</p>
          <div role="listbox" aria-label="Vehicles" style={{ display: 'grid', gap: 6 }}>
            {vehicles.length === 0 && <div style={{ color: 'var(--color-text-muted)' }}>Loading vehicles...</div>}
            {vehicles.map((v) => (
              <button type="button" role="option" aria-selected={f.slug === v.slug} key={v.slug} onClick={() => change({ slug: v.slug })}
                style={{ display: 'flex', justifyContent: 'space-between', gap: 12, textAlign: 'left', padding: '10px 14px', background: f.slug === v.slug ? 'rgba(215,182,93,0.12)' : 'transparent', border: `1px solid ${f.slug === v.slug ? 'var(--color-gold)' : 'var(--color-border)'}`, color: '#FFF', cursor: 'pointer' }}>
                <span><strong>{v.displayName || v.slug}</strong> <span style={{ color: 'var(--color-text-muted)', fontSize: '0.82rem' }}>{v.category}</span></span>
                <span style={{ color: 'var(--color-text-muted)', fontSize: '0.82rem' }}>{v.publishedSeatLabel || (v.verifiedPassengerCapacity ? `${v.verifiedPassengerCapacity} passengers` : '')}{v.publishedBagLabel ? ` · ${v.publishedBagLabel}` : ''}</span>
              </button>
            ))}
          </div>
          {f.slug && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(140px, 100%), 1fr))', gap: 12 }}>
                <div><label htmlFor="av-pax" style={lbl}>Passengers</label><input id="av-pax" type="number" min={1} max={chosen?.verifiedPassengerCapacity || 60} style={inp} value={f.pax} onChange={(e) => change({ pax: e.target.value })} /></div>
                <div><label htmlFor="av-large" style={lbl}>Large luggage{maxLarge != null ? ` (up to ${maxLarge})` : ''}</label><input id="av-large" type="number" min={0} max={maxLarge ?? 20} style={inp} value={f.large} onChange={(e) => change({ large: e.target.value })} /></div>
                <div><label htmlFor="av-cabin" style={lbl}>Cabin bags{maxCabin != null ? ` (up to ${maxCabin})` : ''}</label><input id="av-cabin" type="number" min={0} max={maxCabin ?? 20} style={inp} value={f.cabin} onChange={(e) => change({ cabin: e.target.value })} /></div>
                <div><label htmlFor="av-child" style={lbl}>Child seats</label><select id="av-child" style={inp} value={f.child} onChange={(e) => change({ child: e.target.value })}><option value="0">None</option><option value="1">1 child seat</option><option value="2">2 child seats</option></select></div>
              </div>
              {mode === 'admin' && <div><label htmlFor="av-reason" style={lbl}>Reason * (at least 5 characters)</label><input id="av-reason" style={inp} value={f.reason} onChange={(e) => change({ reason: e.target.value })} /></div>}
              {mode === 'admin' && <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: '#E5E7EB', fontSize: '0.9rem' }}><input type="checkbox" checked={f.email} onChange={(e) => setF({ ...f, email: e.target.checked })} /> Email the customer a payment link for what is owed</label>}
            </>
          )}
          {fare && (
            <div role="status" style={{ border: '1px solid var(--color-gold)', padding: '12px 14px', color: '#E5E7EB', fontSize: '0.92rem' }}>
              {fare.fare ? (
                <>
                  <div>Extra fare for the {fare.vehicle}: <strong>{gbp(fare.fare.totalPence)}</strong> including VAT</div>
                  {fare.alreadyOwedPence > 0 && <div>Already unpaid on this booking: {gbp(fare.alreadyOwedPence)}</div>}
                  <div style={{ marginTop: 4 }}>Total to pay: <strong>{gbp(fare.totalToPayPence)}</strong></div>
                </>
              ) : <div>{fare.fareProblem}</div>}
            </div>
          )}
          {err && <div role="alert" style={{ color: '#F87171', border: '1px solid #7f1d1d', background: 'rgba(127,29,29,0.25)', padding: '10px 12px', fontSize: '0.88rem' }}>{err}</div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" disabled={!f.slug || busy === 'check'} onClick={check} style={{ padding: '10px 20px' }}>{busy === 'check' ? 'Working out...' : 'Show fare'}</button>
            <button type="button" className="btn btn-primary" disabled={!canAdd || busy === 'add'} onClick={add} style={{ padding: '10px 20px' }}>{busy === 'add' ? 'Adding...' : mode === 'customer' ? 'Add vehicle and pay' : 'Add vehicle'}</button>
            <button type="button" className="btn btn-outline" onClick={() => setOpen(false)} style={{ padding: '10px 20px' }}>Close</button>
          </div>
        </div>
      )}
    </section>
  );
}
