import React, { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { api } from '../../src/api/client';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Chips, Empty, Notice, Pill, PromptModal, Row, SearchField, fmtDate, fmtDateTime, label, statusTone, useAction, useLoad } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

type AppAction = 'approve' | 'reject' | 'request_information';
type DocAction = 'approved' | 'rejected' | 'flagged';

export default function AdminPartnersScreen() {
  const [tab, setTab] = useState<'applications' | 'partners' | 'documents'>('applications');
  const [partnerFilter, setPartnerFilter] = useState('active');
  const [partnerSearch, setPartnerSearch] = useState('');
  const [partnerPrompt, setPartnerPrompt] = useState<{ id: string; name: string; status: 'suspended' | 'inactive' } | null>(null);
  const [appFilter, setAppFilter] = useState('submitted');
  const [docFilter, setDocFilter] = useState('pending_review');

  const apps = useLoad(() => adminApi.applications(appFilter), [appFilter]);
  const docs = useLoad(() => adminApi.documents(docFilter), [docFilter]);
  const partners = useLoad(() => adminApi.partners(partnerFilter === 'all' ? undefined : partnerFilter, partnerSearch.trim() || undefined), [partnerFilter, partnerSearch]);
  const act = useAction(() => { apps.reload(); docs.reload(); partners.reload(); });
  const [appPrompt, setAppPrompt] = useState<{ id: string; action: AppAction } | null>(null);
  const [docPrompt, setDocPrompt] = useState<{ id: string; action: DocAction } | null>(null);

  const openFile = async (id: string) => {
    try {
      const r = await api.request<any>(`/providers/documents/${encodeURIComponent(id)}/download`);
      if (r?.downloadUrl) await Linking.openURL(r.downloadUrl);
      else act.setNotice({ type: 'error', text: 'No file link was returned.' });
    } catch (e: any) {
      act.setNotice({ type: 'error', text: e?.message || 'Could not open the document.' });
    }
  };

  const appTitle = { approve: 'Approve application', reject: 'Reject application', request_information: 'Ask for more information' };

  return (
    <AdminScreen title="Partners & Compliance" subtitle="Applications, partners and documents" back onRefresh={() => { apps.pull(); docs.pull(); partners.pull(); }} refreshing={apps.refreshing} error={tab === 'applications' ? apps.error : tab === 'partners' ? partners.error : docs.error} onRetry={() => { apps.reload(); docs.reload(); partners.reload(); }}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <Chips options={[{ value: 'applications', label: 'Applications' }, { value: 'partners', label: 'Partners' }, { value: 'documents', label: 'Documents' }]} value={tab} onChange={setTab} />

      {tab === 'applications' && (
        <>
          <Chips
            options={[{ value: 'submitted', label: 'New' }, { value: 'under_review', label: 'In review' }, { value: 'information_required', label: 'Info requested' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }]}
            value={appFilter}
            onChange={setAppFilter}
          />
          {!apps.loading && (apps.data || []).length === 0 && <Empty text="No applications in this list." />}
          {(apps.data || []).slice(0, 40).map((a: any) => (
            <Card key={a.id} accent={a.status === 'submitted' ? '#FBBF24' : undefined}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.white, fontSize: 16 }}>{a.applicant_name || a.form_data?.contactName || 'Applicant'}</Text>
                <Pill text={label(a.status)} tone={statusTone(a.status)} />
              </View>
              <Row k="Type" v={label(a.applicant_type)} />
              <Row k="Email" v={a.applicant_email || a.form_data?.contactEmail} />
              <Row k="Phone" v={a.applicant_phone || a.form_data?.contactPhone} />
              <Row k="Submitted" v={fmtDateTime(a.submitted_at)} />
              <Row k="Licence expiry" v={a.form_data?.phvDriverLicenceExpiry ? fmtDate(a.form_data.phvDriverLicenceExpiry) : undefined} />
              {a.information_request_notes ? <Row k="Info requested" v={a.information_request_notes} /> : null}
              {a.rejection_reason ? <Row k="Rejected because" v={a.rejection_reason} /> : null}
              {['submitted', 'under_review', 'information_required'].includes(a.status) && (
                <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
                  <Btn title="Approve" small variant="good" onPress={() => setAppPrompt({ id: a.id, action: 'approve' })} />
                  <Btn title="Ask for info" small variant="secondary" onPress={() => setAppPrompt({ id: a.id, action: 'request_information' })} />
                  <Btn title="Reject" small variant="danger" onPress={() => setAppPrompt({ id: a.id, action: 'reject' })} />
                </View>
              )}
            </Card>
          ))}
        </>
      )}

      {tab === 'partners' && (
        <>
          <SearchField value={partnerSearch} onChangeText={setPartnerSearch} placeholder="Search name, email, phone or registration" />
          <Chips
            options={[{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, { value: 'inactive', label: 'Inactive' }, { value: 'all', label: 'All' }]}
            value={partnerFilter}
            onChange={setPartnerFilter}
          />
          {!partners.loading && (partners.data || []).length === 0 && <Empty text="No partners in this list. Approved applications appear here." />}
          {(partners.data || []).slice(0, 60).map((p: any) => (
            <Card key={p.id} accent={p.vehicles_pending > 0 || p.documents_pending > 0 ? '#FBBF24' : undefined}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
                <Text style={{ color: colors.white, fontSize: 16, flexShrink: 1 }}>{p.business_name}</Text>
                <Pill text={p.status} tone={p.status === 'active' ? 'good' : p.status === 'suspended' ? 'warn' : 'bad'} />
              </View>
              <Row k="Type" v={p.type === 'company' ? 'Company' : 'Freelance chauffeur'} />
              <Row k="Contact" v={`${p.contact_name} · ${p.contact_phone}`} />
              <Row k="Email" v={p.contact_email} />
              <Row k="Vehicles" v={`${p.vehicles_approved} approved${p.vehicles_pending ? `, ${p.vehicles_pending} to review` : ''}${p.vehicles_total === 0 ? ' (none added yet)' : ''}`} />
              <Row k="Documents" v={p.documents_pending ? `${p.documents_pending} to review` : 'up to date'} vColor={p.documents_pending ? '#FBBF24' : undefined} />
              <Row k="Groups" v={`${p.groups_approved} approved${p.groups_pending ? `, ${p.groups_pending} pending` : ''}`} />
              {p.status_reason ? <Row k="Reason" v={p.status_reason} /> : null}
              <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
                {p.status !== 'active' && <Btn title="Reactivate" small variant="good" onPress={() => act.run(`partner${p.id}`, () => adminApi.setPartnerStatus(p.id, 'active'), 'Partner reactivated.')} />}
                {p.status === 'active' && <Btn title="Suspend" small variant="secondary" onPress={() => setPartnerPrompt({ id: p.id, name: p.business_name, status: 'suspended' })} />}
                {p.status !== 'inactive' && <Btn title="Deactivate" small variant="danger" onPress={() => setPartnerPrompt({ id: p.id, name: p.business_name, status: 'inactive' })} />}
              </View>
            </Card>
          ))}
        </>
      )}

      {tab === 'documents' && (
        <>
          <Chips
            options={[{ value: 'pending_review', label: 'To review' }, { value: 'quarantined', label: 'Quarantined' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }]}
            value={docFilter}
            onChange={setDocFilter}
          />
          {!docs.loading && (docs.data || []).length === 0 && <Empty text="No documents in this list." />}
          {(docs.data || []).slice(0, 40).map((d: any) => (
            <Card key={d.id} accent={d.status === 'pending_review' ? '#FBBF24' : d.status === 'quarantined' ? '#F87171' : undefined}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.white }}>{label(d.document_type)}</Text>
                <Pill text={label(d.status)} tone={statusTone(d.status)} />
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{d.business_name || d.uploader_email} · {d.original_filename || d.document_name}</Text>
              <Row k="Expires" v={d.expiry_date ? fmtDate(d.expiry_date) : undefined} />
              <Row k="Safety scan" v={label(d.scan_status)} vColor={d.scan_status === 'clean' ? '#34D399' : '#FBBF24'} />
              <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
                <Btn title="Open file" small variant="secondary" onPress={() => openFile(d.id)} />
                {d.status === 'pending_review' && (
                  <>
                    <Btn title="Approve" small variant="good" onPress={() => setDocPrompt({ id: d.id, action: 'approved' })} />
                    <Btn title="Flag" small variant="secondary" onPress={() => setDocPrompt({ id: d.id, action: 'flagged' })} />
                    <Btn title="Reject" small variant="danger" onPress={() => setDocPrompt({ id: d.id, action: 'rejected' })} />
                  </>
                )}
              </View>
            </Card>
          ))}
        </>
      )}

      <PromptModal
        visible={!!partnerPrompt}
        title={partnerPrompt ? `${partnerPrompt.status === 'suspended' ? 'Suspend' : 'Deactivate'} ${partnerPrompt.name}` : ''}
        message="The partner stops receiving new job opportunities and is told the reason by email."
        inputLabel="Reason (sent to the partner)"
        required
        confirmLabel={partnerPrompt?.status === 'suspended' ? 'Suspend' : 'Deactivate'}
        danger
        onCancel={() => setPartnerPrompt(null)}
        onConfirm={async (text) => {
          const p = partnerPrompt!;
          setPartnerPrompt(null);
          await act.run(`partner${p.id}`, () => adminApi.setPartnerStatus(p.id, p.status, text), `Partner ${p.status}.`);
        }}
      />
      <PromptModal
        visible={!!appPrompt}
        title={appPrompt ? appTitle[appPrompt.action] : ''}
        message={appPrompt?.action === 'approve' ? 'The applicant is told they have been approved.' : 'The applicant sees this message.'}
        inputLabel={appPrompt?.action === 'approve' ? 'Note (optional)' : 'Message'}
        required={appPrompt?.action !== 'approve'}
        confirmLabel={appPrompt?.action === 'approve' ? 'Approve' : appPrompt?.action === 'reject' ? 'Reject' : 'Send'}
        danger={appPrompt?.action === 'reject'}
        onCancel={() => setAppPrompt(null)}
        onConfirm={async (text) => {
          const p = appPrompt!;
          setAppPrompt(null);
          await act.run(`app${p.id}`, () => adminApi.reviewApplication(p.id, { action: p.action, notes: text || undefined, rejectionReason: p.action === 'reject' ? text : undefined }), 'Application updated.');
        }}
      />
      <PromptModal
        visible={!!docPrompt}
        title={docPrompt ? { approved: 'Approve document', rejected: 'Reject document', flagged: 'Flag document' }[docPrompt.action] : ''}
        inputLabel={docPrompt?.action === 'approved' ? 'Note (optional)' : 'Reason'}
        required={docPrompt?.action !== 'approved'}
        confirmLabel={docPrompt?.action === 'approved' ? 'Approve' : docPrompt?.action === 'rejected' ? 'Reject' : 'Flag'}
        danger={docPrompt?.action === 'rejected'}
        onCancel={() => setDocPrompt(null)}
        onConfirm={async (text) => {
          const p = docPrompt!;
          setDocPrompt(null);
          await act.run(`doc${p.id}`, () => adminApi.reviewDocument(p.id, p.action, text || undefined), 'Document updated.');
        }}
      />
    </AdminScreen>
  );
}
