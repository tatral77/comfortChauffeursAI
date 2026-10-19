import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { colors, layout, spacing, typography } from '../theme/tokens';
import { useAuth, WorkspaceRole } from '../auth/AuthContext';
import { useRouter } from 'expo-router';

export const RoleSwitcher: React.FC = () => {
  const { user, activeRole, availableWorkspaces, switchWorkspace } = useAuth();
  const router = useRouter();

  if (!user || availableWorkspaces.length <= 1) {
    return null;
  }

  const roleMeta: Record<WorkspaceRole, { title: string; subtitle: string; route: string; badge: string }> = {
    customer: {
      title: 'Private Client',
      subtitle: 'Luxury bookings, quotes & trips',
      route: '/(customer)',
      badge: 'Client'
    },
    company_chauffeur: {
      title: 'Company Chauffeur',
      subtitle: 'Active runs, manifest & vehicle checks',
      route: '/(chauffeur)',
      badge: 'Chauffeur'
    },
    admin: {
      title: 'Dispatch & Operations',
      subtitle: 'Fleet allocations, timeline & console',
      route: '/(admin)',
      badge: 'Staff'
    },
    external_chauffeur: {
      title: 'Partner Chauffeur',
      subtitle: 'Affiliate offers, earnings & statements',
      route: '/(external-chauffeur)',
      badge: 'Partner'
    },
    partner_company: {
      title: 'Partner Company',
      subtitle: 'Opportunities, driver nomination & statements',
      route: '/(partner-company)',
      badge: 'Company'
    }
  };

  const handleSelect = async (role: WorkspaceRole) => {
    if (role === activeRole) return;
    try {
      await switchWorkspace(role);
      router.replace(roleMeta[role].route as any);
    } catch (err: any) {
      alert(err.message || 'Failed to switch workspace');
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.sectionHeader}>AUTHORIZED WORKSPACES</Text>
      <Text style={styles.hint}>
        Your account ({user.email}) possesses verified multi-role permissions. Select an active operational workspace:
      </Text>

      <View style={styles.list}>
        {availableWorkspaces.map((role) => {
          const meta = roleMeta[role];
          const isSelected = role === activeRole;

          return (
            <TouchableOpacity
              key={role}
              onPress={() => handleSelect(role)}
              style={[styles.card, isSelected && styles.selectedCard]}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${meta.title}`}
              accessibilityState={{ selected: isSelected }}
            >
              <View style={styles.cardHeader}>
                <Text style={[styles.title, isSelected && styles.selectedTitle]}>
                  {meta.title}
                </Text>
                <View style={[styles.badge, isSelected && styles.selectedBadge]}>
                  <Text style={[styles.badgeText, isSelected && styles.selectedBadgeText]}>
                    {meta.badge}
                  </Text>
                </View>
              </View>
              <Text style={styles.subtitle}>{meta.subtitle}</Text>
              {isSelected && (
                <Text style={styles.activeTag}>● CURRENTLY ACTIVE</Text>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    marginVertical: spacing.md
  },
  sectionHeader: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.xs
  },
  hint: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.md,
    lineHeight: 18
  },
  list: {
    gap: spacing.sm
  },
  card: {
    backgroundColor: colors.charcoalSurface,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md
  },
  selectedCard: {
    borderColor: colors.gold,
    backgroundColor: '#262A30'
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  title: {
    color: colors.white,
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.body,
    fontWeight: '700'
  },
  selectedTitle: {
    color: colors.gold
  },
  badge: {
    backgroundColor: colors.charcoalBorder,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 3
  },
  selectedBadge: {
    backgroundColor: colors.gold
  },
  badgeText: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    fontWeight: '700'
  },
  selectedBadgeText: {
    color: colors.charcoal
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    marginTop: 4
  },
  activeTag: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    marginTop: spacing.sm,
    letterSpacing: 0.5
  }
});
