import React, { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Empty, Pill, Row, SearchField, fmtDate, label, statusTone, useLoad } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

export default function AdminCustomersScreen() {
  const list = useLoad(() => adminApi.customers());
  const [q, setQ] = useState('');
  const rows = (list.data || []).filter((c: any) => !q.trim() || `${c.fullName} ${c.email} ${c.phone || ''}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <AdminScreen title="Customers" subtitle={`${list.data?.length ?? 0} accounts`} back onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      <SearchField value={q} onChangeText={setQ} placeholder="Search name, email or phone" />
      {!list.loading && rows.length === 0 && <Empty text="No customers match." />}
      {rows.slice(0, 50).map((c: any) => (
        <Card key={c.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: colors.white, fontSize: 16 }}>{c.fullName}</Text>
            <Pill text={label(c.status)} tone={statusTone(c.status)} />
          </View>
          <Text style={{ color: colors.textSecondary }}>{c.email}</Text>
          <Row k="Phone" v={c.phone} />
          <Row k="Bookings" v={String(c.bookingCount)} />
          <Row k="Joined" v={fmtDate(c.createdAt)} />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Btn title="Email" small variant="secondary" onPress={() => Linking.openURL(`mailto:${c.email}`)} />
            {c.phone ? <Btn title="Call" small variant="secondary" onPress={() => Linking.openURL(`tel:${String(c.phone).replace(/\s+/g, '')}`)} /> : null}
          </View>
        </Card>
      ))}
      {rows.length > 50 && <Text style={{ color: colors.textSecondary, textAlign: 'center' }}>Showing the first 50 of {rows.length}. Search to narrow the list.</Text>}
    </AdminScreen>
  );
}
