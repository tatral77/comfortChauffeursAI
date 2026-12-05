import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, Pressable, Linking, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { api } from '../../src/api/client';

const gbp = (p: number) => `£${(Math.abs(p) / 100).toFixed(2)}`;

interface PayoutStatus { available: boolean; connected: boolean; payoutsEnabled: boolean; detailsSubmitted: boolean }

interface Account {
  position: string;
  netPositionPence: number;
  explanation: string;
  companyOwesSupplierPence: number;
  supplierOwesCompanyPence: number;
  awaitingVerification: { pence: number; count: number };
  disputed: { collectionsDisputedPence: number };
  overdue: { isOverdue: boolean; overduePence: number; overdueDays: number };
  hold: { reason: string } | null;
  pendingRequests: Array<{ reference: string; amountPence: number; dueAt: string | null; direction: string }>;
  statement: { lines: Array<{ entryId: string; date: string; type: string; description: string; bookingReference: string | null; companyOwesSupplierChangePence: number; runningNetPence: number; runningPosition: string }> };
}

/** The supplier's own account: what is owed which way, in plain words, with a statement that names each booking. */
export default function ExternalEarningsScreen() {
  const [acct, setAcct] = useState<Account | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [payout, setPayout] = useState<PayoutStatus | null>(null);
  const [payoutBusy, setPayoutBusy] = useState(false);

  async function managePayouts() {
    setPayoutBusy(true);
    try {
      const r = await api.request<{ url: string }>('/supplier/payouts/dashboard', { method: 'POST' });
      await Linking.openURL(r.url);
    } catch (e: any) {
      setError(e?.message || 'Could not open your payout account.');
    } finally {
      setPayoutBusy(false);
    }
  }

  async function setUpPayouts() {
    setPayoutBusy(true);
    try {
      const r = await api.request<{ url: string }>('/supplier/payouts/onboarding', { method: 'POST' });
      await Linking.openURL(r.url);
    } catch (e: any) {
      setError(e?.message || 'Could not open the payout setup.');
    } finally {
      setPayoutBusy(false);
    }
  }

  const load = useCallback(async () => {
    try {
      setAcct(await api.request<Account>('/supplier/account'));
      setError('');
      api.request<PayoutStatus>('/supplier/payouts/status').then(setPayout).catch(() => setPayout(null));
    } catch (e: any) {
      setError(e?.message || 'Could not load your account.');
    } finally {
      setRefreshing(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const owes = acct?.position === 'Supplier owes company';
  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="My Account" subtitle="What is owed, in both directions" />
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.gold} onRefresh={() => { setRefreshing(true); load(); }} />}>
        {!!error && <Text style={styles.error}>{error}</Text>}
        {acct && (
          <>
            <View style={[styles.balanceCard, owes && { borderColor: '#F59E0B' }]}>
              <Text style={styles.balancePre}>{acct.position.toUpperCase()}</Text>
              <Text style={[styles.balanceVal, owes && { color: '#FBBF24' }]}>{acct.netPositionPence === 0 ? '£0.00' : gbp(acct.netPositionPence)}</Text>
              <Text style={styles.balanceSub}>{acct.explanation}</Text>
            </View>
            {acct.hold && <View style={styles.warn}><Text style={styles.warnText}>Your account is on hold, so new jobs are paused: {acct.hold.reason}</Text></View>}
            {acct.overdue.isOverdue && <View style={styles.warn}><Text style={styles.warnText}>{gbp(acct.overdue.overduePence)} of customer money has been held for more than {acct.overdue.overdueDays} days. Please send it to Comfort Chauffeurs.</Text></View>}
            {acct.pendingRequests.map((r) => (
              <View key={r.reference} style={styles.warn}><Text style={styles.warnText}>{r.direction}: {gbp(r.amountPence)} ({r.reference}){r.dueAt ? `, by ${new Date(r.dueAt).toLocaleDateString('en-GB')}` : ''}</Text></View>
            ))}
            <View style={styles.row}><Text style={styles.k}>Earned, owed to you</Text><Text style={styles.v}>{gbp(acct.companyOwesSupplierPence)}</Text></View>
            <View style={styles.row}><Text style={styles.k}>Customer money you hold</Text><Text style={styles.v}>{gbp(acct.supplierOwesCompanyPence)}</Text></View>
            {acct.awaitingVerification.count > 0 && <View style={styles.row}><Text style={styles.k}>Waiting to be checked ({acct.awaitingVerification.count})</Text><Text style={styles.v}>{gbp(acct.awaitingVerification.pence)}</Text></View>}
            {acct.disputed.collectionsDisputedPence > 0 && <View style={styles.row}><Text style={styles.k}>Under dispute (not in the balance)</Text><Text style={styles.v}>{gbp(acct.disputed.collectionsDisputedPence)}</Text></View>}

            {payout?.available && (
              <View style={styles.line}>
                <Text style={styles.lineTitle}>Automatic payouts</Text>
                {payout.payoutsEnabled ? (
                  <>
                    <Text style={styles.k}>Set up. When Comfort Chauffeurs pays you, the money is sent straight to your bank account.</Text>
                    <Pressable accessibilityRole="button" onPress={managePayouts} disabled={payoutBusy} style={styles.payBtn}>
                      {payoutBusy ? <ActivityIndicator color={colors.charcoal} /> : <Text style={styles.payBtnText}>Manage payout account</Text>}
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Text style={styles.k}>{payout.connected && !payout.detailsSubmitted ? 'Your setup is not finished yet. Finish it so you can be paid straight to your bank.' : 'Add your bank details once, securely with Stripe, and your earnings are paid straight to your bank account.'}</Text>
                    <Pressable accessibilityRole="button" onPress={setUpPayouts} disabled={payoutBusy} style={styles.payBtn}>
                      {payoutBusy ? <ActivityIndicator color={colors.charcoal} /> : <Text style={styles.payBtnText}>{payout.connected ? 'Finish payout setup' : 'Set up payouts'}</Text>}
                    </Pressable>
                  </>
                )}
              </View>
            )}
            <Text style={styles.section}>STATEMENT</Text>
            {acct.statement.lines.length === 0 && <Text style={styles.k}>Nothing yet.</Text>}
            {[...acct.statement.lines].reverse().map((l) => (
              <View key={l.entryId} style={styles.line}>
                <View style={styles.rowBetween}>
                  <Text style={styles.lineTitle}>{l.bookingReference || String(l.type).replace(/_/g, ' ')}</Text>
                  <Text style={[styles.lineAmt, { color: l.companyOwesSupplierChangePence >= 0 ? '#81C784' : '#FBBF24' }]}>
                    {l.companyOwesSupplierChangePence >= 0 ? '+' : '-'}{gbp(l.companyOwesSupplierChangePence)}
                  </Text>
                </View>
                <Text style={styles.k}>{l.description}</Text>
                <Text style={styles.small}>{new Date(l.date).toLocaleDateString('en-GB')} • then: {l.runningPosition} {l.runningNetPence ? gbp(l.runningNetPence) : ''}</Text>
              </View>
            ))}
            <Text style={styles.small}>+ means Comfort Chauffeurs owes you more. - means you owe Comfort Chauffeurs more.</Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.charcoal },
  content: { padding: spacing.gutter, gap: spacing.sm },
  balanceCard: { backgroundColor: colors.charcoalCard, borderWidth: 1, borderColor: colors.gold, borderRadius: layout.cardBorderRadius, padding: spacing.md },
  balancePre: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  balanceVal: { color: '#81C784', fontSize: 34, fontWeight: '700', marginVertical: 4 },
  balanceSub: { color: colors.textSecondary, fontSize: typography.fontSize.xs, lineHeight: 18 },
  warn: { backgroundColor: 'rgba(245,158,11,0.12)', borderWidth: 1, borderColor: '#F59E0B', borderRadius: 8, padding: spacing.sm },
  warnText: { color: '#FBBF24', fontSize: 13 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between' },
  k: { color: colors.textSecondary, fontSize: 13 },
  v: { color: colors.white, fontSize: 14, fontWeight: '700' },
  section: { color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1.5, marginTop: spacing.md },
  line: { backgroundColor: colors.charcoalCard, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 8, padding: spacing.sm, gap: 2 },
  lineTitle: { color: colors.white, fontWeight: '700' },
  lineAmt: { fontWeight: '700' },
  small: { color: colors.textSecondary, fontSize: 11 },
  payBtn: { marginTop: 6, backgroundColor: colors.gold, borderRadius: 8, paddingVertical: 10, alignItems: 'center' },
  payBtnText: { color: colors.charcoal, fontWeight: '700' },
  error: { color: '#F87171' }
});
