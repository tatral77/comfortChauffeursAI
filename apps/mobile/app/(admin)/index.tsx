import React, { useMemo } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/auth/AuthContext';
import { adminApi, canAccess } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Pill, Row, SectionTitle, daysUntil, fmtDateTime, label, statusTone, useLoad } from '../../src/admin/ui';
import { colors, spacing, typography } from '../../src/theme/tokens';

const kpi = (n: number | string, l: string, tone?: string, onPress?: () => void) => (
  <TouchableOpacity key={l} disabled={!onPress} onPress={onPress} activeOpacity={0.8} accessibilityRole={onPress ? 'button' : undefined} style={{ flex: 1, minWidth: '45%', backgroundColor: colors.charcoalCard, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 8, padding: spacing.lg }}>
    <Text style={{ color: tone || colors.gold, fontFamily: typography.fontFamily.serif, fontSize: 30 }}>{n}</Text>
    <Text style={{ color: colors.textSecondary, fontSize: 11, letterSpacing: 1, marginTop: 2 }}>{l.toUpperCase()}</Text>
  </TouchableOpacity>
);

export default function AdminOverviewScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const roles = user?.roles;

  const dash = useLoad(() => adminApi.dashboard());
  const dispatch = useLoad(() => (canAccess(roles, 'dispatch') ? adminApi.dispatch() : Promise.resolve(null)), [roles?.join()]);
  const fleet = useLoad(() => (canAccess(roles, 'fleet') ? adminApi.vehicles() : Promise.resolve([])), [roles?.join()]);

  const reload = () => {
    dash.pull();
    dispatch.pull();
    fleet.pull();
  };

  const unassigned = dispatch.data?.unassigned_jobs?.length ?? 0;
  const tasks = (dispatch.data?.escalation_tasks || []).filter((t: any) => t.status !== 'resolved');
  const critical = tasks.length;
  const expiring = useMemo(
    () =>
      (fleet.data || []).filter((v: any) =>
        ['mot_expiry_date', 'insurance_expiry_date', 'phv_licence_expiry_date'].some((f) => {
          const d = daysUntil(v[f]);
          return d !== null && d <= 30 && v.operating_status !== 'decommissioned';
        })
      ).length,
    [fleet.data]
  );

  const d = dash.data;
  const attention = (d?.pendingChangeRequests || 0) + (d?.pendingCancellations || 0) + (d?.newEnquiries || 0) + unassigned + critical + expiring;

  return (
    <AdminScreen
      title="Operations Control"
      subtitle={`Signed in as ${user?.fullName || 'staff'}`}
      loading={dash.loading && !d}
      error={dash.error}
      onRetry={dash.reload}
      onRefresh={reload}
      refreshing={dash.refreshing}
    >
      {d && (
        <>
          <Card accent={attention ? '#FBBF24' : '#34D399'}>
            <Text style={{ color: colors.gold, fontSize: 10, fontWeight: '700', letterSpacing: 1.5 }}>NEEDS ATTENTION</Text>
            <Text style={{ color: colors.white, fontFamily: typography.fontFamily.serif, fontSize: 20 }}>
              {attention ? `${attention} item${attention === 1 ? '' : 's'} waiting` : 'Nothing waiting. All clear.'}
            </Text>
            {canAccess(roles, 'dispatch') && <Row k="Jobs without a chauffeur" v={String(unassigned)} vColor={unassigned ? '#FBBF24' : undefined} />}
            {canAccess(roles, 'dispatch') && <Row k="Open escalations" v={String(critical)} vColor={critical ? '#F87171' : undefined} />}
            <Row k="Change requests" v={String(d.pendingChangeRequests)} vColor={d.pendingChangeRequests ? '#FBBF24' : undefined} />
            <Row k="Cancellation requests" v={String(d.pendingCancellations)} vColor={d.pendingCancellations ? '#FBBF24' : undefined} />
            <Row k="New enquiries" v={String(d.newEnquiries)} vColor={d.newEnquiries ? '#FBBF24' : undefined} />
            {canAccess(roles, 'fleet') && <Row k="Vehicle documents expiring (30 days)" v={String(expiring)} vColor={expiring ? '#FBBF24' : undefined} />}
          </Card>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
            {kpi(d.totalBookings, 'Bookings', undefined, canAccess(roles, 'bookings') ? () => router.push('/(admin)/bookings' as any) : undefined)}
            {kpi(d.activeQuotes, 'Open quotes')}
          </View>

          <SectionTitle right={canAccess(roles, 'bookings') && d.totalBookings > (d.recentBookings || []).length ? <Btn title={`All ${d.totalBookings}`} small variant="secondary" onPress={() => router.push('/(admin)/bookings' as any)} /> : undefined}>Latest booking requests</SectionTitle>
          {(d.recentBookings || []).length === 0 && <Text style={{ color: colors.textSecondary }}>No bookings yet.</Text>}
          {(d.recentBookings || []).map((b: any) => (
            <Card key={b.id} onPress={canAccess(roles, 'bookings') ? () => router.push(`/(admin)/booking/${b.id}` as any) : undefined}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: colors.gold, fontWeight: '700' }}>{b.publicReference}</Text>
                <Pill text={label(b.status)} tone={statusTone(b.status)} />
              </View>
              <Text style={{ color: colors.white }}>{b.bookerName}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }} numberOfLines={2}>
                {b.pickupAddress || '-'} to {b.dropoffAddress || '-'}
              </Text>
              <Row k="Pickup" v={fmtDateTime(b.pickupAt)} />
              <Row k="Vehicle" v={b.vehicleName} />
            </Card>
          ))}
        </>
      )}
    </AdminScreen>
  );
}
