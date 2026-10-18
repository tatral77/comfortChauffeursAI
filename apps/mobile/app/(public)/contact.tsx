import React from 'react';
import { View, Text, StyleSheet, ScrollView, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';

export default function ContactScreen() {
  const router = useRouter();

  const handleCall = () => {
    Linking.openURL('tel:+442080904926').catch(() => {});
  };

  const handleEmail = () => {
    Linking.openURL('mailto:info@comfortchauffeur.com').catch(() => {});
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Concierge & Contact"
        subtitle="24/7 Operations & Mayfair Headquarters"
        onBack={() => router.back()}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={styles.goldAccentLine} />
          <View style={styles.tagRow}>
            <View style={styles.goldDot} />
            <Text style={styles.cardPre}>24/7 PRIORITY ASSISTANCE</Text>
          </View>
          <Text style={styles.cardTitle}>Operations & Dispatch Control</Text>
          <Text style={styles.cardBody}>
            Our Mayfair operations desk monitors active transfers, flight arrivals, and chauffeur allocations 24 hours a
            day, 365 days a year across Greater London and UK private airfields.
          </Text>

          <View style={styles.actionRow}>
            <PrimaryButton
              title="CALL DISPATCH DESK"
              onPress={handleCall}
              style={styles.actionBtn}
            />
            <SecondaryButton
              title="EMAIL ENQUIRIES"
              onPress={handleEmail}
              style={styles.actionBtn}
            />
          </View>
        </View>

        <View style={styles.detailSection}>
          <View style={styles.detailItem}>
            <View style={styles.iconCircle}>
              <Text style={styles.iconText}>⌖</Text>
            </View>
            <View style={styles.detailTextCol}>
              <Text style={styles.detailLabel}>London Headquarters</Text>
              <Text style={styles.detailValue}>Comfort Chauffeurs Ltd</Text>
              <Text style={styles.detailSub}>Berkeley Square House, Mayfair, London, W1J 6BD</Text>
            </View>
          </View>

          <View style={styles.detailDivider} />

          <View style={styles.detailItem}>
            <View style={styles.iconCircle}>
              <Text style={styles.iconText}>✆</Text>
            </View>
            <View style={styles.detailTextCol}>
              <Text style={styles.detailLabel}>Direct Concierge Hotline</Text>
              <Text style={styles.detailValue}>+44 (0) 20 8090 4926</Text>
              <Text style={styles.detailSub}>24 Hours Priority Booking & Flight Monitoring</Text>
            </View>
          </View>

          <View style={styles.detailDivider} />

          <View style={styles.detailItem}>
            <View style={styles.iconCircle}>
              <Text style={styles.iconText}>✉</Text>
            </View>
            <View style={styles.detailTextCol}>
              <Text style={styles.detailLabel}>Electronic Enquiries</Text>
              <Text style={styles.detailValue}>info@comfortchauffeur.com</Text>
              <Text style={styles.detailSub}>Private Client & Corporate Account Management</Text>
            </View>
          </View>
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
  card: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.25)',
    marginBottom: spacing.lg,
    position: 'relative',
    overflow: 'hidden'
  },
  goldAccentLine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: colors.gold
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs
  },
  goldDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.gold,
    marginRight: 6
  },
  cardPre: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5
  },
  cardTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.headingCompact,
    fontWeight: '700',
    marginBottom: spacing.xs
  },
  cardBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.body,
    lineHeight: 22,
    marginBottom: spacing.lg
  },
  actionRow: {
    gap: spacing.sm
  },
  actionBtn: {
    width: '100%'
  },
  detailSection: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    gap: spacing.md
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(215, 182, 93, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2
  },
  iconText: {
    color: colors.gold,
    fontSize: 16
  },
  detailTextCol: {
    flex: 1
  },
  detailLabel: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1
  },
  detailValue: {
    color: colors.white,
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.body,
    fontWeight: '700',
    marginTop: 2
  },
  detailSub: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    marginTop: 2,
    lineHeight: 18
  },
  detailDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    marginVertical: spacing.xs
  }
});
