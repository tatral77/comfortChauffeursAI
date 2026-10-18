import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { api } from '../../src/api/client';

export default function CustomerClaimScreen() {
  const router = useRouter();

  const [step, setStep] = useState<1 | 2>(1);
  const [reference, setReference] = useState('');
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);

  // Step 1: Request claim token
  const handleRequestToken = async () => {
    if (!reference.trim()) {
      setErrorMessage('Please enter the booking reference (e.g. CC-2026-XXXX).');
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      const res = await api.requestBookingClaim(reference.trim().toUpperCase());
      setMaskedEmail(res.maskedEmail || 'your registered booking email');
      setStep(2);
    } catch (err: any) {
      setErrorMessage(
        err.message ||
          'Booking reference not found or already linked to an account. Please verify the code.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Verify 6-digit token and complete claim
  const handleVerifyToken = async () => {
    if (!token.trim() || token.trim().length < 6) {
      setErrorMessage('Please enter the 6-digit one-time verification token.');
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      await api.verifyBookingClaim(reference.trim().toUpperCase(), token.trim());
      Alert.alert(
        'Booking Claimed Successfully',
        `Booking ${reference.toUpperCase()} is now linked to your client account.`,
        [
          {
            text: 'View in My Journeys',
            onPress: () => router.replace('/(customer)/trips')
          }
        ]
      );
    } catch (err: any) {
      setErrorMessage(
        err.message || 'Invalid or expired verification token. Please re-check or request a new code.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Claim Guest Transfer"
        subtitle="Secure one-time ownership verification"
        onBack={() => router.back()}
      />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {step === 1 ? 'Step 1: Enter Reference' : 'Step 2: Enter Verification Token'}
          </Text>
          <Text style={styles.cardDesc}>
            {step === 1
              ? 'If you placed a transfer request as a guest or before creating an account, enter your reference number below to receive an authenticated verification code.'
              : `A 6-digit one-time verification code has been dispatched to ${
                  maskedEmail || 'the booker email address'
                }. Enter it below to claim ownership.`}
          </Text>

          {errorMessage && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>⚠️ {errorMessage}</Text>
            </View>
          )}

          {step === 1 ? (
            <>
              <Text style={styles.inputLabel}>BOOKING REFERENCE NUMBER</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. CC-2026-9281"
                placeholderTextColor={colors.textSecondary}
                autoCapitalize="characters"
                value={reference}
                onChangeText={setReference}
              />

              <PrimaryButton
                title={loading ? 'VERIFYING REFERENCE...' : 'SEND VERIFICATION CODE'}
                onPress={handleRequestToken}
                disabled={loading}
                style={styles.actionBtn}
              />
            </>
          ) : (
            <>
              <Text style={styles.inputLabel}>6-DIGIT VERIFICATION CODE</Text>
              <TextInput
                style={[styles.input, styles.tokenInput]}
                placeholder="123456"
                placeholderTextColor={colors.textSecondary}
                keyboardType="number-pad"
                maxLength={6}
                value={token}
                onChangeText={setToken}
              />

              <PrimaryButton
                title={loading ? 'VERIFYING CODE...' : 'VERIFY & CLAIM BOOKING'}
                onPress={handleVerifyToken}
                disabled={loading}
                style={styles.actionBtn}
              />

              <SecondaryButton
                title="REQUEST NEW CODE / BACK"
                onPress={() => {
                  setStep(1);
                  setToken('');
                  setErrorMessage(null);
                }}
                style={styles.backBtn}
              />
            </>
          )}
        </View>

        <View style={styles.securityBox}>
          <Text style={styles.securityTitle}>🔒 SECURITY GUARANTEE</Text>
          <Text style={styles.securityDesc}>
            Matching a typed reference or email alone is strictly forbidden under our security policy. Ownership is granted only via authenticated verification tokens.
          </Text>
        </View>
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
  cardTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.headingCompact,
    fontWeight: '700',
    marginBottom: spacing.xs
  },
  cardDesc: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.body,
    lineHeight: 22,
    marginBottom: spacing.lg
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: colors.error,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  errorText: {
    color: '#F87171',
    fontSize: typography.fontSize.sm,
    fontWeight: '600'
  },
  inputLabel: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 6
  },
  input: {
    backgroundColor: colors.charcoalSurface,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.inputBorderRadius,
    color: colors.white,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: typography.fontSize.body,
    marginBottom: spacing.md
  },
  tokenInput: {
    fontFamily: typography.fontFamily.serif,
    fontSize: 24,
    letterSpacing: 6,
    textAlign: 'center'
  },
  actionBtn: {
    width: '100%',
    marginTop: spacing.xs
  },
  backBtn: {
    width: '100%',
    marginTop: spacing.sm
  },
  securityBox: {
    backgroundColor: 'rgba(215, 182, 93, 0.08)',
    borderColor: colors.goldBorder,
    borderWidth: 1,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md
  },
  securityTitle: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 4
  },
  securityDesc: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 18
  }
});
