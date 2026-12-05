import React, { useState } from 'react';
import { Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/auth/AuthContext';
import { adminApi, canAccess, StaffFeature } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Notice, SectionTitle, useAction } from '../../src/admin/ui';
import { RoleSwitcher } from '../../src/components/RoleSwitcher';
import { NotificationSettingsCard } from '../../src/components/NotificationSettingsCard';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';

const AREAS: Array<{ feature: StaffFeature; route: string; title: string; sub: string; glyph: string }> = [
  { feature: 'enquiries', route: '/(admin)/enquiries', title: 'Enquiries', sub: 'Website messages and replies', glyph: '✉' },
  { feature: 'customers', route: '/(admin)/customers', title: 'Customers', sub: 'Accounts and contact details', glyph: '👥' },
  { feature: 'partners', route: '/(admin)/partners', title: 'Partners & Compliance', sub: 'Applications and document review', glyph: '🛡' },
  { feature: 'finance', route: '/(admin)/finance', title: 'Finance', sub: 'Summary and supplier payables', glyph: '£' },
  { feature: 'newBooking', route: '/(admin)/new-booking', title: 'New booking', sub: 'Take a booking for a customer', glyph: '＋' },
  { feature: 'marketplace', route: '/(admin)/marketplace', title: 'Supplier groups', sub: 'Approve suppliers, preferred order', glyph: '⚑' },
  { feature: 'supplierAccounts', route: '/(admin)/supplier-accounts', title: 'Supplier accounts', sub: 'Balances, collections, settlements', glyph: '⚖' },
  { feature: 'quotes', route: '/(admin)/quotes', title: 'Quotations', sub: 'Every quotation and its status', glyph: '❝' },
  { feature: 'payments', route: '/(admin)/payments', title: 'Payment links', sub: 'Card links sent to customers', glyph: '💳' },
  { feature: 'refunds', route: '/(admin)/refunds', title: 'Refunds', sub: 'Create, approve and track refunds', glyph: '↩' },
  { feature: 'reviews', route: '/(admin)/reviews', title: 'Website reviews', sub: 'Publish or hide customer reviews', glyph: '★' },
  { feature: 'reports', route: '/(admin)/reports', title: 'Reports', sub: 'Assignments, quotes, money, ratings, exports', glyph: '▤' },
  { feature: 'audit', route: '/(admin)/audit', title: 'Audit log', sub: 'Who did what, and when', glyph: '☰' }
];

export default function AdminMoreScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const act = useAction();

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      router.replace('/(auth)/login');
      setSigningOut(false);
    }
  };

  const visible = AREAS.filter((a) => canAccess(user?.roles, a.feature));
  const canCheck = canAccess(user?.roles, 'dispatch');

  return (
    <AdminScreen title="Staff & Operations" subtitle="More tools and settings">
      <View style={s.card}>
        <Text style={s.pre}>SIGNED IN</Text>
        <Text style={s.name}>{user?.fullName || 'Staff member'}</Text>
        <Text style={s.meta}>{user?.email}</Text>
        <Text style={s.roles}>Roles: {user?.roles?.join(', ').toUpperCase()}</Text>
      </View>

      {visible.length > 0 && <SectionTitle>Areas</SectionTitle>}
      {visible.map((a) => (
        <TouchableOpacity key={a.route} style={s.item} onPress={() => router.push(a.route as any)} accessibilityRole="button">
          <Text style={s.glyph}>{a.glyph}</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.itemTitle}>{a.title}</Text>
            <Text style={s.itemSub}>{a.sub}</Text>
          </View>
          <Text style={s.chev}>›</Text>
        </TouchableOpacity>
      ))}

      <SectionTitle>Notifications</SectionTitle>
      <NotificationSettingsCard />
      {canCheck && (
        <>
          {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
          <Btn
            title="Check expiring documents now"
            variant="secondary"
            loading={act.busy === 'compliance'}
            onPress={() =>
              act.run('compliance', async () => {
                const r = await adminApi.complianceCheck();
                act.setNotice({ type: 'success', text: r.sent ? `${r.sent} new expiry alert${r.sent === 1 ? '' : 's'} sent to the operations team.` : 'Nothing new to report. Every document is in date or already announced.' });
              }, '')
            }
          />
        </>
      )}

      <RoleSwitcher />
      <Btn title={signingOut ? 'Signing out...' : 'Sign out'} variant="secondary" loading={signingOut} onPress={handleLogout} />
    </AdminScreen>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.charcoalCard, borderRadius: layout.cardBorderRadius, padding: spacing.lg, borderWidth: 1, borderColor: colors.charcoalBorder },
  pre: { color: colors.gold, fontSize: 10, fontWeight: '700', letterSpacing: 1.5, marginBottom: spacing.xs },
  name: { color: colors.white, fontFamily: typography.fontFamily.serif, fontSize: typography.fontSize.headingCompact, fontWeight: '700' },
  meta: { color: colors.textSecondary, fontSize: typography.fontSize.body, marginTop: 2 },
  roles: { color: colors.gold, fontSize: typography.fontSize.xs, fontWeight: '600', marginTop: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.charcoalCard, borderRadius: layout.cardBorderRadius, borderWidth: 1, borderColor: colors.charcoalBorder, padding: spacing.lg, minHeight: 64 },
  glyph: { color: colors.gold, fontSize: 20, width: 28, textAlign: 'center' },
  itemTitle: { color: colors.white, fontSize: typography.fontSize.body, fontWeight: '600' },
  itemSub: { color: colors.textSecondary, fontSize: typography.fontSize.xs },
  chev: { color: colors.gold, fontSize: 22 }
});
