import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, Image, Animated, Easing, AccessibilityInfo, useWindowDimensions } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { Taviraj_400Regular, Taviraj_500Medium } from '@expo-google-fonts/taviraj';
import { Mulish_400Regular, Mulish_600SemiBold, Mulish_700Bold } from '@expo-google-fonts/mulish';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/auth/AuthContext';
import { NotificationProvider } from '../src/notifications/NotificationContext';
import { ChatProvider } from '../src/chat/ChatContext';
import { NotificationCenterModal } from '../src/components/NotificationCenterModal';
import { colors, spacing, typography } from '../src/theme/tokens';

// Native launch screen stays up until our branded screen is on screen (no white or blank flash).
SplashScreen.preventAutoHideAsync().catch(() => {});

// Must equal the native splash colour in app.json so the hand-over is invisible.
const SPLASH_BG = '#192026';
const MIN_SPLASH_MS = 1800; // brand moment on every cold start
const MAX_SPLASH_MS = 4500; // never hold the user hostage to slow fonts or network

function BrandSplash() {
  const { width } = useWindowDimensions();
  const logoW = Math.min(320, Math.round(width * 0.74));
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.94)).current;
  const lineWidth = useRef(new Animated.Value(0)).current;
  const tagOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          logoOpacity.setValue(1);
          logoScale.setValue(1);
          lineWidth.setValue(1);
          tagOpacity.setValue(1);
          return;
        }
        Animated.sequence([
          Animated.parallel([
            Animated.timing(logoOpacity, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
            Animated.timing(logoScale, { toValue: 1, duration: 800, easing: Easing.out(Easing.cubic), useNativeDriver: true })
          ]),
          Animated.parallel([
            Animated.timing(lineWidth, { toValue: 1, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
            Animated.timing(tagOpacity, { toValue: 1, duration: 500, useNativeDriver: true })
          ])
        ]).start();
      });
    return () => {
      cancelled = true;
    };
  }, [logoOpacity, logoScale, lineWidth, tagOpacity]);

  return (
    <View style={styles.splash}>
      <Animated.View style={{ opacity: logoOpacity, transform: [{ scale: logoScale }], alignItems: 'center' }}>
        <Image
          source={require('../assets/splash-icon.png')}
          style={{ width: logoW, height: Math.round(logoW * (234 / 1024)) }}
          resizeMode="contain"
          accessibilityLabel="Comfort Chauffeurs"
        />
      </Animated.View>
      <Animated.View style={[styles.goldLine, { width: lineWidth.interpolate({ inputRange: [0, 1], outputRange: [0, 56] }) }]} />
      <Animated.Text style={[styles.tagline, { opacity: tagOpacity }]}>Travel in comfort</Animated.Text>
    </View>
  );
}

function RootNavigationLayout() {
  const { isLoading } = useAuth();
  const [fontsLoaded, fontError] = useFonts({
    Taviraj: Taviraj_500Medium,
    'Taviraj-Regular': Taviraj_400Regular,
    Mulish: Mulish_400Regular,
    'Mulish-SemiBold': Mulish_600SemiBold,
    'Mulish-Bold': Mulish_700Bold
  });

  const [minElapsed, setMinElapsed] = useState(false);
  const [maxElapsed, setMaxElapsed] = useState(false);
  const [overlayGone, setOverlayGone] = useState(false);
  const overlayOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const a = setTimeout(() => setMinElapsed(true), MIN_SPLASH_MS);
    const b = setTimeout(() => setMaxElapsed(true), MAX_SPLASH_MS);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);

  const resourcesReady = (fontsLoaded || !!fontError || maxElapsed) && (!isLoading || maxElapsed);
  const ready = resourcesReady && minElapsed;

  // Fade the branded screen away only when fonts, the stored session and the minimum brand time are done.
  useEffect(() => {
    if (!ready) return;
    Animated.timing(overlayOpacity, { toValue: 0, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start(() =>
      setOverlayGone(true)
    );
  }, [ready, overlayOpacity]);

  return (
    <View style={styles.appContainer}>
      <StatusBar style="light" />
      {/* The app mounts underneath once fonts are ready, so the first visible frame is already styled. */}
      {(fontsLoaded || !!fontError || maxElapsed) && (
        <Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: colors.charcoal } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(public)" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(customer)" />
          <Stack.Screen name="(chauffeur)" />
          <Stack.Screen name="(admin)" />
          <Stack.Screen name="(external-chauffeur)" />
          <Stack.Screen name="chat/[jobId]" />
          <Stack.Screen name="dev-gallery" />
        </Stack>
      )}

      {!overlayGone && (
        <Animated.View
          style={[StyleSheet.absoluteFill, { opacity: overlayOpacity }]}
          pointerEvents={ready ? 'none' : 'auto'}
          // Hide the native splash only after this identical-coloured screen has been laid out.
          onLayout={() => {
            SplashScreen.hideAsync().catch(() => {});
          }}
        >
          <BrandSplash />
        </Animated.View>
      )}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NotificationProvider>
          <ChatProvider>
            <RootNavigationLayout />
            <NotificationCenterModal />
          </ChatProvider>
        </NotificationProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  appContainer: { flex: 1, backgroundColor: SPLASH_BG },
  splash: {
    flex: 1,
    backgroundColor: SPLASH_BG,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl
  },
  goldLine: { height: 2, backgroundColor: colors.gold, marginTop: spacing.xl, marginBottom: spacing.lg },
  tagline: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    letterSpacing: 2,
    textTransform: 'uppercase'
  }
});
