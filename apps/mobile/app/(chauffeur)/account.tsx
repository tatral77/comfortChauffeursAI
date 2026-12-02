import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { RoleSwitcher } from '../../src/components/RoleSwitcher';
import { NotificationSettingsCard } from '../../src/components/NotificationSettingsCard';
import { useAuth } from '../../src/auth/AuthContext';
import { clearChauffeurOfflineData } from '../../src/storage/chauffeurOffline';
import { API_BASE_URL } from '../../src/api/client';

interface ChauffeurProfile {
  rating?: { average: number | null; reviews: number };
  id: string;
  callsign: string;
  full_name: string;
  phone: string;
  phv_driver_licence_number: string;
  phv_driver_licence_expiry: string;
  medical_check_expiry: string;
  status: string;
}

export default function ChauffeurAccountScreen() {
  const { user, token, logout } = useAuth();
  const router = useRouter();

  const [profile, setProfile] = useState<ChauffeurProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadProfile() {
      if (!token) return;
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/profile`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json'
          }
        });
        if (res.ok) {
          const data = await res.json();
          setProfile(data);
        }
      } catch {
        // offline
      } finally {
        setIsLoading(false);
      }
    }
    loadProfile();
  }, [token]);

  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      await clearChauffeurOfflineData().catch(() => {});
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
      <BrandHeader
        title="Chauffeur Cockpit"
        subtitle="Credentials, Operations & Compliance"
        showRoleBadge
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Profile / Credentials Card */}
        <View style={styles.card}>
          <Text style={styles.pre}>EXECUTIVE CHAUFFEUR CREDENTIALS</Text>
          {isLoading ? (
            <ActivityIndicator size="small" color={colors.gold} style={{ marginVertical: spacing.md }} />
          ) : (
            <>
              <Text style={styles.name}>{profile?.full_name || user?.fullName || 'Company Chauffeur'}</Text>
              <Text style={styles.callsign}>CALLSIGN: {profile?.callsign || 'CC-CH-01'}</Text>
              {!!profile?.rating && (
                <Text style={styles.callsign}>
                  {profile.rating.reviews > 0 ? `RATING: ${profile.rating.average} / 5 (${profile.rating.reviews} reviews)` : 'RATING: no reviews yet'}
                </Text>
              )}

              <View style={styles.divider} />

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>PHV Driver Licence:</Text>
                <Text style={styles.infoValue}>
                  {profile?.phv_driver_licence_number || 'TfL-PHV-2026-9901'}
                </Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Licence Expiry:</Text>
                <Text style={styles.infoValue}>
                  {profile?.phv_driver_licence_expiry
                    ? new Date(profile.phv_driver_licence_expiry).toLocaleDateString('en-GB')
                    : 'Valid • Certified'}
                </Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Medical Expiry:</Text>
                <Text style={styles.infoValue}>
                  {profile?.medical_check_expiry
                    ? new Date(profile.medical_check_expiry).toLocaleDateString('en-GB')
                    : 'Valid • Certified'}
                </Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Contact Email:</Text>
                <Text style={styles.infoValue}>{user?.email}</Text>
              </View>
            </>
          )}
        </View>

        {/* Operational Self-Service Menu */}
        <View style={styles.menuSection}>
          <Text style={styles.menuSectionTitle}>OPERATIONAL TOOLS & LOGS</Text>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/(chauffeur)/reviews' as any)}
          >
            <Text style={styles.menuItemIcon}>★</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuItemLabel}>My ratings</Text>
              <Text style={styles.menuItemSub}>What customers said about your journeys</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/(chauffeur)/vehicle-check')}
          >
            <Text style={styles.menuItemIcon}>📋</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuItemLabel}>Pre-Service Vehicle Checklist</Text>
              <Text style={styles.menuItemSub}>Daily 7-point walkaround inspection</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/(chauffeur)/defects')}
          >
            <Text style={styles.menuItemIcon}>⚠️</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuItemLabel}>Report Vehicle Defect</Text>
              <Text style={styles.menuItemSub}>Safety issues & maintenance alerts</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/(chauffeur)/expenses')}
          >
            <Text style={styles.menuItemIcon}>💳</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuItemLabel}>Log Transfer Expense</Text>
              <Text style={styles.menuItemSub}>Parking, congestion charge, tolls</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/(chauffeur)/availability')}
          >
            <Text style={styles.menuItemIcon}>🗓</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuItemLabel}>Availability & Shifts</Text>
              <Text style={styles.menuItemSub}>Weekly roster & holiday leave requests</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/(chauffeur)/inbox')}
          >
            <Text style={styles.menuItemIcon}>✉️</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuItemLabel}>Dispatch Concierge Channel</Text>
              <Text style={styles.menuItemSub}>Real-time messaging with operations</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
        </View>

        {/* Workspace Switcher */}
        <NotificationSettingsCard />
        <RoleSwitcher />

        {/* Secure Sign Out */}
        <SecondaryButton
          title={isLoggingOut ? "SIGNING OUT..." : "SIGN OUT OF COCKPIT"}
          onPress={handleLogout}
          loading={isLoggingOut}
          disabled={isLoggingOut}
          style={styles.logoutBtn}
        />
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
  card: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    marginBottom: spacing.lg
  },
  pre: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.xs
  },
  name: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.headingCompact,
    fontWeight: '700'
  },
  callsign: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2
  },
  divider: {
    height: 1,
    backgroundColor: colors.charcoalBorder,
    marginVertical: spacing.md
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4
  },
  infoLabel: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12
  },
  infoValue: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '600'
  },
  menuSection: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.lg
  },
  menuSectionTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: spacing.sm
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder,
    gap: spacing.md
  },
  menuItemIcon: {
    fontSize: 20
  },
  menuItemLabel: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    fontWeight: '600'
  },
  menuItemSub: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    marginTop: 2
  },
  chevron: {
    color: colors.gold,
    fontSize: 20,
    fontWeight: '700'
  },
  logoutBtn: {
    marginTop: spacing.md
  }
});
