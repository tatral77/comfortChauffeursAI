import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { EmptyState } from '../../src/components/EmptyState';
import { api } from '../../src/api/client';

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
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Jobs awarded to this supplier. Only here do the full address and passenger details appear. */
export default function ExternalJobsScreen() {
  const [jobs, setJobs] = useState<MyJob[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setJobs(await api.request<MyJob[]>('/external-chauffeur/jobs'));
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load your jobs.');
    } finally {
      setRefreshing(false);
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
        {!!error && <Text style={styles.error}>{error}</Text>}
        {!error && jobs.length === 0 && (
          <EmptyState title="No jobs yet" description="Jobs you win from Available Jobs appear here with the full details." icon="📋" />
        )}
        {jobs.map((j) => (
          <View key={j.id} style={styles.card}>
            <Text style={styles.time}>{when(j.pickupAt)}</Text>
            <Text style={styles.route}>{j.pickupAddress} › {j.dropoffAddress}</Text>
            <Text style={styles.meta}>{j.vehicleName || 'Vehicle'} • {j.passengers} pax • {String(j.commitmentStatus).replace(/_/g, ' ')}</Text>
            {!!j.passengerDetails?.name && <Text style={styles.meta}>Passenger: {j.passengerDetails.name} {j.passengerDetails.phone || ''}</Text>}
            {j.agreedSupplierFeePence != null && <Text style={styles.fee}>Agreed fee £{(j.agreedSupplierFeePence / 100).toFixed(2)}</Text>}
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
  error: { color: '#F87171' }
});
