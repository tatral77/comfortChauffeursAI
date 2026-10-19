import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Alert } from 'react-native';
import { colors, layout, spacing, typography } from '../theme/tokens';
import { api } from '../api/client';
import { PrimaryButton } from './PrimaryButton';
import { SecondaryButton } from './SecondaryButton';

interface JobReview {
  jobId: string;
  vehicle?: string;
  chauffeur?: string | null;
  canReview: boolean;
  reason?: string | null;
  review: null | { rating: number; comment?: string | null; status: string; canEdit: boolean; canEditUntil: string };
}

const CATS: Array<[string, string]> = [
  ['punctuality_rating', 'Punctuality'],
  ['professionalism_rating', 'Professionalism'],
  ['vehicle_condition_rating', 'Vehicle'],
  ['comfort_rating', 'Comfort']
];

function Stars({ value, onChange, size = 28 }: { value: number; onChange: (n: number) => void; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} accessibilityRole="radiogroup">
      {[1, 2, 3, 4, 5].map((n) => (
        <TouchableOpacity key={n} onPress={() => onChange(n)} accessibilityRole="radio" accessibilityState={{ checked: value === n }} accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}>
          <Text style={{ fontSize: size, color: n <= value ? colors.gold : colors.charcoalBorder }}>★</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** Lets the customer rate each completed vehicle/journey of a booking, edit it for a short time, or withdraw it. */
export function RideReviewCard({ reference }: { reference: string }) {
  const [jobs, setJobs] = useState<JobReview[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({ rating: 0, comment: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.request<{ jobs: JobReview[] }>(`/customer/bookings/${encodeURIComponent(reference)}/reviews`);
      setJobs(r.jobs);
    } catch {
      setJobs(null);
    }
  }, [reference]);
  useEffect(() => { load(); }, [load]);

  if (!jobs || !jobs.some((j) => j.canReview || j.review)) return null;

  const start = (j: JobReview) => {
    setOpen(j.jobId);
    setEditing(!!j.review);
    setForm(j.review ? { rating: j.review.rating, comment: j.review.comment || '' } : { rating: 0, comment: '' });
  };

  const send = async (j: JobReview) => {
    if (!form.rating) { Alert.alert('Rating', 'Please choose a star rating.'); return; }
    setBusy(true);
    try {
      const body: Record<string, unknown> = { rating: form.rating, comment: form.comment || undefined };
      for (const [k] of CATS) if (form[k]) body[k] = form[k];
      await api.request(`/customer/jobs/${j.jobId}/review`, { method: editing ? 'PUT' : 'POST', body: JSON.stringify(body) });
      setOpen(null);
      Alert.alert('Thank you', 'Your rating has been saved.');
      await load();
    } catch (e: any) {
      Alert.alert('Could not save', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const withdraw = (j: JobReview) => {
    Alert.alert('Withdraw rating', 'Your comment will be erased and the rating will no longer count.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Withdraw',
        style: 'destructive',
        onPress: async () => {
          try { await api.request(`/customer/jobs/${j.jobId}/review`, { method: 'DELETE' }); await load(); } catch (e: any) { Alert.alert('Could not withdraw', e?.message || 'Please try again.'); }
        }
      }
    ]);
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>RATE YOUR CHAUFFEUR</Text>
      {jobs.map((j) => (
        <View key={j.jobId} style={styles.card}>
          <Text style={styles.name}>{j.vehicle || 'Your journey'}{j.chauffeur ? ` with ${j.chauffeur}` : ''}</Text>
          {j.review && open !== j.jobId && (
            <>
              <Text style={styles.stars}>{'★'.repeat(j.review.rating)}{'☆'.repeat(5 - j.review.rating)}  <Text style={styles.small}>({j.review.status})</Text></Text>
              {!!j.review.comment && <Text style={styles.body}>{j.review.comment}</Text>}
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
                {j.review.canEdit && <SecondaryButton title="EDIT" onPress={() => start(j)} />}
                {j.review.status !== 'withdrawn' && <SecondaryButton title="WITHDRAW" onPress={() => withdraw(j)} />}
              </View>
            </>
          )}
          {!j.review && !j.canReview && <Text style={styles.small}>{j.reason}</Text>}
          {!j.review && j.canReview && open !== j.jobId && <PrimaryButton title="RATE THIS JOURNEY" onPress={() => start(j)} style={{ marginTop: spacing.sm }} />}
          {open === j.jobId && (
            <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
              <Stars value={form.rating} onChange={(n) => setForm({ ...form, rating: n })} size={34} />
              {CATS.map(([k, label]) => (
                <View key={k} style={styles.rowBetween}>
                  <Text style={styles.small}>{label}</Text>
                  <Stars size={20} value={form[k] || 0} onChange={(n) => setForm({ ...form, [k]: n })} />
                </View>
              ))}
              <TextInput style={styles.input} value={form.comment} onChangeText={(t) => setForm({ ...form, comment: t })} placeholder="Comments (optional)" placeholderTextColor={colors.textSecondary} multiline maxLength={2000} />
              <Text style={styles.small}>Your chauffeur sees your rating without your name.</Text>
              <PrimaryButton title={busy ? 'SAVING...' : editing ? 'SAVE CHANGES' : 'SEND RATING'} onPress={() => send(j)} disabled={busy} />
              <SecondaryButton title="CANCEL" onPress={() => setOpen(null)} />
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.lg, gap: spacing.sm },
  title: { color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1.5 },
  card: { backgroundColor: colors.charcoalCard, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: layout.cardBorderRadius, padding: spacing.md },
  name: { color: colors.white, fontSize: typography.fontSize.body, fontWeight: '700' },
  stars: { color: colors.gold, fontSize: 22, marginTop: spacing.xs },
  body: { color: colors.textSecondary, marginTop: spacing.xs },
  small: { color: colors.textSecondary, fontSize: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  input: { backgroundColor: colors.charcoalSurface, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 6, color: colors.white, padding: spacing.sm, minHeight: 70, textAlignVertical: 'top' }
});
