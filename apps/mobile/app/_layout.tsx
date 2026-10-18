import React, { useEffect, useState } from 'react';
import { View, StyleSheet, Text, Image, Animated, StatusBar, Platform } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/auth/AuthContext';
import { NotificationProvider } from '../src/notifications/NotificationContext';
import { NotificationCenterModal } from '../src/components/NotificationCenterModal';
import { colors, spacing, typography } from '../src/theme/tokens';

// Keep the native splash screen visible until initial resources and auth session are ready
SplashScreen.preventAutoHideAsync().catch(() => {});

function BrandRevealSplash({ onFinished }: { onFinished: () => void }) {
  const [fadeAnim] = useState(new Animated.Value(0));
  const [translateAnim] = useState(new Animated.Value(12));

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true
      }),
      Animated.timing(translateAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true
      })
    ]).start();

    // Guaranteed finish after 600ms, regardless of animation callback state
    const timer = setTimeout(() => {
      onFinished();
    }, 600);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={styles.splashContainer}>
      <StatusBar barStyle="light-content" backgroundColor={colors.charcoal} />
      <Animated.View
        style={[
          styles.splashContent,
          {
            opacity: fadeAnim,
            transform: [{ translateY: translateAnim }]
          }
        ]}
      >
        <Image
          source={require('../assets/splash-icon.png')}
          style={styles.splashLogo}
          resizeMode="contain"
          accessibilityLabel="Comfort Chauffeurs Gold Car Outline Emblem"
        />
        <Text style={styles.splashTitle}>COMFORT CHAUFFEURS</Text>
        <View style={styles.goldLine} />
        <Text style={styles.splashTagline}>Travel in comfort</Text>
      </Animated.View>
    </View>
  );
}

function RootNavigationLayout() {
  const { isLoading } = useAuth();
  const [brandRevealComplete, setBrandRevealComplete] = useState(false);

  useEffect(() => {
    // Hard failsafe: hide native splash screen within 1.2s maximum under any condition
    const failsafe = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
      setBrandRevealComplete(true);
    }, 1200);

    if (!isLoading) {
      SplashScreen.hideAsync().catch(() => {});
      const finishTimer = setTimeout(() => setBrandRevealComplete(true), 400);
      return () => {
        clearTimeout(failsafe);
        clearTimeout(finishTimer);
      };
    }

    return () => clearTimeout(failsafe);
  }, [isLoading]);

  if (isLoading && !brandRevealComplete) {
    return (
      <BrandRevealSplash
        onFinished={() => {
          setBrandRevealComplete(true);
        }}
      />
    );
  }

  return (
    <View style={styles.appContainer}>
      <StatusBar barStyle="light-content" backgroundColor={colors.charcoal} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.charcoal }
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="(public)" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(customer)" />
        <Stack.Screen name="(chauffeur)" />
        <Stack.Screen name="(admin)" />
        <Stack.Screen name="(external-chauffeur)" />
        <Stack.Screen name="dev-gallery" />
      </Stack>
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NotificationProvider>
          <RootNavigationLayout />
          <NotificationCenterModal />
        </NotificationProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  appContainer: {
    flex: 1,
    backgroundColor: colors.charcoal
  },
  splashContainer: {
    flex: 1,
    backgroundColor: colors.charcoal,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl
  },
  splashContent: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  splashLogo: {
    width: 140,
    height: 140,
    marginBottom: spacing.lg
  },
  splashTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: 2.5,
    textAlign: 'center'
  },
  goldLine: {
    width: 48,
    height: 2,
    backgroundColor: colors.gold,
    marginVertical: spacing.md
  },
  splashTagline: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    fontStyle: 'italic',
    letterSpacing: 1
  }
});
