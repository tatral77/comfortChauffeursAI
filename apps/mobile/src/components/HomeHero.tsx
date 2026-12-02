import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ImageBackground, Image, Animated, Easing, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, typography } from '../theme/tokens';
import { PrimaryButton } from './PrimaryButton';
import { SecondaryButton } from './SecondaryButton';
import { HERO_IMAGE } from '../data/vehicleImages';

interface Props {
  onSignIn: () => void;
  onCreateAccount: () => void;
}

/**
 * Full-bleed photographic hero for the public home screen. Copy is limited to what the business
 * has published: no awards, ratings, licence or tracking claims.
 */
export const HomeHero: React.FC<Props> = ({ onSignIn, onCreateAccount }) => {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const heroHeight = Math.max(520, Math.min(680, Math.round(height * 0.74)));

  const fade = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(18)).current;
  const line = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 700, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(lift, { toValue: 0, duration: 700, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(line, { toValue: 1, duration: 900, delay: 300, easing: Easing.out(Easing.cubic), useNativeDriver: false })
    ]).start();
  }, [fade, lift, line]);

  return (
    <ImageBackground source={HERO_IMAGE} style={[styles.hero, { height: heroHeight }]} resizeMode="cover" accessibilityIgnoresInvertColors>
      {/* Even dimming over the whole photo, then a deeper gradient behind the logo and the text block */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(12,16,20,0.38)' }]} />
      <LinearGradient
        colors={['rgba(12,16,20,0.92)', 'rgba(12,16,20,0.45)', 'rgba(12,16,20,0.82)', colors.charcoal]}
        locations={[0, 0.28, 0.62, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View style={[styles.brandRow, { paddingTop: insets.top + spacing.md }]}>
        <Image source={require('../../assets/splash-icon.png')} style={styles.logo} resizeMode="contain" accessibilityLabel="Comfort Chauffeurs" />
      </View>

      <Animated.View style={[styles.content, { opacity: fade, transform: [{ translateY: lift }] }]}>
        <View style={styles.eyebrowRow}>
          <Animated.View style={[styles.eyebrowLine, { width: line.interpolate({ inputRange: [0, 1], outputRange: [0, 36] }) }]} />
          <Text style={styles.eyebrow}>LONDON CHAUFFEUR SERVICE</Text>
        </View>

        <Text style={styles.title} accessibilityRole="header">
          Travel in{'\n'}Comfort
        </Text>
        <Text style={styles.subtitle}>
          Premium airport transfers and executive travel for business meetings, weddings and special events.
        </Text>

        <View style={styles.actions}>
          <PrimaryButton title="SIGN IN" onPress={onSignIn} accessibilityLabel="Sign in to your account" />
          <SecondaryButton title="CREATE PRIVATE ACCOUNT" onPress={onCreateAccount} accessibilityLabel="Create a private account" />
        </View>
      </Animated.View>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  hero: { width: '100%', justifyContent: 'space-between', backgroundColor: colors.charcoal },
  brandRow: { paddingHorizontal: spacing.xl, alignItems: 'flex-start' },
  logo: { width: 190, height: 44 },
  content: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  eyebrowLine: { height: 1, backgroundColor: colors.goldLight, marginRight: spacing.sm },
  eyebrow: {
    color: colors.goldLight,
    fontSize: 11,
    letterSpacing: 2.4,
    fontFamily: typography.fontFamily.sans,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4
  },
  title: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: 46,
    // Generous line height plus top padding so the tall serif capitals (T, C) are never clipped.
    lineHeight: 60,
    paddingTop: 8,
    letterSpacing: 0.3,
    marginBottom: spacing.md,
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8
  },
  subtitle: {
    color: '#D3DBE3',
    fontFamily: typography.fontFamily.sans,
    fontSize: 16,
    lineHeight: 24,
    marginBottom: spacing.xxl,
    maxWidth: 480
  },
  actions: { gap: spacing.md }
});
