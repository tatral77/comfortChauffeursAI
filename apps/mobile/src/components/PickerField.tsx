import React, { useState } from 'react';
import { Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View, StyleProp, ViewStyle } from 'react-native';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { colors, layout, spacing, typography } from '../theme/tokens';

const pad = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' to a local Date at noon (so no time zone can move the day). */
export function parseYmd(v: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0) : new Date();
}
export const formatYmd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 'HH:mm' to a local Date today at that time. */
export function parseHm(v: string): Date {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v || '');
  const d = new Date();
  d.setHours(m ? Number(m[1]) : 10, m ? Number(m[2]) : 0, 0, 0);
  return d;
}
export const formatHm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const showDate = (v: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseYmd(v).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';

/**
 * A tappable field that opens the phone's own date or time picker (a dialog on Android, a wheel on iPhone). The value stays a plain
 * 'YYYY-MM-DD' or 'HH:mm' string, so it is the same wall-clock time whatever time zone the phone is in.
 */
export function PickerField({
  mode, value, onChange, minimumDate, placeholder, style, accessibilityLabel
}: {
  mode: 'date' | 'time';
  value: string;
  onChange: (next: string) => void;
  minimumDate?: Date;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const [open, setOpen] = useState(false);

  if (Platform.OS === 'web') {
    return (
      <TextInput
        style={[styles.field, style as any]}
        value={value}
        onChangeText={onChange}
        placeholder={mode === 'date' ? 'YYYY-MM-DD' : 'HH:MM'}
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel={accessibilityLabel}
      />
    );
  }

  const current = mode === 'date' ? parseYmd(value) : parseHm(value);
  const apply = (_e: DateTimePickerEvent, picked?: Date) => {
    if (Platform.OS === 'android') setOpen(false);
    if (_e.type === 'dismissed' || !picked) return;
    onChange(mode === 'date' ? formatYmd(picked) : formatHm(picked));
  };
  const text = mode === 'date' ? showDate(value) : value;

  return (
    <>
      <TouchableOpacity style={[styles.field, style]} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={accessibilityLabel || (mode === 'date' ? 'Choose date' : 'Choose time')}>
        <Text style={[styles.text, !text && { color: colors.textSecondary }]} numberOfLines={1}>{text || placeholder || (mode === 'date' ? 'Choose a date' : 'Choose a time')}</Text>
        <Text style={styles.icon}>{mode === 'date' ? '📅' : '🕒'}</Text>
      </TouchableOpacity>

      {Platform.OS === 'android' && open && (
        <DateTimePicker value={current} mode={mode} is24Hour display="default" minimumDate={mode === 'date' ? minimumDate : undefined} onChange={apply} />
      )}

      {Platform.OS === 'ios' && (
        <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
          <View style={styles.sheetWrap}>
            <View style={styles.sheet}>
              <DateTimePicker value={current} mode={mode} is24Hour display="spinner" themeVariant="dark" minimumDate={mode === 'date' ? minimumDate : undefined} onChange={apply} />
              <TouchableOpacity style={styles.done} onPress={() => setOpen(false)} accessibilityRole="button">
                <Text style={styles.doneText}>DONE</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: colors.charcoalSurface,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    paddingVertical: 10
  },
  text: { color: colors.white, fontSize: typography.fontSize.body, flexShrink: 1 },
  icon: { fontSize: 16 },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: colors.charcoalCard, paddingTop: spacing.md, paddingBottom: spacing.xl },
  done: { alignSelf: 'center', backgroundColor: colors.gold, borderRadius: 6, paddingHorizontal: spacing.xl, paddingVertical: 12, marginTop: spacing.sm },
  doneText: { color: colors.charcoal, fontWeight: '800', letterSpacing: 1 }
});
