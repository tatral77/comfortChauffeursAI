import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, Alert, ActivityIndicator, TextInput, TouchableOpacity, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { EmptyState } from '../../src/components/EmptyState';
import { useAuth } from '../../src/auth/AuthContext';
import { api } from '../../src/api/client';

interface Opportunity {
  id: string;
  reference: string;
  mode: 'fixed_rate' | 'request_for_quotation' | 'target_price';
  acceptanceMethod: string;
  offeredSupplierPricePence: number | null;
  targetPricePence: number | null;
  deadline: string | null;
  bookingType: string;
  vehicle?: { name?: string; category?: string; group?: string };
  pickupArea: string;
  destinationArea: string;
  pickupAt: string;
  estimatedDurationMinutes?: number;
  passengers: number;
  largeSuitcases: number;
  cabinBags: number;
  instructions?: string | null;
  customerPaymentCollector?: string;
  myResponse?: string | null;
  includedCharges?: { congestionCharge?: boolean; parking?: boolean; tolls?: boolean };
}

const chargesText = (c?: Opportunity['includedCharges']) => {
  const names = [c?.congestionCharge && 'congestion charge', c?.parking && 'parking fees', c?.tolls && 'tolls'].filter(Boolean) as string[];
  return names.length ? `Included in this rate (not paid on top): ${names.join(', ')}.` : 'Nothing extra is included: congestion charge, parking and tolls are paid back when approved.';
};

interface AssignedCard {
  id: string;
  reference: string;
  message: string;
  awardedToYou: boolean;
  pickupArea?: string;
  destinationArea?: string;
  pickupAt?: string;
  visibleUntil: string;
}

const gbp = (pence: number) => `£${(pence / 100).toFixed(2)}`;
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Jobs offered to this supplier. The list refreshes every 20 seconds while the screen is open, so a job that has been
 * awarded to someone else leaves "Available" and shows a temporary "Assigned" card. Accepting always needs a live
 * connection: nothing is queued for later, so an offline phone can never accept a job that has since been awarded.
 */
