import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  TextInput,
  Alert,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { useAuth } from '../../src/auth/AuthContext';
import { getCachedJobs } from '../../src/storage/chauffeurOffline';
import { API_BASE_URL } from '../../src/api/client';

interface VehicleOption {
  id: string;
  registration_plate: string;
  make: string;
  model: string;
  operating_status: string;
}

export default function ChauffeurVehicleCheckScreen() {
  const { token } = useAuth();
  const router = useRouter();

  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [odometerReading, setOdometerReading] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // 7 Pre-Service Checklist Items
  const [exteriorClean, setExteriorClean] = useState(true);
  const [interiorClean, setInteriorClean] = useState(true);
  const [fuelBatteryOk, setFuelBatteryOk] = useState(true);
  const [tiresConditionOk, setTiresConditionOk] = useState(true);
  const [fluidsOk, setFluidsOk] = useState(true);
  const [amenitiesStocked, setAmenitiesStocked] = useState(true);
  const [firstAidKitPresent, setFirstAidKitPresent] = useState(true);

  useEffect(() => {
    async function loadVehicles() {
      if (!token) return;
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/vehicles`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json'
          }
        });
        if (res.ok) {
          const list: VehicleOption[] = await res.json();
          setVehicles(list);
          if (list.length > 0) {
            // Check if there is an active job vehicle
            const cachedJobs = await getCachedJobs();
            const activeJob = cachedJobs[0];
            const match = list.find((v) => v.id === activeJob?.vehicle_id || v.registration_plate === activeJob?.vehicle_registration);
            setSelectedVehicleId(match ? match.id : list[0].id);
          }
        }
      } catch {
        // fallback
      } finally {
        setIsLoading(false);
      }
    }
    loadVehicles();
  }, [token]);

  const handleSubmit = async () => {
    if (!selectedVehicleId) {
      Alert.alert('Selection Required', 'Please select a fleet vehicle.');
      return;
    }
    if (!token) return;

    setIsSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/vehicle-checks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          vehicle_id: selectedVehicleId,
          exterior_clean: exteriorClean,
          interior_clean: interiorClean,
          fuel_battery_ok: fuelBatteryOk,
          tires_condition_ok: tiresConditionOk,
          fluids_ok: fluidsOk,
          amenities_stocked: amenitiesStocked,
          first_aid_kit_present: firstAidKitPresent,
          odometer_reading: odometerReading ? parseInt(odometerReading, 10) : undefined,
          notes: notes || undefined
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data.passed) {
          Alert.alert(
            'Vehicle Check Passed',
            'Pre-service checklist recorded successfully. Vehicle is certified operational.',
            [{ text: 'Continue to Cockpit', onPress: () => router.replace('/(chauffeur)') }]
          );
        } else {
          Alert.alert(
            'Checklist Incomplete / Failed',
            'Defects recorded. An operational alert was sent to dispatch. Do not depart if vehicle is unsafe.',
            [{ text: 'Return to Cockpit', onPress: () => router.replace('/(chauffeur)') }]
          );
        }
      } else {
        const err = await res.json().catch(() => ({ message: 'Submission failed' }));
        Alert.alert('Error', err.message);
      }
    } catch {
      Alert.alert('Network Error', 'Could not record vehicle check. Check connection and retry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const allPassed =
    exteriorClean &&
    interiorClean &&
    fuelBatteryOk &&
    tiresConditionOk &&
    fluidsOk &&
    amenitiesStocked &&
    firstAidKitPresent;

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Pre-Service Vehicle Check"
        subtitle="Daily Walkaround & Standards Verification"
        showRoleBadge
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Vehicle Selection */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>SELECT VEHICLE</Text>
          {isLoading ? (
            <ActivityIndicator size="small" color={colors.gold} />
          ) : (
            <View style={styles.vehicleList}>
              {vehicles.map((v) => {
                const isSelected = v.id === selectedVehicleId;
                return (
                  <TouchableOpacity
                    key={v.id}
                    style={[styles.vehicleOption, isSelected && styles.vehicleOptionSelected]}
                    onPress={() => setSelectedVehicleId(v.id)}
                  >
                    <Text style={[styles.vehiclePlate, isSelected && { color: colors.gold }]}>
                      {v.registration_plate}
                    </Text>
                    <Text style={styles.vehicleModel}>{v.make} {v.model}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        {/* 7-Point Inspection Checklist */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>7-POINT MANDATORY INSPECTION</Text>

          <View style={styles.checkItem}>
            <View style={{ flex: 1, paddingRight: spacing.sm }}>
              <Text style={styles.checkLabel}>1. Exterior Cleanliness</Text>
              <Text style={styles.checkSub}>Paintwork washed, windows clear, wheels clean</Text>
            </View>
            <Switch
              value={exteriorClean}
              onValueChange={setExteriorClean}
              trackColor={{ false: colors.charcoalBorder, true: colors.gold }}
              thumbColor={exteriorClean ? colors.charcoal : colors.textSecondary}
            />
          </View>

          <View style={styles.checkItem}>
            <View style={{ flex: 1, paddingRight: spacing.sm }}>
              <Text style={styles.checkLabel}>2. Interior Sanitized & Vacuumed</Text>
              <Text style={styles.checkSub}>Leather conditioned, carpets vacuumed, odour-free</Text>
            </View>
            <Switch
              value={interiorClean}
              onValueChange={setInteriorClean}
              trackColor={{ false: colors.charcoalBorder, true: colors.gold }}
              thumbColor={interiorClean ? colors.charcoal : colors.textSecondary}
            />
          </View>

          <View style={styles.checkItem}>
            <View style={{ flex: 1, paddingRight: spacing.sm }}>
              <Text style={styles.checkLabel}>3. Fuel / High-Voltage Battery</Text>
              <Text style={styles.checkSub}>Minimum 70% state of charge / adequate for shift</Text>
            </View>
            <Switch
              value={fuelBatteryOk}
              onValueChange={setFuelBatteryOk}
              trackColor={{ false: colors.charcoalBorder, true: colors.gold }}
              thumbColor={fuelBatteryOk ? colors.charcoal : colors.textSecondary}
            />
          </View>

          <View style={styles.checkItem}>
            <View style={{ flex: 1, paddingRight: spacing.sm }}>
              <Text style={styles.checkLabel}>4. Tyres Condition & Pressure</Text>
              <Text style={styles.checkSub}>Tread depth legal (over 3mm), no sidewall cuts or bulges</Text>
            </View>
            <Switch
              value={tiresConditionOk}
              onValueChange={setTiresConditionOk}
              trackColor={{ false: colors.charcoalBorder, true: colors.gold }}
              thumbColor={tiresConditionOk ? colors.charcoal : colors.textSecondary}
            />
          </View>

          <View style={styles.checkItem}>
            <View style={{ flex: 1, paddingRight: spacing.sm }}>
              <Text style={styles.checkLabel}>5. Engine Fluids & Screenwash</Text>
              <Text style={styles.checkSub}>Coolant, oil, brake fluid and washer bottle topped</Text>
            </View>
            <Switch
              value={fluidsOk}
              onValueChange={setFluidsOk}
              trackColor={{ false: colors.charcoalBorder, true: colors.gold }}
              thumbColor={fluidsOk ? colors.charcoal : colors.textSecondary}
            />
          </View>

          <View style={styles.checkItem}>
            <View style={{ flex: 1, paddingRight: spacing.sm }}>
              <Text style={styles.checkLabel}>6. Luxury Amenities Stocked</Text>
              <Text style={styles.checkSub}>Bottled mineral water, premium mints, sanitiser, tissues</Text>
            </View>
            <Switch
              value={amenitiesStocked}
              onValueChange={setAmenitiesStocked}
              trackColor={{ false: colors.charcoalBorder, true: colors.gold }}
              thumbColor={amenitiesStocked ? colors.charcoal : colors.textSecondary}
            />
          </View>

          <View style={styles.checkItem}>
            <View style={{ flex: 1, paddingRight: spacing.sm }}>
              <Text style={styles.checkLabel}>7. First Aid Kit & Chauffeur Umbrella</Text>
              <Text style={styles.checkSub}>Certified first aid kit in boot, clean umbrella onboard</Text>
            </View>
            <Switch
              value={firstAidKitPresent}
              onValueChange={setFirstAidKitPresent}
              trackColor={{ false: colors.charcoalBorder, true: colors.gold }}
              thumbColor={firstAidKitPresent ? colors.charcoal : colors.textSecondary}
            />
          </View>
        </View>

        {/* Odometer & Notes */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>ODOMETER & OBSERVATIONS</Text>

          <Text style={styles.inputLabel}>ODOMETER MILEAGE (OPTIONAL)</Text>
          <TextInput
            style={styles.textInput}
            value={odometerReading}
            onChangeText={setOdometerReading}
            placeholder="e.g. 24850"
            placeholderTextColor={colors.textSecondary}
            keyboardType="numeric"
          />

          <Text style={[styles.inputLabel, { marginTop: spacing.md }]}>INSPECTION NOTES</Text>
          <TextInput
            style={[styles.textInput, { minHeight: 60 }]}
            value={notes}
            onChangeText={setNotes}
            placeholder="e.g. Minor scuff on passenger rear alloy wheel."
            placeholderTextColor={colors.textSecondary}
            multiline
          />
        </View>

        {/* Pass / Fail Banner */}
        <View style={[styles.statusBanner, allPassed ? styles.statusPass : styles.statusFail]}>
          <Text style={[styles.statusBannerText, allPassed ? { color: '#81C784' } : { color: '#FF8888' }]}>
            {allPassed ? '✓ 7/7 ITEMS VERIFIED OPERATIONAL' : '⚠️ ITEMS UNCHECKED — DISPATCH WILL BE NOTIFIED'}
          </Text>
        </View>

        <PrimaryButton
          title={isSubmitting ? 'RECORDING CHECKLIST...' : 'SUBMIT PRE-SERVICE CHECKLIST'}
          onPress={handleSubmit}
          disabled={isSubmitting}
          style={{ marginBottom: spacing.md }}
        />

        <SecondaryButton
          title="BACK TO COCKPIT"
          onPress={() => router.back()}
        />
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
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  cardTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: spacing.sm
  },
  vehicleList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm
  },
  vehicleOption: {
    backgroundColor: colors.charcoal,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: 6,
    padding: spacing.sm,
    minWidth: '45%'
  },
  vehicleOptionSelected: {
    borderColor: colors.gold,
    backgroundColor: 'rgba(215, 182, 93, 0.08)'
  },
  vehiclePlate: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    fontWeight: '700'
  },
  vehicleModel: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    marginTop: 2
  },
  checkItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder
  },
  checkLabel: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '600'
  },
  checkSub: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    marginTop: 2
  },
  inputLabel: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: spacing.xs
  },
  textInput: {
    backgroundColor: colors.charcoal,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: 6,
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    padding: spacing.sm
  },
  statusBanner: {
    borderRadius: 6,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginBottom: spacing.lg,
    borderWidth: 1
  },
  statusPass: {
    backgroundColor: 'rgba(76, 175, 80, 0.15)',
    borderColor: '#4CAF50'
  },
  statusFail: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderColor: colors.error
  },
  statusBannerText: {
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5
  }
});
