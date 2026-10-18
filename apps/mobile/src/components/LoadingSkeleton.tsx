import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { colors, layout, spacing } from '../theme/tokens';

interface SkeletonProps {
  width?: number | string;
  height?: number;
  borderRadius?: number;
  style?: ViewStyle;
}

export const LoadingSkeleton: React.FC<SkeletonProps> = ({
  width = '100%',
  height = 20,
  borderRadius = layout.cardBorderRadius,
  style
}) => {
  return (
    <View
      style={[
        styles.skeleton,
        {
          width: width as any,
          height,
          borderRadius
        },
        style
      ]}
      accessibilityRole="progressbar"
      accessibilityLabel="Loading content"
    />
  );
};

const styles = StyleSheet.create({
  skeleton: {
    backgroundColor: colors.charcoalCard,
    opacity: 0.6,
    marginVertical: spacing.xs
  }
});
