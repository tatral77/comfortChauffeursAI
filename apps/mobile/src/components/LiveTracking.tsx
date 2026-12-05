import React, { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { api } from '../api/client';
import { colors, layout, spacing, typography } from '../theme/tokens';

interface Tracking {
  available: boolean;
  status: string;
  reason?: string;
  position?: { lat: number; lng: number; recordedAt: string } | null;
  ageSeconds?: number;
  stale?: boolean;
}

const LABEL: Record<string, string> = {
  en_route: 'Your chauffeur is on the way',
  arrived: 'Your chauffeur has arrived',
  passenger_onboard: 'Journey under way',
  in_progress: 'Journey under way'
};

/**
 * Follow the car while the journey is live. Shows the latest reported position and opens it in the phone's maps app. Refreshes every
 * 10 seconds. Nothing is shown before the chauffeur is on the way or after the journey ends, and no chauffeur details are included.
 */
export function LiveTracking({ jobId }: { jobId: string }) {
  const [t, setT] = useState<Tracking | null>(null);

  const load = useCallback(async () => {
    try {
      setT(await api.request<Tracking>(`/tracking/jobs/${jobId}`));
    } catch {
      setT(null);
    }
  }, [jobId]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [load]);

  if (!t || !t.available) return null;
  const p = t.position;
  const mins = Math.round((t.ageSeconds || 0) / 60);

  return (
    <View style={styles.card} accessibilityLabel="Live journey tracking">
      <Text style={styles.title}>{LABEL[t.status] || 'Journey under way'}</Text>
      {!p ? (
        <Text style={styles.meta}>{t.reason || 'Waiting for the first position from your chauffeur.'}</Text>
      ) : (
        <>
          <Text style={[styles.meta, t.stale && { color: '#FBBF24' }]}>
            {t.stale ? 'The last position is a while old; the phone may have lost signal. ' : ''}
            Updated {(t.ageSeconds || 0) < 60 ? 'just now' : `${mins} min ago`}.
          </Text>
          <TouchableOpacity
            style={styles.button}
            accessibilityRole="button"
            onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`).catch(() => undefined)}
          >
            <Text style={styles.buttonText}>SEE WHERE YOUR CHAUFFEUR IS</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.charcoalCard, borderWidth: 1, borderColor: colors.gold, borderRadius: layout.cardBorderRadius, padding: spacing.md, marginBottom: spacing.md, gap: spacing.xs },
  title: { color: colors.gold, fontSize: typography.fontSize.body, fontWeight: '700' },
  meta: { color: colors.textSecondary, fontSize: typography.fontSize.xs },
  button: { backgroundColor: colors.gold, borderRadius: 6, paddingVertical: spacing.sm, alignItems: 'center', marginTop: spacing.xs },
  buttonText: { color: colors.charcoal, fontWeight: '700', fontSize: typography.fontSize.xs, letterSpacing: 1 }
});
