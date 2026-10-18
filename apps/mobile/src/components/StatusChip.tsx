import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, layout, spacing, typography } from '../theme/tokens';

export type StatusType =
  | 'submitted'
  | 'under_review'
  | 'awaiting_acceptance'
  | 'confirmed'
  | 'planned'
  | 'acknowledged'
  | 'en_route'
  | 'arrived'
  | 'passenger_onboard'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'active'
  | 'maintenance'
  | 'pending'
  | 'approved'
  | 'rejected';

interface StatusChipProps {
  status: string;
  label?: string;
}

export const StatusChip: React.FC<StatusChipProps> = ({ status, label }) => {
  const norm = (status || '').toLowerCase();

  let bg: string = colors.charcoalCard;
  let text: string = colors.textSecondary;
  let icon = '•';

  switch (norm) {
    case 'confirmed':
    case 'completed':
    case 'active':
    case 'approved':
      bg = '#1B382B';
      text = '#4CAF50';
      icon = '✓';
      break;

    case 'planned':
    case 'acknowledged':
      bg = '#2A2F3D';
      text = '#64B5F6';
      icon = '◷';
      break;

    case 'en_route':
    case 'in_progress':
    case 'arrived':
    case 'passenger_onboard':
      bg = '#3E2F1C';
      text = colors.gold;
      icon = '▶';
      break;

    case 'under_review':
    case 'submitted':
    case 'pending':
    case 'awaiting_acceptance':
      bg = '#362E1A';
      text = '#FFB74D';
      icon = '⏳';
      break;

    case 'cancelled':
    case 'rejected':
    case 'maintenance':
      bg = '#381C1C';
      text = '#EF5350';
      icon = '✕';
      break;
  }

  const displayLabel = label || norm.replace(/_/g, ' ').toUpperCase();

  return (
    <View
      style={[styles.chip, { backgroundColor: bg }]}
      accessibilityRole="text"
      accessibilityLabel={`Status: ${displayLabel}`}
    >
      <Text style={[styles.icon, { color: text }]}>{icon}</Text>
      <Text style={[styles.label, { color: text }]}>{displayLabel}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    borderRadius: layout.badgeBorderRadius,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    alignSelf: 'flex-start'
  },
  icon: {
    fontSize: 10,
    fontWeight: '700',
    marginRight: 4
  },
  label: {
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 0.5
  }
});
