'use client';

/* eslint-disable @typescript-eslint/no-explicit-any -- the airport, vehicle and quote replies are read loosely, as in the booking form */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { MessageCircle, X } from 'lucide-react';
import { HOURLY_HIRE_MINIMUM_HOURS, SERVICE_TYPES } from '@comfort-chauffeurs/contracts';
import { track } from '@/lib/analytics';
import { londonLocalToIso } from '@/lib/staffApi';
import { submitBookingRequest } from '../lib/api';
import AddressInput from './AddressInput';
import { DateTimeInput } from '@/components/DateTimeInput';
import { AskAssistant } from './AskAssistant';

const STAFF_AREAS = ['/admin', '/chauffeur', '/external-chauffeur', '/partner-company', '/pay'];

type Service = 'point_to_point' | 'airport_pickup' | 'airport_dropoff' | 'hourly_hire';
type StepId = 'service' | 'airport' | 'pickup' | 'dropoff' | 'hours' | 'when' | 'flight' | 'pax' | 'large' | 'cabin' | 'vehicle' | 'name' | 'email' | 'phone' | 'notes' | 'confirm' | 'done';

interface Airport { pointId: string; airportCode: string; airportName: string; terminalName: string; address: string; label: string; search: string }
interface VehicleOption { slug: string; name: string; seats: number | null; maxLarge: number | null; maxCabin: number | null; minHours: number; pence: number }
interface Data {
  service?: Service; airport?: Airport; pickup?: string; dropoff?: string; pickupPlace?: string; dropoffPlace?: string; hours?: number; when?: string; flight?: string;
  pax?: number; large?: number; cabin?: number; vehicle?: VehicleOption; name?: string; email?: string; phone?: string; notes?: string;
}
interface Msg { from: 'bot' | 'me'; text: string }

const SERVICES: Array<{ value: Service; label: string }> = [
  { value: 'airport_pickup', label: 'Airport pickup' },
  { value: 'airport_dropoff', label: 'Airport drop-off' },
  { value: 'point_to_point', label: 'Point to point' },
  { value: 'hourly_hire', label: 'Hourly hire' }
];
/** The service names the booking API expects. */
const WIRE: Record<Service, string> = { point_to_point: SERVICE_TYPES.POINT_TO_POINT, airport_pickup: SERVICE_TYPES.AIRPORT_PICKUP, airport_dropoff: SERVICE_TYPES.AIRPORT_DROPOFF, hourly_hire: SERVICE_TYPES.HOURLY_HIRE };
const serviceLabel = (s?: Service) => SERVICES.find((x) => x.value === s)?.label || '';
const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;
const pad = (n: number) => String(n).padStart(2, '0');
const localIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const showWhen = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

/** The steps still to ask, in order, for the answers so far. */
function stepsFor(d: Data): StepId[] {
  const s: StepId[] = ['service'];
  if (d.service === 'airport_pickup' || d.service === 'airport_dropoff') s.push('airport');
  if (d.service && d.service !== 'airport_pickup') s.push('pickup');
  if (d.service && d.service !== 'airport_dropoff') s.push('dropoff');
  if (d.service === 'hourly_hire') s.push('hours');
  s.push('when');
  if (d.service === 'airport_pickup') s.push('flight');
  s.push('pax', 'large', 'cabin', 'vehicle', 'name', 'email', 'phone', 'notes', 'confirm');
  return s;
}

function promptFor(step: StepId, d: Data): string {
  switch (step) {
    case 'service': return 'Hello, I can take your booking request in a few quick questions. What kind of journey is it?';
    case 'airport': return d.service === 'airport_pickup' ? 'Which airport and terminal are you arriving at? Type a code or name, for example LHR or Gatwick.' : 'Which airport and terminal are you flying from? Type a code or name, for example LHR or Gatwick.';
    case 'pickup': return d.service === 'airport_dropoff' ? 'Where should we collect you? Please give the full address or postcode.' : 'Where should we pick you up? Please give the full address or postcode.';
    case 'dropoff': return d.service === 'hourly_hire' ? 'Where will the hire finish? A full address or postcode is best.' : 'Where are you going? Please give the full address or postcode.';
    case 'hours': return `How many hours do you need the chauffeur for? (at least ${HOURLY_HIRE_MINIMUM_HOURS})`;
    case 'when': return d.service === 'airport_pickup' ? 'When should the chauffeur meet you? Choose the date and time.' : 'When do you want to be picked up? Choose the date and time.';
    case 'flight': return 'What is your flight number? It lets us watch for delays. You can skip this.';
    case 'pax': return 'How many passengers will travel?';
    case 'large': return 'How many large suitcases?';
    case 'cabin': return 'How many cabin bags or small bags?';
    case 'vehicle': return 'Which car would you like? These are available for your journey:';
    case 'name': return 'Thank you. What is your full name?';
    case 'email': return 'And your email address? We send your confirmation there.';
    case 'phone': return 'A mobile number for the chauffeur to reach you on?';
    case 'notes': return 'Anything else we should know, such as a child seat or a special request? You can skip this.';
    case 'confirm': return 'Here is your booking request. Please check it:';
    default: return '';
  }
}

