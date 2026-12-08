import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { EmptyState } from '../../src/components/EmptyState';
import { api } from '../../src/api/client';
import { PromptModal } from '../../src/admin/ui';

interface Review { id: string; rating: number; comment?: string | null; punctuality?: number | null; professionalism?: number | null; vehicleCondition?: number | null; comfort?: number | null; date: string; reported: boolean }

/** The chauffeur's own ratings. Customer names are never shown; a review that looks wrong can be reported to dispatch. */
export default function ChauffeurReviewsScreen() {
  const [data, setData] = useState<{ summary: { reviews: number; average: number | null }; reviews: Review[] } | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setData(await api.request('/chauffeur/reviews')); setError(''); } catch (e: any) { setError(e?.message || 'Could not load your ratings.'); } finally { setRefreshing(false); setLoaded(true); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const sendReport = async (id: string, text: string) => {
    try { await api.request(`/chauffeur/reviews/${id}/report`, { method: 'POST', body: JSON.stringify({ reason: text.trim() }) }); Alert.alert('Reported', 'Dispatch will look at it.'); load(); } catch (e: any) { Alert.alert('Could not report', e?.message || 'Try again.'); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <BrandHeader title="My ratings" subtitle="What customers said" />
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.gold} onRefresh={() => { setRefreshing(true); load(); }} />}>
        {!loaded && !error && <ActivityIndicator color={colors.gold} size="large" style={{ marginTop: 40 }} accessibilityLabel="Loading" />}
        {!!error && <Text style={styles.error}>{error}</Text>}
        {data && (
          <View style={styles.summary}>
            <Text style={styles.big}>{data.summary.reviews ? `${data.summary.average} / 5` : 'No ratings yet'}</Text>
            <Text style={styles.small}>{data.summary.reviews} review{data.summary.reviews === 1 ? '' : 's'}</Text>
          </View>
        )}
        {data && data.reviews.length === 0 && <EmptyState title="No reviews yet" description="Customers can rate you after a completed journey." icon="★" />}
        {data?.reviews.map((r) => (
          <View key={r.id} style={styles.card}>
            <Text style={styles.stars}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}  <Text style={styles.small}>{new Date(r.date).toLocaleDateString('en-GB')}</Text></Text>
            {!!r.comment && <Text style={styles.comment}>{r.comment}</Text>}
            <Text style={styles.small}>
              {[r.punctuality && `Punctuality ${r.punctuality}`, r.professionalism && `Professionalism ${r.professionalism}`, r.vehicleCondition && `Vehicle ${r.vehicleCondition}`, r.comfort && `Comfort ${r.comfort}`].filter(Boolean).join(' • ')}
            </Text>
            {r.reported ? <Text style={styles.small}>Reported, under review</Text> : (
              <TouchableOpacity onPress={() => setReporting(r.id)} accessibilityRole="button"><Text style={styles.link}>Report this review</Text></TouchableOpacity>
            )}
          </View>
        ))}
      </ScrollView>
      <PromptModal visible={!!reporting} title="Report this review" message="Tell dispatch what is wrong with it. The review stays visible until they decide." inputLabel="What is wrong" required confirmLabel="Report" onCancel={() => setReporting(null)} onConfirm={async (t) => { const id = reporting!; setReporting(null); await sendReport(id, t); }} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.charcoal },
  content: { padding: spacing.gutter, gap: spacing.md },
  summary: { backgroundColor: colors.charcoalCard, borderWidth: 1, borderColor: colors.gold, borderRadius: layout.cardBorderRadius, padding: spacing.md },
  big: { color: colors.gold, fontSize: 28, fontWeight: '700' },
  small: { color: colors.textSecondary, fontSize: 12 },
  card: { backgroundColor: colors.charcoalCard, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: layout.cardBorderRadius, padding: spacing.md, gap: 4 },
  stars: { color: colors.gold, fontSize: 18 },
  comment: { color: colors.white, fontSize: typography.fontSize.sm },
  link: { color: colors.gold, fontSize: 12, fontWeight: '700', marginTop: 4 },
  error: { color: '#F87171' }
});
