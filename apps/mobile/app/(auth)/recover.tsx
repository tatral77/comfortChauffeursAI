import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';

export default function RecoverScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleReset = () => {
    if (!email.trim()) return;
    setSubmitted(true);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="Reset Password" subtitle="Account access recovery" onBack={() => router.back()} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          {submitted ? (
            <View style={styles.successBox}>
              <Text style={styles.successIcon}>✓</Text>
              <Text style={styles.successTitle}>Recovery Instructions Sent</Text>
              <Text style={styles.successBody}>
                If an active account exists for {email}, our London office has transmitted a secure password reset link to
                your inbox.
              </Text>
              <PrimaryButton
                title="RETURN TO SIGN IN"
                onPress={() => router.replace('/(auth)/login')}
                style={styles.returnBtn}
              />
            </View>
          ) : (
            <View>
              <Text style={styles.instruction}>
                Enter the email address registered with your Comfort Chauffeurs account. We will transmit instructions
                to re-establish your secure credentials.
              </Text>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>EMAIL ADDRESS</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="name@example.com"
                  placeholderTextColor={colors.charcoalMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={styles.input}
                />
              </View>

              <PrimaryButton
                title="TRANSMIT RECOVERY LINK"
                onPress={handleReset}
                style={styles.submitBtn}
              />
            </View>
          )}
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
    padding: spacing.gutter
  },
  card: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  instruction: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.body,
    lineHeight: 22,
    marginBottom: spacing.lg
  },
  inputGroup: {
    marginBottom: spacing.lg
  },
  label: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: spacing.xs
  },
  input: {
    backgroundColor: colors.charcoalSurface,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.buttonBorderRadius,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.white,
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.body
  },
  submitBtn: {
    marginTop: spacing.sm
  },
  successBox: {
    alignItems: 'center',
    paddingVertical: spacing.md
  },
  successIcon: {
    color: colors.gold,
    fontSize: 36,
    marginBottom: spacing.sm
  },
  successTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700',
    marginBottom: spacing.sm,
    textAlign: 'center'
  },
  successBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.body,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: spacing.lg
  },
  returnBtn: {
    width: '100%'
  }
});
