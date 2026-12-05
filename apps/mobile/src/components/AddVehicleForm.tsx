import React, { useEffect, useState } from 'react';
import { Linking, Text, TouchableOpacity, View } from 'react-native';
import { Btn, Card, Field, Notice, money, errMessage } from '../admin/ui';
import { colors, spacing } from '../theme/tokens';
import { WEB_BASE_URL } from './FareCard';

type Body = Record<string, unknown>;

/**
 * Add another vehicle to a booking, for staff and for customers. Vehicles are listed without photos; choose passengers, luggage
 * and child seats, see the extra fare for the same journey, then add it. What is owed (an earlier unpaid balance included) is
 * paid with one secure card link and the receipt is emailed.
 */
export function AddVehicleForm({ mode, loadVehicles, submit, onDone }: {
  mode: 'admin' | 'customer';
  loadVehicles: () => Promise<any[]>;
  submit: (body: Body) => Promise<any>;
  onDone: () => void;
}) {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [slug, setSlug] = useState('');
  const [f, setF] = useState({ pax: '1', large: '0', cabin: '0', child: '0', reason: '' });
  const [fare, setFare] = useState<any | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState<any | null>(null);
  useEffect(() => { loadVehicles().then((v) => setVehicles((v || []).filter((x: any) => x.active !== false))).catch(() => setVehicles([])); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const chosen = vehicles.find((v) => v.slug === slug);
  const body = (preview: boolean): Body => ({
    vehicle_slug: slug, passengers: Number(f.pax) || 1, large_suitcases: Number(f.large) || 0, cabin_bags: Number(f.cabin) || 0, child_seats: Math.min(2, Number(f.child) || 0),
    reason: f.reason.trim() || undefined, preview, send_payment_link: true
  });
  const maxLarge: number | null = chosen?.maxLargeSuitcases ?? null;
  const maxCabin: number | null = chosen?.maxCabinBags ?? null;
  const clamp = (v: string, max: number | null) => (max != null && Number(v) > max ? String(max) : v);
  const set = (patch: Partial<typeof f>) => { setF({ ...f, large: clamp(patch.large ?? f.large, maxLarge), cabin: clamp(patch.cabin ?? f.cabin, maxCabin), ...patch, ...(patch.large !== undefined ? { large: clamp(patch.large, maxLarge) } : {}), ...(patch.cabin !== undefined ? { cabin: clamp(patch.cabin, maxCabin) } : {}) }); setFare(null); setError(''); };
  const run = async (key: string, preview: boolean) => {
    setBusy(key); setError('');
    try {
      const r = await submit(body(preview));
      if (preview) setFare(r); else { setDone(r); onDone(); }
    } catch (e) { setError(errMessage(e)); } finally { setBusy(''); }
  };

  if (done) {
    return (
      <Card>
        <Text style={{ color: colors.gold, fontWeight: '700' }}>Vehicle added</Text>
        <Text style={{ color: colors.white }}>{done.fare ? `Extra fare ${money(done.farePence)} including VAT. ` : `${done.fareProblem || 'No fare was added.'} `}Now due: {money(done.outstandingPence)}.</Text>
        {!!done.paymentUrl && mode === 'customer' && <Btn title="Pay now" onPress={() => Linking.openURL(`${WEB_BASE_URL}${done.paymentUrl}`)} />}
        {!!done.paymentUrl && mode === 'admin' && <Text style={{ color: colors.textSecondary, fontSize: 12 }}>A payment link was emailed to the customer.</Text>}
      </Card>
    );
  }

  return (
    <Card>
      <Text style={{ color: colors.gold, fontWeight: '700' }}>{mode === 'admin' ? 'Add another vehicle' : 'Need another vehicle?'}</Text>
      <Text style={{ color: colors.textSecondary, fontSize: 12 }}>The same journey. The fare comes from the vehicle's own rates and is added to the booking.</Text>
      {vehicles.length === 0 && <Text style={{ color: colors.textSecondary }}>Loading vehicles...</Text>}
      {vehicles.map((v: any) => (
        <TouchableOpacity key={v.slug} onPress={() => { setSlug(v.slug); setFare(null); setError(''); setF((p) => ({ ...p, large: clamp(p.large, v.maxLargeSuitcases ?? null), cabin: clamp(p.cabin, v.maxCabinBags ?? null) })); }} accessibilityRole="button" accessibilityState={{ selected: slug === v.slug }}
          style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm, padding: 12, borderWidth: 1, borderRadius: 8, borderColor: slug === v.slug ? colors.gold : colors.charcoalBorder, backgroundColor: slug === v.slug ? 'rgba(215,182,93,0.12)' : 'transparent' }}>
          <Text style={{ color: colors.white, fontWeight: '600', flexShrink: 1 }}>{v.displayName || v.slug}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{v.publishedSeatLabel || (v.verifiedPassengerCapacity ? `${v.verifiedPassengerCapacity} passengers` : '')}{v.publishedBagLabel ? ` · ${v.publishedBagLabel}` : ''}</Text>
        </TouchableOpacity>
      ))}
      {!!slug && (
        <>
          <Field label={`Passengers${chosen?.verifiedPassengerCapacity ? ` (up to ${chosen.verifiedPassengerCapacity})` : ''}`} value={f.pax} onChangeText={(x) => set({ pax: x })} keyboardType="number-pad" />
          <Field label={`Large luggage${maxLarge != null ? ` (up to ${maxLarge})` : ''}`} value={f.large} onChangeText={(x) => set({ large: x })} keyboardType="number-pad" />
          <Field label={`Cabin bags${maxCabin != null ? ` (up to ${maxCabin})` : ''}`} value={f.cabin} onChangeText={(x) => set({ cabin: x })} keyboardType="number-pad" />
          <Field label="Child seats (0 to 2)" value={f.child} onChangeText={(x) => set({ child: x })} keyboardType="number-pad" />
          {mode === 'admin' && <Field label="Reason *" value={f.reason} onChangeText={(x) => set({ reason: x })} />}
        </>
      )}
      {fare && (
        <View style={{ borderWidth: 1, borderColor: colors.gold, borderRadius: 8, padding: 10 }}>
          {fare.fare ? (
            <>
              <Text style={{ color: colors.white }}>Extra fare for the {fare.vehicle}: {money(fare.fare.totalPence)} incl. VAT</Text>
              {fare.alreadyOwedPence > 0 && <Text style={{ color: colors.white }}>Already unpaid: {money(fare.alreadyOwedPence)}</Text>}
              <Text style={{ color: colors.gold, fontWeight: '700' }}>Total to pay: {money(fare.totalToPayPence)}</Text>
            </>
          ) : <Text style={{ color: colors.white }}>{fare.fareProblem}</Text>}
        </View>
      )}
      {!!error && <Notice type="error" text={error} />}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Btn title="Show fare" variant="secondary" disabled={!slug} loading={busy === 'p'} onPress={() => run('p', true)} />
        <Btn title={mode === 'customer' ? 'Add and pay' : 'Add vehicle'} disabled={!slug || (mode === 'admin' && f.reason.trim().length < 5)} loading={busy === 'a'} onPress={() => run('a', false)} />
      </View>
    </Card>
  );
}
