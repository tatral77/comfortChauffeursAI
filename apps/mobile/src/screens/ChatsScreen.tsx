import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../theme/tokens';
import { BrandHeader } from '../components/BrandHeader';
import { api } from '../api/client';
import { useChatUnread } from '../chat/ChatContext';

interface Row {
  jobId: string;
  bookingReference?: string;
  yourRole: 'customer' | 'chauffeur' | 'staff';
  title: string;
  subtitle: string;
  pickupAt: string | null;
  cancelled: boolean;
  last: { text: string; at: string; from: string; mine: boolean } | null;
  unread: number;
}

const when = (iso: string) => {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short' });
};

/** Every journey conversation for whoever is signed in. Shared by all roles; tapping a row opens the chat on its own screen. */
export function ChatsScreen() {
  const router = useRouter();
  const { refresh } = useChatUnread();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await api.request<Row[]>('/conversations'));
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load your chats.');
      setRows((r) => r || []);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      refresh();
      const t = setInterval(load, 15000);
      return () => clearInterval(t);
    }, [load, refresh])
  );

  useEffect(() => { load(); }, [load]);

  return (
    <SafeAreaView style={styles.safe}>
      <BrandHeader title="Chats" subtitle="Your journey conversations" showRoleBadge />
      {rows === null ? (
        <ActivityIndicator color={colors.gold} style={{ marginTop: spacing.xxxl }} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.jobId}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.gold} onRefresh={async () => { setRefreshing(true); await load(); await refresh(); setRefreshing(false); }} />}
          ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : undefined}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyIcon}>💬</Text>
              <Text style={styles.emptyTitle}>No chats yet</Text>
              <Text style={styles.emptyText}>Messages from the Comfort Chauffeurs team appear here, and a chat opens for each journey once your chauffeur has confirmed it.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity style={[styles.row, item.unread > 0 && styles.rowUnread]} onPress={() => router.push({ pathname: '/chat/[jobId]', params: { jobId: item.jobId } } as any)} accessibilityRole="button" accessibilityLabel={`Open chat with ${item.title}${item.unread ? `, ${item.unread} unread` : ''}`}>
              <View style={styles.avatar}><Text style={styles.avatarText}>{(item.title || '?').slice(0, 1).toUpperCase()}</Text></View>
              <View style={styles.body}>
                <View style={styles.topLine}>
                  <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
                  <Text style={styles.time}>{item.last ? when(item.last.at) : item.pickupAt ? when(item.pickupAt) : ''}</Text>
                </View>
                <Text style={styles.sub} numberOfLines={1}>{item.subtitle}{item.cancelled ? ' · cancelled' : ''}</Text>
                <View style={styles.bottomLine}>
                  <Text style={[styles.preview, item.unread > 0 && styles.previewUnread]} numberOfLines={1}>
                    {item.last ? `${item.last.mine ? 'You: ' : ''}${item.last.text}` : 'No messages yet. Say hello.'}
                  </Text>
                  {item.unread > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{item.unread > 99 ? '99+' : item.unread}</Text></View>}
                </View>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.charcoal },
  list: { padding: spacing.lg, gap: spacing.sm, flexGrow: 1 },
  row: { flexDirection: 'row', gap: spacing.md, backgroundColor: colors.charcoalCard, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: layout.cardBorderRadius, padding: spacing.md },
  rowUnread: { borderColor: colors.gold },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(215,182,93,0.18)', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.gold, fontWeight: '800', fontSize: 18 },
  body: { flex: 1, minWidth: 0 },
  topLine: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  title: { color: colors.white, fontFamily: typography.fontFamily.sans, fontWeight: '700', fontSize: typography.fontSize.body, flexShrink: 1 },
  time: { color: colors.textSecondary, fontSize: 11 },
  sub: { color: colors.textSecondary, fontSize: 12, marginTop: 1 },
  bottomLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 4 },
  preview: { color: colors.textSecondary, fontSize: 13, flex: 1 },
  previewUnread: { color: colors.white, fontWeight: '600' },
  badge: { backgroundColor: colors.gold, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: colors.charcoal, fontWeight: '800', fontSize: 11 },
  error: { color: '#F87171', marginBottom: spacing.sm },
  empty: { alignItems: 'center', paddingTop: spacing.xxxl * 2, paddingHorizontal: spacing.xl, gap: spacing.sm },
  emptyIcon: { fontSize: 40 },
  emptyTitle: { color: colors.white, fontWeight: '700', fontSize: 18 },
  emptyText: { color: colors.textSecondary, textAlign: 'center', lineHeight: 20 }
});
