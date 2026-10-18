import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, typography } from '../theme/tokens';

interface ConnectivityBannerProps {
  isOffline?: boolean;
}

export const ConnectivityBanner: React.FC<ConnectivityBannerProps> = ({ isOffline = false }) => {
  if (!isOffline) return null;

  return (
    <View style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="assertive">
      <Text style={styles.icon}>⚠</Text>
      <Text style={styles.text}>Offline Mode: Connecting to London dispatch network...</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#3E2F1C',
    borderColor: colors.gold,
    borderBottomWidth: 1,
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.gutter,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center'
  },
  icon: {
    color: colors.gold,
    marginRight: spacing.sm,
    fontSize: 14
  },
  text: {
    color: colors.goldLight,
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.xs,
    fontWeight: '600'
  }
});
