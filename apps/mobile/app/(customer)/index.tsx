import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { StatusChip } from '../../src/components/StatusChip';
import { useAuth } from '../../src/auth/AuthContext';
import { api } from '../../src/api/client';

export default function CustomerHomeScreen() {
  const { user } = useAuth();
  const router = useRouter();

  const [activeBooking, setActiveBooking] = useState<any>(null);
  const [loadingBooking, setLoadingBooking] = useState(true);

  useEffect(() => {
    let mounted = true;
    api
      .getCustomerBookings()
      .then((data) => {
        if (!mounted) return;
        if (Array.isArray(data) && data.length > 0) {
          // Find first active (non-completed) booking
          const active = data.find((b) => !['completed', 'cancelled'].includes(b.status));
          setActiveBooking(active || data[0]);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingBooking(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title={`Welcome, ${user?.fullName || 'Client'}`}
        subtitle="London chauffeur journeys and airport transfers"
        showRoleBadge
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Main Banner Card */}
        <View style={styles.bannerCard}>
          <View style={styles.goldAccentLine} />
          <View style={styles.bannerTagRow}>
            <View style={styles.goldDot} />
            <Text style={styles.bannerTag}>MAYFAIR CONCIERGE DESK</Text>
          </View>
          <Text style={styles.bannerTitle}>Reserve Your Chauffeur</Text>
          <Text style={styles.bannerBody}>
            Guaranteed fixed-tier airport transfers, Heathrow VIP arrivals, and hourly as-directed hire with our verified Mercedes fleet.
          </Text>
          <PrimaryButton
            title="BOOK A LUXURY TRANSFER"
            onPress={() => router.push('/(customer)/book')}
            style={styles.bookBtn}
          />
        </View>

        {/* Quick Actions Grid */}
        <View style={styles.quickGrid}>
          <TouchableOpacity
            style={styles.gridItem}
            onPress={() => router.push('/(customer)/trips')}
            activeOpacity={0.8}
          >
            <View style={styles.gridIconContainer}>
              <Text style={styles.gridIconSymbol}>✦</Text>
            </View>
            <Text style={styles.gridTitle}>My Journeys</Text>
            <Text style={styles.gridSub}>Track & Manage</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.gridItem}
            onPress={() => router.push('/(customer)/claim')}
            activeOpacity={0.8}
          >
            <View style={styles.gridIconContainer}>
              <Text style={styles.gridIconSymbol}>🗝</Text>
            </View>
            <Text style={styles.gridTitle}>Claim Transfer</Text>
            <Text style={styles.gridSub}>Link Guest Booking</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.gridItem}
            onPress={() => router.push('/(customer)/documents')}
            activeOpacity={0.8}
          >
            <View style={styles.gridIconContainer}>
              <Text style={styles.gridIconSymbol}>◈</Text>
            </View>
            <Text style={styles.gridTitle}>Documents</Text>
            <Text style={styles.gridSub}>Invoices & Quotes</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.gridItem}
            onPress={() => router.push('/(public)/fleet')}
            activeOpacity={0.8}
          >
            <View style={styles.gridIconContainer}>
              <Text style={styles.gridIconSymbol}>❖</Text>
            </View>
            <Text style={styles.gridTitle}>The Fleet</Text>
            <Text style={styles.gridSub}>Capacities & Specs</Text>
          </TouchableOpacity>
        </View>

        {/* Latest Journey Status / Preview */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeaderLine} />
          <Text style={styles.sectionTitle}>Active & Scheduled Itinerary</Text>
        </View>

        {loadingBooking ? (
          <View style={styles.miniLoader}>
            <ActivityIndicator color={colors.gold} size="small" />
          </View>
        ) : activeBooking ? (
          <TouchableOpacity
            style={styles.activeCard}
            onPress={() => router.navigate({ pathname: '/(customer)/trip/[reference]', params: { reference: activeBooking.publicReference } } as any)}
            activeOpacity={0.85}
          >
            <View style={styles.activeCardTopAccent} />
            <View style={styles.activeHeader}>
              <View>
                <View style={styles.refPill}>
                  <Text style={styles.activeRef}>{activeBooking.publicReference}</Text>
                </View>
                <Text style={styles.activeService}>
                  {(activeBooking.serviceType || activeBooking.job?.serviceType || 'TRANSFER')
                    .replace('_', ' ')
                    .toUpperCase()}
                </Text>
              </View>
              <StatusChip status={activeBooking.status} />
            </View>

            <View style={styles.routeBox}>
              <View style={styles.timelinePoint}>
                <View style={styles.timelineDotStart} />
                <View style={styles.timelineLine} />
                <View style={styles.timelineSquareEnd} />
              </View>
              <View style={styles.routeTextCol}>
                <Text style={styles.routeAddressText} numberOfLines={1}>
                  {activeBooking.pickupAddress || activeBooking.job?.pickupAddress || 'London Central'}
                </Text>
                <Text style={styles.routeAddressText} numberOfLines={1}>
                  {activeBooking.dropoffAddress || activeBooking.job?.dropoffAddress || 'London Heathrow Airport'}
                </Text>
              </View>
            </View>

            <View style={styles.activeFooter}>
              <Text style={styles.activeTime}>
                SCHEDULED • {new Date(
                  activeBooking.pickupAt ||
                    activeBooking.job?.pickupAt ||
                    activeBooking.submittedAt
                ).toLocaleDateString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric'
                })}
              </Text>
              <Text style={styles.manageLink}>View Details →</Text>
            </View>
          </TouchableOpacity>
        ) : (
          <View style={styles.tripsCard}>
            <View style={styles.tripsIconContainer}>
              <Text style={styles.tripsIcon}>✦</Text>
            </View>
            <Text style={styles.tripsTitle}>No Active Transfers</Text>
            <Text style={styles.tripsSub}>
              Your confirmed itineraries, driver arrival alerts, and receipts will appear here once scheduled.
            </Text>
            <PrimaryButton
              title="EXPLORE THE FLEET"
              onPress={() => router.push('/(public)/fleet')}
              style={styles.fleetBtn}
            />
          </View>
        )}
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
  bannerCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.25)',
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    marginBottom: spacing.md,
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
  bannerTagRow: {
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
  bannerTag: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5
  },
  bannerTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.headingCompact,
    fontWeight: '700',
    marginBottom: spacing.xs
  },
  bannerBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.body,
    lineHeight: 22,
    marginBottom: spacing.lg
  },
  bookBtn: {
    width: '100%'
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.lg
  },
  gridItem: {
    width: '48%',
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md
  },
  gridIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(215, 182, 93, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8
  },
  gridIconSymbol: {
    color: colors.gold,
    fontSize: 16
  },
  gridTitle: {
    color: colors.white,
    fontSize: typography.fontSize.sm,
    fontWeight: '700'
  },
  gridSub: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2
  },
  sectionHeader: {
    marginBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  sectionHeaderLine: {
    width: 3,
    height: 20,
    backgroundColor: colors.gold,
    borderRadius: 2
  },
  sectionTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700'
  },
  miniLoader: {
    padding: spacing.lg,
    alignItems: 'center'
  },
  activeCard: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.3)',
    padding: spacing.md,
    marginBottom: spacing.md,
    position: 'relative',
    overflow: 'hidden'
  },
  activeCardTopAccent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: colors.gold
  },
  activeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm
  },
  refPill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(215, 182, 93, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.3)',
    marginBottom: 4
  },
  activeRef: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5
  },
  activeService: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginTop: 2
  },
  routeBox: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: 6,
    padding: spacing.sm,
    marginVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  timelinePoint: {
    alignItems: 'center',
    paddingVertical: 4
  },
  timelineDotStart: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.gold
  },
  timelineLine: {
    width: 2,
    height: 16,
    backgroundColor: 'rgba(215, 182, 93, 0.4)',
    marginVertical: 2
  },
  timelineSquareEnd: {
    width: 8,
    height: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 1
  },
  routeTextCol: {
    flex: 1,
    gap: 10
  },
  routeAddressText: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: '500'
  },
  activeFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.charcoalBorder
  },
  activeTime: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.5
  },
  manageLink: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700'
  },
  tripsCard: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.xl,
    alignItems: 'center'
  },
  tripsIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(215, 182, 93, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm
  },
  tripsIcon: {
    color: colors.gold,
    fontSize: 22
  },
  tripsTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700',
    marginBottom: 4
  },
  tripsSub: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: spacing.lg,
    maxWidth: 280
  },
  fleetBtn: {
    backgroundColor: colors.charcoalSurface,
    borderWidth: 1,
    borderColor: colors.gold,
    width: '100%'
  }
});
