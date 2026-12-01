'use client';

import React, { useEffect, useState } from 'react';

export interface Place { text: string; placeId?: string }
export interface QuoteLine { label: string; amountPence: number; kind?: string; mandatory?: boolean }
export interface LaterCharges {
  waitingFreeMinutes: number;
  waitingIncrementMinutes: number;
  waitingPerIncrementPence: number;
  hourlyRatePence: number;
  perMilePence: number;
  includedMilesPerHour: number;
}
export interface LaterService { vatIncluded?: boolean; code: string; name: string; description?: string; unitPence: number; quantity: number; perPassenger: boolean; netPence: number; vatPence: number; totalPence: number }
export interface Quote {
  available: boolean;
  type?: 'transfer' | 'hourly';
  miles?: number;
  minutes?: number;
  returnJourney?: boolean;
  includedMiles?: number;
  netPence?: number;
  vatPence?: number;
  totalPence?: number;
  vatRatePercent?: number;
  lines?: QuoteLine[];
  laterServices?: LaterService[];
  servicesTotalPence?: number;
  grandTotalPence?: number;
  laterCharges?: LaterCharges | null;
}

export interface Extras { childSeats?: number; airportParking?: boolean; meetAndGreet?: boolean; services?: string[]; serviceQuantities?: Record<string, number>; passengers?: number; airportCode?: string }

