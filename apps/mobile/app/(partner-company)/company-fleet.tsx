import React, { useState } from 'react';
import { Text } from 'react-native';
import { api } from '../../src/api/client';
import { AdminScreen, Btn, Card, Empty, Field, Notice, Pill, Row, SectionTitle, fmtDate, expiryColor, label, useAction, useLoad } from '../../src/admin/ui';
import { colors } from '../../src/theme/tokens';

/** The company's vehicles. Linking another vehicle needs our team's approval. */
export default function CompanyFleetScreen() {
  const list = useLoad(() => api.request<any[]>('/api/v1/partner-company/vehicles'));
  const [ref, setRef] = useState('');
  const act = useAction(() => list.reload());
  const rows = list.data || [];

  return (
    <AdminScreen title="Fleet" subtitle="Your vehicles" back onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <SectionTitle>Link a vehicle</SectionTitle>
      <Card>
        <Field label="Vehicle registration plate" value={ref} onChangeText={setRef} autoCapitalize="characters" placeholder="For example AB12 CDE" />
        <Btn title="Add to my fleet" loading={act.busy === 'link'} disabled={ref.trim().length < 3} onPress={() => act.run('link', async () => { await api.request(`/api/v1/partner-company/vehicles/${encodeURIComponent(ref.trim())}/link`, { method: 'POST' }); setRef(''); }, 'Vehicle linked. Our team approves each link before the vehicle can be used.')} />
      </Card>
      <SectionTitle>Your vehicles ({rows.length})</SectionTitle>
      {rows.length === 0 && <Empty text="No vehicles under your company yet." />}
      {rows.map((v: any) => (
        <Card key={v.id}>
          <Text style={{ color: colors.white, fontWeight: '700' }}>{v.registration_plate} <Text style={{ color: colors.textSecondary }}>{[v.make, v.model].filter(Boolean).join(' ')}</Text></Text>
          <Row k="Seats" v={String(v.seating_capacity ?? '-')} />
          <Row k="MOT expires" v={fmtDate(v.mot_expiry_date)} vColor={expiryColor(v.mot_expiry_date)} />
          <Row k="PHV licence expires" v={fmtDate(v.phv_licence_expiry_date)} vColor={expiryColor(v.phv_licence_expiry_date)} />
          <Pill text={label(v.operating_status)} tone={v.operating_status === 'active' ? 'good' : 'warn'} />
        </Card>
      ))}
    </AdminScreen>
  );
}
