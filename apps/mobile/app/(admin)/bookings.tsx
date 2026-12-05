import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Card, Chips, Empty, Pill, Row, SearchField, fmtDateTime, label, statusTone, useLoad } from '../../src/admin/ui';
import { colors } from '../../src/theme/tokens';

// Status tabs, as in the web admin. Any other status that appears gets its own tab.
const STATUSES = ['requested', 'confirmed', 'in_progress', 'completed', 'cancelled'];

export default function AdminBookingsScreen() {
  const router = useRouter();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const list = useLoad(() => adminApi.bookings(undefined, debounced || undefined), [debounced]);
  const all = list.data || [];
  const counts = all.reduce((m: Record<string, number>, b: any) => { m[b.status] = (m[b.status] || 0) + 1; return m; }, {});
  const tabs = [...STATUSES, ...Object.keys(counts).filter((k) => !STATUSES.includes(k))];
  const options = [{ value: '', label: `All (${all.length})` }, ...tabs.map((k) => ({ value: k, label: `${label(k)} (${counts[k] || 0})` }))];
  const rows = status ? all.filter((b: any) => b.status === status) : all;

  return (
    <AdminScreen title="Bookings" subtitle={`${rows.length} shown`} onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      <SearchField value={search} onChangeText={setSearch} placeholder="Search reference, name or email" returnKeyType="search" />
      <Chips options={options} value={status} onChange={setStatus} />
      {!list.loading && rows.length === 0 && <Empty text="No bookings match." />}
      {rows.slice(0, 60).map((b: any) => (
        <Card key={b.id} onPress={() => router.push(`/(admin)/booking/${b.id}` as any)}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: colors.gold, fontWeight: '700' }}>{b.publicReference}</Text>
            <Pill text={label(b.status)} tone={statusTone(b.status)} />
          </View>
          <Text style={{ color: colors.white }}>{b.bookerName}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }} numberOfLines={2}>
            {b.job?.pickupAddress || '-'} to {b.job?.dropoffAddress || '-'}
          </Text>
          <Row k="Pickup" v={fmtDateTime(b.job?.pickupAt)} />
          <Row k="Vehicle" v={b.job?.vehicleName} />
        </Card>
      ))}
      {rows.length > 60 && <Text style={{ color: colors.textSecondary, textAlign: 'center' }}>Showing the first 60. Search to narrow the list.</Text>}
    </AdminScreen>
  );
}
