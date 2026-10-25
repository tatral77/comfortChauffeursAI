import React from 'react';
import { Text } from 'react-native';
import { api } from '../../src/api/client';
import { AdminScreen, Card, Empty, Pill, Row, fmtDate, expiryColor, label, statusTone, useLoad } from '../../src/admin/ui';
import { colors } from '../../src/theme/tokens';

/** The company's licences and insurance and where each one stands. Uploading is done on the website for now. */
export default function CompanyDocumentsScreen() {
  const list = useLoad(() => api.request<any[]>('/api/v1/providers/documents'));
  const rows = list.data || [];
  return (
    <AdminScreen title="Documents" subtitle="Licences and insurance" back onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      {rows.length === 0 && <Empty text="No documents uploaded yet. Upload them from your account on the website." />}
      {rows.map((d: any) => (
        <Card key={d.id}>
          <Text style={{ color: colors.white, fontWeight: '700' }}>{label(d.document_type)}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{d.document_name}</Text>
          <Row k="Expires" v={d.expiry_date ? fmtDate(d.expiry_date) : '-'} vColor={expiryColor(d.expiry_date)} />
          <Pill text={label(d.status)} tone={statusTone(d.status)} />
          {d.rejection_reason ? <Text style={{ color: '#FCA5A5', fontSize: 12, marginTop: 4 }}>Reason: {d.rejection_reason}</Text> : null}
        </Card>
      ))}
    </AdminScreen>
  );
}
