import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { ErrorState } from '../../src/components/ErrorState';
import { useAuth } from '../../src/auth/AuthContext';

export default function RegisterScreen() {
  const router = useRouter();
  const { register } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleRegister = async () => {
    if (!fullName.trim() || !email.trim() || !password) {
      setErrorMessage('Please fill in your name, email, and password.');
      return;
    }

    if (password.length < 10) {
      setErrorMessage('Password must be at least 10 characters long.');
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        password
      });

      router.replace('/(customer)');
    } catch (err: any) {
      setErrorMessage(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="Create Private Account" subtitle="For clients booking journeys with Comfort Chauffeurs" onBack={() => router.back()} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {errorMessage && <ErrorState message={errorMessage} onRetry={() => setErrorMessage(null)} />}

          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>A private client account</Text>
            <Text style={styles.noteText}>
              Use it to send journey requests, review quotes and follow your trips. Chauffeur, partner and staff accounts are
              set up by Comfort Chauffeurs and are not created here.
            </Text>
          </View>

          <View style={styles.formCard}>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>FULL NAME</Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="e.g. Lord Alexander Wright"
                placeholderTextColor={colors.charcoalMuted}
                autoCapitalize="words"
                autoComplete="name"
                textContentType="name"
                style={styles.input}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>EMAIL ADDRESS</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="alexander@mayfairholdings.com"
                placeholderTextColor={colors.charcoalMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                style={styles.input}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>TELEPHONE (MOBILE)</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="+44 7700 900077"
                placeholderTextColor={colors.charcoalMuted}
                keyboardType="phone-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
                style={styles.input}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>PASSWORD (MIN 10 CHARACTERS)</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••••••"
                placeholderTextColor={colors.charcoalMuted}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
                style={styles.input}
              />
            </View>

            <PrimaryButton
              title="CREATE PRIVATE ACCOUNT"
              onPress={handleRegister}
              loading={loading}
              style={styles.submitBtn}
            />

            <View style={styles.loginRow}>
              <Text style={styles.loginPrompt}>Already have an account? </Text>
              <TouchableOpacity onPress={() => router.replace('/(auth)/login')}>
                <Text style={styles.loginLink}>Sign in</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  noteCard: {
    backgroundColor: colors.goldGlow,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    marginBottom: spacing.lg
  },
  noteTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: 17,
    marginBottom: 4
  },
  noteText: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    lineHeight: 19
  },
  safeArea: {
    flex: 1,
    backgroundColor: colors.charcoal
  },
  keyboardView: {
    flex: 1
  },
  scrollContent: {
    padding: spacing.gutter,
    paddingBottom: spacing.xxxl
  },
  formCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg
  },
  inputGroup: {
    marginBottom: spacing.md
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
    marginTop: spacing.md
  },
  loginRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.lg
  },
  loginPrompt: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm
  },
  loginLink: {
    color: colors.gold,
    fontWeight: '700',
    fontSize: typography.fontSize.sm
  }
});
