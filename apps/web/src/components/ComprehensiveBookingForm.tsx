'use client';

import AddressInput from './AddressInput';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, CheckCircle, ChevronDown, ChevronUp, Copy, Minus, Plus, Save, Trash2 } from 'lucide-react';
import { BUSINESS_INFO, Vehicle } from '@comfort-chauffeurs/contracts';
import { FormField } from './FormField';
import { ErrorSummary } from './ErrorSummary';
import { createComprehensiveBooking, saveComprehensiveDraft } from '@/lib/api';
import { getStoredUser } from '@/lib/auth';
import { useDialogs } from './DialogProvider';
import { DateTimeInput } from '@/components/DateTimeInput';

const EVENT_TYPES = [
  { value: 'corporate_event', label: 'Corporate event or roadshow' },
  { value: 'wedding', label: 'Wedding and bridal party' },
  { value: 'private_tour', label: 'Private UK tour' },
  { value: 'vip_delegation', label: 'VIP delegation or embassy' },
  { value: 'diplomatic', label: 'Diplomatic mission' },
  { value: 'sports_arts', label: 'Sports and cultural event' }
];

const JOB_TYPES = [
  { value: 'transfer', label: 'Transfer (A to B)' },
  { value: 'standby', label: 'Standby (vehicle waits for you)' },
  { value: 'disposal', label: 'Disposal (several stops, by the hour)' },
  { value: 'tour_day', label: 'Tour day' }
];

const STEPS = ['Event', 'Vehicles', 'Movements', 'Review'];
const DRAFT_KEY = 'cc_event_booking_draft_v1';

interface EventForm {
  eventName: string; eventType: string; startDate: string; endDate: string; planningPassengerTotal: string;
  organiserName: string; organiserEmail: string; organiserPhone: string; billingParty: string;
  onsiteCoordinatorName: string; onsiteCoordinatorPhone: string; specialInstructions: string;
}
interface Job {
  id: string; vehicleSlug: string; dayNumber: string; jobType: string;
  pickupAddress: string; pickupAt: string; dropoffAddress: string; dropoffAt: string;
  passengers: string; largeSuitcases: string; cabinBags: string; childSeats: string;
  leadPassengerName: string; leadPassengerPhone: string; flightNumber: string; notes: string;
}

const emptyEvent: EventForm = {
  eventName: '', eventType: 'corporate_event', startDate: '', endDate: '', planningPassengerTotal: '',
  organiserName: '', organiserEmail: '', organiserPhone: '', billingParty: '',
  onsiteCoordinatorName: '', onsiteCoordinatorPhone: '', specialInstructions: ''
};

let counter = 0;
const uid = () => `j${Date.now().toString(36)}${(counter++).toString(36)}`;

/** Converts a 'YYYY-MM-DDTHH:mm' wall-clock time in London to an ISO instant, whatever time zone the browser is in. */
function londonToIso(local: string): string | null {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const offsetAt = (t: number) => {
    const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute)) - t;
  };
  let t = wall - offsetAt(wall);
  t = wall - offsetAt(t);
  return new Date(t).toISOString();
}

