import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { EmptyState } from '../../src/components/EmptyState';
import { api } from '../../src/api/client';

export default function CustomerInboxScreen() {
  const router = useRouter();
  const [threads, setThreads] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchThreads = async () => {
    try {
      const bookings = await api.getCustomerBookings();
      const activeThreads: any[] = [];

      if (Array.isArray(bookings)) {
        for (const b of bookings) {
          try {
            const msgs = await api.getBookingMessages(b.id);
            const lastMsg = Array.isArray(msgs) && msgs.length > 0 ? msgs[msgs.length - 1] : null;
            activeThreads.push({
              bookingId: b.id,
              publicReference: b.publicReference,
              serviceType: b.serviceType || b.job?.serviceType,
              status: b.status,
              lastMessage: lastMsg?.message || 'Chat thread open with Mayfair concierge',
              lastSender: lastMsg?.senderName || 'Concierge',
              lastTime: lastMsg?.createdAt || b.submittedAt || b.created_at,
              messageCount: Array.isArray(msgs) ? msgs.length : 0
            });
          } catch {
            activeThreads.push({
              bookingId: b.id,
              publicReference: b.publicReference,
              serviceType: b.serviceType || b.job?.serviceType,
              status: b.status,
              lastMessage: 'Tap to message concierge regarding this transfer',
              lastSender: 'Operations',
              lastTime: b.submittedAt || b.created_at,
              messageCount: 0
            });
          }
        }
      }

      setThreads(activeThreads);
    } catch {
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchThreads();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchThreads();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="Messages & Alerts" subtitle="Direct concierge communication" />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />
        }
      >
        {loading ? (
          <View style={styles.loaderContainer}>
            <ActivityIndicator color={colors.gold} size="large" />
            <Text style={styles.loaderText}>Syncing message channels...</Text>
          </View>
        ) : threads.length === 0 ? (
          <EmptyState
            title="No Active Message Threads"
            description="When you reserve a journey or receive a quotation, your private conversation with our Mayfair operations team will appear here."
            actionTitle="RESERVE A TRANSFER"
            onAction={() => router.push('/(customer)/book')}
          />
        ) : (
          threads.map((t) => (
            <TouchableOpacity
              key={t.bookingId}
              style={styles.card}
              onPress={() => router.push(`/(customer)/trip/${t.publicReference}` as any)}
            >
              <View style={styles.cardHeader}>
                <View>
                  <Text style={styles.refText}>{t.publicReference}</Text>
                  <Text style={styles.serviceText}>
                    {(t.serviceType || 'TRANSFER').replace('_', ' ').toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.timeText}>
                  {new Date(t.lastTime).toLocaleDateString('en-GB', {
                    day: '2-digit',
                    month: 'short'
                  })}
                </Text>
              </View>

              <View style={styles.msgBox}>
                <Text style={styles.senderText}>{t.lastSender}:</Text>
                <Text style={styles.msgPreview} numberOfLines={2}>
                  {t.lastMessage}
                </Text>
              </View>

              <View style={styles.footerRow}>
                <Text style={styles.countText}>
                  {t.messageCount > 0 ? `${t.messageCount} messages` : 'Direct Channel'}
                </Text>
                <Text style={styles.openChat}>Open Conversation →</Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.charcoal
  },
  content: {
    padding: spacing.gutter,
    paddingBottom: spacing.xxxl
  },
  loaderContainer: {
    paddingVertical: spacing.xxxl,
    alignItems: 'center'
  },
  loaderText: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    marginTop: spacing.md
  },
  card: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xs
  },
  refText: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.body,
    fontWeight: '700'
  },
  serviceText: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginTop: 2
  },
  timeText: {
    color: colors.textSecondary,
    fontSize: 10
  },
  msgBox: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: 6,
    padding: spacing.sm,
    marginVertical: spacing.xs,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  senderText: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 2
  },
  msgPreview: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 16
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.xs
  },
  countText: {
    color: colors.textSecondary,
    fontSize: 10
  },
  openChat: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700'
  }
});
