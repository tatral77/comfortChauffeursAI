import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { api } from '../../src/api/client';
import { FareBreakdown, LaterChargesNotice, ServicesSummary, WEB_BASE_URL, gbp } from '../../src/components/FareCard';

export default function BookingReceiptScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();

  const reference = (params.reference as string) || 'CC-2026-PENDING';
  const serviceType = (params.serviceType as string) || 'point_to_point';
  const vehicle = (params.vehicle as string) || 'Mercedes-Benz S-Class';
  const pickupAddress = (params.pickupAddress as string) || 'Central London';
  const dropoffAddress = (params.dropoffAddress as string) || 'London Airport';
  const pickupDateTime = (params.pickupDateTime as string) || new Date().toISOString();
  // The fare worked out when the booking was made, and a link to pay it now (optional).
  let fare: any = null;
  try { fare = params.fare ? JSON.parse(params.fare as string) : null; } catch { fare = null; }
  const paymentToken = (params.paymentToken as string) || '';
  // Chosen already in the booking flow (card, link, cash or later), or already paid: then the fare is not asked about again.
  const chosenInFlow = ((params.payChoice as string) || '') as '' | 'card' | 'link' | 'cash' | 'later';
  const alreadyPaid = params.paid === 'true';
  // How the customer chooses to pay: card now (Stripe's page), an emailed link, cash, or later.
  const [payBusy, setPayBusy] = useState<string | null>(null);
  const [payMessage, setPayMessage] = useState<string | null>((params.payMessage as string) || null);
  const [chosenHere, setChosenHere] = useState<string>('');
  const choosePay = async (choice: 'card' | 'link' | 'cash' | 'later') => {
    setPayBusy(choice);
    try {
      const r = await api.choosePayment(paymentToken, choice);
      if (choice === 'card') await Linking.openURL(`${WEB_BASE_URL}/pay/${paymentToken}`).catch(() => undefined);
      else { setPayMessage(r.message); setChosenHere(choice); }
    } catch (e: any) {
      setPayMessage(e?.message || 'Could not save your choice. Please try again.');
    } finally {
      setPayBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="Booking Request Confirmed" subtitle="Dispatched to Operations Concierge" />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Receipt Card */}
        <View style={styles.card}>
          <View style={styles.statusBadge}>
            <Text style={styles.statusText}>✓ REQUEST RECORDED</Text>
          </View>

          <Text style={styles.refLabel}>OFFICIAL BOOKING REFERENCE</Text>
          <Text style={styles.refValue}>{reference}</Text>

          <View style={styles.divider} />

          <Text style={styles.sectionTitle}>JOURNEY ITINERARY</Text>

          <View style={styles.row}>
            <Text style={styles.rowKey}>Service</Text>
            <Text style={styles.rowVal}>{serviceType.replace('_', ' ').toUpperCase()}</Text>
          </View>

          <View style={styles.row}>
            <Text style={styles.rowKey}>Vehicle</Text>
            <Text style={styles.rowVal}>{vehicle}</Text>
          </View>

          <View style={styles.row}>
            <Text style={styles.rowKey}>Pickup Time</Text>
            <Text style={styles.rowVal}>
              {new Date(pickupDateTime).toLocaleString('en-GB', {
                timeZone: 'Europe/London',
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              })}{' '}
              (London)
            </Text>
          </View>

          <View style={styles.row}>
            <Text style={styles.rowKey}>From</Text>
            <Text style={styles.rowVal}>{pickupAddress}</Text>
          </View>

          <View style={styles.row}>
            <Text style={styles.rowKey}>Destination</Text>
            <Text style={styles.rowVal}>{dropoffAddress}</Text>
          </View>
        </View>

        {!paymentToken && !!payMessage && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>PAYMENT</Text>
            <Text style={styles.payNote}>{payMessage}</Text>
          </View>
        )}

        {fare && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>YOUR FARE</Text>
            <FareBreakdown fare={fare} />
            {Array.isArray(fare.services) && fare.services.length > 0 && (
              <ServicesSummary services={fare.services.map((x: any) => ({ ...x, quantity: 1, unitPence: 0, perPassenger: false }))} fareTotalPence={fare.totalPence} grandTotalPence={fare.grandTotalPence} />
            )}
            {!!paymentToken && alreadyPaid && (
              <View style={{ marginTop: spacing.md }}>
                <Text style={styles.sectionTitle}>PAYMENT</Text>
                <Text style={styles.payNote}>Paid. Thank you.</Text>
              </View>
            )}
            {!!paymentToken && !alreadyPaid && (chosenInFlow !== '' || chosenHere !== '') && (
              <View style={{ marginTop: spacing.md }}>
                <Text style={styles.sectionTitle}>PAYMENT</Text>
                {!!payMessage && <Text style={styles.payNote}>{payMessage}</Text>}
                <SecondaryButton title={`PAY ${gbp(fare.totalPence)} BY CARD NOW`} onPress={() => Linking.openURL(`${WEB_BASE_URL}/pay/${paymentToken}`).catch(() => undefined)} style={styles.secondaryBtn} />
              </View>
            )}
            {!!paymentToken && !alreadyPaid && chosenInFlow === '' && chosenHere === '' && (
              <View style={{ marginTop: spacing.md }}>
                <Text style={styles.sectionTitle}>PAYMENT</Text>
                {payMessage ? (
                  <Text style={styles.payNote}>{payMessage}</Text>
                ) : (
                  <>
                    <PrimaryButton title={payBusy === 'card' ? 'OPENING...' : `PAY ${gbp(fare.totalPence)} BY CARD NOW`} onPress={() => choosePay('card')} disabled={payBusy !== null} style={styles.actionBtn} />
                    <Text style={styles.payNote}>Visa, Mastercard or debit card, on a secure Stripe page.</Text>
                    <SecondaryButton title={payBusy === 'link' ? 'SENDING...' : 'EMAIL ME A PAYMENT LINK'} onPress={() => choosePay('link')} disabled={payBusy !== null} style={styles.secondaryBtn} />
                    <SecondaryButton title="I WILL PAY CASH" onPress={() => choosePay('cash')} disabled={payBusy !== null} style={styles.secondaryBtn} />
                    <SecondaryButton title="PAY LATER" onPress={() => choosePay('later')} disabled={payBusy !== null} style={styles.secondaryBtn} />
                  </>
                )}
              </View>
            )}
            <LaterChargesNotice />
          </View>
        )}

        {/* What Happens Next Card */}
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>📋 WHAT HAPPENS NEXT?</Text>
          <Text style={styles.infoStep}>
            <Text style={styles.bold}>1. Itinerary Review:</Text> Operations validates route, vehicle availability, and schedule buffers.
          </Text>
          <Text style={styles.infoStep}>
            <Text style={styles.bold}>2. Your Fare:</Text> The fare is shown above with VAT on its own line. You can pay it now or from My Journeys.
          </Text>
          <Text style={styles.infoStep}>
            <Text style={styles.bold}>3. Confirmation:</Text> We confirm your booking and send your itinerary by email.
          </Text>
          <Text style={styles.infoStep}>
            <Text style={styles.bold}>4. Chauffeur Release:</Text> Chauffeur name, phone, and vehicle registration are released prior to departure.
          </Text>
        </View>

        <PrimaryButton
          title="VIEW IN MY JOURNEYS"
          onPress={() => router.replace('/(customer)/trips')}
          style={styles.actionBtn}
        />

        <SecondaryButton
          title="BOOK ANOTHER TRANSFER"
          onPress={() => router.replace('/(customer)/book')}
          style={styles.secondaryBtn}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.charcoal
  },
  content: {
    padding: spacing.gutter,
    paddingBottom: spacing.xxxl
  },
  card: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.lg,
    marginBottom: spacing.md
  },
  statusBadge: {
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
    borderWidth: 1,
    borderColor: '#22C55E',
    borderRadius: 6,
    paddingVertical: 4,
    paddingHorizontal: spacing.sm,
    alignSelf: 'flex-start',
    marginBottom: spacing.md
  },
  statusText: {
    color: '#22C55E',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1
  },
  refLabel: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 4
  },
  refValue: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: 1
  },
  divider: {
    height: 1,
    backgroundColor: colors.charcoalBorder,
    marginVertical: spacing.md
  },
  sectionTitle: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.sm
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)'
  },
  rowKey: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    fontWeight: '600'
  },
  rowVal: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: '700',
    maxWidth: '65%',
    textAlign: 'right'
  },
  infoCard: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.lg
  },
  infoTitle: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.sm
  },
  infoStep: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 18,
    marginBottom: 8
  },
  bold: {
    color: colors.white,
    fontWeight: '700'
  },
  actionBtn: {
    width: '100%',
    marginBottom: spacing.sm
  },
  secondaryBtn: {
    width: '100%'
  },
  payNote: {
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center'
  }
});
