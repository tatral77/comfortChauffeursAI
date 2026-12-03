import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Modal,
  ActivityIndicator,
  Alert,
  Linking
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../../src/theme/tokens';
import { BrandHeader } from '../../../src/components/BrandHeader';
import { QuoteBreakdown } from '../../../src/components/QuoteBreakdown';
import { PrimaryButton } from '../../../src/components/PrimaryButton';
import { SecondaryButton } from '../../../src/components/SecondaryButton';
import { api } from '../../../src/api/client';
import { WEB_BASE_URL } from '../../../src/components/FareCard';

export default function CustomerQuoteDetailsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const quoteId = params.id as string;

  const [quote, setQuote] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Paying an accepted quotation by card (opens Stripe's secure page in the browser).
  const [paying, setPaying] = useState(false);
  const bookingReference: string = (quote && quote.itinerarySnapshot && quote.itinerarySnapshot.bookingReference) || '';
  const handlePay = async () => {
    setPaying(true);
    try {
      const link = await api.payBookingCharges(bookingReference);
      await Linking.openURL(`${WEB_BASE_URL}/pay/${link.token}`);
    } catch (err: any) {
      Alert.alert('Payment', err.message || 'Could not open the payment page. Please try again.');
    } finally {
      setPaying(false);
    }
  };

  // Decline modal
  const [showDeclineModal, setShowDeclineModal] = useState(false);
  const [declineReason, setDeclineReason] = useState('');

  const loadQuote = useCallback(async () => {
    if (!quoteId) return;
    try {
      setError(null);
      const data = await api.getCustomerQuote(quoteId);
      setQuote(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load quotation details.');
    } finally {
      setLoading(false);
    }
  }, [quoteId]);

  useEffect(() => {
    loadQuote();
  }, [loadQuote]);

  const handleAcceptQuote = async () => {
    Alert.alert(
      'Confirm Quotation Acceptance',
      `Accept quotation V${quote.versionNumber} (£${(quote.totalPence / 100).toFixed(2)}) and lock this reservation into dispatch? Settlement is conducted under commercial invoicing policy.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Accept & Confirm',
          style: 'default',
          onPress: async () => {
            setIsProcessing(true);
            try {
              await api.acceptCustomerQuote(quote.id);
              Alert.alert('Quotation Accepted', 'Your transfer is now confirmed in the dispatch schedule.');
              await loadQuote();
            } catch (err: any) {
              Alert.alert('Action Failed', err.message || 'Could not accept quotation.');
            } finally {
              setIsProcessing(false);
            }
          }
        }
      ]
    );
  };

  const handleDeclineQuote = async () => {
    setIsProcessing(true);
    try {
      await api.declineCustomerQuote(quote.id, declineReason.trim() || undefined);
      setShowDeclineModal(false);
      Alert.alert('Quotation Declined', 'Quotation declined. Your booking stays open and operations can send you a revised quotation. To cancel the journey, request a cancellation from your trip.');
      await loadQuote();
    } catch (err: any) {
      Alert.alert('Action Failed', err.message || 'Could not decline quotation.');
    } finally {
      setIsProcessing(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <BrandHeader title="Quotation Review" subtitle="Loading..." onBack={() => router.back()} />
        <View style={styles.loaderContainer}>
          <ActivityIndicator color={colors.gold} size="large" />
          <Text style={styles.loaderText}>Retrieving official quote terms...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !quote) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <BrandHeader title="Quotation Review" subtitle="Error" onBack={() => router.back()} />
        <View style={styles.content}>
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Quote Not Available</Text>
            <Text style={styles.errorBody}>{error || 'Quotation could not be retrieved or is restricted.'}</Text>
            <PrimaryButton title="RETURN" onPress={() => router.back()} style={{ marginTop: spacing.md }} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title={`Quotation V${quote.versionNumber}`}
        subtitle={`Status: ${quote.status.toUpperCase()}`}
        onBack={() => router.back()}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <QuoteBreakdown
          quote={quote}
          onAccept={handleAcceptQuote}
          onDecline={() => setShowDeclineModal(true)}
          isProcessing={isProcessing}
        />

        {quote.status === 'accepted' && !!bookingReference && (
          <PrimaryButton
            title={paying ? 'OPENING PAYMENT...' : 'PAY BY CARD NOW'}
            onPress={handlePay}
            disabled={paying}
            style={{ marginBottom: spacing.md }}
          />
        )}

        {/* Commercial Terms & Policy Card */}
        <View style={styles.termsCard}>
          <Text style={styles.termsTitle}>COMMERCIAL SPECIFICATIONS & AUDIT</Text>
          <Text style={styles.termsBody}>
            • Quotations are guaranteed fixed rates inclusive of vehicle, executive chauffeur, and fuel.
          </Text>
          <Text style={styles.termsBody}>
            • Airport transfers include 60 minutes complimentary waiting time from confirmed flight wheel touchdown.
          </Text>
          <Text style={styles.termsBody}>
            • As-directed hourly hires are subject to the agreed minimum booking duration.
          </Text>
          <Text style={styles.termsBody}>
            • Acceptance constitutes a binding corporate reservation under Comfort Chauffeurs London Terms of Carriage.
          </Text>
        </View>
      </ScrollView>

      {/* Decline Reason Modal */}
      <Modal visible={showDeclineModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Decline Quotation</Text>
            <Text style={styles.modalSubtitle}>
              Please indicate why this quotation does not meet your requirements so our concierge can revise options.
            </Text>

            <TextInput
              style={styles.reasonInput}
              placeholder="e.g. Schedule changed, requiring different vehicle category..."
              placeholderTextColor={colors.textSecondary}
              multiline
              value={declineReason}
              onChangeText={setDeclineReason}
            />

            <View style={styles.modalBtnRow}>
              <SecondaryButton
                title="CANCEL"
                onPress={() => setShowDeclineModal(false)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title={isProcessing ? 'DECLINING...' : 'CONFIRM DECLINE'}
                onPress={handleDeclineQuote}
                disabled={isProcessing}
                style={[{ flex: 1, backgroundColor: '#EF4444' }]}
              />
            </View>
          </View>
        </View>
      </Modal>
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
  loaderContainer: {
    paddingVertical: spacing.xxxl,
    alignItems: 'center'
  },
  loaderText: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    marginTop: spacing.md
  },
  errorCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.error,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.xl,
    alignItems: 'center'
  },
  errorTitle: {
    color: '#F87171',
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700',
    marginBottom: spacing.xs
  },
  errorBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    textAlign: 'center'
  },
  termsCard: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginTop: spacing.xs,
    marginBottom: spacing.md
  },
  termsTitle: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.sm
  },
  termsBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 18,
    marginBottom: 6
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end'
  },
  modalContent: {
    backgroundColor: colors.charcoalCard,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    borderColor: colors.goldBorder,
    padding: spacing.lg
  },
  modalTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700',
    marginBottom: 4
  },
  modalSubtitle: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 18,
    marginBottom: spacing.md
  },
  reasonInput: {
    backgroundColor: colors.charcoalSurface,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.inputBorderRadius,
    color: colors.white,
    padding: spacing.sm,
    fontSize: typography.fontSize.xs,
    height: 90,
    textAlignVertical: 'top',
    marginBottom: spacing.md
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: spacing.md
  }
});
