import React, { useState } from 'react';
import { Text } from 'react-native';
import { api } from '../../src/api/client';
import { AdminScreen, Btn, Card, Empty, Field, Notice, Pill, Row, SectionTitle, fmtDate, expiryColor, label, useAction, useLoad } from '../../src/admin/ui';
import { colors } from '../../src/theme/tokens';

/** The company's drivers. Linking another driver needs our team's approval. */
export default function CompanyChauffeursScreen() {
  const list = useLoad(() => api.request<any[]>('/api/v1/partner-company/chauffeurs'));
  const [ref, setRef] = useState('');
  const act = useAction(() => list.reload());
  const rows = list.data || [];

  return (
    <AdminScreen title="Chauffeurs" subtitle="Your drivers" back onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <SectionTitle>Link a licensed chauffeur</SectionTitle>
      <Card>
        <Field label="Chauffeur email address" value={ref} onChangeText={setRef} autoCapitalize="none" keyboardType="email-address" placeholder="name@example.com" />
        <Btn title="Add to my company" loading={act.busy === 'link'} disabled={ref.trim().length < 5} onPress={() => act.run('link', async () => { await api.request(`/api/v1/partner-company/chauffeurs/${encodeURIComponent(ref.trim())}/link`, { method: 'POST' }); setRef(''); }, 'Chauffeur linked. Our team approves each link before the driver can be used.')} />
      </Card>
      <SectionTitle>Your chauffeurs ({rows.length})</SectionTitle>
      {rows.length === 0 && <Empty text="No chauffeurs under your company yet." />}
      {rows.map((c: any) => (
        <Card key={c.id}>
          <Text style={{ color: colors.white, fontWeight: '700' }}>{c.full_name} <Text style={{ color: colors.gold }}>({c.callsign})</Text></Text>
          <Row k="Phone" v={c.phone} />
          <Row k="PHV licence" v={c.phv_driver_licence_number} />
          <Row k="PHV expires" v={fmtDate(c.phv_driver_licence_expiry)} vColor={expiryColor(c.phv_driver_licence_expiry)} />
          <Pill text={label(c.employment_status)} tone={c.employment_status === 'active' ? 'good' : 'bad'} />
        </Card>
      ))}
    </AdminScreen>
  );
}
