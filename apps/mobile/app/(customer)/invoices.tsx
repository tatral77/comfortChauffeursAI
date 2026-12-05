import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { EmptyState } from '../../src/components/EmptyState';
import { StatusChip } from '../../src/components/StatusChip';
import { api } from '../../src/api/client';

const gbp = (pence: unknown) => `£${(Number(pence || 0) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

/** VAT invoices, then payments with receipt numbers and refunds per booking (as on the website's Invoices & Receipts). */
export default function CustomerInvoicesScreen() {
  const router = useRouter();
  const [invoices, setInvoices] = useState<any[]>([]);
  const [payments, setPayments] = useState<Array<{ reference: string; data: any }>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const inv = await api.getCustomerInvoices().catch(() => [] as any[]);
      setInvoices(Array.isArray(inv) ? inv : []);
      const bookings = await api.getCustomerBookings().catch(() => [] as any[]);
      const refs = (Array.isArray(bookings) ? bookings : []).map((b: any) => b.publicReference).filter(Boolean).slice(0, 12);
      const results = await Promise.all(refs.map(async (reference: string) => {
        try { return { reference, data: await api.getCustomerBookingPayments(reference) }; } catch { return null; }
      }));
      setPayments(results.filter((r): r is { reference: string; data: any } => !!r && ((r.data?.payments?.length || 0) + (r.data?.refunds?.length || 0) > 0)));
    } catch (e: any) {
      setError(e?.message || 'Could not load your invoices.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="Invoices & Payments" subtitle="VAT invoices, receipts and refunds" onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.gold} />}
      >
        {loading ? (
          <View style={styles.loader}><ActivityIndicator color={colors.gold} size="large" /><Text style={styles.loaderText}>Retrieving your invoices...</Text></View>
        ) : (
          <>
            {!!error && <Text style={styles.error}>{error}</Text>}
            <Text style={styles.section}>VAT INVOICES</Text>
            {invoices.length === 0 ? (
              <EmptyState title="No invoices issued" description="Invoices are issued automatically when a quotation is accepted or a payment is received." actionTitle="BACK" onAction={() => router.back()} />
            ) : invoices.map((inv: any) => (
              <View key={inv.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <View>
                    <Text style={styles.kicker}>INVOICE</Text>
                    <Text style={styles.title}>{inv.invoice_number}</Text>
                    <Text style={styles.sub}>Booking {inv.booking_reference || '—'} · issued {day(inv.issued_at)}</Text>
                  </View>
                  <StatusChip status={inv.status === 'partially_paid' ? 'pending' : inv.status === 'paid' ? 'completed' : 'active'} label={String(inv.status || '').replace(/_/g, ' ')} />
                </View>
                <View style={styles.divider} />
                <View style={styles.rowBetween}>
                  <Text style={styles.sub}>Total <Text style={styles.strong}>{gbp(inv.total_gross_pence)}</Text></Text>
                  <Text style={styles.sub}>Paid <Text style={[styles.strong, { color: '#34D399' }]}>{gbp(inv.paid_amount_pence)}</Text></Text>
                </View>
              </View>
            ))}

            {payments.length > 0 && <Text style={[styles.section, { marginTop: spacing.lg }]}>PAYMENTS & REFUNDS</Text>}
            {payments.map(({ reference, data }) => (
              <View key={reference} style={styles.card}>
                <Text style={styles.title}>{reference}</Text>
                {(data.payments || []).map((p: any, i: number) => (
                  <View key={`p${i}`} style={styles.line}>
                    <Text style={styles.sub}>{day(p.date)} · {p.method} payment{p.receiptNumber ? ` · ${p.receiptNumber}` : ''}</Text>
                    <Text style={styles.strong}>{gbp(p.amountPence)}</Text>
                  </View>
                ))}
                {(data.refunds || []).map((r: any, i: number) => (
                  <View key={`r${i}`} style={styles.line}>
                    <Text style={styles.sub}>{day(r.completedOn || r.requestedOn)} · Refund ({String(r.status || '').replace(/_/g, ' ')})</Text>
                    <Text style={[styles.strong, { color: '#FBBF24' }]}>-{gbp(r.amountPence)}</Text>
                  </View>
                ))}
                <View style={styles.divider} />
                <Text style={styles.sub}>
                  Paid {gbp(data.totalPaidPence)}{data.totalRefundedPence ? `, refunded ${gbp(data.totalRefundedPence)}, net ${gbp(data.netPaidPence)}` : ''}
                </Text>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.charcoal },
  content: { paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.xxxl },
  loader: { paddingVertical: spacing.xxxl, alignItems: 'center' },
  loaderText: { color: colors.textSecondary, fontSize: typography.fontSize.sm, marginTop: spacing.md },
  error: { color: '#F87171', marginBottom: spacing.md },
  section: { color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 2, marginBottom: spacing.sm },
  card: { backgroundColor: colors.charcoalCard, borderRadius: layout.cardBorderRadius, borderWidth: 1, borderColor: colors.charcoalBorder, padding: spacing.md, marginBottom: spacing.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm },
  kicker: { color: colors.gold, fontSize: 10, fontWeight: '700', letterSpacing: 1.5, marginBottom: 2 },
  title: { color: colors.white, fontFamily: typography.fontFamily.serif, fontSize: typography.fontSize.body, fontWeight: '700' },
  sub: { color: colors.textSecondary, fontSize: 12, marginTop: 2, flexShrink: 1 },
  strong: { color: colors.white, fontWeight: '700' },
  divider: { height: 1, backgroundColor: colors.charcoalBorder, marginVertical: spacing.sm },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.sm }
});
