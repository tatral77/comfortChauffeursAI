import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { StatusChip } from '../../src/components/StatusChip';

export default function AdminBookingsScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="Bookings Queue" subtitle="Inbound client requests & quotes" />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.bookingCard}>
          <View style={styles.row}>
            <Text style={styles.ref}>CC-BK-20261015-88A1</Text>
            <StatusChip status="confirmed" />
          </View>
          <Text style={styles.client}>Lord Alexander Wright • First Class S-Class</Text>
          <Text style={styles.itinerary}>Mayfair, London › London Heathrow Terminal 5</Text>
          <Text style={styles.date}>16 Oct 2026 • 14:30 UTC</Text>
        </View>

        <View style={styles.bookingCard}>
          <View style={styles.row}>
            <Text style={styles.ref}>CC-BK-20261015-99B2</Text>
            <StatusChip status="under_review" />
          </View>
          <Text style={styles.client}>Lady Eleanor Vance • V-Class Executive</Text>
          <Text style={styles.itinerary}>Gatwick Airport South › Claridge's, Brook Street</Text>
          <Text style={styles.date}>17 Oct 2026 • 11:00 UTC</Text>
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
  bookingCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs
  },
  ref: {
    color: colors.gold,
    fontSize: typography.fontSize.xs,
    fontWeight: '700'
  },
  client: {
    color: colors.white,
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.body,
    fontWeight: '700'
  },
  itinerary: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    marginTop: 2
  },
  date: {
    color: colors.gold,
    fontSize: typography.fontSize.xs,
    marginTop: spacing.sm,
    fontWeight: '600'
  }
});
