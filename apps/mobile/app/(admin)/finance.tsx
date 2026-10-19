import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Chips, Empty, Notice, Pill, PromptModal, Row, SectionTitle, fmtDateTime, label, money, statusTone, useAction, useLoad } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

export default function AdminFinanceScreen() {
  const summary = useLoad(() => adminApi.financeSummary());
  const payables = useLoad(() => adminApi.payables());
  const act = useAction(() => payables.reload());
  const [filter, setFilter] = useState('pending');
  const [hold, setHold] = useState<string | null>(null);

  const s = summary.data;
  const rows = (payables.data || []).filter((p: any) => (filter === 'all' ? true : filter === 'pending' ? ['pending', 'pending_review', 'on_hold', 'hold'].includes(p.status) : p.status === filter));

  return (
    <AdminScreen title="Finance" subtitle="Summary and supplier payables" back onRefresh={() => { summary.pull(); payables.pull(); }} refreshing={summary.refreshing} loading={summary.loading && !s} error={summary.error} onRetry={() => { summary.reload(); payables.reload(); }}>
      {s && (
        <Card>
          <Row k="Invoiced" v={money(s.totalInvoicedPence)} />
          <Row k="Received" v={money(s.totalReceivedPence)} vColor="#34D399" />
          <Row k="Outstanding from customers" v={money(s.outstandingReceivablesPence)} vColor={s.outstandingReceivablesPence ? '#FBBF24' : undefined} />
          <Row k="Refunded" v={money(s.totalRefundedPence)} />
          <Row k="Owed to suppliers" v={money(s.supplierLiabilitiesPence)} />
          <Row k="Paid to suppliers" v={money(s.supplierSettledPence)} />
          <Row k="Gross margin" v={`${money(s.grossMarginPence)} (${Number(s.marginPercent || 0).toFixed(1)}%)`} />
          <Row k="Booking conversion" v={`${Number(s.conversionRatePercent || 0).toFixed(1)}%`} />
          <Row k="Disputes" v={String(s.disputeCount)} vColor={s.disputeCount ? '#F87171' : undefined} />
        </Card>
      )}

      <SectionTitle>Supplier payables</SectionTitle>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <Chips options={[{ value: 'pending', label: 'To review' }, { value: 'approved', label: 'Approved' }, { value: 'all', label: 'All' }]} value={filter} onChange={setFilter} />
      {!payables.loading && rows.length === 0 && <Empty text="No payables in this list." />}
      {rows.slice(0, 40).map((p: any) => (
        <Card key={p.id} accent={['on_hold', 'hold'].includes(p.status) ? '#F87171' : undefined}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.white }}>{p.business_name || 'Supplier'}</Text>
            <Pill text={label(p.status)} tone={statusTone(p.status)} />
          </View>
          <Row k="Amount" v={money(p.amount_pence)} />
          <Row k="Job" v={`${label(p.service_type)} · ${fmtDateTime(p.pickup_at)}`} />
          {p.hold_reason ? <Row k="On hold because" v={p.hold_reason} /> : null}
          {['pending', 'pending_review', 'on_hold', 'hold'].includes(p.status) && (
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Btn title="Approve" small variant="good" loading={act.busy === p.id} onPress={() => act.run(p.id, () => adminApi.reviewPayable(p.id, 'approve'), 'Payable approved.')} />
              <Btn title="Hold" small variant="danger" onPress={() => setHold(p.id)} />
            </View>
          )}
        </Card>
      ))}

      <PromptModal
        visible={!!hold}
        title="Put payable on hold"
        message="The supplier is not paid until a finance user approves it again."
        inputLabel="Reason"
        required
        confirmLabel="Hold"
        danger
        onCancel={() => setHold(null)}
        onConfirm={async (text) => { const id = hold!; setHold(null); await act.run(id, () => adminApi.reviewPayable(id, 'hold', text), 'Payable put on hold.'); }}
      />
    </AdminScreen>
  );
}