function summary(d: Data): Array<[string, string]> {
  const rows: Array<[string, string]> = [['Journey', serviceLabel(d.service)]];
  if (d.airport) rows.push(['Airport', `${d.airport.airportCode} ${d.airport.airportName}${d.airport.terminalName && d.airport.terminalName !== 'Main terminal' ? `, ${d.airport.terminalName}` : ''}`]);
  const from = d.service === 'airport_pickup' ? d.airport?.address : d.pickup;
  const to = d.service === 'airport_dropoff' ? d.airport?.address : d.dropoff;
  if (from) rows.push(['From', from]);
  if (to) rows.push([d.service === 'hourly_hire' ? 'Finish' : 'To', to]);
  if (d.service === 'hourly_hire' && d.hours) rows.push(['Hours', String(d.hours)]);
  rows.push(['When', showWhen(d.when)]);
  if (d.flight) rows.push(['Flight', d.flight]);
  rows.push(['Passengers', String(d.pax ?? 1)], ['Large suitcases', String(d.large ?? 0)], ['Cabin bags', String(d.cabin ?? 0)]);
  if (d.vehicle) rows.push(['Car', d.vehicle.name], ['Price', gbp(d.vehicle.pence)]);
  rows.push(['Name', d.name || ''], ['Email', d.email || ''], ['Phone', d.phone || '']);
  if (d.notes) rows.push(['Notes', d.notes]);
  return rows;
}

function placeRef(address: string | undefined, placeId?: string) { return placeId ? { placeId, address: address || '' } : { address: address || '' }; }

