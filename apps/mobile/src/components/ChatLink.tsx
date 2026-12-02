import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, layout, spacing } from '../theme/tokens';
import { useChatUnread } from '../chat/ChatContext';

/** A button on a trip, job or booking that opens that journey's chat. Shows how many messages are waiting. */
export function ChatLink({ jobId, label = 'OPEN CHAT' }: { jobId: string; label?: string }) {
  const router = useRouter();
  const { byJob } = useChatUnread();
  const unread = byJob[jobId] || 0;
  return (
    <TouchableOpacity
      style={styles.btn}
      onPress={() => router.push({ pathname: '/chat/[jobId]', params: { jobId } } as any)}
      accessibilityRole="button"
      accessibilityLabel={`${label}${unread ? `, ${unread} unread` : ''}`}
    >
      <Text style={styles.icon}>💬</Text>
      <Text style={styles.text}>{label}</Text>
      {unread > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text></View>}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderWidth: 1, borderColor: colors.gold, borderRadius: layout.cardBorderRadius, paddingVertical: 12, marginTop: spacing.md },
  icon: { fontSize: 16 },
  text: { color: colors.gold, fontWeight: '800', letterSpacing: 1.2, fontSize: 12 },
  badge: { backgroundColor: '#F87171', minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 11 }
});
