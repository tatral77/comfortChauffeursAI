import React from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, ImageSourcePropType } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, spacing, typography } from '../theme/tokens';
import { VehicleImage, hasVehicleImage } from './VehicleImage';

interface Props {
  name: string;
  category: string;
  slug: string;
  imagePath?: string | null;
  hourlyRate: string;
  minHours: number;
  seatLabel: string;
  bagLabel?: string;
  width: number;
  onPress: () => void;
}

/** Photo-led vehicle card for the home carousel. Seats/bags are the published labels, not verified capacities. */
export const FeaturedVehicleCard: React.FC<Props> = ({
  name, category, slug, imagePath, hourlyRate, minHours, seatLabel, bagLabel, width, onPress
}) => (
  <TouchableOpacity
    activeOpacity={0.9}
    onPress={onPress}
    style={[styles.card, { width }]}
    accessibilityRole="button"
    accessibilityLabel={`${name}, from ${hourlyRate} per hour. View the fleet`}
  >
    <View style={styles.imageWrap}>
      {hasVehicleImage(slug, imagePath) ? (
        <VehicleImage slug={slug} imagePath={imagePath} style={styles.image} resizeMode="cover" />
      ) : (
        <View style={[styles.image, styles.placeholder]}>
          <Text style={styles.placeholderText}>MERCEDES-BENZ</Text>
        </View>
      )}
      <LinearGradient colors={['rgba(12,16,20,0)', 'rgba(12,16,20,0.85)']} style={styles.fade} />
      <View style={styles.categoryChip}>
        <Text style={styles.categoryText}>{category.toUpperCase()}</Text>
      </View>
    </View>

    <View style={styles.body}>
      <Text style={styles.name} numberOfLines={2}>{name}</Text>
      <View style={styles.metaRow}>
        <Text style={styles.meta}>{seatLabel}</Text>
        {!!bagLabel && <Text style={styles.metaDot}>•</Text>}
        {!!bagLabel && <Text style={styles.meta}>{bagLabel}</Text>}
      </View>
      <View style={styles.priceRow}>
        <View>
          <Text style={styles.priceCaption}>FROM</Text>
          <Text style={styles.price}>
            {hourlyRate}
            <Text style={styles.priceUnit}> / hour</Text>
          </Text>
        </View>
        <Text style={styles.minHours}>Min. {minHours} hrs</Text>
      </View>
    </View>
  </TouchableOpacity>
);

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.charcoalCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 14,
    elevation: 6
  },
  imageWrap: { width: '100%', aspectRatio: 800 / 402, backgroundColor: colors.charcoalSurface },
  image: { width: '100%', height: '100%' },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  placeholderText: { color: colors.gold, letterSpacing: 2, fontSize: 12, fontFamily: typography.fontFamily.sans },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '55%' },
  categoryChip: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(12,16,20,0.78)',
    borderWidth: 1,
    borderColor: colors.goldBorder,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  categoryText: { color: colors.gold, fontSize: 10, letterSpacing: 1.2, fontFamily: typography.fontFamily.sans, fontWeight: '700' },
  body: { padding: spacing.lg },
  name: { color: colors.white, fontFamily: typography.fontFamily.serif, fontSize: 19, lineHeight: 25, minHeight: 50 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 8 },
  meta: { color: colors.textSecondary, fontSize: 13, fontFamily: typography.fontFamily.sans },
  metaDot: { color: colors.gold, fontSize: 10 },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.charcoalBorder
  },
  priceCaption: { color: colors.textMuted, fontSize: 10, letterSpacing: 1.5, fontFamily: typography.fontFamily.sans },
  price: { color: colors.gold, fontFamily: typography.fontFamily.serif, fontSize: 26 },
  priceUnit: { color: colors.textSecondary, fontSize: 13, fontFamily: typography.fontFamily.sans },
  minHours: { color: colors.textSecondary, fontSize: 12, fontFamily: typography.fontFamily.sans }
});