/** A guided booking chat: fixed questions, each answer checked on the spot, and the same booking request as the booking form at the end. */
export function BookingChat() {
  const pathname = usePathname() || '';
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [d, setD] = useState<Data>({});
  const [step, setStep] = useState<StepId>('service');
  const [text, setText] = useState('');
  const [place, setPlace] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [askOn, setAskOn] = useState(false);
  const [terms, setTerms] = useState(false);
  const [airports, setAirports] = useState<Airport[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOption[] | null>(null);
  const [result, setResult] = useState<{ reference: string; token?: string; message: string } | null>(null);
  const idem = useRef(`cc-chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const log = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  useEffect(() => {
    if (open && !started.current) { started.current = true; setMsgs([{ from: 'bot', text: promptFor('service', {}) }]); }
  }, [open]);
  // The "Ask a question" option appears only when the site assistant is switched on.
  useEffect(() => {
    if (!open) return;
    fetch('/api/proxy/assistant/status').then((r) => (r.ok ? r.json() : null)).then((d) => setAskOn(!!d?.available)).catch(() => undefined);
  }, [open]);
  // While the chat is open the phone's Call / Book now bar is hidden (see globals.css).
  useEffect(() => {
    document.body.classList.toggle('chat-open', open);
    return () => document.body.classList.remove('chat-open');
  }, [open]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight, behavior: 'smooth' }); }, [msgs, step, vehicles, error]);

  // The airport list, loaded when an airport journey is chosen.
  const kind = d.service === 'airport_dropoff' ? 'departure_dropoff' : 'arrival_pickup';
  useEffect(() => {
    if (step !== 'airport' || airports.length) return;
    fetch('/api/proxy/api/v1/airports').then((r) => (r.ok ? r.json() : [])).then((list: any[]) => {
      const out: Airport[] = [];
      for (const a of list || []) for (const t of a.terminals || []) for (const p of t.points || []) {
        if (p.kind !== kind) continue;
        const label = `${a.code} ${a.name}${t.name && t.name !== 'Main terminal' ? `, ${t.name}` : ''}`;
        out.push({ pointId: p.id, airportCode: a.code, airportName: a.name, terminalName: t.name, address: p.address, label, search: `${a.code} ${a.name} ${a.city || ''} ${t.name} ${t.name.replace(/terminal\s*/i, 'T')} ${p.name}`.toLowerCase() });
      }
      setAirports(out);
    }).catch(() => setAirports([]));
  }, [step, kind, airports.length]);

  const matches = useMemo(() => {
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return airports.slice(0, 6);
    return airports.filter((o) => words.every((w) => o.search.includes(w))).slice(0, 6);
  }, [airports, text]);

  // The cars that fit and are priced, once the journey, time, passengers and bags are known.
  useEffect(() => {
    if (step !== 'vehicle') return;
    let cancelled = false;
    setVehicles(null);
    (async () => {
      try {
        const list: any[] = await fetch('/api/proxy/api/v1/vehicles').then((r) => (r.ok ? r.json() : []));
        const from = d.service === 'airport_pickup' ? d.airport?.address : d.pickup;
        const to = d.service === 'airport_dropoff' ? d.airport?.address : d.dropoff;
        const hourly = d.service === 'hourly_hire';
        const out: VehicleOption[] = [];
        await Promise.all(list.map(async (v) => {
          const seats: number | null = v.verifiedPassengerCapacity ?? null;
          if (seats && (d.pax || 1) > seats) return;
          if (v.maxLargeSuitcases != null && (d.large || 0) > v.maxLargeSuitcases) return;
          if (v.maxCabinBags != null && (d.cabin || 0) > v.maxCabinBags) return;
          const minHours = Math.max(1, Math.ceil(Number(v.publishedMinHours) || HOURLY_HIRE_MINIMUM_HOURS));
          try {
            const res = await fetch('/api/proxy/api/v1/places/quote', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                vehicleSlug: v.slug, serviceType: WIRE[d.service as Service], hours: hourly ? Math.max(d.hours || 0, minHours) : undefined,
                extras: { childSeats: 0, services: [], serviceQuantities: {}, passengers: d.pax || 1, airportCode: d.airport?.airportCode },
                pickupDateTime: londonLocalToIso(d.when || '') || undefined,
                pickup: placeRef(from, d.service === 'airport_pickup' ? undefined : d.pickupPlace), dropoff: placeRef(to, d.service === 'airport_dropoff' ? undefined : d.dropoffPlace), returnJourney: false
              })
            });
            const q = await res.json().catch(() => ({}));
            if (res.ok && q.available && q.totalPence > 0) out.push({ slug: v.slug, name: v.displayName, seats, maxLarge: v.maxLargeSuitcases ?? null, maxCabin: v.maxCabinBags ?? null, minHours, pence: q.totalPence });
          } catch { /* this car is simply not offered */ }
        }));
        if (!cancelled) setVehicles(out.sort((a, b) => a.pence - b.pence));
      } catch { if (!cancelled) setVehicles([]); }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  if (STAFF_AREAS.some((a) => pathname === a || pathname.startsWith(`${a}/`))) return null;

  /** Back to the first question, with a new key so a second booking is never mistaken for a repeat of the first. */
  function reset() {
    idem.current = `cc-chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setD({}); setStep('service'); setText(''); setPlace(''); setError(''); setTerms(false); setVehicles(null); setResult(null);
    setMsgs([{ from: 'bot', text: promptFor('service', {}) }]);
  }

  const say = (m: Msg[]) => setMsgs((prev) => [...prev, ...m]);

  /** Records an answer, then asks the next question. */
  function answer(shown: string, next: Data) {
    setError('');
    setText('');
    setPlace('');
    setD(next);
    const order = stepsFor(next);
    const nextStep = order[order.indexOf(step) + 1] || 'confirm';
    setStep(nextStep);
    say([{ from: 'me', text: shown }, { from: 'bot', text: promptFor(nextStep, next) }]);
  }

  function submitText() {
    const v = text.trim();
    setError('');
    const reqd = (label: string) => { if (!v) { setError(`Please enter ${label}.`); return false; } return true; };
    switch (step) {
      case 'pickup': case 'dropoff': {
        if (!reqd('an address')) return;
        if (v.length < 5) { setError('That looks too short. Please give a street and town, or a postcode.'); return; }
        return answer(v, { ...d, [step]: v, [step === 'pickup' ? 'pickupPlace' : 'dropoffPlace']: place || undefined });
      }
      case 'hours': {
        const n = Number(v);
        if (!Number.isInteger(n) || n < HOURLY_HIRE_MINIMUM_HOURS || n > 72) { setError(`Enter a whole number of hours, from ${HOURLY_HIRE_MINIMUM_HOURS} to 72.`); return; }
        return answer(`${n} hours`, { ...d, hours: n });
      }
      case 'when': {
        if (!reqd('a date and time')) return;
        const t = new Date(v);
        if (Number.isNaN(t.getTime())) { setError('Please choose a valid date and time.'); return; }
        if (t.getTime() < Date.now() + 30 * 60 * 1000) { setError('Please choose a time at least 30 minutes from now. For anything sooner, call us.'); return; }
        return answer(showWhen(v), { ...d, when: v });
      }
      case 'flight': return answer(v || 'Skip', { ...d, flight: v || undefined });
      case 'pax': case 'large': case 'cabin': {
        const n = Number(v);
        const max = step === 'pax' ? 16 : 20;
        if (!Number.isInteger(n) || n < (step === 'pax' ? 1 : 0) || n > max) { setError(`Enter a whole number${step === 'pax' ? ' from 1 to 16' : ` up to ${max}`}.`); return; }
        return answer(String(n), { ...d, [step]: n });
      }
      case 'name': {
        if (v.length < 2) { setError('Please enter your full name.'); return; }
        return answer(v, { ...d, name: v });
      }
      case 'email': {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { setError('That email does not look right. Please check it.'); return; }
        return answer(v, { ...d, email: v });
      }
      case 'phone': {
        if (!/^\+?[0-9][0-9 ()-]{6,24}$/.test(v)) { setError('Enter a valid number, for example +44 7700 900123.'); return; }
        return answer(v, { ...d, phone: v });
      }
      case 'notes': return answer(v || 'Skip', { ...d, notes: v || undefined });
      default: return;
    }
  }

  async function confirm() {
    if (!terms) { setError('Please tick the box to accept the terms and privacy notice.'); return; }
    if (!d.service || !d.vehicle || !d.when) return;
    setBusy(true); setError('');
    try {
      const hourly = d.service === 'hourly_hire';
      const end = new Date(new Date(d.when).getTime() + (hourly ? Math.max(d.hours || 0, d.vehicle.minHours) : 2) * 3600000);
      const pickupAddress = d.service === 'airport_pickup' ? d.airport!.address : d.pickup!;
      const dropoffAddress = d.service === 'airport_dropoff' ? d.airport!.address : d.dropoff!;
      const payload: any = {
        vehicleSlug: d.vehicle.slug, serviceType: WIRE[d.service], pickupAddress, dropoffAddress,
        pickupDateTime: d.when, requestedDropoffDateTime: localIso(end),
        passengers: d.pax || 1, largeSuitcases: d.large || 0, cabinBags: d.cabin || 0, specialBaggageNotes: '',
        bookerName: d.name, bookerEmail: d.email, bookerPhone: d.phone, isPassengerBooker: true,
        journeyNotes: d.notes ? `${d.notes}\n(Booked through the website chat)` : 'Booked through the website chat',
        hourlyHours: hourly ? Math.max(d.hours || 0, d.vehicle.minHours) : undefined,
        termsAccepted: true, meetAndGreetRequested: false, airportParkingRequested: false, childSeats: 0,
        services: [], serviceQuantities: {}, returnJourney: false,
        airportPointId: d.airport?.pointId,
        ...(d.service === 'airport_pickup' ? { arrivalAirport: d.airport?.airportCode, terminal: d.airport?.terminalName, flightNumber: d.flight } : {}),
        ...(d.service === 'airport_dropoff' ? { departureAirport: d.airport?.airportCode, terminal: d.airport?.terminalName } : {})
      };
      const r = await submitBookingRequest(payload, idem.current);
      setResult({ reference: r.reference, token: r.paymentToken, message: r.message });
      setStep('done');
      say([{ from: 'bot', text: `Thank you. Your booking request ${r.reference} is in.` }]);
    } catch (e: any) {
      setError(e?.message || 'Sorry, the request could not be sent. Please check your details and try again.');
    } finally {
      setBusy(false);
    }
  }

  const btn: React.CSSProperties = { background: 'transparent', border: '1px solid #4B5563', color: '#D7B65D', borderRadius: 16, padding: '6px 12px', fontSize: '0.85rem', cursor: 'pointer', textAlign: 'left' };
  const gold: React.CSSProperties = { background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: 4, padding: '10px 16px', fontWeight: 700, cursor: 'pointer' };
  const input: React.CSSProperties = { flex: 1, minWidth: 0, padding: '10px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: 4, color: '#FFF', fontSize: 16 };
  const textSteps: StepId[] = ['hours', 'flight', 'pax', 'large', 'cabin', 'name', 'email', 'phone', 'notes'];
  const optional = step === 'flight' || step === 'notes';
  const inputType = step === 'email' ? 'email' : step === 'phone' ? 'tel' : ['hours', 'pax', 'large', 'cabin'].includes(step) ? 'number' : 'text';

  return (
    <>
      {!open && (
        <button type="button" className="chat-fab" onClick={() => { track('chat-opened'); setOpen(true); }} aria-label="Book with our chat assistant" style={{ position: 'fixed', left: 18, bottom: 22, zIndex: 60, display: 'flex', alignItems: 'center', gap: 8, background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: 28, padding: '12px 18px', fontWeight: 700, boxShadow: '0 8px 24px rgba(0,0,0,0.45)', cursor: 'pointer' }}>
          <MessageCircle size={20} aria-hidden="true" /> Book by chat
        </button>
      )}
      {open && (
        <section className="chat-panel" role="dialog" aria-label="Booking chat" style={{ position: 'fixed', left: 12, bottom: 12, zIndex: 70, width: 'min(380px, calc(100vw - 24px))', height: 'min(600px, calc(100vh - 24px))', display: 'flex', flexDirection: 'column', background: '#12171D', border: '1px solid #28313E', borderRadius: 10, boxShadow: '0 12px 40px rgba(0,0,0,0.6)', color: '#F3F4F6' }}>
          <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderBottom: '1px solid #28313E' }}>
            <strong style={{ color: '#D7B65D' }}>Book your chauffeur</strong>
            <button type="button" onClick={() => { setOpen(false); if (step === 'done') reset(); }} aria-label="Close the chat" style={{ background: 'transparent', border: 'none', color: '#9CA3AF', cursor: 'pointer' }}><X size={20} /></button>
          </header>
          {asking ? <AskAssistant onBack={() => setAsking(false)} /> : (<>
          <div ref={log} role="log" aria-live="polite" style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'grid', gap: 8, alignContent: 'start' }}>
            {msgs.map((m, i) => (
              <div key={i} style={{ justifySelf: m.from === 'me' ? 'end' : 'start', maxWidth: '88%', background: m.from === 'me' ? 'rgba(215,182,93,0.18)' : '#1F2937', borderRadius: 8, padding: '8px 10px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.text}</div>
            ))}
            {step === 'vehicle' && vehicles === null && <div style={{ color: '#9CA3AF' }}>Checking prices...</div>}
            {step === 'vehicle' && vehicles && vehicles.length === 0 && <div style={{ color: '#FBBF24' }}>Sorry, no car is available online for these details. Please call us or use the full booking form.</div>}
            {step === 'confirm' && (
              <div style={{ background: '#0F1318', border: '1px solid #28313E', borderRadius: 8, padding: 10, display: 'grid', gap: 4, fontSize: '0.85rem' }}>
                {summary(d).map(([k, v]) => <div key={k} style={{ display: 'flex', gap: 8 }}><span style={{ color: '#9CA3AF', minWidth: 96 }}>{k}</span><span style={{ overflowWrap: 'anywhere' }}>{v}</span></div>)}
              </div>
            )}
            {step === 'done' && result && (
              <div style={{ display: 'grid', gap: 8 }}>
                <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>{result.message}</div>
                {result.token && <a href={`/pay/${result.token}`} style={{ ...gold, textAlign: 'center', textDecoration: 'none' }}>Pay now</a>}
              </div>
            )}
          </div>
          <div style={{ padding: 12, borderTop: '1px solid #28313E', display: 'grid', gap: 8 }}>
            {error && <div role="alert" style={{ color: '#FCA5A5', fontSize: '0.85rem' }}>{error}</div>}
            {step === 'service' && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{SERVICES.map((s) => <button key={s.value} type="button" style={btn} onClick={() => answer(s.label, { service: s.value })}>{s.label}</button>)}{askOn && <button type="button" style={{ ...btn, borderStyle: 'dashed' }} onClick={() => setAsking(true)}>Ask a question</button>}</div>}
            {step === 'airport' && (
              <>
                <input aria-label="Airport" style={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type LHR, Gatwick, T5..." autoFocus />
                <div style={{ display: 'grid', gap: 6, maxHeight: 150, overflowY: 'auto' }}>
                  {matches.map((a) => <button key={a.pointId} type="button" style={btn} onClick={() => answer(a.label, { ...d, airport: a })}>{a.label}</button>)}
                  {!matches.length && <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>{airports.length ? 'No airport matches that. Try the code, for example LHR.' : 'Loading airports...'}</div>}
                </div>
              </>
            )}
            {step === 'when' && (
              <form noValidate onSubmit={(e) => { e.preventDefault(); submitText(); }} style={{ display: 'flex', gap: 8 }}>
                <DateTimeInput aria-label="Pickup date and time" style={input} value={text} min={localIso(new Date())} onChange={(e) => setText(e.target.value)} />
                <button type="submit" style={gold}>Send</button>
              </form>
            )}
            {(step === 'pickup' || step === 'dropoff') && (
              <>
                <form onSubmit={(e) => { e.preventDefault(); submitText(); }} style={{ display: 'flex', gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <AddressInput dropUp id={`chat-${step}`} style={{ ...input, width: '100%', boxSizing: 'border-box' }} value={text} onChange={(t, id) => { setText(t); setPlace(id || ''); }} placeholder="Start typing an address or postcode" />
                  </div>
                  <button type="submit" style={gold}>Send</button>
                </form>
                {place ? (
                  <>
                    <iframe title="Chosen address on the map" src={`https://www.google.com/maps?q=${encodeURIComponent(text)}&z=16&output=embed`} style={{ width: '100%', height: 150, border: '1px solid #28313E', borderRadius: 6 }} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
                    <div style={{ color: '#4ADE80', fontSize: '0.78rem' }}>Exact address chosen. Press Send to confirm it.</div>
                  </>
                ) : (
                  <div style={{ color: '#9CA3AF', fontSize: '0.78rem' }}>Pick a suggestion from the list to set the exact spot on the map.</div>
                )}
              </>
            )}
            {textSteps.includes(step) && (
              <form onSubmit={(e) => { e.preventDefault(); submitText(); }} style={{ display: 'flex', gap: 8 }}>
                <input aria-label="Your answer" type={inputType} inputMode={inputType === 'number' ? 'numeric' : undefined} style={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} autoFocus />
                <button type="submit" style={gold}>{optional && !text.trim() ? 'Skip' : 'Send'}</button>
              </form>
            )}
            {step === 'vehicle' && vehicles && vehicles.length > 0 && (
              <div style={{ display: 'grid', gap: 6 }}>
                {vehicles.map((v) => <button key={v.slug} type="button" style={btn} onClick={() => answer(`${v.name}, ${gbp(v.pence)}`, { ...d, vehicle: v })}>{v.name}: {gbp(v.pence)}{v.seats ? ` (up to ${v.seats} passengers)` : ''}</button>)}
              </div>
            )}
            {step === 'confirm' && (
              <>
                <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.8rem', color: '#D1D5DB' }}>
                  <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} style={{ marginTop: 3 }} />
                  <span>I accept the <a href="/terms" target="_blank" rel="noopener noreferrer" style={{ color: '#D7B65D' }}>terms</a> and <a href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: '#D7B65D' }}>privacy notice</a>.</span>
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" style={{ ...gold, flex: 1, opacity: busy ? 0.6 : 1 }} disabled={busy} onClick={confirm}>{busy ? 'Sending...' : 'Confirm booking request'}</button>
                </div>
              </>
            )}
            {step === 'done' && <button type="button" style={btn} onClick={() => { setOpen(false); reset(); }}>Close</button>}
            {step !== 'service' && step !== 'done' && !busy && (
              <button type="button" onClick={reset} style={{ background: 'transparent', border: 'none', color: '#9CA3AF', fontSize: '0.78rem', textAlign: 'left', cursor: 'pointer', padding: 0 }}>Start again</button>
            )}
          </div>
          </>)}
        </section>
      )}
    </>
  );
}
