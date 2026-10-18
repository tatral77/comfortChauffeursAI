import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { StatusChip } from '../../src/components/StatusChip';

export default function AdminDispatchScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="Dispatch Console" subtitle="Resource allocations & repositioning buffers" />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>CONCURRENCY-SAFE RESERVATION ENGINE</Text>
          <Text style={styles.noticeBody}>
            Automatic row-level locking enforces 45-minute turnaround buffers before and after every booking to prevent
            overlapping allocations.
          </Text>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Active Fleet Allocations</Text>
        </View>

        <View style={styles.dispatchCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.vehReg}>CC26 LUX • S 580e</Text>
            <StatusChip status="planned" />
          </View>

          <Text style={styles.chauffeurName}>Chauffeur: David Vance (CH-01)</Text>
          <Text style={styles.windowText}>Active Window: 13:45 — 17:15 UTC (incl. 45m buffers)</Text>
          <Text style={styles.jobRef}>Assigned to Job #CC-TR-7801 (The Connaught › LHR T5)</Text>
        </View>

        <View style={styles.dispatchCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.vehReg}>CC26 VIP • V-Class</Text>
            <StatusChip status="active" label="STANDBY" />
          </View>

          <Text style={styles.chauffeurName}>Chauffeur: Robert Hughes (CH-02)</Text>
          <Text style={styles.windowText}>Shift: 07:00 — 21:00 UTC (Available for dispatch)</Text>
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
    gap: spacing.md
  },
  noticeCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md
  },
  noticeTitle: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 2
  },
  noticeBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 18
  },
  sectionHeader: {
    marginTop: spacing.xs
  },
  sectionTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700'
  },
  dispatchCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs
  },
  vehReg: {
    color: colors.white,
    fontSize: typography.fontSize.body,
    fontWeight: '700'
  },
  chauffeurName: {
    color: colors.gold,
    fontSize: typography.fontSize.sm,
    fontWeight: '600'
  },
  windowText: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    marginTop: 2
  },
  jobRef: {
    color: '#81C784',
    fontSize: 11,
    fontWeight: '600',
    marginTop: spacing.sm
  }
});
