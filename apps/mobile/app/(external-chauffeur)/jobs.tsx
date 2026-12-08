import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TextInput, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { EmptyState } from '../../src/components/EmptyState';
import { api } from '../../src/api/client';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { newEventId } from '../../src/storage/chauffeurOffline';
import { ExternalJobActions } from '../../src/components/ExternalJobActions';

interface MyJob {
  id: string;
  serviceType: string;
  pickupAddress: string;
  dropoffAddress: string;
  pickupAt: string;
  passengers: number;
  commitmentStatus: string;
  vehicleName?: string;
  agreedSupplierFeePence?: number | null;
  passengerDetails?: { name?: string; phone?: string };
  driver?: string | null;
  vehicleRegistration?: string | null;
  rideStatus?: string;
  cancelled?: boolean;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Jobs awarded to this supplier. Only here do the full address and passenger details appear. */
export default function ExternalJobsScreen() {
  const [jobs, setJobs] = useState<MyJob[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [collecting, setCollecting] = useState<string | null>(null);
  const [info, setInfo] = useState<any | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'cash' | 'card_terminal' | 'bank_transfer'>('cash');
  const [receipt, setReceipt] = useState('');
  const [busy, setBusy] = useState(false);

  // How much is actually left to collect: never the full fare again after a deposit.
  const openCollect = async (jobId: string) => {
    setCollecting(jobId); setInfo(null); setAmount(''); setReceipt('');
    try {
      const i = await api.request<any>(`/collections/jobs/${jobId}`);
      setInfo(i);
      if (i.dueToCollectPence) setAmount((i.dueToCollectPence / 100).toFixed(2));
    } catch (e: any) {
      Alert.alert('Collections', e?.message || 'Could not load what is left to collect.');
      setCollecting(null);
    }
  };

  const declare = async (jobId: string) => {
    const pence = Math.round(Number(amount) * 100);
    if (!Number.isFinite(pence) || pence <= 0) { Alert.alert('Amount', 'Enter the amount the customer gave you.'); return; }
    setBusy(true);
    try {
      await api.request(`/collections/jobs/${jobId}`, {
        method: 'POST',
        body: JSON.stringify({ amount_pence: pence, method, client_event_id: newEventId(), receipt_reference: receipt || undefined })
      });
      Alert.alert('Recorded', 'Comfort Chauffeurs will check this. It is counted once it has been verified.');
      setCollecting(null);
    } catch (e: any) {
      Alert.alert('Could not record', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const load = useCallback(async () => {
    try {
      setJobs(await api.request<MyJob[]>('/external-chauffeur/jobs'));
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load your jobs.');
    } finally {
      setRefreshing(false); setLoaded(true);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="My Jobs" subtitle="Jobs awarded to you" />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.gold} onRefresh={() => { setRefreshing(true); load(); }} />}
      >
        {!loaded && !error && <ActivityIndicator color={colors.gold} size="large" style={{ marginTop: 40 }} accessibilityLabel="Loading" />}
        {!!error && <Text style={styles.error}>{error}</Text>}
        {loaded && !error && jobs.length === 0 && (
          <EmptyState title="No jobs yet" description="Jobs you win from Available Jobs appear here with the full details." icon="📋" />
        )}
        {jobs.map((j) => (
          <View key={j.id} style={styles.card}>
            <Text style={styles.time}>{when(j.pickupAt)}</Text>
            <Text style={styles.route}>{j.pickupAddress} › {j.dropoffAddress}</Text>
            <Text style={styles.meta}>{j.vehicleName || 'Vehicle'} • {j.passengers} pax • {String(j.commitmentStatus).replace(/_/g, ' ')}</Text>
            {!!j.passengerDetails?.name && <Text style={styles.meta}>Passenger: {j.passengerDetails.name} {j.passengerDetails.phone || ''}</Text>}
            {j.agreedSupplierFeePence != null && <Text style={styles.fee}>Agreed fee £{(j.agreedSupplierFeePence / 100).toFixed(2)}</Text>}
            {!!j.vehicleRegistration && <Text style={styles.meta}>Driving: {j.vehicleRegistration} • {String(j.rideStatus || 'planned').replace(/_/g, ' ')}</Text>}
            <ExternalJobActions job={j} onChanged={load} />
            {collecting !== j.id ? (
              <TouchableOpacity onPress={() => openCollect(j.id)} accessibilityRole="button"><Text style={styles.link}>Customer paid me directly</Text></TouchableOpacity>
            ) : !info ? (
              <Text style={styles.meta}>Checking what is left to collect...</Text>
            ) : (
              <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
                <Text style={styles.meta}>{info.message}</Text>
                {info.dueToCollectPence > 0 && (
                  <>
                    <TextInput style={styles.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Amount received (£)" placeholderTextColor={colors.textSecondary} />
                    <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
                      {(['cash', 'card_terminal', 'bank_transfer'] as const).map((m) => (
                        <TouchableOpacity key={m} onPress={() => setMethod(m)} style={[styles.chip, method === m && styles.chipOn]}>
                          <Text style={[styles.chipText, method === m && { color: colors.gold }]}>{m === 'card_terminal' ? 'My card machine' : m === 'bank_transfer' ? 'Bank transfer' : 'Cash'}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    <TextInput style={styles.input} value={receipt} onChangeText={setReceipt} placeholder="Receipt number (optional)" placeholderTextColor={colors.textSecondary} />
                    <PrimaryButton title={busy ? 'SENDING...' : 'RECORD MONEY RECEIVED'} onPress={() => declare(j.id)} disabled={busy} />
                  </>
                )}
                <TouchableOpacity onPress={() => setCollecting(null)}><Text style={styles.link}>Close</Text></TouchableOpacity>
              </View>
            )}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.charcoal },
  content: { padding: spacing.gutter, gap: spacing.md },
  card: { backgroundColor: colors.charcoalCard, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: layout.cardBorderRadius, padding: spacing.md },
  time: { color: colors.white, fontSize: typography.fontSize.body, fontWeight: '700', marginBottom: 2 },
  route: { color: colors.textSecondary, fontSize: typography.fontSize.sm, marginBottom: spacing.xs },
  meta: { color: colors.gold, fontSize: typography.fontSize.xs, marginBottom: 2 },
  fee: { color: '#81C784', fontSize: typography.fontSize.sm, fontWeight: '700', marginTop: spacing.xs },
  error: { color: '#F87171' },
  link: { color: colors.gold, fontSize: 13, fontWeight: '700', marginTop: spacing.sm },
  input: { backgroundColor: colors.charcoalSurface, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 6, color: colors.white, padding: spacing.sm },
  chip: { borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 16, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  chipOn: { borderColor: colors.gold, backgroundColor: 'rgba(215,182,93,0.15)' },
  chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' }
});
