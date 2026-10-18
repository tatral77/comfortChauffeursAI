import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, layout, spacing, typography } from '../theme/tokens';

export interface ItineraryTimelineProps {
  pickupAddress: string;
  dropoffAddress: string;
  pickupTime: string;
  dropoffTime?: string;
  serviceType: string;
  vehicleName?: string;
  passengers?: number;
  largeSuitcases?: number;
  cabinBags?: number;
  airportDetails?: {
    flightNumber?: string;
    airline?: string;
    terminal?: string;
    airport?: string;
    scheduledFlightArrivalDateTime?: string;
    requestedChauffeurPickupDateTime?: string;
    scheduledFlightDepartureDateTime?: string;
    desiredAirportArrivalDateTime?: string;
    signboardName?: string;
  };
}

export function ItineraryTimeline({
  pickupAddress,
  dropoffAddress,
  pickupTime,
  dropoffTime,
  serviceType,
  vehicleName,
  passengers,
  largeSuitcases,
  cabinBags,
  airportDetails
}: ItineraryTimelineProps) {
  const formatDateTime = (dtStr?: string) => {
    if (!dtStr) return '';
    try {
      const d = new Date(dtStr);
      return d.toLocaleString('en-GB', {
        timeZone: 'Europe/London',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }) + ' (London)';
    } catch {
      return dtStr;
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.sectionHeader}>TRANSFER ITINERARY</Text>

      <View style={styles.timelineRow}>
        <View style={styles.indicatorCol}>
          <View style={[styles.dot, styles.pickupDot]} />
          <View style={styles.line} />
        </View>
        <View style={styles.detailCol}>
          <Text style={styles.pointLabel}>ORIGIN & PICKUP</Text>
          <Text style={styles.addressText}>{pickupAddress}</Text>
          <Text style={styles.timeText}>🕒 {formatDateTime(pickupTime)}</Text>
        </View>
      </View>

      {airportDetails && (airportDetails.flightNumber || airportDetails.terminal) && (
        <View style={styles.airportBox}>
          <Text style={styles.airportTitle}>✈ FLIGHT & TERMINAL DETAILS</Text>
          {airportDetails.flightNumber && (
            <Text style={styles.airportItem}>
              Flight: <Text style={styles.airportValue}>{airportDetails.airline ? `${airportDetails.airline} ` : ''}{airportDetails.flightNumber}</Text>
            </Text>
          )}
          {airportDetails.terminal && (
            <Text style={styles.airportItem}>
              Terminal: <Text style={styles.airportValue}>{airportDetails.terminal}</Text>
            </Text>
          )}
          {airportDetails.signboardName && (
            <Text style={styles.airportItem}>
              Meeting Signboard: <Text style={styles.airportValue}>"{airportDetails.signboardName}"</Text>
            </Text>
          )}
        </View>
      )}

      <View style={styles.timelineRow}>
        <View style={styles.indicatorCol}>
          <View style={[styles.dot, styles.dropoffDot]} />
        </View>
        <View style={styles.detailCol}>
          <Text style={styles.pointLabel}>DESTINATION & DROPOFF</Text>
          <Text style={styles.addressText}>{dropoffAddress}</Text>
          {dropoffTime ? (
            <Text style={styles.timeText}>🕒 Est. Arrival: {formatDateTime(dropoffTime)}</Text>
          ) : null}
        </View>
      </View>

      <View style={styles.metaRow}>
        {vehicleName ? (
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>VEHICLE</Text>
            <Text style={styles.metaValue}>{vehicleName}</Text>
          </View>
        ) : null}
        {passengers !== undefined ? (
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>PASSENGERS</Text>
            <Text style={styles.metaValue}>{passengers} Guests</Text>
          </View>
        ) : null}
        {largeSuitcases !== undefined || cabinBags !== undefined ? (
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>LUGGAGE</Text>
            <Text style={styles.metaValue}>
              {largeSuitcases || 0} Large • {cabinBags || 0} Cabin
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  sectionHeader: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.md
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.xs
  },
  indicatorCol: {
    alignItems: 'center',
    marginRight: spacing.md,
    width: 16
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 3
  },
  pickupDot: {
    backgroundColor: colors.gold
  },
  dropoffDot: {
    backgroundColor: colors.success
  },
  line: {
    width: 2,
    height: 40,
    backgroundColor: colors.charcoalBorder,
    marginVertical: 4
  },
  detailCol: {
    flex: 1
  },
  pointLabel: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 2
  },
  addressText: {
    color: colors.white,
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.body,
    fontWeight: '600',
    marginBottom: 2
  },
  timeText: {
    color: colors.goldLight,
    fontSize: typography.fontSize.xs,
    marginBottom: spacing.sm
  },
  airportBox: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.sm,
    marginLeft: 28,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  airportTitle: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 4
  },
  airportItem: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    marginBottom: 2
  },
  airportValue: {
    color: colors.white,
    fontWeight: '600'
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderTopWidth: 1,
    borderTopColor: colors.charcoalBorder,
    paddingTop: spacing.sm,
    marginTop: spacing.sm,
    gap: spacing.md
  },
  metaItem: {
    flex: 1,
    minWidth: 90
  },
  metaLabel: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 2
  },
  metaValue: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: '600'
  }
});
