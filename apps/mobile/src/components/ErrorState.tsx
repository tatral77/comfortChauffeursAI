import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, typography } from '../theme/tokens';
import { PrimaryButton } from './PrimaryButton';

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryTitle?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Service Notice',
  message,
  onRetry,
  retryTitle = 'Try Again'
}) => {
  return (
    <View style={styles.container} accessibilityRole="alert">
      <Text style={styles.icon}>⚠</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {onRetry && (
        <PrimaryButton
          title={retryTitle}
          onPress={onRetry}
          style={styles.retryButton}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#261818',
    borderColor: colors.danger,
    borderWidth: 1,
    borderRadius: 8,
    padding: spacing.lg,
    alignItems: 'center',
    marginVertical: spacing.md
  },
  icon: {
    color: '#EF5350',
    fontSize: 28,
    marginBottom: spacing.xs
  },
  title: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700',
    marginBottom: spacing.xs,
    textAlign: 'center'
  },
  message: {
    color: '#FFCDD2',
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.sm,
    textAlign: 'center',
    lineHeight: 20
  },
  retryButton: {
    marginTop: spacing.md,
    backgroundColor: colors.danger
  }
});
