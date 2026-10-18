import React from 'react';
import { View, Text, StyleSheet, ScrollView, Image, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { VehicleCard } from '../../src/components/VehicleCard';

export default function WelcomeScreen() {
  const router = useRouter();

  const previewVehicles = [
    {
      name: 'Mercedes-Benz S-Class S 580e',
      category: 'First Class Sedan',
      passengers: 3,
      luggage: 2,
      cabinBags: 2,
      hourlyRate: '£95'
    },
    {
      name: 'Mercedes-Benz V-Class Extra Long',
      category: 'Luxury MPV & Group Carrier',
      passengers: 7,
      luggage: 7,
      cabinBags: 7,
      hourlyRate: '£110'
    },
    {
      name: 'Mercedes-Benz E-Class Saloon',
      category: 'Executive Saloon',
      passengers: 3,
      luggage: 2,
      cabinBags: 2,
      hourlyRate: '£75'
    }
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Brand Header with Royal Emblem */}
        <View style={styles.brandBar}>
          <View style={styles.logoBadgeContainer}>
            <Image
              source={require('../../assets/splash-icon.png')}
              style={styles.logo}
              resizeMode="contain"
            />
          </View>
          <View style={styles.brandTextGroup}>
            <Text style={styles.brandTitle}>COMFORT CHAUFFEURS</Text>
            <Text style={styles.brandTagline}>LONDON • PRIVATE CLIENT CONCIERGE</Text>
          </View>
        </View>

        {/* Hero Luxury Card */}
        <View style={styles.heroCard}>
          <View style={styles.goldAccentLine} />
          <View style={styles.heroPreTitleRow}>
            <View style={styles.goldDot} />
            <Text style={styles.heroPreTitle}>MAYFAIR • LONDON AIRPORTS • 24/7</Text>
          </View>
          <Text style={styles.heroTitle}>Travel in Comfort & Distinction</Text>
          <Text style={styles.heroBody}>
            Bespoke airport transfers, corporate roadshows, and VIP event chauffeuring across Greater London,
            Heathrow, Gatwick, and private jet terminals.
          </Text>

          <View style={styles.ctaGroup}>
            <PrimaryButton
              title="SIGN IN TO ACCOUNT"
              onPress={() => router.push('/(auth)/login')}
              style={styles.primaryCta}
            />
            <SecondaryButton
              title="REGISTER PRIVATE ACCOUNT"
              onPress={() => router.push('/(auth)/register')}
              style={styles.secondaryCta}
            />
          </View>
        </View>

        {/* 3 Pillars of Distinction */}
        <View style={styles.pillarsRow}>
          <View style={styles.pillarCard}>
            <Text style={styles.pillarBadge}>PCO</Text>
            <Text style={styles.pillarTitle}>TfL Licensed</Text>
            <Text style={styles.pillarSub}>Vetted Chauffeurs</Text>
          </View>
          <View style={styles.pillarCard}>
            <Text style={styles.pillarBadge}>60M</Text>
            <Text style={styles.pillarTitle}>Airport Buffer</Text>
            <Text style={styles.pillarSub}>Flight Tracking</Text>
          </View>
          <View style={styles.pillarCard}>
            <Text style={styles.pillarBadge}>EV</Text>
            <Text style={styles.pillarTitle}>Modern Fleet</Text>
            <Text style={styles.pillarSub}>Hybrid Mercedes</Text>
          </View>
        </View>

        {/* Quick Luxury Navigation */}
        <View style={styles.quickNavRow}>
          <TouchableOpacity
            style={styles.quickNavBtn}
            onPress={() => router.push('/(public)/fleet')}
            accessibilityRole="button"
            activeOpacity={0.8}
          >
            <View style={styles.quickNavIconBox}>
              <Text style={styles.quickNavSymbol}>❖</Text>
            </View>
            <Text style={styles.quickNavLabel}>The Fleet</Text>
            <Text style={styles.quickNavDesc}>Specs & Tiers</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickNavBtn}
            onPress={() => router.push('/(public)/contact')}
            accessibilityRole="button"
            activeOpacity={0.8}
          >
            <View style={styles.quickNavIconBox}>
              <Text style={styles.quickNavSymbol}>✦</Text>
            </View>
            <Text style={styles.quickNavLabel}>24/7 Desk</Text>
            <Text style={styles.quickNavDesc}>Call Dispatch</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickNavBtn}
            onPress={() => router.push('/dev-gallery')}
            accessibilityRole="button"
            activeOpacity={0.8}
          >
            <View style={styles.quickNavIconBox}>
              <Text style={styles.quickNavSymbol}>◈</Text>
            </View>
            <Text style={styles.quickNavLabel}>Gallery</Text>
            <Text style={styles.quickNavDesc}>Design Kit</Text>
          </TouchableOpacity>
        </View>

        {/* Fleet Highlight Section */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeaderLine} />
          <View>
            <Text style={styles.sectionSubtitle}>VERIFIED FLEET</Text>
            <Text style={styles.sectionTitle}>Executive Vehicles</Text>
          </View>
        </View>

        {previewVehicles.map((veh, index) => (
          <VehicleCard
            key={index}
            name={veh.name}
            category={veh.category}
            passengers={veh.passengers}
            luggage={veh.luggage}
            cabinBags={veh.cabinBags}
            hourlyRate={veh.hourlyRate}
            onSelect={() => router.push('/(auth)/login')}
            onPressDetails={() => router.push('/(public)/fleet')}
          />
        ))}

        {/* Heritage & Standards */}
        <View style={styles.heritageCard}>
          <View style={styles.heritageHeader}>
            <View style={styles.heritageEmblem}>
              <Text style={styles.heritageEmblemText}>CC</Text>
            </View>
            <View style={styles.heritageTitleGroup}>
              <Text style={styles.heritagePre}>MAYFAIR HERITAGE</Text>
              <Text style={styles.heritageTitle}>The Comfort Standard</Text>
            </View>
          </View>
          <Text style={styles.heritageBody}>
            Every transfer includes TfL licensed professional chauffeurs in dark tailored suits, flight tracking,
            60 minutes complimentary airport waiting time, onboard Wi-Fi, and bottled mineral water.
          </Text>
          <View style={styles.standardsList}>
            <View style={styles.standardRow}>
              <View style={styles.goldCheckCircle}>
                <Text style={styles.goldCheckMark}>✓</Text>
              </View>
              <Text style={styles.standardItem}>TfL & PCO Licensed Professional Chauffeurs</Text>
            </View>
            <View style={styles.standardRow}>
              <View style={styles.goldCheckCircle}>
                <Text style={styles.goldCheckMark}>✓</Text>
              </View>
              <Text style={styles.standardItem}>Complimentary Live Flight Tracking & 60m Wait</Text>
            </View>
            <View style={styles.standardRow}>
              <View style={styles.goldCheckCircle}>
                <Text style={styles.goldCheckMark}>✓</Text>
              </View>
              <Text style={styles.standardItem}>Carbon-Neutral Modern Mercedes-Benz Fleet</Text>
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
  scrollContent: {
    padding: spacing.gutter,
    paddingBottom: spacing.xxxl
  },
  brandBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
    paddingVertical: spacing.xs
  },
  logoBadgeContainer: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: 'rgba(215, 182, 93, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md
  },
  logo: {
    width: 28,
    height: 28
  },
  brandTextGroup: {
    flex: 1
  },
  brandTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 2
  },
  brandTagline: {
    color: colors.textSecondary,
    fontSize: 9,
    letterSpacing: 1.2,
    marginTop: 2,
    fontWeight: '600'
  },
  heroCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.25)',
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    overflow: 'hidden',
    position: 'relative'
  },
  goldAccentLine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: colors.gold
  },
  heroPreTitleRow: {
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
  heroPreTitle: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5
  },
  heroTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.headingCompact,
    fontWeight: '700',
    lineHeight: 28,
    marginBottom: spacing.sm
  },
  heroBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.body,
    lineHeight: 22,
    marginBottom: spacing.lg
  },
  ctaGroup: {
    gap: spacing.sm
  },
  primaryCta: {
    width: '100%'
  },
  secondaryCta: {
    width: '100%'
  },
  pillarsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.lg
  },
  pillarCard: {
    flex: 1,
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center'
  },
  pillarBadge: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 4
  },
  pillarTitle: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center'
  },
  pillarSub: {
    color: colors.textSecondary,
    fontSize: 10,
    marginTop: 2,
    textAlign: 'center'
  },
  quickNavRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.xl
  },
  quickNavBtn: {
    flex: 1,
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'center'
  },
  quickNavIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(215, 182, 93, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8
  },
  quickNavSymbol: {
    color: colors.gold,
    fontSize: 16
  },
  quickNavLabel: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: '700'
  },
  quickNavDesc: {
    color: colors.textSecondary,
    fontSize: 10,
    marginTop: 2
  },
  sectionHeader: {
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  sectionHeaderLine: {
    width: 3,
    height: 32,
    backgroundColor: colors.gold,
    borderRadius: 2
  },
  sectionSubtitle: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5
  },
  sectionTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.screenTitle,
    fontWeight: '700',
    marginTop: 2
  },
  heritageCard: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.2)'
  },
  heritageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md
  },
  heritageEmblem: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(215, 182, 93, 0.12)',
    borderWidth: 1,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md
  },
  heritageEmblemText: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: 14,
    fontWeight: '700'
  },
  heritageTitleGroup: {
    flex: 1
  },
  heritagePre: {
    color: colors.gold,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.5
  },
  heritageTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700',
    marginTop: 1
  },
  heritageBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    lineHeight: 20,
    marginBottom: spacing.md
  },
  standardsList: {
    gap: 10
  },
  standardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  goldCheckCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(215, 182, 93, 0.15)',
    borderWidth: 1,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center'
  },
  goldCheckMark: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '800'
  },
  standardItem: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: '600'
  }
});
