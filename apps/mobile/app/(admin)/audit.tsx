import React, { useState } from 'react';
import { Text } from 'react-native';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Card, Empty, Row, SearchField, fmtDateTime, label, useLoad } from '../../src/admin/ui';
import { colors } from '../../src/theme/tokens';

export default function AdminAuditScreen() {
  const list = useLoad(() => adminApi.audit(100));
  const [q, setQ] = useState('');
  const rows = (list.data || []).filter((e: any) => !q.trim() || `${e.actorName} ${e.actorEmail} ${e.action} ${e.entityType}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <AdminScreen title="Audit log" subtitle="Latest 100 events" back onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      <SearchField value={q} onChangeText={setQ} placeholder="Search person or action" />
      {!list.loading && rows.length === 0 && <Empty text="No events." />}
      {rows.map((e: any) => (
        <Card key={e.id}>
          <Text style={{ color: colors.gold, fontWeight: '700' }}>{label(e.action)}</Text>
          <Row k="Who" v={e.actorName || e.actorEmail || label(e.actorRole)} />
          <Row k="What" v={label(e.entityType)} />
          <Row k="When" v={fmtDateTime(e.createdAt)} />
        </Card>
      ))}
    </AdminScreen>
  );
}
