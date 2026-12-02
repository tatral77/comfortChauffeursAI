import React, { useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/auth/AuthContext';
import { colors } from '../src/theme/tokens';

export default function IndexScreen() {
  const { isAuthenticated, activeRole, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated || !activeRole) {
      router.replace('/(public)');
    } else {
      switch (activeRole) {
        case 'customer':
          router.replace('/(customer)');
          break;
        case 'company_chauffeur':
          router.replace('/(chauffeur)');
          break;
        case 'admin':
          router.replace('/(admin)');
          break;
        case 'external_chauffeur':
          router.replace('/(external-chauffeur)');
          break;
        case 'partner_company':
          router.replace('/(partner-company)' as any);
          break;
        default:
          router.replace('/(public)');
      }
    }
  }, [isAuthenticated, activeRole, isLoading, router]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color={colors.gold} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.charcoal,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
