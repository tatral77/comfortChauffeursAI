import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../src/theme/tokens';
import { BrandHeader } from '../src/components/BrandHeader';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { SecondaryButton } from '../src/components/SecondaryButton';
import { StatusChip } from '../src/components/StatusChip';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import { EmptyState } from '../src/components/EmptyState';
import { ErrorState } from '../src/components/ErrorState';
import { VehicleCard } from '../src/components/VehicleCard';
import { ConnectivityBanner } from '../src/components/ConnectivityBanner';

/** A design review page for developers: not reachable in release builds. */
export default function DevGalleryGate() {
  if (!__DEV__) return <Redirect href="/" />;
  return <DevGalleryScreen />;
}

function DevGalleryScreen() {
  const router = useRouter();
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [showOffline, setShowOffline] = useState(false);

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="UI Gallery & Tokens"
        subtitle="Restricted Development Design System Review"
        onBack={() => router.back()}
      />

      <ConnectivityBanner isOffline={showOffline} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Toggle Controls */}
        <View style={styles.controlRow}>
          <SecondaryButton
            title={showOffline ? 'HIDE OFFLINE BANNER' : 'SHOW OFFLINE BANNER'}
            onPress={() => setShowOffline(!showOffline)}
            style={styles.controlBtn}
            textStyle={{ fontSize: 11 }}
          />
        </View>

        {/* Color Palette */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>1. BRAND COLOR TOKENS</Text>
          <View style={styles.paletteGrid}>
            <View style={[styles.swatch, { backgroundColor: colors.gold }]}>
              <Text style={styles.swatchDarkText}>Gold</Text>
              <Text style={styles.swatchDarkSub}>#D7B65D</Text>
            </View>
            <View style={[styles.swatch, { backgroundColor: colors.charcoal }]}>
              <Text style={styles.swatchLightText}>Charcoal</Text>
              <Text style={styles.swatchLightSub}>#192026</Text>
            </View>
            <View style={[styles.swatch, { backgroundColor: colors.charcoalCard }]}>
              <Text style={styles.swatchLightText}>Card</Text>
              <Text style={styles.swatchLightSub}>#222B32</Text>
            </View>
            <View style={[styles.swatch, { backgroundColor: colors.charcoalSurface }]}>
              <Text style={styles.swatchLightText}>Surface</Text>
              <Text style={styles.swatchLightSub}>#2B353D</Text>
            </View>
          </View>
        </View>

        {/* Buttons */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. BUTTONS & TOUCH TARGETS (MIN 48DP)</Text>
          <View style={styles.buttonStack}>
            <PrimaryButton
              title="PRIMARY GOLD ACTION"
              onPress={() => {
                setLoadingDemo(true);
                setTimeout(() => setLoadingDemo(false), 1500);
              }}
              loading={loadingDemo}
            />
            <SecondaryButton
              title="SECONDARY OUTLINE ACTION"
              onPress={() => alert('Secondary outline tapped')}
            />
            <PrimaryButton
              title="DISABLED PRIMARY ACTION"
              onPress={() => {}}
              disabled
            />
          </View>
        </View>

        {/* Status Chips */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>3. ACCESSIBLE STATUS CHIPS (TEXT + ICON)</Text>
          <View style={styles.chipGrid}>
            <StatusChip status="confirmed" />
            <StatusChip status="planned" />
            <StatusChip status="en_route" />
            <StatusChip status="arrived" />
            <StatusChip status="passenger_onboard" />
            <StatusChip status="completed" />
            <StatusChip status="active" label="OPERATIONAL" />
            <StatusChip status="maintenance" />
            <StatusChip status="cancelled" />
          </View>
        </View>

        {/* Vehicle Card */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>4. WHITE LUXURY FLEET CARD</Text>
          <VehicleCard slug="mercedes-benz-s-class-580-e"
            name="Mercedes-Benz S-Class S 580e L"
            category="First Class Flagship"
            passengers={3}
            luggage={2}
            cabinBags={2}
            hourlyRate="£95"
            onSelect={() => alert('Vehicle selected')}
            onPressDetails={() => alert('Details pressed')}
          />
        </View>

        {/* Skeleton & Feedback States */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>5. PLACEHOLDER SKELETONS & STATES</Text>
          <LoadingSkeleton height={24} width="70%" />
          <LoadingSkeleton height={16} width="100%" />
          <LoadingSkeleton height={16} width="90%" />

          <ErrorState
            title="Service Alert"
            message="Turnaround buffer overlap detected on CC26 LUX (409 Conflict)."
            onRetry={() => alert('Resolved')}
          />

          <EmptyState
            title="Empty Workspace Sample"
            description="Clear guidelines and actionable next steps."
          />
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
    paddingBottom: spacing.xxxl
  },
  controlRow: {
    marginBottom: spacing.md
  },
  controlBtn: {
    minHeight: 36,
    paddingVertical: 6
  },
  section: {
    marginBottom: spacing.xxl
  },
  sectionTitle: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.md
  },
  paletteGrid: {
    flexDirection: 'row',
    gap: spacing.sm
  },
  swatch: {
    flex: 1,
    height: 70,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.xs,
    justifyContent: 'flex-end',
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  swatchDarkText: {
    color: colors.charcoal,
    fontSize: 11,
    fontWeight: '700'
  },
  swatchDarkSub: {
    color: colors.charcoal,
    fontSize: 9
  },
  swatchLightText: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '700'
  },
  swatchLightSub: {
    color: colors.textSecondary,
    fontSize: 9
  },
  buttonStack: {
    gap: spacing.sm
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm
  }
});
