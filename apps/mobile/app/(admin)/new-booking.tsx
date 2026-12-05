import React, { useState } from 'react';
import { Text } from 'react-native';
import { useRouter } from 'expo-router';
import { adminApi } from '../../src/admin/adminApi';
import { londonToIso } from '../../src/admin/time';
import { AdminScreen, Btn, Card, Chips, Field, Notice, SectionTitle, useAction, useLoad } from '../../src/admin/ui';
import { colors } from '../../src/theme/tokens';
import { AddressSuggestions } from '../../src/components/AddressSuggestions';

/**
 * Take a booking for a customer who phoned, emailed or walked in. The customer confirms the terms with you. This creates the
 * booking request only; the quotation is a separate step on the booking.
 */
export default function AdminNewBookingScreen() {
  const router = useRouter();
  const vehicles = useLoad(() => adminApi.vehicleOptions());
  const act = useAction();
  const [f, setF] = useState({
    vehicle: '', service: 'point-to-point', pickup: '', dropoff: '', date: '', time: '', hours: '2', pax: '2', large: '1', cabin: '1',
    name: '', email: '', phone: '', source: 'phone', airport: '', flight: '', terms: false
  });
  const [done, setDone] = useState<null | { reference: string }>(null);
  const set = (k: keyof typeof f) => (v: any) => setF((x) => ({ ...x, [k]: v }));

  const submit = () => {
    const start = londonToIso(f.date, f.time);
    if (!start) { act.setNotice({ type: 'error', text: 'Enter the pickup date as 2026-12-01 and the time as 14:30 (London time).' }); return; }
    const hours = Math.max(1, Number(f.hours) || 2);
    const end = new Date(new Date(start).getTime() + hours * 3600000).toISOString();
    return act.run(
      'create',
      async () => {
        const res = await adminApi.createStaffBooking({
          vehicleSlug: f.vehicle, serviceType: f.service, pickupAddress: f.pickup.trim(), dropoffAddress: f.dropoff.trim(),
          pickupDateTime: start, requestedDropoffDateTime: end, hourlyHours: f.service === 'hourly-hire' ? hours : undefined,
          passengers: Number(f.pax) || 1, largeSuitcases: Number(f.large) || 0, cabinBags: Number(f.cabin) || 0,
          bookerName: f.name.trim(), bookerEmail: f.email.trim(), bookerPhone: f.phone.trim(), isPassengerBooker: true,
          termsAccepted: f.terms, enquirySource: f.source,
          arrivalAirport: f.service === 'airport-pickup' ? f.airport.trim() || undefined : undefined,
          flightNumber: f.service === 'airport-pickup' ? f.flight.trim() || undefined : undefined,
          departureAirport: f.service === 'airport-dropoff' ? f.airport.trim() || undefined : undefined
        });
        setDone({ reference: res.reference || res.publicReference });
      },
      'Booking created. Now send the customer a quotation.'
    );
  };

  const ok = f.vehicle && f.pickup.trim() && f.dropoff.trim() && f.date && f.time && f.name.trim() && f.email.includes('@') && f.phone.trim() && f.terms;

  const open = async () => {
    try {
      const found = await adminApi.bookings(undefined, done!.reference);
      const b = found.find((x: any) => (x.publicReference || x.public_reference) === done!.reference) || found[0];
      if (b) router.replace(`/(admin)/booking/${b.id}` as any);
    } catch { /* stay on the screen */ }
  };

  return (
    <AdminScreen title="New booking" subtitle="Take a booking for a customer" back loading={vehicles.loading && !vehicles.data} error={vehicles.error} onRetry={vehicles.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      {done ? (
        <Card accent="#34D399">
          <Text style={{ color: colors.white, fontWeight: '700' }}>Booking {done.reference} created</Text>
          <Text style={{ color: colors.textSecondary }}>The customer has been emailed an acknowledgement. Open the booking to create and send the quotation.</Text>
          <Btn title="Open the booking" onPress={open} />
          <Btn title="Take another" variant="secondary" onPress={() => { setDone(null); setF((x) => ({ ...x, pickup: '', dropoff: '', name: '', email: '', phone: '', terms: false })); }} />
        </Card>
      ) : (
        <>
          <SectionTitle>Journey</SectionTitle>
          <Chips options={(vehicles.data || []).slice(0, 10).map((v: any) => ({ value: v.slug, label: v.displayName || v.display_name || v.slug }))} value={f.vehicle} onChange={set('vehicle')} />
          <Chips options={[{ value: 'point-to-point', label: 'Transfer' }, { value: 'airport-pickup', label: 'Airport pickup' }, { value: 'airport-dropoff', label: 'Airport drop-off' }, { value: 'hourly-hire', label: 'By the hour' }]} value={f.service} onChange={set('service')} />
          <Field label="Pickup address *" value={f.pickup} onChangeText={set('pickup')} />
          <AddressSuggestions value={f.pickup} onPick={(a) => set('pickup')(a)} />
          <Field label="Drop-off address *" value={f.dropoff} onChangeText={set('dropoff')} />
          <AddressSuggestions value={f.dropoff} onPick={(a) => set('dropoff')(a)} />
          {f.service.startsWith('airport') && <Field label={f.service === 'airport-pickup' ? 'Arrival airport *' : 'Departure airport *'} value={f.airport} onChangeText={set('airport')} />}
          {f.service === 'airport-pickup' && <Field label="Flight number" value={f.flight} onChangeText={set('flight')} />}
          <Field label="Pickup date * (2026-12-01)" value={f.date} onChangeText={set('date')} />
          <Field label="Pickup time * (14:30, London time)" value={f.time} onChangeText={set('time')} />
          <Field label={f.service === 'hourly-hire' ? 'Hours (see the vehicle minimum in Pricing)' : 'Journey length in hours'} value={f.hours} onChangeText={set('hours')} keyboardType="number-pad" />
          <Field label="Passengers" value={f.pax} onChangeText={set('pax')} keyboardType="number-pad" />
          <Field label="Large suitcases" value={f.large} onChangeText={set('large')} keyboardType="number-pad" />
          <Field label="Cabin bags" value={f.cabin} onChangeText={set('cabin')} keyboardType="number-pad" />
          <SectionTitle>Customer</SectionTitle>
          <Field label="Name *" value={f.name} onChangeText={set('name')} />
          <Field label="Email *" value={f.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" />
          <Field label="Phone *" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
          <Chips options={[{ value: 'phone', label: 'Phone' }, { value: 'email', label: 'Email' }, { value: 'whatsapp', label: 'WhatsApp' }, { value: 'walk_in', label: 'In person' }]} value={f.source} onChange={set('source')} />
          <Chips options={[{ value: 'no', label: 'Terms not confirmed' }, { value: 'yes', label: 'Customer accepted the terms and privacy notice' }]} value={f.terms ? 'yes' : 'no'} onChange={(v) => set('terms')(v === 'yes')} />
          <Btn title="Create booking" loading={act.busy === 'create'} disabled={!ok} onPress={submit} />
        </>
      )}
    </AdminScreen>
  );
}