export default function ExternalOffersScreen() {
  const { user } = useAuth();
  const [available, setAvailable] = useState<Opportunity[]>([]);
  const [assigned, setAssigned] = useState<AssignedCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Quotation form (request-for-quotation and target-price jobs)
  const [quoting, setQuoting] = useState<string | null>(null);
  const [opts, setOpts] = useState<{ vehicles: Array<{ id: string; registration: string; make: string; model: string }> } | null>(null);
  const [price, setPrice] = useState('');
  const [vat, setVat] = useState<'not_registered' | 'registered'>('not_registered');
  const [vehicleId, setVehicleId] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [waiting, setWaiting] = useState('');
  const [conditions, setConditions] = useState('');
  const [notes, setNotes] = useState('');

  // Fixed-rate apply: vehicle, then accept the published rate or propose another
  const [applying, setApplying] = useState<string | null>(null);
  const [counterOn, setCounterOn] = useState(false);
  const [counterPrice, setCounterPrice] = useState('');
  const [counterReason, setCounterReason] = useState('');

  const load = useCallback(async (quiet = false) => {
    try {
      const data = await api.request<{ available: Opportunity[]; recentlyAssigned: AssignedCard[] }>('/supplier/opportunities');
      setAvailable(data.available || []);
      setAssigned(data.recentlyAssigned || []);
      setError('');
    } catch (e: any) {
      if (!quiet) setError(e?.message || 'Could not load jobs. Check your connection.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      timer.current = setInterval(() => load(true), 20000);
      return () => {
        if (timer.current) clearInterval(timer.current);
      };
    }, [load])
  );

  const openApply = async (o: Opportunity) => {
    setApplying(o.id); setCounterOn(false); setCounterPrice(''); setCounterReason(''); setOpts(null);
    try {
      const r = await api.request<{ vehicles: Array<{ id: string; registration: string; make: string; model: string }> }>(`/supplier/opportunities/${o.id}/options`);
      setOpts(r);
      setVehicleId(r.vehicles[0]?.id || '');
    } catch (e: any) {
      Alert.alert('Could not load your vehicles', e?.message || 'Check your connection.');
      setApplying(null);
    }
  };

  const sendCounter = async (o: Opportunity) => {
    const pence = Math.round(Number(counterPrice) * 100);
    setBusy(o.id);
    try {
      await api.request(`/supplier/opportunities/${o.id}/quotation`, {
        method: 'PUT',
        body: JSON.stringify({ net_price_pence: pence, vat_status: 'not_registered', proposed_vehicle_id: vehicleId || undefined, availability_confirmed: true, notes: counterReason || undefined })
      });
      Alert.alert('Proposal sent', `You proposed ${gbp(pence)}. The office will accept it or choose another chauffeur.`);
      setApplying(null);
    } catch (e: any) {
      Alert.alert('Could not send', String(e?.message || 'Check your connection.'));
    } finally {
      setBusy(null);
      load(true);
    }
  };

  const accept = async (o: Opportunity) => {
    setBusy(o.id);
    try {
      const res = await api.request<{ status: string; message?: string }>(`/supplier/opportunities/${o.id}/accept`, { method: 'POST', body: JSON.stringify({ vehicle_id: vehicleId || undefined }) });
      setApplying(null);
      Alert.alert(res.status === 'awarded' ? 'Job awarded' : 'Accepted', res.message || 'Done.');
    } catch (e: any) {
      const text = String(e?.message || '');
      Alert.alert(
        'Could not accept',
        /network|fetch|connection|timeout/i.test(text)
          ? 'You need a connection to accept a job. Nothing was sent.'
          : text || 'This job may no longer be available.'
      );
    } finally {
      setBusy(null);
      load(true);
    }
  };

  const openQuote = async (o: Opportunity) => {
    setQuoting(o.id);
    setPrice(''); setVat('not_registered'); setConfirmed(false); setWaiting(''); setConditions(''); setNotes(''); setOpts(null);
    try {
      const r = await api.request<{ vehicles: Array<{ id: string; registration: string; make: string; model: string }> }>(`/supplier/opportunities/${o.id}/options`);
      setOpts(r);
      setVehicleId(r.vehicles[0]?.id || '');
    } catch (e: any) {
      Alert.alert('Could not load your vehicles', e?.message || 'Check your connection.');
      setQuoting(null);
    }
  };

  const netPence = price.trim() === '' ? NaN : Math.round(Number(price) * 100);
  const vatPence = vat === 'registered' && Number.isFinite(netPence) ? Math.round((netPence * 20) / 100) : 0;

  const sendQuote = async (o: Opportunity) => {
    setBusy(o.id);
    try {
      const r = await api.request<{ totalPricePence: number; revision: number }>(`/supplier/opportunities/${o.id}/quotation`, {
        method: 'PUT',
        body: JSON.stringify({
          net_price_pence: netPence,
          vat_status: vat,
          proposed_vehicle_id: vehicleId || undefined,
          availability_confirmed: confirmed,
          included_waiting_minutes: waiting === '' ? undefined : Number(waiting),
          additional_charge_conditions: conditions || undefined,
          notes: notes || undefined
        })
      });
      Alert.alert('Quotation sent', `${gbp(r.totalPricePence)} including VAT. You can change it until the job is awarded.`);
      setQuoting(null);
    } catch (e: any) {
      const text = String(e?.message || '');
      Alert.alert('Could not send', /network|fetch|connection|timeout/i.test(text) ? 'You need a connection to send a quotation. Nothing was sent.' : text);
    } finally {
      setBusy(null);
      load(true);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="Available Jobs" subtitle={`Partner: ${user?.fullName || 'Supplier'}`} showRoleBadge />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.gold} onRefresh={() => { setRefreshing(true); load(); }} />}
      >
        {loading && <ActivityIndicator color={colors.gold} />}
        {!!error && <Text style={styles.error}>{error}</Text>}

        {!loading && !error && available.length === 0 && assigned.length === 0 && (
          <EmptyState
            title="No jobs available"
            description="Jobs for your approved vehicles appear here. Pull down to refresh."
            icon="✦"
          />
        )}

        {available.map((o) => (
          <View key={o.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.ref}>{o.reference}</Text>
              <Text style={styles.mode}>
                {o.mode === 'fixed_rate' ? 'FIXED RATE' : o.mode === 'target_price' ? 'QUOTE (TARGET)' : 'QUOTE'}
              </Text>
            </View>
            <Text style={styles.time}>{when(o.pickupAt)}</Text>
            <Text style={styles.route}>{o.pickupArea} › {o.destinationArea}</Text>
            <Text style={styles.vehicle}>{o.vehicle?.name || o.vehicle?.category || 'Chauffeur vehicle'} • {o.passengers} pax • {o.largeSuitcases} large bags</Text>
            {!!o.estimatedDurationMinutes && <Text style={styles.meta}>About {Math.round(o.estimatedDurationMinutes / 60 * 10) / 10} hours</Text>}
            {!!o.instructions && <Text style={styles.meta}>{o.instructions}</Text>}
            <Text style={styles.meta}>Customer pays: {o.customerPaymentCollector === 'supplier' ? 'you collect' : o.customerPaymentCollector === 'company' ? 'Comfort Chauffeurs collects' : 'to be confirmed'}</Text>
            {!!o.deadline && <Text style={styles.meta}>Closes {when(o.deadline)}</Text>}
            <Text style={[styles.meta, { color: '#FBBF24' }]}>{chargesText(o.includedCharges)}</Text>
            <Text style={styles.note}>Full address and passenger details are shared once the job is yours.</Text>

            {o.mode === 'fixed_rate' ? (
              <>
                <View style={styles.payoutRow}>
                  <Text style={styles.payoutLabel}>OFFERED PAYOUT</Text>
                  <Text style={styles.payoutValue}>{o.offeredSupplierPricePence != null ? gbp(o.offeredSupplierPricePence) : '-'}</Text>
                </View>
                {applying !== o.id ? (
                  o.myResponse === 'submitted' || o.myResponse === 'revised' ? (
                    <>
                      <Text style={styles.pending}>Applied. Waiting for the office.</Text>
                      <PrimaryButton title="CHANGE MY APPLICATION" onPress={() => openApply(o)} disabled={busy !== null} style={styles.acceptBtn} />
                    </>
                  ) : (
                    <PrimaryButton title="APPLY FOR THIS JOB" onPress={() => openApply(o)} disabled={busy !== null} style={styles.acceptBtn} />
                  )
                ) : !opts ? (
                  <ActivityIndicator color={colors.gold} />
                ) : (
                  <View style={{ gap: spacing.sm }}>
                    <Text style={styles.meta}>Vehicle you will drive</Text>
                    {opts.vehicles.length === 0 && <Text style={styles.error}>No approved vehicle fits this job.</Text>}
                    <View style={styles.chipRow}>
                      {opts.vehicles.map((v) => (
                        <TouchableOpacity key={v.id} onPress={() => setVehicleId(v.id)} style={[styles.chip, vehicleId === v.id && styles.chipOn]}>
                          <Text style={[styles.chipText, vehicleId === v.id && styles.chipTextOn]}>{v.registration} {v.make} {v.model}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    {!counterOn ? (
                      <>
                        <PrimaryButton
                          title={busy === o.id ? 'SENDING...' : `ACCEPT ${o.offeredSupplierPricePence != null ? gbp(o.offeredSupplierPricePence) : ''}${o.acceptanceMethod === 'first_accept' ? '' : ' (NEEDS APPROVAL)'}`}
                          onPress={() => accept(o)}
                          disabled={busy !== null || !vehicleId}
                          style={styles.acceptBtn}
                        />
                        <TouchableOpacity onPress={() => setCounterOn(true)}><Text style={[styles.meta, { textAlign: 'center', color: colors.gold }]}>Propose a different rate</Text></TouchableOpacity>
                      </>
                    ) : (
                      <>
                        <Text style={styles.meta}>Your rate (£)</Text>
                        <TextInput style={styles.input} value={counterPrice} onChangeText={setCounterPrice} keyboardType="decimal-pad" placeholder="150.00" placeholderTextColor={colors.textSecondary} />
                        <TextInput style={styles.input} value={counterReason} onChangeText={setCounterReason} placeholder="Why this rate (optional)" placeholderTextColor={colors.textSecondary} />
                        <PrimaryButton title={busy === o.id ? 'SENDING...' : 'SEND MY PROPOSAL'} onPress={() => sendCounter(o)} disabled={busy !== null || !vehicleId || !(Number(counterPrice) > 0)} style={styles.acceptBtn} />
                        <TouchableOpacity onPress={() => setCounterOn(false)}><Text style={[styles.meta, { textAlign: 'center' }]}>Back to the published rate</Text></TouchableOpacity>
                      </>
                    )}
                    <TouchableOpacity onPress={() => setApplying(null)}><Text style={[styles.meta, { textAlign: 'center' }]}>Cancel</Text></TouchableOpacity>
                  </View>
                )}
              </>
            ) : (
              <>
                {o.mode === 'target_price' && o.targetPricePence != null && (
                  <View style={styles.payoutRow}>
                    <Text style={styles.payoutLabel}>TARGET PRICE</Text>
                    <Text style={styles.payoutValue}>{gbp(o.targetPricePence)}</Text>
                  </View>
                )}
                {!!o.myResponse && <Text style={styles.pending}>Your quotation is in ({o.myResponse}). You can change it until the job is awarded.</Text>}
                {quoting !== o.id ? (
                  <PrimaryButton title={o.myResponse ? 'CHANGE MY QUOTATION' : 'SEND A QUOTATION'} onPress={() => openQuote(o)} disabled={busy !== null} style={styles.acceptBtn} />
                ) : !opts ? (
                  <ActivityIndicator color={colors.gold} />
                ) : (
                  <View style={{ gap: spacing.sm }}>
                    <Text style={styles.meta}>Your price before VAT (£)</Text>
                    <TextInput style={styles.input} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="150.00" placeholderTextColor={colors.textSecondary} />
                    <View style={styles.chipRow}>
                      {(['not_registered', 'registered'] as const).map((v) => (
                        <TouchableOpacity key={v} onPress={() => setVat(v)} style={[styles.chip, vat === v && styles.chipOn]}>
                          <Text style={[styles.chipText, vat === v && styles.chipTextOn]}>{v === 'registered' ? 'VAT registered (+20%)' : 'Not VAT registered'}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    {Number.isFinite(netPence) && netPence > 0 && <Text style={styles.payoutValue}>Total including VAT: {gbp(netPence + vatPence)}</Text>}
                    <Text style={styles.meta}>Vehicle</Text>
                    <View style={styles.chipRow}>
                      {opts.vehicles.map((v) => (
                        <TouchableOpacity key={v.id} onPress={() => setVehicleId(v.id)} style={[styles.chip, vehicleId === v.id && styles.chipOn]}>
                          <Text style={[styles.chipText, vehicleId === v.id && styles.chipTextOn]}>{v.registration}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    <TextInput style={styles.input} value={waiting} onChangeText={setWaiting} keyboardType="number-pad" placeholder="Waiting minutes included" placeholderTextColor={colors.textSecondary} />
                    <TextInput style={styles.input} value={conditions} onChangeText={setConditions} placeholder="Extra charges that could apply" placeholderTextColor={colors.textSecondary} />
                    <TextInput style={styles.input} value={notes} onChangeText={setNotes} placeholder="Notes" placeholderTextColor={colors.textSecondary} />
                    <View style={styles.rowBetween}>
                      <Text style={[styles.meta, { flex: 1 }]}>I confirm I am available for this job</Text>
                      <Switch value={confirmed} onValueChange={setConfirmed} />
                    </View>
                    <PrimaryButton title={busy === o.id ? 'SENDING...' : 'SEND QUOTATION'} onPress={() => sendQuote(o)} disabled={busy !== null || !confirmed || !(netPence > 0)} style={styles.acceptBtn} />
                    <TouchableOpacity onPress={() => setQuoting(null)}><Text style={[styles.meta, { textAlign: 'center' }]}>Cancel</Text></TouchableOpacity>
                  </View>
                )}
              </>
            )}
          </View>
        ))}

        {assigned.length > 0 && <Text style={styles.section}>RECENTLY ASSIGNED</Text>}
        {assigned.map((c) => (
          <View key={c.id} style={[styles.card, styles.assignedCard]}>
            <View style={styles.rowBetween}>
              <Text style={styles.ref}>{c.reference}</Text>
              <Text style={styles.assignedPill}>ASSIGNED</Text>
            </View>
            {!!c.pickupAt && <Text style={styles.time}>{when(c.pickupAt)}</Text>}
            {!!c.pickupArea && <Text style={styles.route}>{c.pickupArea} › {c.destinationArea}</Text>}
            <Text style={styles.meta}>{c.message}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.charcoal },
  content: { padding: spacing.gutter, gap: spacing.md },
  card: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md
  },
  assignedCard: { opacity: 0.8, borderColor: colors.textSecondary },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs },
  ref: { color: colors.gold, fontSize: typography.fontSize.xs, fontWeight: '700' },
  mode: { color: colors.textSecondary, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  assignedPill: { color: colors.textSecondary, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  time: { color: colors.white, fontSize: typography.fontSize.body, fontWeight: '700', marginBottom: 2 },
  route: { color: colors.textSecondary, fontSize: typography.fontSize.sm, marginBottom: spacing.xs },
  vehicle: { color: colors.gold, fontSize: typography.fontSize.xs, marginBottom: spacing.xs },
  meta: { color: colors.textSecondary, fontSize: typography.fontSize.xs, marginBottom: 2 },
  note: { color: colors.textSecondary, fontSize: 11, fontStyle: 'italic', marginTop: spacing.xs, marginBottom: spacing.sm },
  payoutRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.charcoalSurface,
    padding: spacing.sm,
    borderRadius: 4,
    marginBottom: spacing.md
  },
  payoutLabel: { color: colors.textSecondary, fontSize: 10, fontWeight: '700' },
  payoutValue: { color: '#81C784', fontSize: typography.fontSize.body, fontWeight: '700' },
  pending: { color: colors.gold, fontSize: typography.fontSize.xs, fontWeight: '600' },
  acceptBtn: { width: '100%' },
  section: { color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1.5, marginTop: spacing.md },
  error: { color: '#F87171' },
  input: { backgroundColor: colors.charcoalSurface, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 6, color: colors.white, padding: spacing.sm },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 16, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  chipOn: { borderColor: colors.gold, backgroundColor: 'rgba(215,182,93,0.15)' },
  chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  chipTextOn: { color: colors.gold }
});
