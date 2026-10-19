import React from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, spacing, typography } from '../theme/tokens';
import { useAuth } from '../auth/AuthContext';
import { useNotifications } from '../notifications/NotificationContext';

interface BrandHeaderProps {
  title?: string;
  subtitle?: string;
  showRoleBadge?: boolean;
  showNotificationBell?: boolean;
  onBack?: () => void;
  rightAction?: any;
}

export const BrandHeader: React.FC<BrandHeaderProps> = ({
  title,
  subtitle,
  showRoleBadge = false,
  showNotificationBell = true,
  onBack,
  rightAction
}) => {
  const router = useRouter();
  const { activeRole, isAuthenticated } = useAuth();
  const { unreadCount, openNotificationCenter } = useNotifications();

  const handleSafeBack = () => {
    if (onBack) {
      if (router.canGoBack()) {
        onBack();
      } else {
        router.replace('/(public)');
      }
    }
  };

  const roleLabel = activeRole
    ? {
        customer: 'Private Client',
        company_chauffeur: 'Chauffeur Cockpit',
        admin: 'Dispatch & Ops',
        external_chauffeur: 'Partner Network',
        partner_company: 'Partner Company'
      }[activeRole]
    : null;

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <View style={styles.leftGroup}>
          {onBack && (
            <TouchableOpacity
              onPress={handleSafeBack}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Text style={styles.backText}>‹</Text>
            </TouchableOpacity>
          )}
          <Image
            source={require('../../assets/splash-icon.png')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Comfort Chauffeurs Gold Emblem"
          />
          <View>
            <Text style={styles.brandTitle}>COMFORT CHAUFFEURS</Text>
            <Text style={styles.brandSubtitle}>LONDON • EXECUTIVE FLEET</Text>
          </View>
        </View>

        <View style={styles.rightGroup}>
          {rightAction}

          {showNotificationBell && isAuthenticated && (
            <TouchableOpacity
              onPress={openNotificationCenter}
              style={styles.notificationBellBtn}
              accessibilityRole="button"
              accessibilityLabel={`Notifications, ${unreadCount} unread`}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.bellIconText}>🔔</Text>
              {unreadCount > 0 && (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          )}

          {showRoleBadge && roleLabel && (
            <View style={styles.roleBadge}>
              <Text style={styles.roleBadgeText}>{roleLabel}</Text>
            </View>
          )}
        </View>
      </View>

      {(title || subtitle) && (
        <View style={styles.titleSection}>
          {title && <Text style={styles.screenTitle}>{title}</Text>}
          {subtitle && <Text style={styles.screenSubtitle}>{subtitle}</Text>}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.charcoal,
    paddingHorizontal: spacing.gutter,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  backButton: {
    paddingRight: spacing.sm,
    paddingVertical: spacing.xs,
    marginRight: spacing.xs
  },
  backText: {
    color: colors.gold,
    fontSize: 28,
    lineHeight: 28
  },
  logo: {
    width: 32,
    height: 32,
    marginRight: spacing.sm
  },
  brandTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1.5
  },
  brandSubtitle: {
    color: colors.textSecondary,
    fontSize: 9,
    letterSpacing: 1,
    marginTop: 1
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  notificationBellBtn: {
    position: 'relative',
    padding: 6,
    borderRadius: 8,
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  bellIconText: {
    fontSize: 14
  },
  bellBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: colors.charcoal,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3
  },
  bellBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    lineHeight: 11
  },
  roleBadge: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.gold,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: 3
  },
  roleBadgeText: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5
  },
  titleSection: {
    marginTop: spacing.md
  },
  screenTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.screenTitle,
    fontWeight: '700'
  },
  screenSubtitle: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    marginTop: 2
  }
});