const fmtDay = (d: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '');
const fmtDateTime = (s: string) => (s ? s.replace('T', ' at ') : '');
const addHours = (local: string, hours: number) => {
  const iso = londonToIso(local);
  if (!iso) return '';
  const t = new Date(new Date(iso).getTime() + hours * 3600000);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(t).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${String(Number(p.hour) % 24).padStart(2, '0')}:${p.minute}`;
};

const card: React.CSSProperties = { backgroundColor: '#141A1F', border: '1px solid #232B32', padding: 'clamp(20px, 4vw, 36px)', marginBottom: '24px' };
const sub: React.CSSProperties = { color: '#94A3B8', fontSize: '0.92rem', marginBottom: '26px' };
const panel: React.CSSProperties = { backgroundColor: '#0E1215', border: '1px solid var(--color-gold-border)', padding: '20px', marginBottom: '18px' };

export function ComprehensiveBookingForm({ vehicles }: { vehicles: Vehicle[] }) {
  const dlg = useDialogs();
  const [step, setStep] = useState(1);
  const [ev, setEv] = useState<EventForm>(emptyEvent);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<null | { reference: string; message: string; signedIn: boolean }>(null);
  const [restored, setRestored] = useState(false);
  // Movement cards the customer has folded away (their details stay in the form; only the display is hidden).
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggleCard = (id: string) => setCollapsed((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const top = useRef<HTMLDivElement>(null);

  const vehicleBy = useMemo(() => new Map(vehicles.map((v) => [v.slug, v])), [vehicles]);
  const cap = (slug: string) => vehicleBy.get(slug)?.verifiedPassengerCapacity || 3;

  // Restore a saved draft, otherwise pre-fill the organiser from the signed-in account.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d?.ev && Array.isArray(d?.jobs) && (d.ev.eventName || d.jobs.length)) {
          setEv({ ...emptyEvent, ...d.ev });
          setJobs(d.jobs.filter((j: Job) => vehicleBy.has(j.vehicleSlug)));
          setStep(Math.min(Math.max(Number(d.step) || 1, 1), 3));
          setRestored(true);
          return;
        }
      }
    } catch { /* ignore a damaged draft */ }
    const u: any = getStoredUser();
    if (u) setEv((x) => ({ ...x, organiserName: u.fullName || '', organiserEmail: u.email || '', organiserPhone: u.phone || '' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the draft on this device while the form is being filled in.
  useEffect(() => {
    if (result) return;
    const t = setTimeout(() => {
      try {
        if (ev.eventName || ev.organiserName || jobs.length) localStorage.setItem(DRAFT_KEY, JSON.stringify({ ev, jobs, step }));
      } catch { /* storage unavailable */ }
    }, 400);
    return () => clearTimeout(t);
  }, [ev, jobs, step, result]);

  const setE = (k: keyof EventForm, v: string) => setEv((x) => ({ ...x, [k]: v }));
  const setJ = (id: string, k: keyof Job, v: string) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, [k]: v } : j)));

  const newJob = (slug: string, from?: Job): Job => {
    const day = from?.dayNumber || '1';
    const base = ev.startDate ? `${ev.startDate}T09:00` : '';
    return {
      id: uid(), vehicleSlug: slug, dayNumber: day, jobType: from?.jobType || 'transfer',
      pickupAddress: from?.pickupAddress || '', pickupAt: from?.pickupAt || base, dropoffAddress: from?.dropoffAddress || '', dropoffAt: from?.dropoffAt || (base ? addHours(base, 2) : ''),
      passengers: from?.passengers || '1', largeSuitcases: from?.largeSuitcases || '0', cabinBags: from?.cabinBags || '0', childSeats: from?.childSeats || '0',
      leadPassengerName: '', leadPassengerPhone: '', flightNumber: '', notes: ''
    };
  };

  const countOf = (slug: string) => jobs.filter((j) => j.vehicleSlug === slug).length;
  /** Adds or removes one vehicle of this kind. Works from the latest list, so quick repeated taps all count. */
  const adjust = (slug: string, delta: number) => {
    setJobs((js) => {
      const mine = js.filter((j) => j.vehicleSlug === slug);
      if (delta > 0) {
        if (js.length >= 30) return js;
        return [...js, newJob(slug, mine[mine.length - 1])];
      }
      if (!mine.length) return js;
      const last = mine[mine.length - 1].id;
      return js.filter((j) => j.id !== last);
    });
  };
  const duplicate = (j: Job) => setJobs((js) => { const i = js.findIndex((x) => x.id === j.id); const c = { ...j, id: uid() }; return [...js.slice(0, i + 1), c, ...js.slice(i + 1)]; });
  const remove = (id: string) => setJobs((js) => js.filter((j) => j.id !== id));
  const copyToAll = (j: Job) => setJobs((js) => js.map((x) => (x.id === j.id ? x : { ...x, dayNumber: j.dayNumber, jobType: j.jobType, pickupAddress: j.pickupAddress, pickupAt: j.pickupAt, dropoffAddress: j.dropoffAddress, dropoffAt: j.dropoffAt })));

  const days = useMemo(() => {
    if (!ev.startDate || !ev.endDate) return 1;
    return Math.max(1, Math.round((new Date(ev.endDate).getTime() - new Date(ev.startDate).getTime()) / 86400000) + 1);
  }, [ev.startDate, ev.endDate]);

  const seats = jobs.reduce((a, j) => a + cap(j.vehicleSlug), 0);
  const planned = Number(ev.planningPassengerTotal) || 0;

  const validate = (s: number): string[] => {
    const e: string[] = [];
    const today = new Date().toISOString().slice(0, 10);
    if (s === 1) {
      if (!ev.eventName.trim()) e.push('Enter a name for the event or delegation.');
      if (!ev.startDate) e.push('Choose the first day of the event.');
      if (!ev.endDate) e.push('Choose the last day of the event.');
      if (ev.startDate && ev.startDate < today) e.push('The event cannot start in the past.');
      if (ev.startDate && ev.endDate && ev.endDate < ev.startDate) e.push('The last day cannot be before the first day.');
      if (!(Number(ev.planningPassengerTotal) >= 1)) e.push('Enter roughly how many passengers will travel in total.');
      if (!ev.organiserName.trim()) e.push('Enter the organiser name.');
      if (!/^\S+@\S+\.\S+$/.test(ev.organiserEmail.trim())) e.push('Enter a valid organiser email address.');
      if (!ev.organiserPhone.trim()) e.push('Enter a phone number for the organiser.');
    }
    if (s === 2) {
      if (jobs.length === 0) e.push('Add at least one vehicle with the + button.');
    }
    if (s === 3) {
      jobs.forEach((j, i) => {
        const n = `Vehicle ${i + 1}`;
        if (!j.pickupAddress.trim()) e.push(`${n}: enter the pickup address.`);
        if (!j.dropoffAddress.trim()) e.push(`${n}: enter the drop-off address.`);
        const p = londonToIso(j.pickupAt), d = londonToIso(j.dropoffAt);
        if (!p) e.push(`${n}: choose the pickup date and time.`);
        if (!d) e.push(`${n}: choose the drop-off date and time.`);
        if (p && d && new Date(d) <= new Date(p)) e.push(`${n}: the drop-off must be after the pickup.`);
        if (p && new Date(p) < new Date(Date.now() - 5 * 60000)) e.push(`${n}: the pickup cannot be in the past.`);
        if (j.pickupAt && ev.startDate && ev.endDate) {
          const day = j.pickupAt.slice(0, 10);
          if (day < ev.startDate || day > ev.endDate) e.push(`${n}: the pickup date is outside the event dates (${fmtDay(ev.startDate)} to ${fmtDay(ev.endDate)}).`);
        }
        const pax = Number(j.passengers);
        if (!(pax >= 1)) e.push(`${n}: enter at least 1 passenger.`);
        else if (pax > cap(j.vehicleSlug)) e.push(`${n}: ${pax} passengers is more than this vehicle seats (${cap(j.vehicleSlug)}).`);
        if (Number(j.largeSuitcases) < 0 || Number(j.cabinBags) < 0) e.push(`${n}: luggage counts cannot be negative.`);
      });
    }
    if (s === 4 && !terms) e.push('Please accept the terms and privacy notice to send your request.');
    return e;
  };

  const go = (to: number) => {
    setNotice('');
    if (to > step) {
      for (let s = step; s < to; s++) {
        const e = validate(s);
        if (e.length) { setErrors(e); setStep(s); top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      }
    }
    setErrors([]);
    setStep(to);
    top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const saveDraft = async () => {
    setSaving(true); setNotice(''); setErrors([]);
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ev, jobs, step }));
      if (getStoredUser()) await saveComprehensiveDraft({ stepCompleted: step, draftPayload: { ev, jobs } }).catch(() => undefined);
      setNotice('Draft saved on this device. Come back to this page any time to continue.');
    } finally { setSaving(false); }
  };

  const clearDraft = async () => {
    if (!(await dlg.confirm({ title: 'Start again', message: 'Clear everything you have entered and start again?', confirmLabel: 'Clear it all', cancelLabel: 'Keep my details', danger: true }))) return;
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    setEv(emptyEvent); setJobs([]); setTerms(false); setStep(1); setRestored(false); setErrors([]);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const all = [1, 2, 3, 4].flatMap((s) => validate(s));
    if (all.length) { setErrors(all); return; }
    setSubmitting(true); setErrors([]);
    try {
      const payload = {
        eventDetails: {
          eventName: ev.eventName.trim(), eventType: ev.eventType, organiserName: ev.organiserName.trim(), organiserEmail: ev.organiserEmail.trim(), organiserPhone: ev.organiserPhone.trim(),
          billingParty: ev.billingParty.trim() || undefined, startDate: ev.startDate, endDate: ev.endDate, planningPassengerTotal: Number(ev.planningPassengerTotal),
          specialInstructions: ev.specialInstructions.trim() || undefined, onsiteCoordinatorName: ev.onsiteCoordinatorName.trim() || undefined, onsiteCoordinatorPhone: ev.onsiteCoordinatorPhone.trim() || undefined
        },
        jobs: jobs.map((j, i) => ({
          jobSequence: i + 1, dayNumber: Number(j.dayNumber) || 1, jobType: j.jobType, vehicleSlug: j.vehicleSlug,
          serviceType: j.jobType === 'transfer' ? 'point-to-point' : 'hourly-hire',
          pickupAddress: j.pickupAddress.trim(), pickupAt: londonToIso(j.pickupAt)!, dropoffAddress: j.dropoffAddress.trim(), dropoffAt: londonToIso(j.dropoffAt)!,
          passengers: Number(j.passengers), largeSuitcases: Number(j.largeSuitcases) || 0, cabinBags: Number(j.cabinBags) || 0, childSeats: Math.min(2, Math.max(0, Number(j.childSeats) || 0)),
          leadPassengerName: j.leadPassengerName.trim() || undefined, leadPassengerPhone: j.leadPassengerPhone.trim() || undefined,
          flightNumber: j.flightNumber.trim() || undefined, notes: j.notes.trim() || undefined,
          standbyDurationHours: j.jobType === 'transfer' ? undefined : Math.max(1, Math.ceil((new Date(londonToIso(j.dropoffAt)!).getTime() - new Date(londonToIso(j.pickupAt)!).getTime()) / 3600000))
        })),
        termsAccepted: terms
      };
      const res = await createComprehensiveBooking(payload);
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      setResult({ reference: res.reference, message: res.message, signedIn: !!getStoredUser() });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setErrors([err.message || 'We could not send your request. Please check your details and try again.']);
      top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally { setSubmitting(false); }
  };

  // ------------------------------------------------------------------ success
  if (result) {
    return (
      <div style={{ maxWidth: '760px', margin: '0 auto', textAlign: 'center' }}>
        <div style={{ ...card, padding: 'clamp(28px, 5vw, 56px)' }}>
          <div style={{ width: '72px', height: '72px', borderRadius: '50%', background: 'rgba(16,185,129,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
            <CheckCircle size={36} color="#10B981" />
          </div>
          <h2 style={{ fontSize: '2rem', marginBottom: '12px', color: '#fff' }}>Event booking request received</h2>
          <div style={{ display: 'inline-block', backgroundColor: 'var(--color-gold-muted)', border: '1px solid var(--color-gold-border)', padding: '8px 20px', fontFamily: 'monospace', fontSize: '1.2rem', color: 'var(--color-gold)', marginBottom: '22px' }}>
            Reference: {result.reference}
          </div>
          <div style={{ ...panel, textAlign: 'left' }}>
            <p style={{ color: '#fff', fontWeight: 500, marginBottom: 8 }}>{result.message}</p>
            <p style={{ color: '#94A3B8', fontSize: '0.9rem', marginBottom: 0 }}>
              We emailed an acknowledgement to <strong style={{ color: '#fff' }}>{ev.organiserEmail}</strong>. Our team will check availability, then send you an itinerary and quotation to review and accept. Nothing is confirmed or charged until you accept it.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '14px', justifyContent: 'center', flexWrap: 'wrap' }}>
            {result.signedIn ? (
              <Link href={`/customer/comprehensive/${result.reference}`} className="btn btn-primary">View and manage this event booking</Link>
            ) : (
              <>
                <Link href="/auth/register" className="btn btn-primary">Create an account to follow it</Link>
                <Link href="/auth/login" className="btn btn-outline">Sign in</Link>
              </>
            )}
            <Link href="/" className="btn btn-outline">Back to home</Link>
          </div>
          {!result.signedIn && (
            <p style={{ color: '#94A3B8', fontSize: '0.85rem', marginTop: '18px' }}>
              To accept the quotation and manage the booking online, register with the same email address ({ev.organiserEmail}). Prefer to talk? Call <a href={BUSINESS_INFO.phoneTel} style={{ color: 'var(--color-gold)' }}>{BUSINESS_INFO.phone}</a> and quote your reference.
            </p>
          )}
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ steps
  const stepper = (
    <ol aria-label="Booking steps" style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', listStyle: 'none', padding: 0, margin: '0 0 32px', borderBottom: '1px solid #232B32', paddingBottom: '18px' }}>
      {STEPS.map((t, i) => {
        const n = i + 1;
        const active = step === n;
        const done = step > n;
        return (
          <li key={t} style={{ flex: 1, minWidth: 0 }}>
            <button type="button" onClick={() => go(n)} aria-current={active ? 'step' : undefined}
              style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: active ? 'var(--color-gold)' : done ? '#fff' : '#A8B3C0', fontFamily: 'var(--font-serif)', fontSize: '0.9rem' }}>
              <span style={{ width: 32, height: 32, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: step >= n ? 'var(--color-gold)' : '#232B32', color: step >= n ? 'var(--color-charcoal)' : '#CBD5E1', fontWeight: 600 }}>{done ? '✓' : n}</span>
              <span className="cb-step-title">{t}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );

  const eventStep = (
    <div style={card}>
      <h2 style={{ fontSize: '1.6rem', marginBottom: 8, color: '#fff' }}>1. About your event</h2>
      <p style={sub}>Tell us what you are organising and who we should talk to. You will choose vehicles and movements in the next steps.</p>
      <div className="grid-2">
        <FormField id="eventName" label="Event or delegation name" required>
          <input id="eventName" className="form-input" value={ev.eventName} onChange={(e) => setE('eventName', e.target.value)} placeholder="e.g. Mayfair Investment Summit" />
        </FormField>
        <FormField id="eventType" label="Type of event" required>
          <select id="eventType" className="form-select" value={ev.eventType} onChange={(e) => setE('eventType', e.target.value)}>
            {EVENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </FormField>
        <FormField id="startDate" label="First day" required>
          <input id="startDate" type="date" className="form-input" value={ev.startDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => { setE('startDate', e.target.value); if (!ev.endDate || ev.endDate < e.target.value) setE('endDate', e.target.value); }} />
        </FormField>
        <FormField id="endDate" label="Last day" required hint={ev.startDate && ev.endDate ? `${days} day${days > 1 ? 's' : ''}` : undefined}>
          <input id="endDate" type="date" className="form-input" value={ev.endDate} min={ev.startDate || undefined} onChange={(e) => setE('endDate', e.target.value)} />
        </FormField>
        <FormField id="pax" label="Passengers travelling in total (approximate)" required>
          <input id="pax" type="number" min={1} className="form-input" value={ev.planningPassengerTotal} onChange={(e) => setE('planningPassengerTotal', e.target.value)} />
        </FormField>
        <FormField id="billing" label="Company to invoice (if different)">
          <input id="billing" className="form-input" value={ev.billingParty} onChange={(e) => setE('billingParty', e.target.value)} />
        </FormField>
      </div>
      <h3 style={{ color: 'var(--color-gold)', fontSize: '1.1rem', margin: '10px 0 14px' }}>Organiser</h3>
      <div className="grid-2">
        <FormField id="orgName" label="Full name" required><input id="orgName" className="form-input" value={ev.organiserName} onChange={(e) => setE('organiserName', e.target.value)} autoComplete="name" /></FormField>
        <FormField id="orgEmail" label="Email" required><input id="orgEmail" type="email" className="form-input" value={ev.organiserEmail} onChange={(e) => setE('organiserEmail', e.target.value)} autoComplete="email" /></FormField>
        <FormField id="orgPhone" label="Phone" required><input id="orgPhone" type="tel" className="form-input" value={ev.organiserPhone} onChange={(e) => setE('organiserPhone', e.target.value)} autoComplete="tel" /></FormField>
      </div>
      <h3 style={{ color: 'var(--color-gold)', fontSize: '1.1rem', margin: '10px 0 14px' }}>Contact on the day (optional)</h3>
      <div className="grid-2">
        <FormField id="coName" label="Name"><input id="coName" className="form-input" value={ev.onsiteCoordinatorName} onChange={(e) => setE('onsiteCoordinatorName', e.target.value)} /></FormField>
        <FormField id="coPhone" label="Phone"><input id="coPhone" type="tel" className="form-input" value={ev.onsiteCoordinatorPhone} onChange={(e) => setE('onsiteCoordinatorPhone', e.target.value)} /></FormField>
      </div>
      <FormField id="special" label="Anything else we should know (optional)">
        <textarea id="special" className="form-textarea" rows={3} value={ev.specialInstructions} onChange={(e) => setE('specialInstructions', e.target.value)} placeholder="Security requirements, dress code, accessibility, VIP protocol..." />
      </FormField>
    </div>
  );

  const vehicleStep = (
    <div style={card}>
      <h2 style={{ fontSize: '1.6rem', marginBottom: 8, color: '#fff' }}>2. Choose your vehicles</h2>
      <p style={sub}>Use + and - to say how many of each vehicle you need. Each vehicle becomes its own journey, so each can have its own chauffeur and timings.</p>
      <div style={{ display: 'grid', gap: '14px' }}>
        {vehicles.map((v) => {
          const n = countOf(v.slug);
          return (
            <div key={v.slug} style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap', border: `1px solid ${n ? 'var(--color-gold)' : '#232B32'}`, background: n ? 'rgba(215,182,93,0.06)' : '#0E1215', padding: '14px 16px' }}>
              {v.publicImagePath && <img src={v.publicImagePath} alt="" width={120} height={60} loading="lazy" style={{ objectFit: 'cover', width: 120, height: 60 }} />}
              <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                <div style={{ color: '#fff', fontFamily: 'var(--font-serif)', fontSize: '1.05rem' }}>{v.displayName}</div>
                <div style={{ color: '#94A3B8', fontSize: '0.85rem' }}>Seats up to {cap(v.slug)} passengers{v.publishedBagLabel ? ` · ${v.publishedBagLabel}` : ''}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }} role="group" aria-label={`Number of ${v.displayName}`}>
                <button type="button" className="btn btn-outline" style={{ padding: '8px 12px' }} onClick={() => adjust(v.slug, -1)} disabled={n === 0} aria-label={`Fewer ${v.displayName}`}><Minus size={16} /></button>
                <span style={{ minWidth: 28, textAlign: 'center', color: '#fff', fontSize: '1.2rem' }} aria-live="polite">{n}</span>
                <button type="button" className="btn btn-outline" style={{ padding: '8px 12px' }} onClick={() => adjust(v.slug, 1)} aria-label={`More ${v.displayName}`}><Plus size={16} /></button>
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ ...panel, marginTop: '20px', marginBottom: 0, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
        <span style={{ color: '#fff' }}><strong>{jobs.length}</strong> vehicle{jobs.length === 1 ? '' : 's'} selected</span>
        <span style={{ color: seats >= planned || !planned ? '#94A3B8' : '#FBBF24' }}>Seats {seats}{planned ? ` · you expect ${planned} passengers` : ''}</span>
      </div>
    </div>
  );

  const movementStep = (
    <div>
      <div style={{ ...card, paddingBottom: 12 }}>
        <h2 style={{ fontSize: '1.6rem', marginBottom: 8, color: '#fff' }}>3. Movements</h2>
        <p style={sub}>For each vehicle, say where and when it picks up and drops off. Times are London time. Use <strong>Copy to all vehicles</strong> when several vehicles do the same movement.</p>
        {jobs.length === 0 && <p style={{ color: '#FBBF24' }}>You have not chosen any vehicles yet. Go back to step 2.</p>}
        {jobs.length > 1 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" style={{ padding: '6px 12px', fontSize: '0.78rem' }} onClick={() => setCollapsed(new Set())}><ChevronDown size={14} /> Expand all</button>
            <button type="button" className="btn btn-outline" style={{ padding: '6px 12px', fontSize: '0.78rem' }} onClick={() => setCollapsed(new Set(jobs.map((x) => x.id)))}><ChevronUp size={14} /> Collapse all</button>
          </div>
        )}
      </div>
      {jobs.map((j, i) => {
        const v = vehicleBy.get(j.vehicleSlug);
        const hourly = j.jobType !== 'transfer';
        const folded = collapsed.has(j.id);
        return (
          <div key={j.id} style={{ ...card, borderLeft: '3px solid var(--color-gold)' }}>
            <div style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'center', flexWrap: 'wrap', gap: '8px 14px', marginBottom: folded ? 0 : '18px' }}>
              <button type="button" onClick={() => toggleCard(j.id)} aria-expanded={!folded} aria-controls={`mv-${j.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', color: 'var(--color-gold)', font: 'inherit' }}>
                {folded ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
                <span style={{ fontSize: '1.15rem', fontWeight: 600 }}>Vehicle {i + 1}: {v?.displayName}</span>
              </button>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                {jobs.length > 1 && <button type="button" className="cb-chip" onClick={() => copyToAll(j)}><Copy size={12} /> Copy to all vehicles</button>}
                <button type="button" className="cb-chip" onClick={() => duplicate(j)}><Plus size={12} /> Another movement</button>
                {jobs.length > 1 && <button type="button" className="cb-chip cb-chip-danger" onClick={() => remove(j.id)} aria-label={`Remove vehicle ${i + 1}`}><Trash2 size={12} /> Remove</button>}
              </div>
            </div>
            {folded && (
              <p style={{ color: '#94A3B8', fontSize: '0.88rem', margin: '8px 0 0 26px' }}>
                {JOB_TYPES.find((t) => t.value === j.jobType)?.label} · Day {j.dayNumber}{j.pickupAddress ? ` · ${j.pickupAddress}` : ' · pickup not set'}{j.pickupAt ? ` · ${fmtDateTime(j.pickupAt)}` : ''}{j.dropoffAddress ? ` to ${j.dropoffAddress}` : ''} · {j.passengers} pax
              </p>
            )}
            <div id={`mv-${j.id}`} style={{ display: folded ? 'none' : 'block' }}>
            <div className="grid-2">
              <FormField id={`jt-${j.id}`} label="Kind of movement" required>
                <select id={`jt-${j.id}`} className="form-select" value={j.jobType} onChange={(e) => setJ(j.id, 'jobType', e.target.value)}>{JOB_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
              </FormField>
              <FormField id={`day-${j.id}`} label="Event day number" hint={`1 to ${days}`}>
                <input id={`day-${j.id}`} type="number" min={1} max={days} className="form-input" value={j.dayNumber} onChange={(e) => setJ(j.id, 'dayNumber', e.target.value)} />
              </FormField>
              <FormField id={`pa-${j.id}`} label="Pickup address" required><AddressInput id={`pa-${j.id}`} className="form-input" value={j.pickupAddress} onChange={(t) => setJ(j.id, 'pickupAddress', t)} placeholder="Address or postcode" /></FormField>
              <FormField id={`pt-${j.id}`} label="Pickup date and time" required><DateTimeInput id={`pt-${j.id}`} className="form-input" value={j.pickupAt} onChange={(e) => { setJ(j.id, 'pickupAt', e.target.value); if (!j.dropoffAt || j.dropoffAt <= e.target.value) setJ(j.id, 'dropoffAt', addHours(e.target.value, 2)); }} /></FormField>
              <FormField id={`da-${j.id}`} label={hourly ? 'Finish location' : 'Drop-off address'} required><AddressInput id={`da-${j.id}`} className="form-input" value={j.dropoffAddress} onChange={(t) => setJ(j.id, 'dropoffAddress', t)} /></FormField>
              <FormField id={`dt-${j.id}`} label={hourly ? 'Release time' : 'Drop-off date and time'} required><DateTimeInput id={`dt-${j.id}`} className="form-input" value={j.dropoffAt} min={j.pickupAt || undefined} onChange={(e) => setJ(j.id, 'dropoffAt', e.target.value)} /></FormField>
              <FormField id={`px-${j.id}`} label={`Passengers (up to ${cap(j.vehicleSlug)})`} required><input id={`px-${j.id}`} type="number" min={1} max={cap(j.vehicleSlug)} className="form-input" value={j.passengers} onChange={(e) => setJ(j.id, 'passengers', e.target.value)} /></FormField>
              <div className="grid-2" style={{ gap: 12 }}>
                <FormField id={`ls-${j.id}`} label="Large suitcases"><input id={`ls-${j.id}`} type="number" min={0} className="form-input" value={j.largeSuitcases} onChange={(e) => setJ(j.id, 'largeSuitcases', e.target.value)} /></FormField>
                <FormField id={`cb-${j.id}`} label="Cabin bags"><input id={`cb-${j.id}`} type="number" min={0} className="form-input" value={j.cabinBags} onChange={(e) => setJ(j.id, 'cabinBags', e.target.value)} /></FormField>
              </div>
              <FormField id={`cs-${j.id}`} label="Child seats"><select id={`cs-${j.id}`} className="form-select" value={j.childSeats} onChange={(e) => setJ(j.id, 'childSeats', e.target.value)}><option value="0">None</option><option value="1">1 child seat</option><option value="2">2 child seats</option></select></FormField>
              <FormField id={`ln-${j.id}`} label="Lead passenger (optional)"><input id={`ln-${j.id}`} className="form-input" value={j.leadPassengerName} onChange={(e) => setJ(j.id, 'leadPassengerName', e.target.value)} /></FormField>
              <FormField id={`lp-${j.id}`} label="Lead passenger phone (optional)"><input id={`lp-${j.id}`} type="tel" className="form-input" value={j.leadPassengerPhone} onChange={(e) => setJ(j.id, 'leadPassengerPhone', e.target.value)} /></FormField>
              <FormField id={`fl-${j.id}`} label="Flight number (optional)"><input id={`fl-${j.id}`} className="form-input" value={j.flightNumber} onChange={(e) => setJ(j.id, 'flightNumber', e.target.value)} /></FormField>
            </div>
            <FormField id={`nt-${j.id}`} label="Notes for this vehicle (optional)"><textarea id={`nt-${j.id}`} className="form-textarea" rows={2} value={j.notes} onChange={(e) => setJ(j.id, 'notes', e.target.value)} /></FormField>
            </div>
          </div>
        );
      })}
    </div>
  );

  const reviewStep = (
    <div style={card}>
      <h2 style={{ fontSize: '1.6rem', marginBottom: 8, color: '#fff' }}>4. Review and send</h2>
      <p style={sub}>Check the details. You can go back to change anything.</p>
      <div style={panel}>
        <h3 style={{ color: 'var(--color-gold)', fontSize: '1.1rem', marginTop: 0 }}>{ev.eventName}</h3>
        <p style={{ color: '#CBD5E1', margin: '0 0 6px' }}>{EVENT_TYPES.find((t) => t.value === ev.eventType)?.label} · {fmtDay(ev.startDate)}{ev.endDate !== ev.startDate ? ` to ${fmtDay(ev.endDate)}` : ''} · about {ev.planningPassengerTotal} passengers</p>
        <p style={{ color: '#94A3B8', margin: 0, fontSize: '0.9rem' }}>Organiser: {ev.organiserName} · {ev.organiserEmail} · {ev.organiserPhone}{ev.billingParty ? ` · Invoice to ${ev.billingParty}` : ''}</p>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem', color: '#E2E8F0' }}>
          <thead><tr style={{ textAlign: 'left', color: '#94A3B8', borderBottom: '1px solid #232B32' }}><th style={{ padding: 8 }}>#</th><th style={{ padding: 8 }}>Vehicle</th><th style={{ padding: 8 }}>Pickup</th><th style={{ padding: 8 }}>Drop-off</th><th style={{ padding: 8 }}>Pax</th></tr></thead>
          <tbody>
            {jobs.map((j, i) => (
              <tr key={j.id} style={{ borderBottom: '1px solid #1E262E', verticalAlign: 'top' }}>
                <td style={{ padding: 8 }}>{i + 1}</td>
                <td style={{ padding: 8 }}>{vehicleBy.get(j.vehicleSlug)?.displayName}<div style={{ color: '#94A3B8' }}>Day {j.dayNumber} · {JOB_TYPES.find((t) => t.value === j.jobType)?.label}</div></td>
                <td style={{ padding: 8 }}>{j.pickupAddress}<div style={{ color: '#94A3B8' }}>{fmtDateTime(j.pickupAt)}</div></td>
                <td style={{ padding: 8 }}>{j.dropoffAddress}<div style={{ color: '#94A3B8' }}>{fmtDateTime(j.dropoffAt)}</div></td>
                <td style={{ padding: 8 }}>{j.passengers}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ ...panel, marginTop: 22 }}>
        <p style={{ color: '#E2E8F0', fontSize: '0.88rem', margin: 0 }}>
          <strong>Please note:</strong> this is a request, not a confirmed booking. We will check availability and send an itinerary and quotation for you to accept. Prices are subject to VAT and any airport, parking or waiting charges that apply.
        </p>
      </div>
      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, cursor: 'pointer', marginBottom: 24 }}>
        <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, accentColor: 'var(--color-gold)' }} />
        <span style={{ fontSize: '0.88rem', color: '#CBD5E1', lineHeight: 1.5 }}>
          I accept the <Link href="/terms" target="_blank" style={{ color: 'var(--color-gold)', textDecoration: 'underline' }}>Terms &amp; Conditions</Link> and have read the <Link href="/privacy" target="_blank" style={{ color: 'var(--color-gold)', textDecoration: 'underline' }}>Privacy Notice</Link>.
        </span>
      </label>
    </div>
  );

  return (
    <div style={{ maxWidth: '980px', margin: '0 auto' }} ref={top}>
      {stepper}
      {restored && <div role="status" style={{ ...panel, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}><span style={{ color: '#E2E8F0', fontSize: '0.9rem' }}>We restored the draft you started earlier on this device.</span><button type="button" className="btn btn-outline" style={{ padding: '6px 12px', fontSize: '0.78rem' }} onClick={clearDraft}>Start again</button></div>}
      {notice && <div role="status" style={{ ...panel, color: '#86EFAC' }}>{notice}</div>}
      <ErrorSummary errors={errors} />
      <form onSubmit={submit} noValidate>
        {step === 1 && eventStep}
        {step === 2 && vehicleStep}
        {step === 3 && movementStep}
        {step === 4 && reviewStep}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {step > 1 && <button type="button" className="btn btn-outline" onClick={() => go(step - 1)} disabled={submitting}><ArrowLeft size={16} /><span>Back</span></button>}
            <button type="button" className="btn btn-outline" onClick={saveDraft} disabled={saving || submitting}><Save size={16} /><span>{saving ? 'Saving...' : 'Save draft'}</span></button>
          </div>
          {step < 4 ? (
            <button type="button" className="btn btn-primary" onClick={() => go(step + 1)}><span>Continue</span><ArrowRight size={16} /></button>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Sending request...' : 'Send event booking request'}</button>
          )}
        </div>
      </form>
      <style>{`.cb-step-title{display:none}@media (min-width:700px){.cb-step-title{display:inline}}.cb-chip{display:inline-flex;align-items:center;gap:5px;padding:4px 11px;font-size:.72rem;font-weight:600;letter-spacing:.04em;text-transform:uppercase;line-height:1.2;color:var(--color-gold);background:var(--color-gold-muted);border:1px solid var(--color-gold-border);border-radius:3px;cursor:pointer;transition:background-color .15s,color .15s,border-color .15s}.cb-chip:hover{background:var(--color-gold);border-color:var(--color-gold);color:#0B0F12}.cb-chip:focus-visible{outline:2px solid var(--color-gold);outline-offset:2px}.cb-chip-danger{color:#F0A3A3;background:rgba(220,38,38,.1);border-color:rgba(220,38,38,.35)}.cb-chip-danger:hover{background:#DC2626;border-color:#DC2626;color:#fff}`}</style>
    </div>
  );
}
