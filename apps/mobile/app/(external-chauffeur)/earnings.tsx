import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';

export default function ExternalEarningsScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="Partner Statements" subtitle="Supplier payables & settlements" />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.balanceCard}>
          <Text style={styles.balancePre}>APPROVED OUTSTANDING PAYABLE</Text>
          <Text style={styles.balanceVal}>£0.00</Text>
          <Text style={styles.balanceSub}>Next automated partner settlement cycle: Friday 17:00 UTC</Text>
        </View>

        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>TRANSPARENT SUPPLIER REMITTANCE</Text>
          <Text style={styles.noticeBody}>
            Payments are remitted directly to your verified business bank account upon dispatch sign-off of completed
            transfer manifests.
          </Text>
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
  balanceCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    alignItems: 'center'
  },
  balancePre: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.xs
  },
  balanceVal: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: 32,
    fontWeight: '700'
  },
  balanceSub: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    marginTop: spacing.sm,
    textAlign: 'center'
  },
  noticeCard: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  noticeTitle: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 2
  },
  noticeBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 18
  }
});
