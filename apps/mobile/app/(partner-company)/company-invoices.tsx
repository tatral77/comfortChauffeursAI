import React, { useState } from 'react';
import { Text } from 'react-native';
import { api } from '../../src/api/client';
import { AdminScreen, Btn, Card, Empty, Field, Notice, Pill, Row, SectionTitle, fmtDate, label, money, statusTone, useAction, useLoad } from '../../src/admin/ui';
import { colors } from '../../src/theme/tokens';

/** Send an invoice to Comfort Chauffeurs accounts and follow its status. */
export default function CompanyInvoicesScreen() {
  const list = useLoad(() => api.request<any[]>('/api/v1/external-chauffeur/invoices'));
  const [num, setNum] = useState('');
  const [amount, setAmount] = useState('');
  const [desc, setDesc] = useState('');
  const [link, setLink] = useState('');
  const act = useAction(() => list.reload());
  const pence = Math.round(parseFloat(amount) * 100);
  const valid = num.trim().length >= 2 && Number.isFinite(pence) && pence > 0;
  const rows = list.data || [];

  const send = () =>
    act.run('send', async () => {
      await api.request('/api/v1/external-chauffeur/invoices', {
        method: 'POST',
        body: JSON.stringify({
          invoiceNumber: num.trim(),
          totalAmountPence: pence,
          completionEvidenceUrl: link.trim() || undefined,
          lines: [{ description: desc.trim() || 'Fleet Transportation Services', lineType: 'job_fee', amountPence: pence }]
        })
      });
      setNum(''); setAmount(''); setDesc(''); setLink('');
    }, 'Invoice sent to accounts for approval.');

  return (
    <AdminScreen title="Invoices" subtitle="Send an invoice and see its status" back onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <SectionTitle>New invoice</SectionTitle>
      <Card>
        <Field label="Invoice reference *" value={num} onChangeText={setNum} placeholder="e.g. CO-INV-2026-004" autoCapitalize="characters" />
        <Field label="Total (£) *" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="e.g. 1250.00" />
        <Field label="Description" value={desc} onChangeText={setDesc} placeholder="e.g. Executive transfer services" />
        <Field label="Link to the PDF (optional)" value={link} onChangeText={setLink} autoCapitalize="none" placeholder="https://..." />
        <Btn title="Send invoice" loading={act.busy === 'send'} disabled={!valid} onPress={send} />
      </Card>
      <SectionTitle>Your invoices ({rows.length})</SectionTitle>
      {rows.length === 0 && <Empty text="No invoices sent yet." />}
      {rows.map((i: any) => (
        <Card key={i.id}>
          <Text style={{ color: colors.white, fontWeight: '700' }}>{i.invoice_number}</Text>
          <Row k="Sent" v={fmtDate(i.submitted_at || i.created_at)} />
          <Row k="Total" v={money(i.total_amount_pence)} />
          <Pill text={label(i.status)} tone={statusTone(i.status)} />
        </Card>
      ))}
    </AdminScreen>
  );
}
