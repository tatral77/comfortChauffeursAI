import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Card, Chips, Empty, Pill, Row, SearchField, fmtDateTime, label, statusTone, useLoad } from '../../src/admin/ui';
import { colors } from '../../src/theme/tokens';

const STATUSES = [
  { value: '', label: 'All' },
  { value: 'requested', label: 'Requested' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' }
];

export default function AdminBookingsScreen() {
  const router = useRouter();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const list = useLoad(() => adminApi.bookings(status || undefined, debounced || undefined), [status, debounced]);
  const rows = list.data || [];

  return (
    <AdminScreen title="Bookings" subtitle={`${rows.length} shown`} onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      <SearchField value={search} onChangeText={setSearch} placeholder="Search reference, name or email" returnKeyType="search" />
      <Chips options={STATUSES} value={status} onChange={setStatus} />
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
