import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { EmptyState } from '../../src/components/EmptyState';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { api } from '../../src/api/client';

interface Job {
  id: string;
  pickupAddress: string;
  dropoffAddress: string;
  pickupAt: string;
  passengers: number;
  vehicleName?: string;
  commitmentStatus: string;
  rideStatus?: string;
  nominationDueAt?: string | null;
  driver?: string | null;
  vehicleRegistration?: string | null;
  agreedSupplierFeePence?: number | null;
  cancelled?: boolean;
  passengerDetails?: { name?: string; phone?: string };
}
interface Driver { id: string; callsign: string; full_name: string; employment_status: string }
interface Vehicle { id: string; registration_plate: string; make: string; model: string; operating_status: string }

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Jobs awarded to the company. The coordinator names the driver and vehicle from the company's own approved fleet (before the
 * deadline), can change them, and watches each journey as it happens.
 */
export default function PartnerCompanyJobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [driverId, setDriverId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [j, d, v] = await Promise.all([
        api.request<Job[]>('/partner-company/jobs'),
        api.request<Driver[]>('/partner-company/chauffeurs').catch(() => []),
        api.request<Vehicle[]>('/partner-company/vehicles').catch(() => [])
      ]);
      setJobs(j);
      setDrivers((d || []).filter((x) => x.employment_status === 'active'));
      setVehicles((v || []).filter((x) => x.operating_status === 'active'));
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load the jobs.');
    } finally {
      setRefreshing(false); setLoaded(true);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]));

  const nominate = async (job: Job) => {
    if (!driverId || !vehicleId) { Alert.alert('Choose both', 'Pick a driver and a vehicle.'); return; }
    setBusy(true);
    try {
      const named = !!job.driver;
      await api.request(`/partner-company/jobs/${job.id}/${named ? 'substitute' : 'allocate'}`, {
        method: 'POST',
        body: JSON.stringify(named ? { newChauffeurId: driverId, newVehicleId: vehicleId, reason: 'Changed by the company coordinator' } : { chauffeurId: driverId, vehicleId })
      });
      Alert.alert('Saved', named ? 'The driver and vehicle were changed.' : 'The driver and vehicle are named. Comfort Chauffeurs has been told.');
      setOpen(null);
      await load();
    } catch (e: any) {
      Alert.alert('Could not save', e?.error?.message || e?.message || 'Please check the driver and vehicle documents.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <BrandHeader title="Company Jobs" subtitle="Name drivers and vehicles, watch journeys" />
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.gold} onRefresh={() => { setRefreshing(true); load(); }} />}>
        {!loaded && !error && <ActivityIndicator color={colors.gold} size="large" style={{ marginTop: 40 }} accessibilityLabel="Loading" />}
        {!!error && <Text style={styles.error}>{error}</Text>}
        {loaded && !error && jobs.length === 0 && <EmptyState title="No jobs yet" description="Jobs your company wins appear here." icon="📋" />}
        {jobs.map((j) => {
          const pending = j.commitmentStatus === 'awaiting_named_resources';
          const overdue = pending && j.nominationDueAt && new Date(j.nominationDueAt) < new Date();
          return (
            <View key={j.id} style={[styles.card, overdue && { borderColor: '#F87171' }]}>
              <Text style={styles.time}>{when(j.pickupAt)}</Text>
              <Text style={styles.route}>{j.pickupAddress} › {j.dropoffAddress}</Text>
              <Text style={styles.meta}>{j.vehicleName || 'Vehicle'} • {j.passengers} pax{j.agreedSupplierFeePence != null ? ` • £${(j.agreedSupplierFeePence / 100).toFixed(2)}` : ''}</Text>
              {!!j.passengerDetails?.name && <Text style={styles.meta}>Passenger: {j.passengerDetails.name} {j.passengerDetails.phone || ''}</Text>}
              {pending ? (
                <Text style={[styles.status, { color: overdue ? '#F87171' : '#FBBF24' }]}>
                  Driver not named yet{j.nominationDueAt ? ` — due ${when(j.nominationDueAt)}` : ''}{overdue ? ' (overdue)' : ''}
                </Text>
              ) : (
                <Text style={styles.status}>
                  {j.cancelled ? 'Cancelled' : `Driver ${j.driver || '-'} • ${j.vehicleRegistration || '-'} • ${String(j.rideStatus || 'planned').replace(/_/g, ' ')}`}
                </Text>
              )}
              {!j.cancelled && !['completed', 'in_progress', 'passenger_onboard', 'arrived', 'en_route'].includes(String(j.rideStatus)) && (
                open === j.id ? (
                  <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
                    <Text style={styles.label}>DRIVER</Text>
                    <View style={styles.chips}>{drivers.map((d) => (
                      <TouchableOpacity key={d.id} onPress={() => setDriverId(d.id)} style={[styles.chip, driverId === d.id && styles.chipOn]}><Text style={[styles.chipText, driverId === d.id && { color: colors.gold }]}>{d.callsign}</Text></TouchableOpacity>
                    ))}</View>
                    <Text style={styles.label}>VEHICLE</Text>
                    <View style={styles.chips}>{vehicles.map((v) => (
                      <TouchableOpacity key={v.id} onPress={() => setVehicleId(v.id)} style={[styles.chip, vehicleId === v.id && styles.chipOn]}><Text style={[styles.chipText, vehicleId === v.id && { color: colors.gold }]}>{v.registration_plate}</Text></TouchableOpacity>
                    ))}</View>
                    {drivers.length === 0 && <Text style={styles.meta}>No approved drivers on your account yet.</Text>}
                    <PrimaryButton title={busy ? 'SAVING...' : j.driver ? 'CHANGE DRIVER AND VEHICLE' : 'NAME DRIVER AND VEHICLE'} onPress={() => nominate(j)} disabled={busy} />
                    <TouchableOpacity onPress={() => setOpen(null)}><Text style={[styles.meta, { textAlign: 'center' }]}>Cancel</Text></TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity onPress={() => { setOpen(j.id); setDriverId(''); setVehicleId(''); }} accessibilityRole="button"><Text style={styles.link}>{j.driver ? 'Change driver or vehicle' : 'Name driver and vehicle'}</Text></TouchableOpacity>
                )
              )}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.charcoal },
  content: { padding: spacing.gutter, gap: spacing.md },
  card: { backgroundColor: colors.charcoalCard, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: layout.cardBorderRadius, padding: spacing.md },
  time: { color: colors.white, fontSize: typography.fontSize.body, fontWeight: '700', marginBottom: 2 },
  route: { color: colors.textSecondary, fontSize: typography.fontSize.sm, marginBottom: spacing.xs },
  meta: { color: colors.gold, fontSize: typography.fontSize.xs, marginBottom: 2 },
  status: { color: colors.textSecondary, fontSize: 13, marginTop: spacing.xs },
  label: { color: colors.gold, fontSize: 10, fontWeight: '700', letterSpacing: 1.2 },
  link: { color: colors.gold, fontSize: 13, fontWeight: '700', marginTop: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 16, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  chipOn: { borderColor: colors.gold, backgroundColor: 'rgba(215,182,93,0.15)' },
  chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  error: { color: '#F87171' }
});
