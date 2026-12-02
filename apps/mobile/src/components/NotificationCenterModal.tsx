import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Platform,
  ScrollView,
  TouchableWithoutFeedback
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../auth/AuthContext';
import { safeRoute } from '../notifications/NotificationService';
import { colors, layout, spacing, typography } from '../theme/tokens';
import { useNotifications, AppNotification } from '../notifications/NotificationContext';
import { GROUP_TABS, groupOf, NotificationGroup } from '../notifications/groups';

export const NotificationCenterModal: React.FC = () => {
  const router = useRouter();
  const { activeRole } = useAuth();
  const [tab, setTab] = React.useState<'all' | NotificationGroup>('all');
  const {
    notifications,
    unreadCount,
    isCenterVisible,
    closeNotificationCenter,
    markAsRead,
    markAllAsRead
  } = useNotifications();

  const handleNotificationPress = async (item: AppNotification) => {
    if (!item.isRead) {
      await markAsRead(item.id);
    }
    closeNotificationCenter();

    // Open the screen the notification names (the same destination a push tap uses). Older items without one open the
    // list that belongs to the workspace you are in, never another workspace's screen.
    const named = safeRoute(item.data);
    const fallback: Record<string, string> = {
      company_chauffeur: '/(chauffeur)/jobs',
      admin: '/(admin)/bookings',
      external_chauffeur: '/(external-chauffeur)/jobs',
      partner_company: '/(partner-company)/jobs'
    };
    try {
      if (named) {
        router.push(named as any);
      } else if (activeRole === 'customer' || !activeRole) {
        if (item.reference) router.push({ pathname: '/(customer)/trip/[reference]', params: { reference: item.reference } });
      } else if (fallback[activeRole]) {
        router.push(fallback[activeRole] as any);
      }
    } catch {
      /* navigation not ready: the item stays in the list */
    }
  };

  const getGroupBadge = (item: AppNotification) => {
    switch (groupOf(item)) {
      case 'messages':
        return { label: 'MESSAGE', bg: 'rgba(16, 185, 129, 0.15)', text: '#34D399' };
      case 'expiry':
        return { label: 'EXPIRING', bg: 'rgba(239, 68, 68, 0.15)', text: '#F87171' };
      case 'partners':
        return { label: 'WORK WITH US', bg: 'rgba(168, 85, 247, 0.15)', text: '#C4B5FD' };
      case 'bookings':
        return { label: 'BOOKING', bg: 'rgba(59, 130, 246, 0.15)', text: '#60A5FA' };
      default:
        return getCategoryBadge(item.category);
    }
  };

  const isStaff = activeRole === 'admin';
  const shown = isStaff && tab !== 'all' ? notifications.filter((n) => groupOf(n) === tab) : notifications;
  const unreadIn = (key: 'all' | NotificationGroup) => notifications.filter((n) => !n.isRead && (key === 'all' || groupOf(n) === key)).length;

  const getCategoryBadge = (category: string) => {
    switch (category) {
      case 'message':
        return { label: 'MESSAGE', bg: 'rgba(215, 182, 93, 0.15)', text: colors.gold };
      case 'booking_update':
        return { label: 'BOOKING', bg: 'rgba(59, 130, 246, 0.15)', text: '#60A5FA' };
      case 'quote':
        return { label: 'QUOTATION', bg: 'rgba(16, 185, 129, 0.15)', text: '#34D399' };
      case 'alert':
      case 'dispatch':
        return { label: 'DISPATCH', bg: 'rgba(239, 68, 68, 0.15)', text: '#F87171' };
      default:
        return { label: 'NOTICE', bg: 'rgba(255, 255, 255, 0.1)', text: colors.textSecondary };
    }
  };

  const formatTime = (isoString: string) => {
    try {
      const date = new Date(isoString);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      const diffHours = Math.floor(diffMins / 60);

      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      if (diffHours < 24) return `${diffHours}h ago`;
      return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    } catch {
      return '';
    }
  };

  return (
    <Modal
      visible={isCenterVisible}
      animationType="slide"
      transparent
      onRequestClose={closeNotificationCenter}
    >
      <View style={styles.overlay}>
        <TouchableWithoutFeedback onPress={closeNotificationCenter}>
          <View style={StyleSheet.absoluteFill} />
        </TouchableWithoutFeedback>

        <View style={styles.sheetContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.bellIcon}>🔔</Text>
              <Text style={styles.headerTitle}>NOTIFICATIONS & ALERTS</Text>
              {unreadCount > 0 && (
                <View style={styles.unreadChip}>
                  <Text style={styles.unreadChipText}>{unreadCount} NEW</Text>
                </View>
              )}
            </View>

            <TouchableOpacity onPress={closeNotificationCenter} style={styles.closeBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Subheader Toolbar */}
          <View style={styles.toolbar}>
            <Text style={styles.toolbarSubtitle}>
              Real-time operational notices, concierge messages & quotes
            </Text>
            {unreadCount > 0 && (
              <TouchableOpacity onPress={markAllAsRead}>
                <Text style={styles.markAllReadText}>Mark all read</Text>
              </TouchableOpacity>
            )}
          </View>

          {isStaff && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroll} contentContainerStyle={styles.tabRow}>
              {GROUP_TABS.map((t) => {
                const n = unreadIn(t.key);
                const active = tab === t.key;
                return (
                  <TouchableOpacity key={t.key} onPress={() => setTab(t.key)} style={[styles.tabChip, active && styles.tabChipActive]} accessibilityRole="tab" accessibilityState={{ selected: active }}>
                    <Text style={[styles.tabChipText, active && styles.tabChipTextActive]}>{t.label}</Text>
                    {n > 0 && <View style={styles.tabCount}><Text style={styles.tabCountText}>{n > 99 ? '99+' : n}</Text></View>}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {/* Notification List */}
          {shown.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>🛡️</Text>
              <Text style={styles.emptyTitle}>{tab === 'all' || !isStaff ? 'All Clear' : 'Nothing here'}</Text>
              <Text style={styles.emptyBody}>
                You have no active alerts. Journey communications, chauffeur dispatch updates, and quotes will appear here live.
              </Text>
            </View>
          ) : (
            <FlatList
              data={shown}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              renderItem={({ item }) => {
                const badge = isStaff ? getGroupBadge(item) : getCategoryBadge(item.category);
                return (
                  <TouchableOpacity
                    style={[styles.itemCard, !item.isRead && styles.itemCardUnread]}
                    onPress={() => handleNotificationPress(item)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.itemHeader}>
                      <View style={styles.badgeRow}>
                        <View style={[styles.categoryBadge, { backgroundColor: badge.bg }]}>
                          <Text style={[styles.categoryBadgeText, { color: badge.text }]}>
                            {badge.label}
                          </Text>
                        </View>
                        {item.reference && (
                          <Text style={styles.referenceText}>{item.reference}</Text>
                        )}
                      </View>

                      <View style={styles.itemTimeRow}>
                        <Text style={styles.itemTime}>{formatTime(item.createdAt)}</Text>
                        {!item.isRead && <View style={styles.unreadDot} />}
                      </View>
                    </View>

                    <Text style={styles.itemTitle}>{item.title}</Text>
                    <Text style={styles.itemBody} numberOfLines={2}>
                      {item.body}
                    </Text>

                    {item.reference && (
                      <View style={styles.actionRow}>
                        <Text style={styles.viewTripText}>View Journey Details ›</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  // flexGrow 0 keeps the chip row at its own height instead of being squeezed by the list below it.
  tabScroll: { flexGrow: 0, flexShrink: 0, minHeight: 44 },
  tabRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: 8, alignItems: 'center' },
  tabChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: colors.charcoalBorder },
  tabChipActive: { backgroundColor: colors.gold, borderColor: colors.gold },
  tabChipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  tabChipTextActive: { color: colors.charcoal },
  tabCount: { minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, backgroundColor: '#EF4444', alignItems: 'center', justifyContent: 'center' },
  tabCountText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end'
  },
  sheetContainer: {
    backgroundColor: colors.charcoalCard,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 1,
    borderTopColor: colors.goldBorder,
    maxHeight: '85%',
    minHeight: '45%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 20
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  bellIcon: {
    fontSize: 16
  },
  headerTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.sm,
    fontWeight: '700',
    letterSpacing: 1.5
  },
  unreadChip: {
    backgroundColor: 'rgba(215, 182, 93, 0.2)',
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  unreadChipText: {
    color: colors.gold,
    fontSize: 9,
    fontWeight: '700'
  },
  closeBtn: {
    padding: 4
  },
  closeText: {
    color: colors.textSecondary,
    fontSize: 18,
    fontWeight: '700'
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder
  },
  toolbarSubtitle: {
    color: colors.textSecondary,
    fontSize: 11,
    flex: 1,
    marginRight: 8
  },
  markAllReadText: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '600'
  },
  listContent: {
    padding: spacing.md,
    gap: spacing.sm
  },
  itemCard: {
    backgroundColor: colors.charcoalSurface,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md
  },
  itemCardUnread: {
    borderColor: colors.goldBorder,
    backgroundColor: 'rgba(215, 182, 93, 0.05)',
    borderLeftWidth: 3,
    borderLeftColor: colors.gold
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  categoryBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4
  },
  categoryBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5
  },
  referenceText: {
    color: colors.textSecondary,
    fontSize: 10,
    fontFamily: 'Courier New',
    fontWeight: '600'
  },
  itemTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  itemTime: {
    color: colors.textSecondary,
    fontSize: 10
  },
  unreadDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.gold
  },
  itemTitle: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4
  },
  itemBody: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17
  },
  actionRow: {
    marginTop: 8,
    flexDirection: 'row',
    justifyContent: 'flex-end'
  },
  viewTripText: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '600'
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 32
  },
  emptyIcon: {
    fontSize: 32,
    marginBottom: 12
  },
  emptyTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 6
  },
  emptyBody: {
    color: colors.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18
  }
});
