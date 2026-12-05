import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';
import { useVehicles } from '../../src/hooks/useVehicles';
import { londonToIso } from '../../src/admin/time';
import { AdminScreen, Btn, Card, Chips, Field, Notice, SectionTitle } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';
import { AddressSuggestions } from '../../src/components/AddressSuggestions';

const EVENT_TYPES = [
  { value: 'corporate_event', label: 'Corporate' }, { value: 'wedding', label: 'Wedding' }, { value: 'private_tour', label: 'Private tour' },
  { value: 'vip_delegation', label: 'VIP delegation' }, { value: 'diplomatic', label: 'Diplomatic' }, { value: 'sports_arts', label: 'Sports or arts' }
];
const JOB_TYPES = [{ value: 'transfer', label: 'Transfer' }, { value: 'standby', label: 'Standby / hire' }];

interface Job { vehicleSlug: string; jobType: string; pickupAddress: string; pickupDate: string; pickupTime: string; dropoffAddress: string; dropoffDate: string; dropoffTime: string; passengers: string; notes: string }
const blankJob = (slug: string, date = ''): Job => ({ vehicleSlug: slug, jobType: 'transfer', pickupAddress: '', pickupDate: date, pickupTime: '', dropoffAddress: '', dropoffDate: date, dropoffTime: '', passengers: '1', notes: '' });
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** Plan an event or multi-vehicle booking: one request, each vehicle its own journey. Nothing is confirmed until the quotation is accepted. */
export default function CustomerEventNewScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { vehicles } = useVehicles();
  const [ev, setEv] = useState({ eventName: '', eventType: 'corporate_event', startDate: '', endDate: '', total: '', organiserName: user?.fullName || '', organiserEmail: user?.email || '', organiserPhone: user?.phone || '', billingParty: '', instructions: '' });
  const [jobs, setJobs] = useState<Job[]>([]);
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ reference: string } | null>(null);

  const setJ = (i: number, k: keyof Job, v: string) => setJobs((js) => js.map((j, n) => (n === i ? { ...j, [k]: v } : j)));
  const addJob = () => setJobs((js) => [...js, js.length ? { ...js[js.length - 1], notes: '' } : blankJob(vehicles[0]?.slug || '', ev.startDate)]);

  const validate = (): string[] => {
    const e: string[] = [];
    if (ev.eventName.trim().length < 2) e.push('Give the event a name.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ev.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(ev.endDate)) e.push('Enter the first and last day as 2026-12-01.');
    else if (ev.endDate < ev.startDate) e.push('The last day cannot be before the first day.');
    if (!(Number(ev.total) >= 1)) e.push('Say roughly how many passengers are travelling in total.');
    if (!ev.organiserName.trim()) e.push('Enter the organiser name.');
    if (!/^\S+@\S+\.\S+$/.test(ev.organiserEmail.trim())) e.push('Enter a valid organiser email.');
    if (ev.organiserPhone.trim().length < 6) e.push('Enter the organiser phone.');
    if (!jobs.length) e.push('Add at least one vehicle.');
    jobs.forEach((j, i) => {
      const n = `Vehicle ${i + 1}`;
      if (!j.vehicleSlug) e.push(`${n}: choose a vehicle.`);
      if (!j.pickupAddress.trim() || !j.dropoffAddress.trim()) e.push(`${n}: enter the pickup and drop-off addresses.`);
      const a = londonToIso(j.pickupDate, j.pickupTime);
      const b = londonToIso(j.dropoffDate || j.pickupDate, j.dropoffTime);
      if (!a || !b) e.push(`${n}: enter dates as 2026-12-01 and times as 14:30 (London time).`);
      else if (Date.parse(b) <= Date.parse(a)) e.push(`${n}: the drop-off must be after the pickup.`);
      else if (Date.parse(a) < Date.now()) e.push(`${n}: the pickup is in the past.`);
      if (!(Number(j.passengers) >= 1)) e.push(`${n}: enter the number of passengers.`);
    });
    if (!terms) e.push('Please accept the Terms and Privacy Notice.');
    return e;
  };

  const submit = async () => {
    const e = validate();
    setErrors(e);
    if (e.length) return;
    setBusy(true);
    try {
      const payload = {
        eventDetails: {
          eventName: ev.eventName.trim(), eventType: ev.eventType, organiserName: ev.organiserName.trim(), organiserEmail: ev.organiserEmail.trim(), organiserPhone: ev.organiserPhone.trim(),
          billingParty: ev.billingParty.trim() || undefined, startDate: ev.startDate, endDate: ev.endDate, planningPassengerTotal: Number(ev.total), specialInstructions: ev.instructions.trim() || undefined
        },
        jobs: jobs.map((j, i) => {
          const a = londonToIso(j.pickupDate, j.pickupTime)!;
          const b = londonToIso(j.dropoffDate || j.pickupDate, j.dropoffTime)!;
          return {
            jobSequence: i + 1, dayNumber: Math.max(1, dayDiff(ev.startDate, j.pickupDate) + 1), jobType: j.jobType, vehicleSlug: j.vehicleSlug,
            serviceType: j.jobType === 'transfer' ? 'point-to-point' : 'hourly-hire', pickupAddress: j.pickupAddress.trim(), pickupAt: a, dropoffAddress: j.dropoffAddress.trim(), dropoffAt: b,
            passengers: Number(j.passengers), largeSuitcases: 0, cabinBags: 0, notes: j.notes.trim() || undefined,
            standbyDurationHours: j.jobType === 'transfer' ? undefined : Math.max(1, Math.ceil((Date.parse(b) - Date.parse(a)) / 3600000))
          };
        }),
        termsAccepted: true
      };
      const res = await api.createEventBooking(payload);
      setDone({ reference: res.reference });
    } catch (err: any) {
      setErrors([Array.isArray(err?.message) ? err.message.join(', ') : err?.message || 'We could not send your request. Please check your details and try again.']);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <AdminScreen title="Request received" subtitle="Event and multi-vehicle booking" back>
        <Card accent={colors.gold}>
          <Text style={{ color: colors.white, fontSize: 18, fontWeight: '700' }}>{done.reference}</Text>
          <Text style={{ color: colors.textSecondary, marginTop: 8, lineHeight: 20 }}>
            Our team will check availability, then send you an itinerary and quotation to review and accept. Nothing is confirmed or charged until you accept it.
          </Text>
        </Card>
        <Btn title="View this event booking" onPress={() => router.replace(`/(customer)/event/${done.reference}` as any)} />
        <Btn title="Back to my journeys" variant="secondary" onPress={() => router.replace('/(customer)/trips')} />
      </AdminScreen>
    );
  }

  return (
    <AdminScreen title="Event booking" subtitle="Plan several vehicles in one request" back>
      {errors.length > 0 && <Notice type="error" text={errors.join('\n')} />}

      <SectionTitle>1. About your event</SectionTitle>
      <Card>
        <Field label="Event or delegation name *" value={ev.eventName} onChangeText={(x) => setEv({ ...ev, eventName: x })} />
        <Chips options={EVENT_TYPES} value={ev.eventType} onChange={(x) => setEv({ ...ev, eventType: x })} />
        <Field label="First day * (2026-12-01)" value={ev.startDate} onChangeText={(x) => setEv({ ...ev, startDate: x })} keyboardType="numbers-and-punctuation" />
        <Field label="Last day * (2026-12-03)" value={ev.endDate} onChangeText={(x) => setEv({ ...ev, endDate: x })} keyboardType="numbers-and-punctuation" />
        <Field label="Passengers in total (approximate) *" value={ev.total} onChangeText={(x) => setEv({ ...ev, total: x })} keyboardType="number-pad" />
        <Field label="Organiser name *" value={ev.organiserName} onChangeText={(x) => setEv({ ...ev, organiserName: x })} />
        <Field label="Organiser email *" value={ev.organiserEmail} onChangeText={(x) => setEv({ ...ev, organiserEmail: x })} autoCapitalize="none" keyboardType="email-address" />
        <Field label="Organiser phone *" value={ev.organiserPhone} onChangeText={(x) => setEv({ ...ev, organiserPhone: x })} keyboardType="phone-pad" />
        <Field label="Company to invoice (if different)" value={ev.billingParty} onChangeText={(x) => setEv({ ...ev, billingParty: x })} />
        <Field label="Anything else we should know" value={ev.instructions} onChangeText={(x) => setEv({ ...ev, instructions: x })} multiline />
      </Card>

      <SectionTitle right={<Btn title="Add a vehicle" small variant="secondary" onPress={addJob} />}>2. Vehicles and journeys</SectionTitle>
      <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: spacing.sm }}>Each vehicle is its own journey. Times are London time.</Text>
      {jobs.length === 0 && <Text style={{ color: colors.textSecondary }}>Tap “Add a vehicle” to begin.</Text>}
      {jobs.map((j, i) => (
        <Card key={i}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: colors.gold, fontWeight: '700' }}>Vehicle {i + 1}</Text>
            <Btn title="Remove" small variant="danger" onPress={() => setJobs((js) => js.filter((_, n) => n !== i))} />
          </View>
          <Chips options={vehicles.slice(0, 12).map((v) => ({ value: v.slug, label: v.displayName }))} value={j.vehicleSlug} onChange={(x) => setJ(i, 'vehicleSlug', x)} />
          <Chips options={JOB_TYPES} value={j.jobType} onChange={(x) => setJ(i, 'jobType', x)} />
          <Field label="Pickup address *" value={j.pickupAddress} onChangeText={(x) => setJ(i, 'pickupAddress', x)} />
          <AddressSuggestions value={j.pickupAddress} onPick={(a) => setJ(i, 'pickupAddress', a)} />
          <Field label="Pickup date * (2026-12-01)" value={j.pickupDate} onChangeText={(x) => setJ(i, 'pickupDate', x)} keyboardType="numbers-and-punctuation" />
          <Field label="Pickup time * (14:30)" value={j.pickupTime} onChangeText={(x) => setJ(i, 'pickupTime', x)} keyboardType="numbers-and-punctuation" />
          <Field label="Drop-off address *" value={j.dropoffAddress} onChangeText={(x) => setJ(i, 'dropoffAddress', x)} />
          <AddressSuggestions value={j.dropoffAddress} onPick={(a) => setJ(i, 'dropoffAddress', a)} />
          <Field label="Drop-off date (same day if blank)" value={j.dropoffDate} onChangeText={(x) => setJ(i, 'dropoffDate', x)} keyboardType="numbers-and-punctuation" />
          <Field label="Drop-off time * (16:00)" value={j.dropoffTime} onChangeText={(x) => setJ(i, 'dropoffTime', x)} keyboardType="numbers-and-punctuation" />
          <Field label="Passengers *" value={j.passengers} onChangeText={(x) => setJ(i, 'passengers', x)} keyboardType="number-pad" />
          <Field label="Notes for this vehicle" value={j.notes} onChangeText={(x) => setJ(i, 'notes', x)} />
        </Card>
      ))}

      <SectionTitle>3. Send</SectionTitle>
      <Card>
        <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19, marginBottom: spacing.sm }}>
          This is a request, not a confirmed booking. We will check availability and send an itinerary and quotation for you to accept. Prices are subject to VAT and any airport, parking or waiting charges that apply.
        </Text>
        <Btn title={terms ? '☑ I accept the Terms and Privacy Notice' : '☐ I accept the Terms and Privacy Notice'} variant={terms ? 'good' : 'secondary'} onPress={() => setTerms(!terms)} />
        <View style={{ height: spacing.md }} />
        <Btn title={busy ? 'Sending...' : 'Send my request'} loading={busy} onPress={submit} />
      </Card>
    </AdminScreen>
  );
}
