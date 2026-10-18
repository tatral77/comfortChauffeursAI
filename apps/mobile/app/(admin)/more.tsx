import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { RoleSwitcher } from '../../src/components/RoleSwitcher';
import { useAuth } from '../../src/auth/AuthContext';

export default function AdminMoreScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      await logout();
      router.replace('/(auth)/login');
    } catch {
      router.replace('/(auth)/login');
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader title="Staff & Operations" subtitle="Privileged administration portal" />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.pre}>AUTHENTICATED STAFF MEMBER</Text>
          <Text style={styles.name}>{user?.fullName || 'Operations Officer'}</Text>
          <Text style={styles.meta}>{user?.email}</Text>
          <Text style={styles.roles}>
            Assigned Roles: {user?.roles?.join(', ').toUpperCase()}
          </Text>
        </View>

        <RoleSwitcher />

        <SecondaryButton
          title={isLoggingOut ? "SIGNING OUT..." : "SIGN OUT"}
          onPress={handleLogout}
          loading={isLoggingOut}
          disabled={isLoggingOut}
          style={styles.logoutBtn}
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
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    marginBottom: spacing.md
  },
  pre: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.xs
  },
  name: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.headingCompact,
    fontWeight: '700'
  },
  meta: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.body,
    marginTop: 2
  },
  roles: {
    color: colors.gold,
    fontSize: typography.fontSize.xs,
    fontWeight: '600',
    marginTop: spacing.sm
  },
  logoutBtn: {
    marginTop: spacing.lg
  }
});
