'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useDialogs } from '@/components/DialogProvider';
import { londonLocalToIso, staffCall } from '@/lib/staffApi';
import { BookingPaymentPanel } from '@/components/admin/BookingPaymentPanel';
import AddressInput from '@/components/AddressInput';
import FareEstimate from '@/components/FareEstimate';
import AirportSelect, { AirportPick } from '@/components/AirportSelect';
import CountInput from '@/components/CountInput';
import { DateTimeInput } from '@/components/DateTimeInput';

const label: React.CSSProperties = { display: 'block', fontSize: '0.78rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '4px' };
const input: React.CSSProperties = { width: '100%', padding: '10px 12px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid var(--color-border)', color: '#FFF' };
const card: React.CSSProperties = { backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: '24px', marginBottom: '24px', display: 'grid', gap: '14px' };

const SERVICES = [
  { value: 'point-to-point', label: 'Point to point' },
  { value: 'airport-pickup', label: 'Airport pickup (arrival)' },
  { value: 'airport-dropoff', label: 'Airport drop-off (departure)' },
  { value: 'hourly-hire', label: 'Hourly hire' }
];
const SOURCES = [
  { value: 'phone', label: 'Phone call' }, { value: 'email', label: 'Email' }, { value: 'whatsapp', label: 'WhatsApp' }, { value: 'walk_in', label: 'Walk-in' }, { value: 'other', label: 'Other' }
];

/** Staff take a booking for a customer who phoned, emailed or walked in. The customer gets the usual acknowledgement. */
export default function AdminNewBookingPage() {
  const dlg = useDialogs();
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [done, setDone] = useState<{ reference: string; id?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickupPlace, setPickupPlace] = useState<string | undefined>();
  const [dropPlace, setDropPlace] = useState<string | undefined>();
  const [estimate, setEstimate] = useState<number | null>(null);
  const [serviceOptions, setServiceOptions] = useState<any[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  // The airport point for an airport pickup (arrivals) or drop-off (departures); it becomes that end of the journey.
  const [airportPoint, setAirportPoint] = useState<AirportPick | null>(null);
  const [f, setF] = useState({
    source: 'phone', service: 'point-to-point', vehicle: '', pickup: '', dropoff: '', when: '', hours: '3', pax: '1', large: '0', cabin: '0',
    name: '', email: '', phone: '', leadIsBooker: true, passName: '', passPhone: '', flight: '', airline: '', notes: '', childSeats: '0', services: [] as string[], signboard: ''
  });
  const set = (k: string, v: any) => setF((p) => ({ ...p, [k]: v }));
  // Changing the service drops an airport point that no longer fits, and the address it filled in.
  const changeService = (service: string) => {
    if (airportPoint) {
      setF((p) => ({ ...p, service, pickup: p.pickup === airportPoint.address ? '' : p.pickup, dropoff: p.dropoff === airportPoint.address ? '' : p.dropoff }));
      setAirportPoint(null);
      setPickupPlace(undefined);
      setDropPlace(undefined);
    } else set('service', service);
  };
  const pickAirport = (pick: AirportPick | null) => {
    setAirportPoint(pick);
    if (f.service === 'airport-pickup') { set('pickup', pick?.address || ''); setPickupPlace(pick?.placeId || undefined); }
    else { set('dropoff', pick?.address || ''); setDropPlace(pick?.placeId || undefined); }
  };

  useEffect(() => {
    staffCall('GET', 'api/v1/vehicles').then((v) => { const list = Array.isArray(v) ? v : v?.vehicles || []; setVehicles(list); if (list[0]) set('vehicle', list[0].slug); }).catch(() => setVehicles([]));
  }, []);

  const isHourly = f.service === 'hourly-hire';
  const isArrival = f.service === 'airport-pickup';
  const isDeparture = f.service === 'airport-dropoff';
  // The services on offer for this kind of booking and airport (the server lists the ones that have a price at the airport).
  const airportCodeForServices = airportPoint?.airportCode;
  useEffect(() => {
    const qs = new URLSearchParams({ serviceType: f.service });
    if (airportCodeForServices) qs.set('airport', airportCodeForServices);
    staffCall('GET', `api/v1/places/services?${qs.toString()}`).then((l) => setServiceOptions(Array.isArray(l) ? l : [])).catch(() => setServiceOptions([]));
  }, [airportCodeForServices, f.service]);
  const pax = Number(f.pax) || 1;
  const fits = (o: any) => o.minPassengers == null || (pax >= o.minPassengers && pax <= o.maxPassengers);
  const available = serviceOptions.filter((o: any) => (o.serviceTypes.length === 0 || o.serviceTypes.includes(f.service)) && (o.airportCodes.length === 0 || (!!airportPoint && o.airportCodes.includes(airportPoint.airportCode))));
  const chosen = f.services.filter((c: string) => available.some((o: any) => o.code === c && fits(o)));
  const toggleService = (code: string, on: boolean) => set('services', on ? Array.from(new Set([...f.services, code])) : f.services.filter((c) => c !== code));
  const seats: number | null = vehicles.find((v) => v.slug === f.vehicle)?.verifiedPassengerCapacity || null;
  // The fewest hours this vehicle can be hired for, as set in Admin > Pricing.
  const minHours = Math.max(1, Math.ceil(Number(vehicles.find((v) => v.slug === f.vehicle)?.publishedMinHours) || 6));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pickupIso = londonLocalToIso(f.when);
    if (!pickupIso) return dlg.notify('Enter the pickup date and time (London time).', 'error');
    const hours = isHourly ? Number(f.hours) : undefined;
    if (seats && Number(f.pax) > seats) return dlg.notify(`This vehicle seats up to ${seats} passengers.`, 'error');
    if (isHourly && (!hours || hours < minHours)) return dlg.notify(`Hourly hire needs at least ${minHours} hours.`, 'error');
    if ((isArrival || isDeparture) && !airportPoint) return dlg.notify(isArrival ? 'Choose the arrival airport and terminal.' : 'Choose the departure airport and terminal.', 'error');
    const dropIso = new Date(new Date(pickupIso).getTime() + (hours || 2) * 3600000).toISOString();
    const body: Record<string, unknown> = {
      enquirySource: f.source,
      vehicleSlug: f.vehicle,
      serviceType: f.service,
      pickupAddress: f.pickup.trim(),
      dropoffAddress: (isHourly ? f.dropoff.trim() || f.pickup.trim() : f.dropoff.trim()),
      pickupDateTime: pickupIso,
      requestedDropoffDateTime: dropIso,
      passengers: Number(f.pax),
      largeSuitcases: Number(f.large),
      cabinBags: Number(f.cabin),
      bookerName: f.name.trim(),
      bookerEmail: f.email.trim(),
      bookerPhone: f.phone.trim(),
      isPassengerBooker: f.leadIsBooker,
      passengerName: f.leadIsBooker ? undefined : f.passName.trim() || undefined,
      passengerPhone: f.leadIsBooker ? undefined : f.passPhone.trim() || undefined,
      journeyNotes: f.notes.trim() || undefined,
      hourlyHours: hours,
      childSeats: Number(f.childSeats) || 0,
      termsAccepted: true
    };
    if (isArrival || isDeparture) Object.assign(body, { airportPointId: airportPoint?.pointId, flightNumber: f.flight || undefined, airline: f.airline || undefined });
    if (isArrival || isDeparture) Object.assign(body, { services: chosen, serviceQuantities: quantities, signboardName: chosen.includes('meet_and_greet') ? f.signboard || undefined : undefined });
    setBusy(true);
    try {
      const r = await staffCall('POST', 'admin/staff-bookings', body);
      setDone({ reference: r.reference || r.publicReference, id: r.id });
    } catch (err: any) {
      dlg.notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div style={{ maxWidth: 640 }}>
        <div style={{ ...card, borderColor: 'var(--color-gold)' }} role="status">
          <CheckCircle2 size={32} color="#4ADE80" aria-hidden="true" />
          <h1 style={{ fontFamily: 'var(--font-serif)', color: '#FFF', fontSize: '1.6rem' }}>Booking {done.reference} created</h1>
          <p style={{ color: '#CCC', lineHeight: 1.6 }}>The customer has been emailed an acknowledgement. Agree the fare and take payment below, or open the booking to prepare a detailed quotation.</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link className="btn btn-primary" href={`/admin/bookings/${done.reference}`}>Open the booking</Link>
            <button type="button" className="btn btn-outline" onClick={() => { setDone(null); setF((p) => ({ ...p, pickup: '', dropoff: '', when: '', name: '', email: '', phone: '', notes: '' })); }}>Take another</button>
          </div>
        </div>
        <BookingPaymentPanel reference={done.reference} bookingId={done.id} customerName={f.name} customerPhone={f.phone} customerEmail={f.email} suggestedFarePence={estimate} />
      </div>
    );
  }

  return (
    <form onSubmit={submit} style={{ maxWidth: 760 }}>
      <Link href="/admin/bookings" style={{ color: 'var(--color-gold)', display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 16, fontSize: '0.88rem' }}><ArrowLeft size={16} aria-hidden="true" /> Back to bookings</Link>
      <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFF', marginBottom: 6 }}>New booking</h1>
      <p style={{ color: 'var(--color-text-muted)', marginBottom: 24 }}>Take a booking for a customer. Times are London time.</p>

      <section style={card} aria-label="Journey">
        <div><label htmlFor="nb-source" style={label}>How did the customer contact us?</label>
          <select id="nb-source" style={input} value={f.source} onChange={(e) => set('source', e.target.value)}>{SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div>
        <div><label htmlFor="nb-service" style={label}>Service</label>
          <select id="nb-service" style={input} value={f.service} onChange={(e) => changeService(e.target.value)}>{SERVICES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div>
        <div><label htmlFor="nb-vehicle" style={label}>Vehicle *</label>
          <select id="nb-vehicle" style={input} value={f.vehicle} onChange={(e) => set('vehicle', e.target.value)} required>{vehicles.map((v) => <option key={v.slug} value={v.slug}>{v.displayName || v.display_name || v.slug}</option>)}</select></div>
        <div><label htmlFor="nb-when" style={label}>Pickup date and time *</label>
          <DateTimeInput id="nb-when" style={input} value={f.when} onChange={(e) => set('when', e.target.value)} required /></div>
        {isArrival ? (
          <div><label htmlFor="nb-airport-in" style={label}>Arrival airport and terminal (pickup) *</label>
            <AirportSelect id="nb-airport-in" kind="arrival_pickup" style={input} value={airportPoint} onChange={pickAirport} /></div>
        ) : (
          <div><label htmlFor="nb-pickup" style={label}>Pickup address *</label>
            <AddressInput id="nb-pickup" style={input} value={f.pickup} onChange={(t, id) => { set('pickup', t); setPickupPlace(id); }} required /></div>
        )}
        {!isHourly && (isDeparture ? (
          <div><label htmlFor="nb-airport-out" style={label}>Departure airport and terminal (drop-off) *</label>
            <AirportSelect id="nb-airport-out" kind="departure_dropoff" style={input} value={airportPoint} onChange={pickAirport} /></div>
        ) : (
          <div><label htmlFor="nb-drop" style={label}>Drop-off address *</label>
            <AddressInput id="nb-drop" style={input} value={f.dropoff} onChange={(t, id) => { set('dropoff', t); setDropPlace(id); }} required /></div>
        ))}
        {isHourly && <div><label htmlFor="nb-hours" style={label}>Hire duration (hours, minimum {minHours}) *</label>
          <input id="nb-hours" type="number" min={minHours} max={24} style={input} value={f.hours} onChange={(e) => set('hours', e.target.value)} required /></div>}
        {(isArrival || isDeparture) && (
          <>
            <div><label htmlFor="nb-flight" style={label}>Flight number</label><input id="nb-flight" style={input} value={f.flight} onChange={(e) => set('flight', e.target.value)} /></div>
            <div><label htmlFor="nb-airline" style={label}>Airline</label><input id="nb-airline" style={input} value={f.airline} onChange={(e) => set('airline', e.target.value)} /></div>
          </>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
          <div><label htmlFor="nb-pax" style={label}>Passengers *</label><input id="nb-pax" type="number" min={1} max={seats || 60} style={input} value={f.pax} onChange={(e) => set('pax', e.target.value)} required />{seats ? <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: 4 }}>Seats up to {seats}</div> : null}</div>
          <div><label htmlFor="nb-large" style={label}>Large suitcases</label><input id="nb-large" type="number" min={0} max={60} style={input} value={f.large} onChange={(e) => set('large', e.target.value)} /></div>
          <div><label htmlFor="nb-cabin" style={label}>Cabin bags</label><input id="nb-cabin" type="number" min={0} max={60} style={input} value={f.cabin} onChange={(e) => set('cabin', e.target.value)} /></div>
        </div>
        <div><label htmlFor="nb-child" style={label}>Child seats</label>
          <select id="nb-child" style={input} value={f.childSeats} onChange={(e) => set('childSeats', e.target.value)}><option value="0">None</option><option value="1">1 child seat</option><option value="2">2 child seats</option></select></div>
        {available.length > 0 && (
          <div style={{ display: 'grid', gap: 10 }}>
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem', margin: 0 }}>Services at the airport are charged after the journey, per passenger, with VAT shown separately. They are not in the fare.</p>
            {available.map((o: any) => (
              <div key={o.code}>
                <label style={{ display: 'flex', gap: 10, alignItems: 'center', color: '#FFF', opacity: fits(o) ? 1 : 0.6 }}>
                  <input type="checkbox" disabled={!fits(o)} checked={chosen.includes(o.code)} onChange={(e) => toggleService(o.code, e.target.checked)} />
                  {o.name} <span style={{ color: 'var(--color-gold)' }}>{o.summary || `£${(o.amountPence / 100).toFixed(2)}${o.perPassenger ? ' per passenger' : ''} + VAT`}</span>
                </label>
                {!fits(o) && <div style={{ color: '#F59E0B', fontSize: '0.8rem', marginTop: 4 }}>For groups of {o.minPassengers} to {o.maxPassengers} passengers only.</div>}
                {chosen.includes(o.code) && o.perUnit && <div style={{ marginTop: 8 }}><label htmlFor={`nb-q-${o.code}`} style={label}>How many {o.unitLabel || 'units'}? (up to {o.maxQuantity})</label><CountInput id={`nb-q-${o.code}`} min={1} max={o.maxQuantity} style={input} value={quantities[o.code] || 1} onChange={(n) => setQuantities((q) => ({ ...q, [o.code]: n }))} /></div>}
                {chosen.includes(o.code) && o.code === 'meet_and_greet' && <div style={{ marginTop: 8 }}><label htmlFor="nb-sign" style={label}>Name on the signboard</label><input id="nb-sign" style={input} value={f.signboard} onChange={(e) => set('signboard', e.target.value)} /></div>}
              </div>
            ))}
          </div>
        )}
        <div>
          <FareEstimate vehicleSlug={f.vehicle} serviceType={f.service} hours={isHourly ? Number(f.hours) || undefined : undefined}
            pickup={{ text: f.pickup, placeId: pickupPlace }} dropoff={{ text: f.dropoff, placeId: dropPlace }} pickupDateTime={londonLocalToIso(f.when) || undefined}
            extras={{ childSeats: Number(f.childSeats) || 0, services: chosen, serviceQuantities: quantities, passengers: Number(f.pax) || 1, airportCode: airportPoint?.airportCode }} onQuote={(p) => setEstimate(p)} showNotice />
        </div>
        <div><label htmlFor="nb-notes" style={label}>Notes</label><input id="nb-notes" style={input} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></div>
      </section>

      <section style={card} aria-label="Customer">
        <div><label htmlFor="nb-name" style={label}>Customer name *</label><input id="nb-name" style={input} value={f.name} onChange={(e) => set('name', e.target.value)} required autoComplete="off" /></div>
        <div><label htmlFor="nb-email" style={label}>Email *</label><input id="nb-email" type="email" style={input} value={f.email} onChange={(e) => set('email', e.target.value)} required autoComplete="off" /></div>
        <div><label htmlFor="nb-phone" style={label}>Phone *</label><input id="nb-phone" type="tel" style={input} value={f.phone} onChange={(e) => set('phone', e.target.value)} required autoComplete="off" /></div>
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', color: '#FFF' }}>
          <input type="checkbox" checked={f.leadIsBooker} onChange={(e) => set('leadIsBooker', e.target.checked)} /> The customer is the passenger
        </label>
        {!f.leadIsBooker && (
          <>
            <div><label htmlFor="nb-pname" style={label}>Passenger name</label><input id="nb-pname" style={input} value={f.passName} onChange={(e) => set('passName', e.target.value)} /></div>
            <div><label htmlFor="nb-pphone" style={label}>Passenger phone</label><input id="nb-pphone" type="tel" style={input} value={f.passPhone} onChange={(e) => set('passPhone', e.target.value)} /></div>
          </>
        )}
      </section>

      <button type="submit" className="btn btn-primary" disabled={busy || !f.vehicle} style={{ padding: '14px 28px' }}>{busy ? 'Creating...' : 'Create booking'}</button>
    </form>
  );
}
