import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { RoleSwitcher } from '../../src/components/RoleSwitcher';
import { NotificationSettingsCard } from '../../src/components/NotificationSettingsCard';
import { useAuth } from '../../src/auth/AuthContext';

export default function CustomerAccountScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      await logout();
      router.replace('/(auth)/login');
    } catch {
      router.replace('/(auth)/login');
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="Account & Settings" subtitle="Client profile & workspace management" />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Profile Card */}
        <View style={styles.profileCard}>
          <Text style={styles.profilePre}>VERIFIED CLIENT PROFILE</Text>
          <Text style={styles.profileName}>{user?.fullName || 'Valued Client'}</Text>
          <Text style={styles.profileEmail}>{user?.email}</Text>
          {user?.phone && <Text style={styles.profilePhone}>{user?.phone}</Text>}
        </View>

        {/* Self-Service Section */}
        <View style={styles.menuCard}>
          <Text style={styles.menuSectionTitle}>CLIENT SELF-SERVICE</Text>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/(customer)/profile' as any)}
          >
            <View style={styles.menuLeft}>
              <Text style={styles.menuIcon}>👤</Text>
              <View>
                <Text style={styles.menuLabel}>My Details & Security</Text>
                <Text style={styles.menuDesc}>Edit your name and phone, change password, download or close</Text>
              </View>
            </View>
            <Text style={styles.menuChevron}>→</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/(customer)/invoices' as any)}
          >
            <View style={styles.menuLeft}>
              <Text style={styles.menuIcon}>🧾</Text>
              <View>
                <Text style={styles.menuLabel}>Invoices & Payments</Text>
                <Text style={styles.menuDesc}>VAT invoices, payment receipts and refunds</Text>
              </View>
            </View>
            <Text style={styles.menuChevron}>→</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/(public)/work-with-us' as any)}
          >
            <View style={styles.menuLeft}>
              <Text style={styles.menuIcon}>🤝</Text>
              <View>
                <Text style={styles.menuLabel}>Work With Us</Text>
                <Text style={styles.menuDesc}>Apply as a chauffeur or chauffeuring company, or follow your application</Text>
              </View>
            </View>
            <Text style={styles.menuChevron}>→</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/(customer)/claim')}
          >
            <View style={styles.menuLeft}>
              <Text style={styles.menuIcon}>🔑</Text>
              <View>
                <Text style={styles.menuLabel}>Claim Guest Transfer</Text>
                <Text style={styles.menuDesc}>Link a prior unauthenticated booking using 6-digit code</Text>
              </View>
            </View>
            <Text style={styles.menuChevron}>→</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/(customer)/documents')}
          >
            <View style={styles.menuLeft}>
              <Text style={styles.menuIcon}>📄</Text>
              <View>
                <Text style={styles.menuLabel}>Documents & Billing</Text>
                <Text style={styles.menuDesc}>View quotations, receipts, and VAT invoice records</Text>
              </View>
            </View>
            <Text style={styles.menuChevron}>→</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/(public)/fleet')}
          >
            <View style={styles.menuLeft}>
              <Text style={styles.menuIcon}>🚗</Text>
              <View>
                <Text style={styles.menuLabel}>Fleet Specifications</Text>
                <Text style={styles.menuDesc}>Verified passenger, luggage, and hourly minimum details</Text>
              </View>
            </View>
            <Text style={styles.menuChevron}>→</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.menuItem, { borderBottomWidth: 0 }]}
            onPress={() => router.push('/(public)/contact')}
          >
            <View style={styles.menuLeft}>
              <Text style={styles.menuIcon}>📞</Text>
              <View>
                <Text style={styles.menuLabel}>Contact Our Team</Text>
                <Text style={styles.menuDesc}>Direct operations hotline and email support</Text>
              </View>
            </View>
            <Text style={styles.menuChevron}>→</Text>
          </TouchableOpacity>
        </View>

        {/* Multi-role workspace switcher */}
        <NotificationSettingsCard />
        <RoleSwitcher />

        {/* Sign Out */}
        <SecondaryButton
          title={isLoggingOut ? "SIGNING OUT..." : "SIGN OUT"}
          onPress={handleLogout}
          loading={isLoggingOut}
          disabled={isLoggingOut}
          style={styles.logoutBtn}
        />

        <View style={styles.metaSection}>
          <Text style={styles.metaText}>Comfort Chauffeurs</Text>
          <Text style={styles.metaSub}>London • Version 2.0.0</Text>
        </View>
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
  profileCard: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    marginBottom: spacing.md
  },
  profilePre: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.xs
  },
  profileName: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.headingCompact,
    fontWeight: '700'
  },
  profileEmail: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.body,
    marginTop: 2
  },
  profilePhone: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    marginTop: 2
  },
  menuCard: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  menuSectionTitle: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.sm
  },
  menuItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder
  },
  menuLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm
  },
  menuIcon: {
    fontSize: 20,
    marginRight: spacing.md
  },
  menuLabel: {
    color: colors.white,
    fontSize: typography.fontSize.body,
    fontWeight: '700'
  },
  menuDesc: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2
  },
  menuChevron: {
    color: colors.gold,
    fontSize: 16,
    fontWeight: '700'
  },
  logoutBtn: {
    marginTop: spacing.md
  },
  metaSection: {
    alignItems: 'center',
    marginTop: spacing.xl
  },
  metaText: {
    color: colors.textSecondary,
    fontSize: 11
  },
  metaSub: {
    color: colors.charcoalMuted,
    fontSize: 10,
    marginTop: 2
  }
});
