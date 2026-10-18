import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { StatusChip } from '../../src/components/StatusChip';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { useAuth } from '../../src/auth/AuthContext';

export default function ExternalOffersScreen() {
  const { user } = useAuth();

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Partner Offers"
        subtitle={`Partner Driver: ${user?.fullName || 'Affiliate'}`}
        showRoleBadge
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>AFFILIATE NETWORK DISPATCH</Text>
          <Text style={styles.infoBody}>
            Review available transfers broadcasted to verified partner chauffeurs. All agreed fees are paid in full
            under commercial supplier terms.
          </Text>
        </View>

        <View style={styles.offerCard}>
          <View style={styles.offerHeader}>
            <Text style={styles.offerRef}>OFFER #AF-8902</Text>
            <StatusChip status="pending" label="EXPIRING (18M)" />
          </View>

          <Text style={styles.timeText}>18 Oct 2026 • 16:00 UTC</Text>
          <Text style={styles.routeText}>The Savoy, Strand › Luton Private Aviation Terminal</Text>
          <Text style={styles.vehicleReq}>Required Vehicle: First Class Sedan (Mercedes S-Class or eq.)</Text>

          <View style={styles.payoutRow}>
            <Text style={styles.payoutLabel}>AGREED SUPPLIER PAYOUT:</Text>
            <Text style={styles.payoutValue}>£165.00 NET</Text>
          </View>

          <PrimaryButton
            title="ACCEPT BROADCAST OFFER"
            onPress={() => alert('Mobile Phase M5 external offer engine enables atomic server-side winner selection.')}
            style={styles.acceptBtn}
          />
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
  infoCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md
  },
  infoTitle: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 2
  },
  infoBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 18
  },
  offerCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md
  },
  offerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs
  },
  offerRef: {
    color: colors.gold,
    fontSize: typography.fontSize.xs,
    fontWeight: '700'
  },
  timeText: {
    color: colors.white,
    fontSize: typography.fontSize.body,
    fontWeight: '700',
    marginBottom: 2
  },
  routeText: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.xs
  },
  vehicleReq: {
    color: colors.gold,
    fontSize: typography.fontSize.xs,
    marginBottom: spacing.md
  },
  payoutRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.charcoalSurface,
    padding: spacing.sm,
    borderRadius: 4,
    marginBottom: spacing.md
  },
  payoutLabel: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700'
  },
  payoutValue: {
    color: '#81C784',
    fontSize: typography.fontSize.body,
    fontWeight: '700'
  },
  acceptBtn: {
    width: '100%'
  }
});
