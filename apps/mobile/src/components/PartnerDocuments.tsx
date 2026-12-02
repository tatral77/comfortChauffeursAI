import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { api } from '../api/client';
import { AdminScreen, Card, Empty, Notice, Pill, Row, SectionTitle, expiryColor, fmtDate, label, statusTone, useLoad } from '../admin/ui';
import { DocumentUploadCard } from './DocumentUploadCard';
import { colors } from '../theme/tokens';

const EXTRA_TYPES: Record<string, string> = {
  hire_and_reward_insurance: 'Hire and reward insurance',
  public_liability_insurance: 'Public liability insurance',
  dbs_certificate: 'Enhanced DBS certificate'
};

/** A partner's own documents: the ones we require first, what has been uploaded and its status, and upload or replace from the phone. */
export function PartnerDocuments() {
  const meta = useLoad(() => api.request<any>('/supplier/vehicles/meta'));
  const docs = useLoad(() => api.request<any[]>('/api/v1/providers/documents'));
  const [uploading, setUploading] = useState<{ type: string; label: string } | null>(null);
  const [notice, setNotice] = useState('');

  const required: Array<{ type: string; label: string }> = meta.data?.partnerDocuments || [];
  const rows = (docs.data || []).filter((d) => !d.vehicle_id && d.document_type !== 'change_proof');
  const latest = (type: string) => rows.find((d) => d.document_type === type);
  const extra = Object.keys(EXTRA_TYPES).filter((t) => !required.some((r) => r.type === t));

  const reload = () => { meta.reload(); docs.reload(); };
  const row = (type: string, name: string, mandatory: boolean) => {
    const d = latest(type);
    return (
      <Card key={type}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ color: colors.white, fontWeight: '700', flexShrink: 1 }}>{name}{mandatory ? ' *' : ''}</Text>
          {d ? <Pill text={label(d.status)} tone={statusTone(d.status)} /> : <Pill text={mandatory ? 'needed' : 'not added'} tone={mandatory ? 'warn' : 'neutral'} />}
        </View>
        {d && <Row k="Expires" v={d.expiry_date ? fmtDate(d.expiry_date) : '-'} vColor={expiryColor(d.expiry_date)} />}
        {d?.rejection_reason ? <Text style={{ color: '#FCA5A5', fontSize: 12 }}>Reason: {d.rejection_reason}</Text> : null}
        <TouchableOpacity onPress={() => setUploading({ type, label: name })} accessibilityRole="button" accessibilityLabel={`${d ? 'Replace' : 'Upload'} ${name}`}>
          <Text style={{ color: colors.gold, fontWeight: '700', textDecorationLine: 'underline', paddingVertical: 8 }}>{d ? 'Replace' : 'Upload'}</Text>
        </TouchableOpacity>
        {uploading?.type === type && (
          <DocumentUploadCard type={type} label={name} onCancel={() => setUploading(null)} onDone={(m) => { setUploading(null); setNotice(m); reload(); }} />
        )}
      </Card>
    );
  };

  return (
    <AdminScreen title="My documents" subtitle="Licences and insurance" back onRefresh={() => { meta.pull(); docs.pull(); }} refreshing={docs.refreshing} loading={(docs.loading || meta.loading) && !docs.data} error={docs.error || meta.error} onRetry={reload}>
      {!!notice && <Notice type="success" text={notice} />}
      <SectionTitle>Needed to receive jobs</SectionTitle>
      <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Our team checks each document. It only counts once approved and in date.</Text>
      {required.length === 0 && <Empty text="Nothing is required from you here." />}
      {required.map((r) => row(r.type, r.label, true))}
      {extra.length > 0 && <SectionTitle>Other documents</SectionTitle>}
      {extra.map((t) => row(t, EXTRA_TYPES[t], false))}
    </AdminScreen>
  );
}
