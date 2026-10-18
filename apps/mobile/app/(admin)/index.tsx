import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { StatusChip } from '../../src/components/StatusChip';
import { useAuth } from '../../src/auth/AuthContext';

export default function AdminOverviewScreen() {
  const { user } = useAuth();
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Operations Control"
        subtitle={`Staff: ${user?.fullName || 'Duty Officer'}`}
        showRoleBadge
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Urgent Operations Alert Banner */}
        <View style={styles.alertCard}>
          <Text style={styles.alertPre}>URGENT DISPATCH ATTENTION</Text>
          <Text style={styles.alertTitle}>0 Unassigned Confirmed Jobs</Text>
          <Text style={styles.alertBody}>All scheduled departures for the next 24 hours have allocated vehicles and drivers.</Text>
        </View>

        {/* Quick KPI Grid */}
        <View style={styles.gridRow}>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiNumber}>4</Text>
            <Text style={styles.kpiLabel}>ACTIVE FLEET</Text>
          </View>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiNumber}>3</Text>
            <Text style={styles.kpiLabel}>ON-DUTY CHAUFFEURS</Text>
          </View>
        </View>

        <View style={styles.gridRow}>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiNumber}>100%</Text>
            <Text style={styles.kpiLabel}>COMPLIANCE RATE</Text>
          </View>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiNumber}>0</Text>
            <Text style={styles.kpiLabel}>CRITICAL DEFECTS</Text>
          </View>
        </View>

        {/* Quick Dispatch Shortcuts */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Operations Queues</Text>
        </View>

        <TouchableOpacity
          style={styles.navRow}
          onPress={() => router.push('/(admin)/dispatch')}
        >
          <View>
            <Text style={styles.navRowTitle}>Live Dispatch Board</Text>
            <Text style={styles.navRowSub}>Resource timeline and 45-min turnaround buffers</Text>
          </View>
          <Text style={styles.navRowArrow}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.navRow}
          onPress={() => router.push('/(admin)/bookings')}
        >
          <View>
            <Text style={styles.navRowTitle}>Booking Requests & Quotes</Text>
            <Text style={styles.navRowSub}>Review inbound client requests and quote revisions</Text>
          </View>
          <Text style={styles.navRowArrow}>›</Text>
        </TouchableOpacity>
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
  alertCard: {
    backgroundColor: '#1E2C22',
    borderColor: '#4CAF50',
    borderWidth: 1,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    marginBottom: spacing.lg
  },
  alertPre: {
    color: '#81C784',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 2
  },
  alertTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700'
  },
  alertBody: {
    color: '#C8E6C9',
    fontSize: typography.fontSize.xs,
    marginTop: 2
  },
  gridRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.md
  },
  kpiBox: {
    flex: 1,
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    alignItems: 'center'
  },
  kpiNumber: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: 28,
    fontWeight: '700'
  },
  kpiLabel: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginTop: 4
  },
  sectionHeader: {
    marginTop: spacing.sm,
    marginBottom: spacing.sm
  },
  sectionTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700'
  },
  navRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.charcoalSurface,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    marginBottom: spacing.sm
  },
  navRowTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.body,
    fontWeight: '700'
  },
  navRowSub: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    marginTop: 2
  },
  navRowArrow: {
    color: colors.gold,
    fontSize: 24,
    fontWeight: '300'
  }
});
