import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { StatusChip } from '../../src/components/StatusChip';
import { EmptyState } from '../../src/components/EmptyState';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { api } from '../../src/api/client';

export default function CustomerTripsScreen() {
  const router = useRouter();
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'all' | 'active' | 'completed'>('active');
  const [error, setError] = useState<string | null>(null);

  const fetchBookings = useCallback(async () => {
    try {
      setError(null);
      const data = await api.getCustomerBookings();
      if (Array.isArray(data)) {
        setBookings(data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load bookings.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchBookings();
  };

  const filteredBookings = bookings.filter((b) => {
    if (filter === 'all') return true;
    if (filter === 'active') {
      return !['completed', 'cancelled'].includes(b.status);
    }
    if (filter === 'completed') {
      return ['completed', 'cancelled'].includes(b.status);
    }
    return true;
  });

  const formatLondonDate = (dtStr?: string) => {
    if (!dtStr) return '';
    try {
      const d = new Date(dtStr);
      return (
        d.toLocaleString('en-GB', {
          timeZone: 'Europe/London',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        }) + ' (London)'
      );
    } catch {
      return dtStr;
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="My Journeys" subtitle="Active transfers, quotations & booking history" />

      <TouchableOpacity
        style={{ marginHorizontal: spacing.gutter, marginBottom: spacing.sm }}
        onPress={() => router.push('/(customer)/event-new' as any)}
        accessibilityRole="button"
        accessibilityLabel="Plan an event or multi-vehicle booking"
      >
        <Text style={{ color: colors.gold, fontWeight: '700', fontSize: 13, textDecorationLine: 'underline' }}>
          + Plan an event or multi-vehicle booking
        </Text>
      </TouchableOpacity>

      {/* Segmented Filter Control */}
      <View style={styles.filterRow}>
        <TouchableOpacity
          style={[styles.filterBtn, filter === 'active' && styles.filterBtnActive]}
          onPress={() => setFilter('active')}
        >
          <Text style={[styles.filterBtnText, filter === 'active' && styles.filterBtnTextActive]}>
            Active & Upcoming
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterBtn, filter === 'completed' && styles.filterBtnActive]}
          onPress={() => setFilter('completed')}
        >
          <Text style={[styles.filterBtnText, filter === 'completed' && styles.filterBtnTextActive]}>
            Completed / Past
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterBtn, filter === 'all' && styles.filterBtnActive]}
          onPress={() => setFilter('all')}
        >
          <Text style={[styles.filterBtnText, filter === 'all' && styles.filterBtnTextActive]}>
            All ({bookings.length})
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />
        }
      >
        {loading ? (
          <View style={styles.loaderContainer}>
            <ActivityIndicator color={colors.gold} size="large" />
            <Text style={styles.loaderText}>Syncing journeys with dispatch...</Text>
          </View>
        ) : error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>⚠️ {error}</Text>
            <PrimaryButton title="RETRY" onPress={fetchBookings} style={{ marginTop: spacing.md }} />
          </View>
        ) : filteredBookings.length === 0 ? (
          <EmptyState
            title={filter === 'active' ? 'No Active Transfers' : 'No Journeys Found'}
            description="Your scheduled transfers, issued quotations, and receipts will appear in this workspace."
            actionTitle="RESERVE A TRANSFER"
            onAction={() => router.push('/(customer)/book')}
          />
        ) : (
          filteredBookings.map((b) => {
            const hasIssuedQuote =
              Array.isArray(b.quotes) &&
              b.quotes.some((q: any) => q.status === 'issued');

            return (
              <TouchableOpacity
                key={b.id || b.publicReference}
                style={styles.card}
                activeOpacity={0.8}
                onPress={() =>
                  router.navigate({
                    pathname: b.bookingType === 'comprehensive' ? '/(customer)/event/[reference]' : '/(customer)/trip/[reference]',
                    params: { reference: b.publicReference }
                  } as any)
                }
              >
                {/* Header row: Reference & Status */}
                <View style={styles.cardHeader}>
                  <View>
                    <Text style={styles.cardRef}>{b.publicReference}</Text>
                    <Text style={styles.cardService}>
                      {b.bookingType === 'comprehensive'
                        ? 'EVENT BOOKING'
                        : (b.serviceType || b.job?.serviceType || 'TRANSFER').replace('_', ' ').toUpperCase()}
                    </Text>
                  </View>
                  <StatusChip status={b.status} />
                </View>

                {/* Quote notification banner if awaiting review */}
                {hasIssuedQuote && (
                  <View style={styles.quoteAlert}>
                    <Text style={styles.quoteAlertText}>
                      ⚡ Official Quotation Issued — Tap to Review & Accept
                    </Text>
                  </View>
                )}

                {/* Pickup Time */}
                <View style={styles.metaRow}>
                  <Text style={styles.metaIcon}>🕒</Text>
                  <Text style={styles.metaTime}>
                    {formatLondonDate(b.pickupAt || b.job?.pickupAt || b.submittedAt)}
                  </Text>
                </View>

                {/* Addresses */}
                <View style={styles.routeContainer}>
                  <View style={styles.routePoint}>
                    <Text style={styles.pointDotGreen}>●</Text>
                    <Text style={styles.pointText} numberOfLines={1}>
                      {b.pickupAddress || b.job?.pickupAddress || 'Central London'}
                    </Text>
                  </View>
                  <View style={styles.routeLine} />
                  <View style={styles.routePoint}>
                    <Text style={styles.pointDotGold}>●</Text>
                    <Text style={styles.pointText} numberOfLines={1}>
                      {b.dropoffAddress || b.job?.dropoffAddress || 'London Airport'}
                    </Text>
                  </View>
                </View>

                {/* Vehicle & Passengers */}
                <View style={styles.cardFooter}>
                  <Text style={styles.vehLabel}>
                    🚗 {b.vehicleName || b.job?.vehicleName || 'Mercedes-Benz Executive'}
                  </Text>
                  <Text style={styles.viewDetailLink}>View Details →</Text>
                </View>
              </TouchableOpacity>
            );
          })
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
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.gutter,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
    backgroundColor: colors.charcoalSurface,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder
  },
  filterBtn: {
    flex: 1,
    paddingVertical: spacing.xs,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent'
  },
  filterBtnActive: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.gold
  },
  filterBtnText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600'
  },
  filterBtnTextActive: {
    color: colors.gold,
    fontWeight: '700'
  },
  content: {
    padding: spacing.gutter,
    paddingBottom: spacing.xxxl
  },
  loaderContainer: {
    paddingVertical: spacing.xxxl,
    alignItems: 'center'
  },
  loaderText: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    marginTop: spacing.md
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: colors.error,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    alignItems: 'center'
  },
  errorText: {
    color: '#F87171',
    fontSize: typography.fontSize.sm,
    textAlign: 'center'
  },
  card: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm
  },
  cardRef: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700'
  },
  cardService: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginTop: 2
  },
  quoteAlert: {
    backgroundColor: 'rgba(215, 182, 93, 0.15)',
    borderColor: colors.gold,
    borderWidth: 1,
    borderRadius: 6,
    paddingVertical: 6,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.sm
  },
  quoteAlertText: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700'
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm
  },
  metaIcon: {
    fontSize: 14,
    marginRight: 6
  },
  metaTime: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    fontWeight: '600'
  },
  routeContainer: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: 6,
    padding: spacing.sm,
    marginVertical: spacing.xs
  },
  routePoint: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  pointDotGreen: {
    color: '#22C55E',
    fontSize: 14,
    marginRight: 8
  },
  pointDotGold: {
    color: colors.gold,
    fontSize: 14,
    marginRight: 8
  },
  pointText: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    flex: 1
  },
  routeLine: {
    width: 1,
    height: 10,
    backgroundColor: colors.charcoalBorder,
    marginLeft: 6,
    marginVertical: 2
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.charcoalBorder
  },
  vehLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600'
  },
  viewDetailLink: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700'
  }
});
