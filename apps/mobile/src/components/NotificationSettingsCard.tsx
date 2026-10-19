import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { api } from '../api/client';
import { NotificationService } from '../notifications/NotificationService';
import { colors, layout, spacing, typography } from '../theme/tokens';

/** Push notification settings: turn push on or off, register this phone, and send a test message. */
export function NotificationSettingsCard() {
  const [prefs, setPrefs] = useState<{ pushEnabled: boolean; registeredDevices: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPrefs(await api.getNotificationPreferences());
    } catch (e: any) {
      setNote(e?.message || 'Could not load notification settings.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const toggle = async (value: boolean) => {
    setBusy('toggle');
    setNote(null);
    try {
      setPrefs(await api.setNotificationPreferences(value));
    } catch (e: any) {
      setNote(e?.message || 'Could not save the setting.');
    } finally {
      setBusy(null);
    }
  };

  const register = async () => {
    setBusy('register');
    setNote(null);
    const r = await NotificationService.registerForPushNotifications();
    await load();
    setNote(
      r.state === 'registered'
        ? 'This phone is registered for push notifications.'
        : r.state === 'denied'
          ? 'Notifications are blocked for this app. Allow them in your phone settings, then try again.'
          : r.reason
    );
    setBusy(null);
  };

  const test = async () => {
    setBusy('test');
    setNote(null);
    try {
      const r = await api.sendTestNotification();
      setNote(
        !r.pushEnabled
          ? 'Push is switched off, so only the in-app list was updated.'
          : r.registeredDevices === 0
            ? 'No phone is registered for push yet. A test message was added to your in-app list.'
            : 'Test notification sent. It should arrive on your phone within a few seconds.'
      );
    } catch (e: any) {
      setNote(e?.message || 'Could not send the test.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={s.card}>
      <Text style={s.pre}>PUSH NOTIFICATIONS</Text>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Text alerts on this phone</Text>
          <Text style={s.sub}>
            {prefs
              ? prefs.registeredDevices > 0
                ? `${prefs.registeredDevices} phone${prefs.registeredDevices === 1 ? '' : 's'} registered`
                : 'No phone registered yet'
              : 'Loading...'}
          </Text>
        </View>
        {prefs ? <Switch value={prefs.pushEnabled} onValueChange={toggle} disabled={busy === 'toggle'} trackColor={{ true: colors.gold, false: '#3A4754' }} thumbColor="#FFFFFF" accessibilityLabel="Push notifications" /> : <ActivityIndicator color={colors.gold} />}
      </View>
      <View style={s.actions}>
        <TouchableOpacity style={s.btn} onPress={register} disabled={busy !== null} accessibilityRole="button">
          <Text style={s.btnText}>{busy === 'register' ? 'WORKING...' : 'ENABLE ON THIS PHONE'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.btn} onPress={test} disabled={busy !== null} accessibilityRole="button">
          <Text style={s.btnText}>{busy === 'test' ? 'SENDING...' : 'SEND TEST'}</Text>
        </TouchableOpacity>
      </View>
      {note ? <Text style={s.note} accessibilityLiveRegion="polite">{note}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.charcoalCard, borderRadius: layout.cardBorderRadius, borderWidth: 1, borderColor: colors.charcoalBorder, padding: spacing.lg, marginBottom: spacing.md, gap: spacing.sm },
  pre: { color: colors.gold, fontSize: 10, fontWeight: '700', letterSpacing: 1.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { color: colors.white, fontFamily: typography.fontFamily.sans, fontSize: typography.fontSize.body },
  sub: { color: colors.textSecondary, fontSize: typography.fontSize.xs },
  actions: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  btn: { borderWidth: 1, borderColor: colors.gold, borderRadius: layout.buttonBorderRadius, paddingVertical: 10, paddingHorizontal: 12, minHeight: 40, justifyContent: 'center' },
  btnText: { color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  note: { color: colors.textSecondary, fontSize: typography.fontSize.xs, lineHeight: 18 }
});