export const money = (p: number) => `£${(p / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The plain-English notice about charges that follow the trip, with the rates, so nobody is surprised later. */
/** The services the customer chose, with what each costs, and the fare plus services. Only the fare is due now. */
export function ServicesSummary({ services, fareTotalPence, grandTotalPence, style }: { services: LaterService[]; fareTotalPence: number; grandTotalPence?: number; style?: React.CSSProperties }) {
  if (!services.length) return null;
  const servicesTotal = services.reduce((s, x) => s + x.totalPence, 0);
  return (
    <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', marginTop: 10, paddingTop: 10, fontSize: '0.85rem', color: '#CBD5E1', ...style }}>
      <strong style={{ color: '#FFF' }}>Services you chose</strong> <span style={{ color: '#94A3B8' }}>(charged after your journey)</span>
      <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>
        {services.map((x) => (
          <li key={x.code} style={{ padding: '3px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span style={{ color: '#FFF' }}>{x.description || x.name}</span><span style={{ color: '#FFF', fontWeight: 600 }}>{money(x.totalPence)}</span></div>
            <div style={{ color: '#94A3B8', fontSize: '0.78rem' }}>{x.vatIncluded ? 'VAT included in this price' : `${money(x.netPence)} + VAT ${money(x.vatPence)}`}</div>
          </li>
        ))}
      </ul>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginTop: 6, color: '#FFF' }}><span>Services total</span><span>{money(servicesTotal)}</span></div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginTop: 6, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.1)', color: 'var(--color-gold)', fontWeight: 700 }}>
        <span>Fare plus services</span><span>{money(grandTotalPence ?? fareTotalPence + servicesTotal)}</span>
      </div>
      <div style={{ color: '#94A3B8', fontSize: '0.78rem', marginTop: 4 }}>You pay the fare ({money(fareTotalPence)}) now or later. The services are charged after your journey.</div>
    </div>
  );
}

export function LaterChargesNotice({ later, hourly, services, vatRatePercent, style }: { later?: LaterCharges | null; hourly?: boolean; services?: LaterService[]; vatRatePercent?: number; style?: React.CSSProperties }) {
  return (
    <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', marginTop: 10, paddingTop: 10, fontSize: '0.82rem', color: '#CBD5E1', lineHeight: 1.6, ...style }}>
      <strong style={{ color: '#FFF' }}>Charged after your journey, not included above</strong>
      <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
        {!hourly && <li>Waiting time{later ? `: the first ${later.waitingFreeMinutes} minutes are free, then ${money(later.waitingPerIncrementPence)} (plus VAT) for every ${later.waitingIncrementMinutes} minutes` : ''}.</li>}
        {hourly && later && <li>Time beyond your booked hours, at {money(later.hourlyRatePence)} an hour (plus VAT), and any miles beyond {later.includedMilesPerHour} per hour at {money(later.perMilePence)} a mile (plus VAT).</li>}
        <li>Parking and any tolls or road charges, at the cost incurred.</li>
        {(!services || services.length === 0) && <li>Any services you add (such as meet and greet or the Windsor Suite), priced per passenger, plus VAT.</li>}
      </ul>
      <p style={{ margin: '6px 0 0', color: '#94A3B8' }}>
        You can pay the fare now or later. Anything added after the journey is itemised, shown with VAT where it applies, and sent to you to pay in your account or by a payment link.
      </p>
    </div>
  );
}

/**
 * Shows the driving distance and the fare, with VAT on its own line, once the vehicle and the addresses are known (or the vehicle and
 * hours for hourly hire). The same figures are worked out again on the server when the booking is made.
 */
export default function FareEstimate({ vehicleSlug, serviceType, hours, pickup, dropoff, returnJourney, returnTo, extras, pickupDateTime, onQuote, showNotice }: {
  vehicleSlug: string;
  serviceType: string;
  hours?: number;
  pickup: Place;
  dropoff: Place;
  /** The passenger travels back too. */
  returnJourney?: boolean;
  /** Where the return leg ends; empty means the pickup. */
  returnTo?: Place;
  /** Options chosen on the booking, added to the fare when they have a price. */
  extras?: Extras;
  /** ISO date-time of the pickup, for charges that depend on the time of day. */
  pickupDateTime?: string;
  /** Called with the total in pence (VAT included), or null when there is no fare. */
  onQuote?: (totalPence: number | null, miles?: number, quote?: Quote | null) => void;
  /** Show the notice about charges that follow the trip (the review step). */
  showNotice?: boolean;
}) {
  const [q, setQ] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [show, setShow] = useState(true);
  const hourly = serviceType === 'hourly-hire';
  const back = !hourly && !!returnJourney;

  useEffect(() => {
    setError('');
    const ready = vehicleSlug && (hourly ? !!hours && hours > 0 : pickup.text.trim().length > 4 && dropoff.text.trim().length > 4);
    if (!ready) { setQ(null); onQuote?.(null, undefined, null); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const place = (p: Place) => (p.placeId ? { placeId: p.placeId } : { address: p.text });
        const res = await fetch('/api/proxy/api/v1/places/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vehicleSlug,
            serviceType,
            hours,
            extras,
            pickupDateTime,
            pickup: place(pickup),
            dropoff: place(dropoff),
            returnJourney: back,
            returnTo: back && returnTo && returnTo.text.trim() ? place(returnTo) : undefined
          })
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setQ(null);
          setError(res.status === 503 ? '' : (typeof data.message === 'string' ? data.message : ''));
          onQuote?.(null, undefined, null);
        } else {
          setQ(data);
          onQuote?.(data.available ? data.totalPence : null, data.miles, data.available ? data : null);
        }
      } catch {
        if (!cancelled) { setQ(null); onQuote?.(null, undefined, null); }
      } finally {
        if (!cancelled) setBusy(false);
      }
    }, 600);
    return () => { cancelled = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicleSlug, serviceType, hours, pickup.text, pickup.placeId, dropoff.text, dropoff.placeId, back, returnTo?.text, returnTo?.placeId, extras?.childSeats, extras?.airportParking, extras?.meetAndGreet, (extras?.services || []).join(','), JSON.stringify(extras?.serviceQuantities || {}), extras?.passengers, extras?.airportCode, pickupDateTime]);

  if (busy && !q) return <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', margin: '4px 0 0' }}>Working out distance and fare…</p>;
  if (error) return <p style={{ color: '#F87171', fontSize: '0.88rem', margin: '4px 0 0' }}>{error}</p>;
  if (!q) return null;

  return (
    <div role="status" style={{ border: '1px solid var(--color-gold-border, #5b4d24)', background: 'rgba(215,182,93,0.07)', padding: '14px 16px', margin: '4px 0 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ color: '#CBD5E1', fontSize: '0.92rem' }}>
          {q.type === 'transfer' && q.miles !== undefined ? <>{q.returnJourney ? 'Total driving distance, both ways ' : 'Driving distance '}<strong style={{ color: '#FFF' }}>{q.miles} miles</strong>{q.minutes ? ` · about ${q.minutes} min` : ''}</> : null}
          {q.type === 'hourly' ? <>Hourly hire{q.includedMiles ? <> · includes <strong style={{ color: '#FFF' }}>{q.includedMiles} miles</strong></> : null}</> : null}
          {!q.type && q.miles !== undefined ? <>Driving distance <strong style={{ color: '#FFF' }}>{q.miles} miles</strong></> : null}
        </span>
        {q.available && q.totalPence !== undefined && (
          <span style={{ color: 'var(--color-gold)', fontFamily: 'var(--font-serif)', fontSize: '1.4rem', fontWeight: 600 }}>
            {money(q.totalPence)} <small style={{ fontSize: '0.7rem', color: '#94A3B8', fontFamily: 'inherit' }}>including VAT</small>
          </span>
        )}
      </div>
      {q.available && q.lines && (
        <>
          <button type="button" onClick={() => setShow((s) => !s)} style={{ background: 'none', border: 0, color: 'var(--color-gold)', padding: 0, marginTop: 6, cursor: 'pointer', fontSize: '0.82rem', textDecoration: 'underline' }}>
            {show ? 'Hide breakdown' : 'Show breakdown'}
          </button>
          {show && (
            <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, fontSize: '0.85rem', color: '#CBD5E1' }}>
              {q.lines.map((l, i) => (
                <li key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '2px 0' }}>
                  <span>{l.label}{l.mandatory ? ' (required)' : ''}</span><span>{money(l.amountPence)}</span>
                </li>
              ))}
              {q.vatPence !== undefined && (
                <>
                  <li style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '4px 0 2px', borderTop: '1px solid rgba(255,255,255,0.1)', marginTop: 4 }}>
                    <span>Subtotal before VAT</span><span>{money(q.netPence || 0)}</span>
                  </li>
                  <li style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '2px 0' }}>
                    <span>VAT at {q.vatRatePercent}%</span><span>{money(q.vatPence)}</span>
                  </li>
                  <li style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '2px 0', color: '#FFF', fontWeight: 700 }}>
                    <span>Total to pay</span><span>{money(q.totalPence || 0)}</span>
                  </li>
                </>
              )}
            </ul>
          )}
          {(q.laterServices || []).length > 0 && <ServicesSummary services={q.laterServices || []} fareTotalPence={q.totalPence || 0} grandTotalPence={q.grandTotalPence} />}
          {showNotice && <LaterChargesNotice later={q.laterCharges} hourly={q.type === 'hourly'} services={q.laterServices} vatRatePercent={q.vatRatePercent} />}
          <p style={{ margin: '8px 0 0', fontSize: '0.78rem', color: '#94A3B8' }}>Distance is the driving route between your addresses. Our team confirms your booking.</p>
        </>
      )}
      {!q.available && <p style={{ margin: '6px 0 0', fontSize: '0.82rem', color: '#94A3B8' }}>We will price this journey for you in your quotation.</p>}
    </div>
  );
}
