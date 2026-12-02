import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
  ViewStyle
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../theme/tokens';
import { BrandHeader } from '../components/BrandHeader';

/* ------------------------------------------------------------------ formatting */

export const fmtDateTime = (v: unknown): string => {
  if (!v) return '-';
  const d = new Date(v as string);
  return Number.isNaN(d.getTime())
    ? String(v)
    : d.toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
export const fmtDate = (v: unknown): string => {
  if (!v) return '-';
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(`${s.slice(0, 10)}T12:00:00Z`);
    return d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric' });
};
export const money = (pence: unknown): string => `£${(Number(pence || 0) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const label = (s: unknown): string => String(s || '').replace(/_/g, ' ');

/** Days from today until a YYYY-MM-DD date (negative when past). null when there is no date. */
export const daysUntil = (v: unknown): number | null => {
  if (!v) return null;
  const s = String(v).slice(0, 10);
  const t = new Date(`${s}T00:00:00`);
  if (Number.isNaN(t.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((t.getTime() - today.getTime()) / 86400000);
};
/** Colour for an expiry date: red when past, amber within 30 days, green otherwise. */
export const expiryColor = (v: unknown): string => {
  const d = daysUntil(v);
  if (d === null) return colors.textSecondary;
  if (d < 0) return '#F87171';
  if (d <= 30) return '#FBBF24';
  return '#34D399';
};
export const errMessage = (e: any): string => (typeof e === 'string' ? e : e?.message || 'Something went wrong. Please try again.');

/* ------------------------------------------------------------------ data loading */

export function useLoad<T>(fetcher: () => Promise<T>, deps: React.DependencyList = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const run = useCallback(
    async (pull = false) => {
      if (pull) setRefreshing(true);
      else setLoading(true);
      try {
        const d = await fetcher();
        if (alive.current) {
          setData(d);
          setError(null);
        }
      } catch (e) {
        if (alive.current) setError(errMessage(e));
      } finally {
        if (alive.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    deps
  );
  useEffect(() => { run(false); }, [run]);
  return { data, loading, refreshing, error, reload: () => run(false), pull: () => run(true), setData };
}

/* ------------------------------------------------------------------ layout */

interface ScreenProps {
  title: string;
  subtitle?: string;
  back?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AdminScreen({ title, subtitle, back, onRefresh, refreshing, loading, error, onRetry, children, footer }: ScreenProps) {
  const router = useRouter();
  return (
    <SafeAreaView style={s.safe}>
      <BrandHeader title={title} subtitle={subtitle} onBack={back ? () => (router.canGoBack() ? router.back() : router.replace('/(admin)')) : undefined} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.gold} /> : undefined}
      >
        {error ? (
          <View style={s.errorBox} accessibilityRole="alert">
            <Text style={s.errorText}>{error}</Text>
            {onRetry && <Btn title="Try again" variant="secondary" onPress={onRetry} />}
          </View>
        ) : null}
        {loading && !error ? <ActivityIndicator color={colors.gold} style={{ marginVertical: spacing.xxxl }} /> : null}
        {!loading || error ? children : null}
      </ScrollView>
      </KeyboardAvoidingView>
      {footer}
    </SafeAreaView>
  );
}

export const SectionTitle = ({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) => (
  <View style={s.sectionRow}>
    <Text style={s.sectionTitle}>{children}</Text>
    {right}
  </View>
);

export const Card = ({ children, style, onPress, accent }: { children: React.ReactNode; style?: ViewStyle; onPress?: () => void; accent?: string }) => {
  const body = <View style={[s.card, accent ? { borderLeftColor: accent, borderLeftWidth: 3 } : null, style]}>{children}</View>;
  return onPress ? (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} accessibilityRole="button">
      {body}
    </TouchableOpacity>
  ) : (
    body
  );
};

export const Row = ({ k, v, vColor }: { k: string; v?: React.ReactNode; vColor?: string }) =>
  v === undefined || v === null || v === '' ? null : (
    <View style={s.kv}>
      <Text style={s.k}>{k}</Text>
      <Text style={[s.v, vColor ? { color: vColor } : null]}>{v}</Text>
    </View>
  );

export const Pill = ({ text, tone = 'neutral' }: { text: string; tone?: 'good' | 'warn' | 'bad' | 'neutral' | 'gold' }) => {
  const map = {
    good: ['#064E3B', '#34D399'],
    warn: ['#78350F', '#FBBF24'],
    bad: ['#7F1D1D', '#F87171'],
    neutral: ['#2B343D', '#C7D0D9'],
    gold: ['rgba(215,182,93,0.18)', colors.gold]
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Text style={[s.pillText, { color: fg }]}>{text.toUpperCase()}</Text>
    </View>
  );
};

export const statusTone = (status: string): 'good' | 'warn' | 'bad' | 'neutral' | 'gold' => {
  const t = (status || '').toLowerCase();
  if (['confirmed', 'completed', 'approved', 'active', 'accepted', 'resolved', 'paid', 'sent'].includes(t)) return 'good';
  if (['cancelled', 'rejected', 'declined', 'critical', 'failed', 'expired', 'inactive', 'rejected_unsafe'].includes(t)) return 'bad';
  if (['pending', 'requested', 'submitted', 'under_review', 'draft', 'maintenance', 'on_hold', 'hold', 'major', 'pending_review', 'received', 'reported', 'open', 'quarantined'].includes(t)) return 'warn';
  return 'neutral';
};

export const Chips = <T extends string>({
  options,
  value,
  onChange
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
    {options.map((o) => (
      <TouchableOpacity
        key={o.value}
        onPress={() => onChange(o.value)}
        style={[s.chip, value === o.value && s.chipOn]}
        accessibilityRole="button"
        accessibilityState={{ selected: value === o.value }}
      >
        <Text style={[s.chipText, value === o.value && s.chipTextOn]}>{o.label}</Text>
      </TouchableOpacity>
    ))}
  </ScrollView>
);

export const SearchField = (p: TextInputProps) => (
  <TextInput
    {...p}
    placeholderTextColor={colors.textMuted}
    autoCapitalize="none"
    autoCorrect={false}
    style={[s.input, { marginBottom: spacing.md }]}
    accessibilityLabel={p.placeholder}
  />
);

export const Field = ({ label: l, ...p }: TextInputProps & { label: string }) => (
  <View style={{ marginBottom: spacing.md }}>
    <Text style={s.fieldLabel}>{l}</Text>
    <TextInput {...p} placeholderTextColor={colors.textMuted} style={[s.input, p.multiline && { minHeight: 90, textAlignVertical: 'top' }, p.style]} />
  </View>
);

export const Btn = ({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  small
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'good';
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
}) => {
  const bg = { primary: colors.gold, secondary: 'transparent', danger: '#7F1D1D', good: '#064E3B' }[variant];
  const fg = { primary: colors.charcoal, secondary: colors.gold, danger: '#FCA5A5', good: '#6EE7B7' }[variant];
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[s.btn, small && s.btnSmall, { backgroundColor: bg, borderColor: variant === 'secondary' ? colors.gold : bg, opacity: disabled ? 0.5 : 1 }]}
    >
      {loading ? <ActivityIndicator size="small" color={fg} /> : <Text style={[s.btnText, small && { fontSize: 11 }, { color: fg }]}>{title.toUpperCase()}</Text>}
    </TouchableOpacity>
  );
};

export const Notice = ({ type, text }: { type: 'success' | 'error'; text: string }) => (
  <View style={[s.notice, { borderColor: type === 'success' ? '#10B981' : '#EF4444', backgroundColor: type === 'success' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)' }]} accessibilityRole={type === 'error' ? 'alert' : undefined}>
    <Text style={{ color: type === 'success' ? '#6EE7B7' : '#FCA5A5', fontSize: typography.fontSize.body }}>{text}</Text>
  </View>
);

export const Empty = ({ text }: { text: string }) => <Text style={s.empty}>{text}</Text>;

/* ------------------------------------------------------------------ dialogs (work on phone and in the web preview) */

interface PromptProps {
  visible: boolean;
  title: string;
  message?: string;
  /** Ask for text. Omit for a plain confirmation. */
  inputLabel?: string;
  required?: boolean;
  confirmLabel?: string;
  danger?: boolean;
  initial?: string;
  onCancel: () => void;
  onConfirm: (text: string) => void | Promise<void>;
}

export function PromptModal({ visible, title, message, inputLabel, required, confirmLabel = 'Confirm', danger, initial = '', onCancel, onConfirm }: PromptProps) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) setText(initial); }, [visible, initial]);
  const invalid = !!inputLabel && !!required && !text.trim();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView behavior="padding" style={s.modalWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Close dialog" />
        <View style={s.modal} accessibilityViewIsModal>
          <Text style={s.modalTitle}>{title}</Text>
          {message ? <Text style={s.modalMsg}>{message}</Text> : null}
          {inputLabel ? <Field label={inputLabel} value={text} onChangeText={setText} multiline autoFocus /> : null}
          <View style={{ flexDirection: 'row', gap: spacing.sm, justifyContent: 'flex-end' }}>
            <Btn title="Cancel" variant="secondary" small onPress={onCancel} />
            <Btn
              title={confirmLabel}
              variant={danger ? 'danger' : 'primary'}
              small
              loading={busy}
              disabled={invalid}
              onPress={async () => {
                setBusy(true);
                try {
                  await onConfirm(text.trim());
                } finally {
                  setBusy(false);
                }
              }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Convenience: run an async action, show a success or error notice, then reload. */
export function useAction(after?: () => void) {
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(
    async (key: string, fn: () => Promise<unknown>, ok: string) => {
      setBusy(key);
      setNotice(null);
      try {
        await fn();
        setNotice({ type: 'success', text: ok });
        after?.();
      } catch (e) {
        setNotice({ type: 'error', text: errMessage(e) });
      } finally {
        setBusy(null);
      }
    },
    [after]
  );
  return { notice, busy, run, setNotice };
}

/* ------------------------------------------------------------------ styles */

export const adminStyles = { colors, spacing, typography, layout };

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.charcoal },
  content: { padding: spacing.gutter, paddingBottom: spacing.xxxl * 2, gap: spacing.md },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm },
  sectionTitle: { color: colors.gold, fontSize: 12, fontWeight: '700', letterSpacing: 1.4, textTransform: 'uppercase' },
  card: { backgroundColor: colors.charcoalCard, borderRadius: layout.cardBorderRadius, borderWidth: 1, borderColor: colors.charcoalBorder, padding: spacing.lg, gap: 6 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  k: { color: colors.textSecondary, fontSize: typography.fontSize.xs, flexShrink: 0, maxWidth: '40%' },
  v: { color: colors.white, fontSize: typography.fontSize.body, flex: 1, textAlign: 'right' },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  pillText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  chips: { gap: spacing.sm, paddingVertical: spacing.xs },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.charcoalBorder, backgroundColor: colors.charcoalCard },
  chipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  chipTextOn: { color: colors.charcoal },
  input: { backgroundColor: colors.charcoalSurface, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: layout.buttonBorderRadius, paddingHorizontal: spacing.md, paddingVertical: spacing.md, color: colors.white, fontFamily: typography.fontFamily.sans, fontSize: typography.fontSize.body },
  fieldLabel: { color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1, marginBottom: 4 },
  btn: { borderRadius: layout.buttonBorderRadius, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 12, minHeight: 36 },
  btnText: { fontWeight: '700', fontSize: 12, letterSpacing: 1 },
  notice: { borderWidth: 1, borderRadius: 8, padding: spacing.md },
  empty: { color: colors.textSecondary, textAlign: 'center', paddingVertical: spacing.xl },
  errorBox: { backgroundColor: 'rgba(239,68,68,0.1)', borderColor: '#EF4444', borderWidth: 1, borderRadius: 8, padding: spacing.md, gap: spacing.sm },
  errorText: { color: '#FCA5A5', fontSize: typography.fontSize.body },
  modalWrap: { flex: 1, justifyContent: 'center', padding: spacing.xl, backgroundColor: colors.scrim },
  modal: { backgroundColor: colors.charcoalCard, borderRadius: layout.cardBorderRadius, borderWidth: 1, borderColor: colors.charcoalBorder, padding: spacing.xl, gap: spacing.md },
  modalTitle: { color: colors.white, fontFamily: typography.fontFamily.serif, fontSize: 20 },
  modalMsg: { color: colors.textSecondary, fontSize: typography.fontSize.body, lineHeight: 20 }
});
