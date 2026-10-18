import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Modal,
  TouchableOpacity
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { VehicleCard } from '../../src/components/VehicleCard';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { useAuth } from '../../src/auth/AuthContext';
import { api } from '../../src/api/client';
import { SEED_VEHICLES, Vehicle } from '@comfort-chauffeurs/contracts';

export default function FleetScreen() {
  const router = useRouter();
  const { isAuthenticated, availableWorkspaces } = useAuth();
  const [vehicles, setVehicles] = useState<Vehicle[]>(SEED_VEHICLES);
  const [loading, setLoading] = useState(false);
  const [selectedVehForModal, setSelectedVehForModal] = useState<Vehicle | null>(null);

  useEffect(() => {
    let mounted = true;
    api
      .getVehicles()
      .then((data) => {
        if (mounted && Array.isArray(data) && data.length > 0) {
          setVehicles(SEED_VEHICLES);
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectVehicle = (slug: string) => {
    if (isAuthenticated && availableWorkspaces.includes('customer')) {
      router.push({
        pathname: '/(customer)/book',
        params: { vehicle: slug }
      });
    } else {
      router.push('/(auth)/login');
    }
  };

  const formatPrice = (pence?: number) => {
    if (!pence) return '';
    return `£${(pence / 100).toFixed(2)}`;
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="The Executive Fleet"
        subtitle="Verified Mercedes-Benz vehicles & capacities"
        onBack={() => router.back()}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={styles.loader}>
            <ActivityIndicator color={colors.gold} size="large" />
            <Text style={styles.loaderText}>Loading fleet specifications...</Text>
          </View>
        ) : (
          vehicles.map((veh) => {
            const cap = veh.verifiedPassengerCapacity || 3;
            const hrRate = veh.publishedHourlyRatePence
              ? `£${(veh.publishedHourlyRatePence / 100).toFixed(0)}`
              : undefined;

            return (
              <VehicleCard
                key={veh.id}
                name={veh.displayName}
                category={veh.category}
                passengers={cap}
                luggage={2}
                cabinBags={2}
                hourlyRate={hrRate}
                onSelect={() => handleSelectVehicle(veh.slug)}
                onPressDetails={() => setSelectedVehForModal(veh)}
              />
            );
          })
        )}
      </ScrollView>

      {/* Vehicle Details Modal */}
      <Modal visible={!!selectedVehForModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {selectedVehForModal && (
              <>
                <Text style={styles.modalCategory}>
                  {selectedVehForModal.category.toUpperCase()}
                </Text>
                <Text style={styles.modalTitle}>{selectedVehForModal.displayName}</Text>

                <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
                  <Text style={styles.modalDesc}>{selectedVehForModal.fullDescription}</Text>

                  {/* Verified Capacity Card */}
                  <View style={styles.specCard}>
                    <Text style={styles.specCardTitle}>VERIFIED CAPACITY SPECIFICATIONS</Text>
                    <View style={styles.specRow}>
                      <Text style={styles.specKey}>Approved Passengers</Text>
                      <Text style={styles.specVal}>
                        {selectedVehForModal.verifiedPassengerCapacity || 3} Guests
                      </Text>
                    </View>
                    <View style={styles.specRow}>
                      <Text style={styles.specKey}>Marketing Label</Text>
                      <Text style={styles.specVal}>{selectedVehForModal.publishedSeatLabel}</Text>
                    </View>
                    <View style={styles.specRow}>
                      <Text style={styles.specKey}>Luggage Specification</Text>
                      <Text style={styles.specVal}>{selectedVehForModal.verifiedLuggageRules}</Text>
                    </View>
                    {selectedVehForModal.operationalReviewRequired && (
                      <View style={styles.reviewBanner}>
                        <Text style={styles.reviewText}>
                          ⚠️ VIP Operational Review: Luggage loads exceeding 2 large bags require dispatch clearance.
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Pricing Schedule */}
                  <View style={styles.specCard}>
                    <Text style={styles.specCardTitle}>PUBLISHED TIER RATES</Text>
                    <View style={styles.specRow}>
                      <Text style={styles.specKey}>Hourly As-Directed</Text>
                      <Text style={styles.specValGold}>
                        {formatPrice(selectedVehForModal.publishedHourlyRatePence)} / hr (min {selectedVehForModal.publishedMinHours || 6} hrs)
                      </Text>
                    </View>
                    <View style={styles.specRow}>
                      <Text style={styles.specKey}>10-Hour Daily Hire</Text>
                      <Text style={styles.specValGold}>
                        {formatPrice(selectedVehForModal.priceSchedule?.tenHourDayPence)}
                      </Text>
                    </View>
                    <View style={styles.specRow}>
                      <Text style={styles.specKey}>Heathrow to Mayfair Transfer</Text>
                      <Text style={styles.specValGold}>
                        {formatPrice(selectedVehForModal.priceSchedule?.airportTransfersToMayfair?.lhrPence)}
                      </Text>
                    </View>
                  </View>

                  {/* Features */}
                  <View style={styles.featuresCard}>
                    <Text style={styles.specCardTitle}>CABIN LUXURY FEATURES</Text>
                    {selectedVehForModal.features?.map((f, i) => (
                      <Text key={i} style={styles.featureItem}>
                        ✓ {f}
                      </Text>
                    ))}
                  </View>
                </ScrollView>

                <View style={styles.modalBtnRow}>
                  <SecondaryButton
                    title="CLOSE"
                    onPress={() => setSelectedVehForModal(null)}
                    style={{ flex: 1 }}
                  />
                  <PrimaryButton
                    title="RESERVE THIS VEHICLE"
                    onPress={() => {
                      const slug = selectedVehForModal.slug;
                      setSelectedVehForModal(null);
                      handleSelectVehicle(slug);
                    }}
                    style={{ flex: 1.5 }}
                  />
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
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
  loader: {
    paddingVertical: spacing.xxxl,
    alignItems: 'center'
  },
  loaderText: {
    color: colors.textSecondary,
    marginTop: spacing.md,
    fontSize: typography.fontSize.sm
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end'
  },
  modalContent: {
    backgroundColor: colors.charcoalCard,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    borderColor: colors.goldBorder,
    padding: spacing.lg,
    maxHeight: '90%'
  },
  modalCategory: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 2
  },
  modalTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.headingCompact,
    fontWeight: '700',
    marginBottom: spacing.sm
  },
  modalDesc: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 18,
    marginBottom: spacing.md
  },
  specCard: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  specCardTitle: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.sm
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)'
  },
  specKey: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs
  },
  specVal: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: '700'
  },
  specValGold: {
    color: colors.gold,
    fontSize: typography.fontSize.xs,
    fontWeight: '700'
  },
  reviewBanner: {
    backgroundColor: 'rgba(215, 182, 93, 0.1)',
    borderRadius: 6,
    padding: spacing.sm,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.goldBorder
  },
  reviewText: {
    color: colors.gold,
    fontSize: 11,
    lineHeight: 16
  },
  featuresCard: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  featureItem: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 20
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.sm
  }
});
