import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { PasswordField } from '../../src/components/PasswordField';
import { api } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';

const PASSWORD_MIN = 10;
const msg = (e: any, fallback: string) => (Array.isArray(e?.message) ? e.message.join(', ') : e?.message || fallback);

/** The customer's own details and security: edit name and phone, change password, download their data, ask to close the account. */
export default function CustomerProfileScreen() {
  const router = useRouter();
  const { user, refreshProfile, logout } = useAuth();
  const [name, setName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [closing, setClosing] = useState<{ status: string } | null>(null);
  const [busy, setBusy] = useState('');
  const isCustomerOnly = (user?.roles || []).every((r) => r === 'customer');

  useEffect(() => {
    api.getMyClosureRequest().then((r) => setClosing(r && r.status === 'pending' ? r : null)).catch(() => undefined);
  }, []);

  const changed = name.trim() !== (user?.fullName || '') || phone.trim() !== (user?.phone || '');

  const saveProfile = async () => {
    setSaving(true);
    try {
      await api.updateMyProfile({ fullName: name.trim(), phone: phone.trim() });
      await refreshProfile();
      Alert.alert('Saved', 'Your details have been saved.');
    } catch (e: any) {
      Alert.alert('Could not save', msg(e, 'Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async () => {
    if (next.length < PASSWORD_MIN) return Alert.alert('Password too short', `Choose a password of at least ${PASSWORD_MIN} characters.`);
    if (next !== confirm) return Alert.alert('Passwords do not match', 'Type the same new password twice.');
    setPwBusy(true);
    try {
      await api.changeMyPassword(current, next);
      Alert.alert('Password changed', 'You have been signed out on every device. Please sign in with your new password.', [
        { text: 'OK', onPress: async () => { await logout().catch(() => undefined); router.replace('/(auth)/login'); } }
      ]);
    } catch (e: any) {
      Alert.alert('Could not change password', msg(e, 'Please try again.'));
      setPwBusy(false);
    }
  };

  const download = async () => {
    setBusy('export');
    try {
      const data = await api.exportMyData();
      await Share.share({ title: 'My Comfort Chauffeurs data', message: JSON.stringify(data, null, 2) });
    } catch (e: any) {
      Alert.alert('Could not prepare your data', msg(e, 'Please try again.'));
    } finally {
      setBusy('');
    }
  };

  const close = () =>
    Alert.alert(
      'Close my account?',
      'We will remove your name, phone number and sign-in. Booking and payment records are kept as the law requires. You cannot do this while a booking is unfinished. Our team confirms by email.',
      [
        { text: 'Keep my account', style: 'cancel' },
        {
          text: 'Ask us to close it',
          style: 'destructive',
          onPress: async () => {
            setBusy('close');
            try {
              setClosing(await api.requestAccountClosure());
              Alert.alert('Request sent', 'We will confirm by email.');
            } catch (e: any) {
              Alert.alert('Could not send the request', msg(e, 'Please try again.'));
            } finally {
              setBusy('');
            }
          }
        }
      ]
    );

  const withdraw = async () => {
    try {
      await api.withdrawAccountClosure();
      setClosing(null);
      Alert.alert('Withdrawn', 'Your account stays open.');
    } catch (e: any) {
      Alert.alert('Could not withdraw', msg(e, 'Please try again.'));
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="My Details" subtitle="Profile and security" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.cardTitle}>YOUR DETAILS</Text>
          <Text style={styles.label}>FULL NAME</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} autoComplete="name" placeholderTextColor={colors.charcoalMuted} />
          <Text style={styles.label}>PHONE (OPTIONAL)</Text>
          <TextInput style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="+44 7700 900123" placeholderTextColor={colors.charcoalMuted} />
          <Text style={styles.note}>{user?.email}. To change your email address, please contact our office.</Text>
          <PrimaryButton title={saving ? 'SAVING...' : 'SAVE DETAILS'} onPress={saveProfile} loading={saving} disabled={!changed || saving} />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>CHANGE PASSWORD</Text>
          <Text style={styles.label}>CURRENT PASSWORD</Text>
          <PasswordField value={current} onChangeText={setCurrent} placeholder="Current password" />
          <Text style={styles.label}>NEW PASSWORD (AT LEAST {PASSWORD_MIN} CHARACTERS)</Text>
          <PasswordField value={next} onChangeText={setNext} placeholder="New password" />
          <Text style={styles.label}>RETYPE NEW PASSWORD</Text>
          <PasswordField value={confirm} onChangeText={setConfirm} placeholder="Retype new password" />
          <Text style={styles.note}>You will be signed out on every device and asked to sign in again.</Text>
          <PrimaryButton title={pwBusy ? 'CHANGING...' : 'CHANGE PASSWORD'} onPress={savePassword} loading={pwBusy} disabled={pwBusy || !current || !next || !confirm} />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>YOUR DATA</Text>
          <Text style={styles.note}>Share or save a copy of the personal information we hold for you: details, bookings, quotations, requests, messages and ratings.</Text>
          <SecondaryButton title={busy === 'export' ? 'PREPARING...' : 'DOWNLOAD MY DATA'} onPress={download} loading={busy === 'export'} disabled={busy === 'export'} />
          {isCustomerOnly && (
            <View style={{ marginTop: spacing.lg }}>
              <Text style={styles.cardTitle}>CLOSE MY ACCOUNT</Text>
              {closing ? (
                <>
                  <Text style={[styles.note, { color: colors.gold }]}>You asked us to close your account. Our team will confirm by email.</Text>
                  <SecondaryButton title="WITHDRAW MY REQUEST" onPress={withdraw} />
                </>
              ) : (
                <>
                  <Text style={styles.note}>We remove your name, phone number and sign-in. Booking and payment records are kept as the law requires.</Text>
                  <SecondaryButton title={busy === 'close' ? 'SENDING...' : 'CLOSE MY ACCOUNT'} onPress={close} loading={busy === 'close'} disabled={busy === 'close'} />
                </>
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.charcoal },
  content: { padding: spacing.gutter, paddingBottom: spacing.xl },
  card: { backgroundColor: colors.charcoalCard, borderRadius: layout.cardBorderRadius, padding: spacing.lg, borderWidth: 1, borderColor: colors.charcoalBorder, marginBottom: spacing.lg },
  cardTitle: { color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1, marginBottom: spacing.sm },
  label: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1, marginTop: spacing.sm, marginBottom: spacing.xs },
  input: {
    backgroundColor: colors.charcoalSurface, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: layout.buttonBorderRadius,
    paddingHorizontal: spacing.md, paddingVertical: spacing.md, color: colors.white, fontFamily: typography.fontFamily.sans, fontSize: typography.fontSize.body
  },
  note: { color: colors.textSecondary, fontSize: typography.fontSize.body, lineHeight: 20, marginVertical: spacing.md }
});
