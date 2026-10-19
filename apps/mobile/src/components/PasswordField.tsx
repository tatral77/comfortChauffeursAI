import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TextInputProps, TouchableOpacity, View } from 'react-native';
import { colors, layout, spacing, typography } from '../theme/tokens';

type Props = Omit<TextInputProps, 'secureTextEntry' | 'style'>;

/** Password input with a SHOW / HIDE toggle. */
export function PasswordField(props: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.row}>
      <TextInput
        {...props}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={props.placeholderTextColor ?? colors.charcoalMuted}
        style={styles.input}
      />
      <TouchableOpacity
        onPress={() => setVisible((v) => !v)}
        style={styles.toggle}
        accessibilityRole="button"
        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Text style={styles.toggleText}>{visible ? 'HIDE' : 'SHOW'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.charcoalSurface,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.buttonBorderRadius,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm
  },
  input: {
    flex: 1,
    paddingVertical: spacing.md,
    color: colors.white,
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.body
  },
  toggle: {
    paddingVertical: 6,
    paddingHorizontal: 8
  },
  toggleText: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8
  }
});
