import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  Image,
  ActivityIndicator
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { useAuth } from '../../src/auth/AuthContext';

export default function LoginScreen() {
  const router = useRouter();
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [focusedInput, setFocusedInput] = useState<'email' | 'password' | null>(null);

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setErrorMessage('Please enter both your email address and account password.');
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      const user = await login({ email: email.trim(), password });

      // Check available workspaces
      const roles = user.roles || [];
      const hasStaff = roles.some((r) =>
        ['admin', 'operations', 'dispatcher', 'finance', 'customer_support', 'content_editor'].includes(r)
      );
      const hasChauffeur = roles.includes('company_chauffeur');
      const hasCustomer = roles.includes('customer');
      const hasExternal = roles.includes('external_chauffeur');
      const hasCompany = roles.some((r: string) => r.startsWith('partner_company'));

      const count = (hasStaff ? 1 : 0) + (hasChauffeur ? 1 : 0) + (hasCustomer ? 1 : 0) + (hasExternal ? 1 : 0) + (hasCompany ? 1 : 0);

      if (count > 1) {
        // Multi-role user: present authorized workspace selector
        router.replace('/(auth)/role-select');
      } else if (hasStaff) {
        router.replace('/(admin)');
      } else if (hasChauffeur) {
        router.replace('/(chauffeur)');
      } else if (hasExternal) {
        router.replace('/(external-chauffeur)');
      } else if (hasCompany) {
        router.replace('/(partner-company)' as any);
      } else {
        router.replace('/(customer)');
      }
    } catch (err: any) {
      const raw = err?.message || '';
      if (raw.toLowerCase().includes('network') || raw.toLowerCase().includes('connection') || raw.toLowerCase().includes('timeout')) {
        setErrorMessage(
          'Unable to reach the Comfort Chauffeurs server. Please ensure your device is connected to the same Wi-Fi network as the server.'
        );
      } else {
        setErrorMessage(raw || 'Invalid email address or password. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(public)');
    }
  };

  const fillPreset = (e: string, p: string) => {
    setEmail(e);
    setPassword(p);
    setErrorMessage(null);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior="padding"
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Top Navigation Back Action */}
          <View style={styles.navHeader}>
            <TouchableOpacity
              onPress={handleBack}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Text style={styles.backIcon}>‹</Text>
              <Text style={styles.backLabel}>Back</Text>
            </TouchableOpacity>
          </View>

          {/* Luxury Crest & Brand Intro */}
          <View style={styles.brandHero}>
            <View style={styles.emblemContainer}>
              <Image
                source={require('../../assets/splash-icon.png')}
                style={styles.emblemImage}
                resizeMode="contain"
                accessibilityLabel="Comfort Chauffeurs Gold Car Crest"
              />
            </View>
            <Text style={styles.brandTitle}>COMFORT CHAUFFEURS</Text>
            <View style={styles.goldDivider} />
            <Text style={styles.brandSubtitle}>PRIVATE CLIENT & CHAUFFEURS PORTAL</Text>
          </View>

          {/* Elegant Error Alert Banner */}
          {errorMessage && (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <View style={styles.errorIconWrap}>
                <Text style={styles.errorIconText}>!</Text>
              </View>
              <View style={styles.errorTextWrap}>
                <Text style={styles.errorHeading}>AUTHENTICATION NOTICE</Text>
                <Text style={styles.errorBody}>{errorMessage}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setErrorMessage(null)}
                style={styles.errorDismissBtn}
                accessibilityLabel="Dismiss message"
              >
                <Text style={styles.errorDismissIcon}>✕</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Main Credentials Card */}
          <View style={styles.formCard}>
            {/* Email Field */}
            <View style={styles.inputGroup}>
              <Text style={styles.fieldLabel}>EMAIL ADDRESS</Text>
              <View
                style={[
                  styles.inputContainer,
                  focusedInput === 'email' && styles.inputContainerFocused
                ]}
              >
                <TextInput
                  value={email}
                  onChangeText={(t) => {
                    setEmail(t);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onFocus={() => setFocusedInput('email')}
                  onBlur={() => setFocusedInput(null)}
                  placeholder="name@comfortchauffeur.com"
                  placeholderTextColor={colors.charcoalMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.textInput}
                />
              </View>
            </View>

            {/* Password Field */}
            <View style={styles.inputGroup}>
              <View style={styles.passwordLabelRow}>
                <Text style={styles.fieldLabel}>PASSWORD</Text>
                <TouchableOpacity onPress={() => router.push('/(auth)/recover')}>
                  <Text style={styles.forgotPasswordText}>Forgot password?</Text>
                </TouchableOpacity>
              </View>

              <View
                style={[
                  styles.inputContainer,
                  focusedInput === 'password' && styles.inputContainerFocused
                ]}
              >
                <TextInput
                  value={password}
                  onChangeText={(t) => {
                    setPassword(t);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onFocus={() => setFocusedInput('password')}
                  onBlur={() => setFocusedInput(null)}
                  placeholder="••••••••••••"
                  placeholderTextColor={colors.charcoalMuted}
                  secureTextEntry={!showPassword}
                  style={[styles.textInput, { flex: 1 }]}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.showHideToggle}
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                >
                  <Text style={styles.showHideText}>{showPassword ? 'HIDE' : 'SHOW'}</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Sign In CTA */}
            <TouchableOpacity
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.88}
              style={[styles.signInButton, loading && styles.signInButtonDisabled]}
            >
              {loading ? (
                <View style={styles.buttonLoadingRow}>
                  <ActivityIndicator size="small" color={colors.charcoal} />
                  <Text style={styles.signInButtonText}>AUTHENTICATING...</Text>
                </View>
              ) : (
                <Text style={styles.signInButtonText}>SIGN IN TO PORTAL</Text>
              )}
            </TouchableOpacity>

            {/* Register Link */}
            <View style={styles.registerDivider}>
              <View style={styles.registerDividerLine} />
              <Text style={styles.registerPromptText}>NEW TO COMFORT CHAUFFEURS?</Text>
              <View style={styles.registerDividerLine} />
            </View>
            <TouchableOpacity
              onPress={() => router.replace('/(auth)/register')}
              activeOpacity={0.85}
              style={styles.createAccountButton}
              accessibilityRole="button"
              accessibilityLabel="Create a free account"
            >
              <Text style={styles.createAccountButtonText}>CREATE A FREE ACCOUNT</Text>
              <Text style={styles.createAccountHint}>Track trips, quotes and receipts in one place</Text>
            </TouchableOpacity>
          </View>

          {/* Quick Demo Test Personas (development builds only: they expose seeded credentials) */}
          {__DEV__ && (
          <View style={styles.presetSection}>
            <View style={styles.presetSectionHeader}>
              <View style={styles.presetGoldDot} />
              <Text style={styles.presetSectionTitle}>QUICK DEMO PERSONAS</Text>
            </View>

            <View style={styles.presetGrid}>
              <TouchableOpacity
                style={styles.presetCard}
                onPress={() => fillPreset('customer1@example.com', 'ComfortChauffeur2026!')}
                activeOpacity={0.8}
              >
                <Text style={styles.presetRoleBadge}>CLIENT</Text>
                <Text style={styles.presetName}>Customer 1</Text>
                <Text style={styles.presetSub}>Private Portal</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.presetCard}
                onPress={() => fillPreset('chauffeur1@comfortchauffeur.com', 'ComfortChauffeur2026!')}
                activeOpacity={0.8}
              >
                <Text style={styles.presetRoleBadge}>CHAUFFEUR</Text>
                <Text style={styles.presetName}>Chauffeur 1</Text>
                <Text style={styles.presetSub}>Live Cockpit</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.presetCard}
                onPress={() => fillPreset('operations@comfortchauffeur.com', 'ComfortChauffeur2026!')}
                activeOpacity={0.8}
              >
                <Text style={styles.presetRoleBadge}>DISPATCH</Text>
                <Text style={styles.presetName}>Ops Desk</Text>
                <Text style={styles.presetSub}>Fleet & Dispatch</Text>
              </TouchableOpacity>
            </View>
          </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0E1215'
  },
  keyboardView: {
    flex: 1
  },
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 40
  },
  navHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingRight: 16
  },
  backIcon: {
    color: colors.gold,
    fontSize: 26,
    lineHeight: 26,
    marginRight: 4
  },
  backLabel: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: 14,
    letterSpacing: 0.5
  },
  brandHero: {
    alignItems: 'center',
    marginVertical: 18
  },
  emblemContainer: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(215, 182, 93, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14
  },
  emblemImage: {
    width: 44,
    height: 44
  },
  brandTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 2.2,
    textAlign: 'center'
  },
  goldDivider: {
    width: 40,
    height: 1.5,
    backgroundColor: colors.gold,
    marginVertical: 10
  },
  brandSubtitle: {
    color: colors.textSecondary,
    fontSize: 10.5,
    letterSpacing: 1.6,
    textAlign: 'center',
    fontWeight: '600'
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
    borderRadius: 8,
    padding: 14,
    marginBottom: 18
  },
  errorIconWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(239, 68, 68, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    marginTop: 2
  },
  errorIconText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '700'
  },
  errorTextWrap: {
    flex: 1
  },
  errorHeading: {
    color: '#F87171',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 4
  },
  errorBody: {
    color: '#FECACA',
    fontSize: 13,
    lineHeight: 18
  },
  errorDismissBtn: {
    padding: 4,
    marginLeft: 8
  },
  errorDismissIcon: {
    color: '#F87171',
    fontSize: 14,
    fontWeight: '600'
  },
  formCard: {
    backgroundColor: '#141A1F',
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.22)',
    borderRadius: 12,
    padding: 22,
    marginBottom: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 4
  },
  inputGroup: {
    marginBottom: 18
  },
  fieldLabel: {
    color: colors.gold,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.4,
    marginBottom: 8
  },
  passwordLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8
  },
  forgotPasswordText: {
    color: colors.textSecondary,
    fontSize: 11.5
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#192026',
    borderWidth: 1,
    borderColor: '#2B353D',
    borderRadius: 6,
    paddingHorizontal: 14,
    height: 48
  },
  inputContainerFocused: {
    borderColor: colors.gold,
    backgroundColor: '#1C252D'
  },
  textInput: {
    flex: 1,
    color: colors.white,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14.5
  },
  showHideToggle: {
    paddingVertical: 6,
    paddingHorizontal: 8
  },
  showHideText: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8
  },
  signInButton: {
    backgroundColor: colors.gold,
    height: 48,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6
  },
  signInButtonDisabled: {
    opacity: 0.7
  },
  buttonLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  signInButtonText: {
    color: '#0E1215',
    fontFamily: typography.fontFamily.serif,
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: 1.5
  },
  registerDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 22,
    marginBottom: 14
  },
  registerDividerLine: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.12)' },
  createAccountButton: {
    borderWidth: 1.5,
    borderColor: colors.gold,
    backgroundColor: 'rgba(215, 182, 93, 0.1)',
    borderRadius: 6,
    paddingVertical: 12,
    alignItems: 'center'
  },
  createAccountButtonText: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: 1.5
  },
  createAccountHint: { color: colors.textSecondary, fontSize: 11.5, marginTop: 3 },
  registerPromptText: {
    color: colors.textSecondary,
    fontSize: 10.5,
    letterSpacing: 1
  },
  registerLinkText: {
    color: colors.gold,
    fontWeight: '700',
    fontSize: 12.5
  },
  presetSection: {
    backgroundColor: '#12171B',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 10,
    padding: 16
  },
  presetSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12
  },
  presetGoldDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.gold
  },
  presetSectionTitle: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4
  },
  presetGrid: {
    flexDirection: 'row',
    gap: 8
  },
  presetCard: {
    flex: 1,
    backgroundColor: '#182026',
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.2)',
    borderRadius: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center'
  },
  presetRoleBadge: {
    color: colors.gold,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 2
  },
  presetName: {
    color: colors.white,
    fontSize: 11.5,
    fontWeight: '600'
  },
  presetSub: {
    color: colors.textSecondary,
    fontSize: 9.5,
    marginTop: 2
  }
});
