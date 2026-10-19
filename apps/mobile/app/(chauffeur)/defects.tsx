import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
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
import { API_BASE_URL } from '../../src/api/client';

interface VehicleOption {
  id: string;
  registration_plate: string;
  make: string;
  model: string;
  operating_status: string;
}

export default function ChauffeurDefectsScreen() {
  const { token } = useAuth();
  const router = useRouter();

  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [severity, setSeverity] = useState<'minor' | 'major' | 'critical'>('minor');
  const [description, setDescription] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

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
            setSelectedVehicleId(list[0].id);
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
    if (!description.trim()) {
      Alert.alert('Details Required', 'Please enter a description of the defect or incident.');
      return;
    }
    if (!token) return;

    setIsSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/defects`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          vehicle_id: selectedVehicleId,
          severity,
          description: description.trim()
        })
      });

      if (res.ok) {
        if (severity === 'critical') {
          Alert.alert(
            'Critical Defect Escalated',
            'Vehicle has been automatically placed into MAINTENANCE and locked from new assignments. Operations dispatch has been notified.',
            [{ text: 'Return to Cockpit', onPress: () => router.replace('/(chauffeur)') }]
          );
        } else {
          Alert.alert(
            'Defect Report Logged',
            'Defect report submitted for fleet maintenance review.',
            [{ text: 'Return to Cockpit', onPress: () => router.replace('/(chauffeur)') }]
          );
        }
      } else {
        const err = await res.json().catch(() => ({ message: 'Submission failed' }));
        Alert.alert('Error', err.message);
      }
    } catch {
      Alert.alert('Network Error', 'Could not submit defect report. Please retry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Report Vehicle Defect"
        subtitle="Safety & Maintenance Incident Logging"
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

        {/* Severity Selection */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>DEFECT SEVERITY LEVEL</Text>
          <View style={styles.severityRow}>
            {(['minor', 'major', 'critical'] as const).map((sev) => {
              const isSelected = severity === sev;
              let btnColor: string = colors.charcoalBorder;
              if (isSelected) {
                btnColor = sev === 'critical' ? colors.error : sev === 'major' ? '#FFA726' : colors.gold;
              }
              return (
                <TouchableOpacity
                  key={sev}
                  style={[styles.severityBtn, isSelected && { borderColor: btnColor, backgroundColor: 'rgba(255,255,255,0.05)' }]}
                  onPress={() => setSeverity(sev)}
                >
                  <Text style={[styles.severityText, isSelected && { color: btnColor }]}>
                    {sev.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {severity === 'critical' && (
            <View style={styles.criticalWarning}>
              <Text style={styles.criticalTitle}>⚠️ CRITICAL DEFECT PROTOCOL</Text>
              <Text style={styles.criticalText}>
                Reporting a critical defect automatically changes vehicle operating status to MAINTENANCE and prevents any further customer allocation until certified by fleet engineering.
              </Text>
            </View>
          )}
        </View>

        {/* Description Input */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>DETAILED DESCRIPTION</Text>
          <Text style={styles.inputLabel}>EXPLAIN THE FAULT OR INCIDENT</Text>
          <TextInput
            style={styles.textInput}
            value={description}
            onChangeText={setDescription}
            placeholder="e.g. Engine management warning light illuminated on M4; vehicle entered limp-home mode."
            placeholderTextColor={colors.textSecondary}
            multiline
            numberOfLines={4}
          />
        </View>

        <PrimaryButton
          title={isSubmitting ? 'SUBMITTING DEFECT...' : 'SUBMIT DEFECT REPORT'}
          onPress={handleSubmit}
          disabled={isSubmitting}
          style={[{ marginBottom: spacing.md }, severity === 'critical' && { backgroundColor: colors.error }]}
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
  severityRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.sm
  },
  severityBtn: {
    flex: 1,
    backgroundColor: colors.charcoal,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 4
  },
  severityText: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700'
  },
  criticalWarning: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: colors.error,
    borderRadius: 6,
    padding: spacing.md,
    marginTop: spacing.sm
  },
  criticalTitle: {
    color: colors.error,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2
  },
  criticalText: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    lineHeight: 16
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
    padding: spacing.md,
    textAlignVertical: 'top',
    minHeight: 100
  }
});
