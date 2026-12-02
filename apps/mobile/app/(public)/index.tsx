import React from 'react';
import { View, Text, StyleSheet, ScrollView, FlatList, TouchableOpacity, Linking, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { colors, spacing, typography } from '../../src/theme/tokens';
import { HomeHero } from '../../src/components/HomeHero';
import { FeaturedVehicleCard } from '../../src/components/FeaturedVehicleCard';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { useVehicles, hourlyLabel } from '../../src/hooks/useVehicles';
import { vehicleImageFor } from '../../src/data/vehicleImages';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const VALUES: Array<{ icon: IconName; label: string }> = [
  { icon: 'person-outline', label: 'Professional chauffeurs' },
  { icon: 'car-sport-outline', label: 'Luxury vehicles' },
  { icon: 'time-outline', label: 'Punctual service' },
  { icon: 'shield-checkmark-outline', label: 'Well-maintained vehicles' }
];

const SERVICES: Array<{ icon: IconName; title: string; text: string }> = [
  { icon: 'airplane-outline', title: 'Airport transfers', text: 'Heathrow, Gatwick, Stansted and Luton, with your flight details in one request.' },
  { icon: 'briefcase-outline', title: 'Business travel', text: 'Professional chauffeuring for meetings, appointments and corporate travel.' },
  { icon: 'heart-outline', title: 'Weddings', text: 'Travel for your special day, with a vehicle and schedule suited to your plans.' },
  { icon: 'sparkles-outline', title: 'Events', text: 'Arrive in comfort. For several vehicles, contact our team directly.' }
];

const ACCOUNT_PERKS = [
  'Send journey requests in minutes',
  'Review and accept quotes',
  'Follow your trips and message the office'
];

export default function WelcomeScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { vehicles } = useVehicles();
  const cardWidth = Math.min(330, Math.round(width * 0.8));

  const goSignIn = () => router.push('/(auth)/login');
  const goRegister = () => router.push('/(auth)/register');

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <HomeHero onSignIn={goSignIn} onCreateAccount={goRegister} />

        {/* Value strip */}
        <View style={styles.values}>
          {VALUES.map((v) => (
            <View key={v.label} style={styles.valueItem}>
              <Ionicons name={v.icon} size={22} color={colors.gold} />
              <Text style={styles.valueText}>{v.label}</Text>
            </View>
          ))}
        </View>

        {/* Vehicles */}
        <View style={styles.sectionHead}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>THE FLEET</Text>
            <Text style={styles.sectionTitle}>Our vehicles</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/(public)/fleet')} accessibilityRole="link" hitSlop={10}>
            <Text style={styles.link}>View all ›</Text>
          </TouchableOpacity>
        </View>

        <FlatList
          horizontal
          data={vehicles}
          keyExtractor={(v) => v.slug}
          showsHorizontalScrollIndicator={false}
          snapToInterval={cardWidth + spacing.md}
          decelerationRate="fast"
          contentContainerStyle={styles.carousel}
          ItemSeparatorComponent={() => <View style={{ width: spacing.md }} />}
          renderItem={({ item }) => (
            <FeaturedVehicleCard
              width={cardWidth}
              name={item.displayName}
              category={item.category}
              image={vehicleImageFor(item.slug)}
              hourlyRate={hourlyLabel(item)}
              minHours={item.publishedMinHours}
              seatLabel={item.publishedSeatLabel}
              bagLabel={item.publishedBagLabel || undefined}
              onPress={() => router.push('/(public)/fleet')}
            />
          )}
        />
        <Text style={styles.footnote}>
          Reference hourly rates, subject to VAT and parking. Hourly hire has a {vehicles[0]?.publishedMinHours ?? 6}-hour minimum.
        </Text>

        {/* Services */}
        <View style={[styles.sectionHead, { marginTop: spacing.xxxl }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>SERVICES</Text>
            <Text style={styles.sectionTitle}>Journeys we arrange</Text>
          </View>
        </View>
        <View style={styles.servicesGrid}>
          {SERVICES.map((s) => (
            <View key={s.title} style={styles.serviceCard}>
              <View style={styles.serviceIcon}>
                <Ionicons name={s.icon} size={22} color={colors.gold} />
              </View>
              <Text style={styles.serviceTitle}>{s.title}</Text>
              <Text style={styles.serviceText}>{s.text}</Text>
            </View>
          ))}
        </View>

        {/* Account: separate entry points for existing and new clients */}
        <View style={[styles.sectionHead, { marginTop: spacing.xxxl }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>YOUR ACCOUNT</Text>
            <Text style={styles.sectionTitle}>Sign in or join</Text>
          </View>
        </View>

        <View style={styles.accountCard}>
          <View style={styles.accountHead}>
            <Ionicons name="log-in-outline" size={22} color={colors.gold} />
            <Text style={styles.accountTitle}>Already a client?</Text>
          </View>
          <Text style={styles.accountText}>Sign in to manage your journeys, quotes and messages.</Text>
          <PrimaryButton title="SIGN IN TO ACCOUNT" onPress={goSignIn} />
        </View>

        <View style={[styles.accountCard, styles.accountCardAccent]}>
          <View style={styles.accountHead}>
            <Ionicons name="person-add-outline" size={22} color={colors.gold} />
            <Text style={styles.accountTitle}>New to Comfort Chauffeurs?</Text>
          </View>
          <Text style={styles.accountText}>Create a private account in a minute.</Text>
          {ACCOUNT_PERKS.map((p) => (
            <View key={p} style={styles.perkRow}>
              <Ionicons name="checkmark-circle" size={18} color={colors.gold} />
              <Text style={styles.perkText}>{p}</Text>
            </View>
          ))}
          <SecondaryButton title="REGISTER PRIVATE ACCOUNT" onPress={goRegister} style={{ marginTop: spacing.md }} />
          <SecondaryButton title="WORK WITH US: CHAUFFEURS AND FLEET OPERATORS" onPress={() => router.push('/(public)/work-with-us' as any)} style={{ marginTop: spacing.md }} />
        </View>

        {/* Contact */}
        <View style={styles.contact}>
          <Text style={styles.contactTitle}>Speak to our team</Text>
          <Text style={styles.contactText}>{BUSINESS_INFO.operatingHours}</Text>
          <View style={styles.contactRow}>
            <TouchableOpacity style={styles.contactBtn} onPress={() => Linking.openURL(BUSINESS_INFO.phoneTel)} accessibilityRole="button" accessibilityLabel={`Call ${BUSINESS_INFO.phone}`}>
              <Ionicons name="call-outline" size={18} color={colors.gold} />
              <Text style={styles.contactBtnText}>Call</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.contactBtn} onPress={() => Linking.openURL(BUSINESS_INFO.emailMailto)} accessibilityRole="button" accessibilityLabel={`Email ${BUSINESS_INFO.email}`}>
              <Ionicons name="mail-outline" size={18} color={colors.gold} />
              <Text style={styles.contactBtnText}>Email</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.contactBtn} onPress={() => router.push('/(public)/contact')} accessibilityRole="button">
              <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.gold} />
              <Text style={styles.contactBtnText}>Message</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.address}>{BUSINESS_INFO.address}</Text>
        </View>

        <Text style={styles.copyright}>© {new Date().getFullYear()} {BUSINESS_INFO.name}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.charcoal },
  scroll: { paddingBottom: spacing.xxxl * 2 },

  values: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    rowGap: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder
  },
  valueItem: { width: '50%', flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingRight: spacing.sm },
  valueText: { color: '#E5E9ED', fontFamily: typography.fontFamily.sans, fontSize: 13, flexShrink: 1 },

  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: spacing.xl, marginTop: spacing.xxxl, marginBottom: spacing.lg },
  eyebrow: { color: colors.gold, fontSize: 11, letterSpacing: 2.2, fontFamily: typography.fontFamily.sans, fontWeight: '700', marginBottom: 4 },
  sectionTitle: { color: colors.white, fontFamily: typography.fontFamily.serif, fontSize: 28, lineHeight: 34 },
  link: { color: colors.gold, fontFamily: typography.fontFamily.sans, fontSize: 14, fontWeight: '700' },

  carousel: { paddingHorizontal: spacing.xl, paddingBottom: spacing.sm },
  footnote: { color: colors.textMuted, fontSize: 12, lineHeight: 17, paddingHorizontal: spacing.xl, marginTop: spacing.md, fontFamily: typography.fontFamily.sans },

  servicesGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.xl - 6 },
  serviceCard: {
    width: '50%',
    padding: 6
  },
  serviceIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    backgroundColor: colors.goldGlow,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm
  },
  serviceTitle: { color: colors.white, fontFamily: typography.fontFamily.serif, fontSize: 17, marginBottom: 4 },
  serviceText: { color: colors.textSecondary, fontFamily: typography.fontFamily.sans, fontSize: 13, lineHeight: 19 },

  accountCard: {
    marginHorizontal: spacing.xl,
    marginBottom: spacing.lg,
    padding: spacing.xl,
    borderRadius: 14,
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    gap: spacing.sm
  },
  accountCardAccent: { borderColor: colors.goldBorder },
  accountHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  accountTitle: { color: colors.white, fontFamily: typography.fontFamily.serif, fontSize: 20 },
  accountText: { color: colors.textSecondary, fontFamily: typography.fontFamily.sans, fontSize: 14, lineHeight: 21, marginBottom: spacing.xs },
  perkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  perkText: { color: '#E5E9ED', fontFamily: typography.fontFamily.sans, fontSize: 14, flexShrink: 1 },

  contact: { marginTop: spacing.xl, marginHorizontal: spacing.xl, paddingTop: spacing.xxl, borderTopWidth: 1, borderTopColor: colors.charcoalBorder },
  contactTitle: { color: colors.white, fontFamily: typography.fontFamily.serif, fontSize: 22, marginBottom: 4 },
  contactText: { color: colors.textSecondary, fontFamily: typography.fontFamily.sans, fontSize: 14, marginBottom: spacing.lg },
  contactRow: { flexDirection: 'row', gap: spacing.sm },
  contactBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6
  },
  contactBtnText: { color: colors.gold, fontFamily: typography.fontFamily.sans, fontSize: 14, fontWeight: '700' },
  address: { color: colors.textMuted, fontFamily: typography.fontFamily.sans, fontSize: 12, marginTop: spacing.lg, lineHeight: 18 },
  copyright: { color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: spacing.xxl, fontFamily: typography.fontFamily.sans }
});
