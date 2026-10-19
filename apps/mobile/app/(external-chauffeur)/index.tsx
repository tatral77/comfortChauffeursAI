import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, Alert, ActivityIndicator } from 'react-native';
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
}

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

  const accept = async (o: Opportunity) => {
    setBusy(o.id);
    try {
      const res = await api.request<{ status: string; message?: string }>(`/supplier/opportunities/${o.id}/accept`, { method: 'POST' });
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
            <Text style={styles.note}>Full address and passenger details are shared once the job is yours.</Text>

            {o.mode === 'fixed_rate' ? (
              <>
                <View style={styles.payoutRow}>
                  <Text style={styles.payoutLabel}>OFFERED PAYOUT</Text>
                  <Text style={styles.payoutValue}>{o.offeredSupplierPricePence != null ? gbp(o.offeredSupplierPricePence) : '-'}</Text>
                </View>
                {o.myResponse === 'submitted' ? (
                  <Text style={styles.pending}>Accepted. Waiting for approval.</Text>
                ) : (
                  <PrimaryButton
                    title={busy === o.id ? 'SENDING...' : o.acceptanceMethod === 'first_accept' ? 'ACCEPT THIS JOB' : 'ACCEPT (NEEDS APPROVAL)'}
                    onPress={() => accept(o)}
                    disabled={busy !== null}
                    style={styles.acceptBtn}
                  />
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
                <Text style={styles.pending}>This job needs a price quotation. Submitting quotations arrives in the next update; use the website for now.</Text>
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
  error: { color: '#F87171' }
});
