import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { EmptyState } from '../../src/components/EmptyState';

export default function ExternalJobsScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="Accepted Partner Jobs" subtitle="Confirmed supplier journeys" />

      <ScrollView contentContainerStyle={styles.content}>
        <EmptyState
          title="No Accepted Partner Jobs"
          description="Transfers accepted from the broadcast offers board will appear here for operational execution."
          icon="📋"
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
    padding: spacing.gutter
  }
});
