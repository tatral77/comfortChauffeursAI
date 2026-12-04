import React from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity } from 'react-native';
import { colors, layout, spacing, typography, shadows } from '../theme/tokens';
import { PrimaryButton } from './PrimaryButton';
import { VehicleImage, hasVehicleImage } from './VehicleImage';

interface VehicleCardProps {
  name: string;
  category: string;
  /** Fleet slug and the primary photo path from the vehicle listing. */
  slug: string;
  imagePath?: string | null;
  passengers?: number;
  luggage?: number;
  cabinBags?: number;
  /** Published labels from the fleet listing (not verified capacities), e.g. "4 Seats" */
  seatLabel?: string;
  bagLabel?: string;
  hourlyRate?: string;
  onSelect?: () => void;
  onPressDetails?: () => void;
}

export const VehicleCard: React.FC<VehicleCardProps> = ({
  name,
  category,
  slug,
  imagePath,
  passengers,
  luggage,
  cabinBags,
  seatLabel,
  bagLabel,
  hourlyRate,
  onSelect,
  onPressDetails
}) => {
  return (
    <View style={styles.card}>
      {hasVehicleImage(slug, imagePath) ? (
        // Fixed-ratio frame; the whole photo is always shown inside it (never cropped).
        <View style={styles.imageFrame}>
          <VehicleImage slug={slug} imagePath={imagePath} style={styles.imageFill} resizeMode="contain" />
        </View>
      ) : (
        <View style={styles.imagePlaceholder}>
          <Text style={styles.imagePlaceholderText}>MERCEDES-BENZ EXECUTIVE</Text>
        </View>
      )}

      <View style={styles.content}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.category}>{category.toUpperCase()}</Text>
            <Text style={styles.name}>{name}</Text>
          </View>
          {hourlyRate && (
            <View style={styles.rateBadge}>
              <Text style={styles.rateValue}>{hourlyRate}</Text>
              <Text style={styles.rateUnit}>/ hr</Text>
            </View>
          )}
        </View>

        {/* Published capacity labels (verified capacities are confirmed by the office) */}
        <View style={styles.specsRow}>
          {(seatLabel || passengers !== undefined) && (
            <View style={styles.specItem}>
              <Text style={styles.specIcon}>👤</Text>
              <Text style={styles.specText}>{seatLabel ?? `${passengers} Passengers`}</Text>
            </View>
          )}
          {(bagLabel || luggage !== undefined) && (
            <View style={styles.specItem}>
              <Text style={styles.specIcon}>🧳</Text>
              <Text style={styles.specText}>{bagLabel ?? `${luggage} Large Luggage`}</Text>
            </View>
          )}
          {cabinBags !== undefined && (
            <View style={styles.specItem}>
              <Text style={styles.specIcon}>💼</Text>
              <Text style={styles.specText}>{cabinBags} Cabin</Text>
            </View>
          )}
        </View>

        <View style={styles.actionsRow}>
          {onPressDetails && (
            <TouchableOpacity
              onPress={onPressDetails}
              style={styles.detailsBtn}
              accessibilityRole="button"
              accessibilityLabel={`View specifications for ${name}`}
            >
              <Text style={styles.detailsText}>SPECS ›</Text>
            </TouchableOpacity>
          )}

          {onSelect && (
            <PrimaryButton
              title="SELECT VEHICLE"
              onPress={onSelect}
              style={styles.selectBtn}
              textStyle={styles.selectBtnText}
            />
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#141A1F',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.25)',
    overflow: 'hidden',
    marginVertical: spacing.sm,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 3
  },
  // Explicit sizing (not a spread of StyleSheet.absoluteFill, which is not an object on react-native-web)
  imageFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%'
  },
  imageFrame: {
    width: '100%',
    aspectRatio: 800 / 402,
    backgroundColor: '#0E1215',
    overflow: 'hidden'
  },
  imagePlaceholder: {
    width: '100%',
    height: 140,
    backgroundColor: '#192026',
    alignItems: 'center',
    justifyContent: 'center'
  },
  imagePlaceholderText: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.5
  },
  content: {
    padding: spacing.md
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm
  },
  category: {
    color: colors.gold,
    fontSize: 10,
    fontFamily: typography.fontFamily.sans,
    fontWeight: '700',
    letterSpacing: 1.2
  },
  name: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: 17,
    fontWeight: '700',
    marginTop: 2
  },
  rateBadge: {
    alignItems: 'flex-end',
    backgroundColor: 'rgba(215, 182, 93, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.3)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3
  },
  rateValue: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    fontWeight: '700'
  },
  rateUnit: {
    color: colors.textSecondary,
    fontSize: 10
  },
  specsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    marginVertical: spacing.xs
  },
  specItem: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  specIcon: {
    fontSize: 12,
    marginRight: 4
  },
  specText: {
    color: '#CBD5E1',
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '500'
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md
  },
  detailsBtn: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm
  },
  detailsText: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.8
  },
  selectBtn: {
    flex: 1,
    marginLeft: spacing.md,
    minHeight: 40,
    paddingVertical: spacing.sm,
    backgroundColor: colors.gold,
    borderRadius: 6
  },
  selectBtnText: {
    color: '#0E1215',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8
  }
});
