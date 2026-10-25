import React from 'react';
import { Text } from 'react-native';
import { api } from '../../src/api/client';
import { AdminScreen, Card, Empty, Pill, Row, SectionTitle, fmtDate, label, money, statusTone, useLoad } from '../../src/admin/ui';
import { colors } from '../../src/theme/tokens';

/** What the company has been paid and what is waiting for the next payment run. */
export default function CompanySettlementsScreen() {
  const e = useLoad(() => api.request<any>('/api/v1/external-chauffeur/earnings'));
  const summary = e.data?.summary || {};
  const allocations: any[] = e.data?.allocations || [];
  const settled = allocations.filter((a) => a.status === 'settled');
  const waiting = allocations.filter((a) => a.status === 'approved');

  return (
    <AdminScreen title="Settlements" subtitle="Payments to your company" back onRefresh={e.pull} refreshing={e.refreshing} loading={e.loading && !e.data} error={e.error} onRetry={e.reload}>
      <Card>
        <Row k="Paid so far" v={money(summary.settled_pence)} />
        <Row k="Approved, waiting for the next payment" v={money(summary.approved_pence)} />
      </Card>
      <SectionTitle>Paid ({settled.length})</SectionTitle>
      {settled.length === 0 && <Empty text="Nothing has been paid yet." />}
      {settled.map((a) => (
        <Card key={a.id}>
          <Text style={{ color: colors.white, fontWeight: '700' }}>Job #{String(a.job_id || '').slice(0, 8)}</Text>
          <Row k="Amount" v={money(a.amount_pence)} />
          <Row k="Paid on" v={fmtDate(a.updated_at)} />
          <Pill text={label(a.status)} tone={statusTone(a.status)} />
        </Card>
      ))}
      <SectionTitle>Waiting ({waiting.length})</SectionTitle>
      {waiting.length === 0 && <Empty text="Nothing is waiting." />}
      {waiting.map((a) => (
        <Card key={a.id}>
          <Text style={{ color: colors.white, fontWeight: '700' }}>Job #{String(a.job_id || '').slice(0, 8)}</Text>
          <Row k="Amount" v={money(a.amount_pence)} />
          <Pill text={label(a.status)} tone={statusTone(a.status)} />
        </Card>
      ))}
    </AdminScreen>
  );
}
