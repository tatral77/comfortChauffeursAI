import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Chips, Empty, Field, Notice, Pill, PromptModal, Row, SearchField, SectionTitle, fmtDateTime, label, money, statusTone, useAction, useLoad } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

/**
 * Refunds from the phone: look up a booking, choose the original payment, enter the amount and reason. The API decides
 * how the money goes back (card provider, cash with evidence, or supplier-held money) and whether approval is needed.
 */
export default function AdminRefundsScreen() {
  const list = useLoad(() => adminApi.refunds());
  const act = useAction(() => list.reload());
  const [tab, setTab] = useState<'queue' | 'new'>('queue');

  // new refund
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<any[]>([]);
  const [sources, setSources] = useState<any | null>(null);
  const [source, setSource] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');
  const [method, setMethod] = useState<'supplier_return' | 'company_funded'>('company_funded');
  const [reject, setReject] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  const pick = sources?.sources?.find((s: any) => `${s.type}:${s.id}` === source);
  const needsEvidence = pick?.origin === 'company_cash';

  const lookup = async () => {
    if (search.trim().length < 3) return;
    await act.run('find', async () => setFound((await adminApi.bookings(undefined, search.trim())).slice(0, 8)), 'Choose a booking below.');
  };
  const openBooking = async (b: any) => {
    await act.run('src', async () => { setSources(await adminApi.refundSources(b.id)); setSource(''); setFound([]); }, 'Choose the payment to refund.');
  };

  const submit = () =>
    act.run(
      'create',
      async () => {
        const pence = Math.round(Number(amount) * 100);
        const res = await adminApi.createRefund({
          booking_id: sources.bookingId,
          ...(pick.type === 'transaction' ? { transaction_id: pick.id } : { collection_id: pick.id, method }),
          amount_pence: pence,
          reason,
          evidence_reference: evidence || undefined,
          idempotency_key: `m-${Date.now()}`
        });
        setSources(null); setAmount(''); setReason(''); setEvidence(''); setTab('queue');
        return res;
      },
      'Refund saved. If it needs approval it is waiting in the queue.'
    );

  const rows = list.data || [];
  const open = rows.filter((r: any) => ['pending_approval', 'pending', 'awaiting_return', 'processing'].includes(r.status));
  const done = rows.filter((r: any) => !open.includes(r));

  const card = (r: any) => (
    <Card key={r.id} accent={['failed', 'rejected'].includes(r.status) ? '#F87171' : r.status === 'processed' ? '#34D399' : '#FBBF24'}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: colors.gold, fontWeight: '700' }}>{r.bookingReference}</Text>
        <Pill text={label(r.status)} tone={statusTone(r.status === 'processed' ? 'completed' : r.status)} />
      </View>
      <Row k="Amount" v={money(r.amountPence)} />
      <Row k="How" v={label(r.method || r.origin)} />
      <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{r.reason}</Text>
      {!!r.failureReason && <Text style={{ color: '#F87171', fontSize: 12 }}>{r.failureReason}</Text>}
      <Text style={{ color: colors.textSecondary, fontSize: 11 }}>By {r.requestedBy || 'staff'} • {fmtDateTime(r.createdAt)}</Text>
      {['pending_approval', 'pending'].includes(r.status) && (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Btn title="Approve" small variant="good" loading={act.busy === `a${r.id}`} onPress={() => act.run(`a${r.id}`, () => adminApi.approveRefund(r.id), 'Approved.')} />
          <Btn title="Reject" small variant="danger" onPress={() => setReject(r.id)} />
        </View>
      )}
      {r.status === 'awaiting_return' && <Btn title="Confirm it happened" small onPress={() => setConfirm(r.id)} />}
    </Card>
  );

  return (
    <AdminScreen title="Refunds" subtitle="Create and approve" back onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <Chips options={[{ value: 'queue', label: `Queue (${open.length})` }, { value: 'new', label: 'New refund' }]} value={tab} onChange={setTab} />

      {tab === 'queue' && (
        <>
          {open.length === 0 && <Empty text="Nothing waiting." />}
          {open.map(card)}
          <SectionTitle>Recent</SectionTitle>
          {done.slice(0, 20).map(card)}
        </>
      )}

      {tab === 'new' && (
        <>
          {!sources && (
            <>
              <SearchField value={search} onChangeText={setSearch} placeholder="Booking reference or customer" onSubmitEditing={lookup} returnKeyType="search" />
              <Btn title="Find booking" onPress={lookup} loading={act.busy === 'find'} />
              {found.map((b: any) => (
                <Card key={b.id} onPress={() => openBooking(b)}>
                  <Text style={{ color: colors.gold, fontWeight: '700' }}>{b.publicReference || b.public_reference}</Text>
                  <Text style={{ color: colors.white }}>{b.bookerName || b.booker_name}</Text>
                </Card>
              ))}
            </>
          )}
          {sources && (
            <>
              <Card>
                <Text style={{ color: colors.gold, fontWeight: '700' }}>{sources.bookingReference}</Text>
                <Row k="Paid to the company" v={money(sources.totalPaidPence)} />
                <Row k="Already refunded" v={money(sources.totalRefundedPence)} />
              </Card>
              <SectionTitle>Which payment?</SectionTitle>
              {sources.sources.length === 0 && <Empty text="No refundable payment on this booking." />}
              <Chips options={sources.sources.map((s: any) => ({ value: `${s.type}:${s.id}`, label: `${money(s.refundablePence)} left` }))} value={source} onChange={setSource} />
              {!!pick && (
                <>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{pick.label}. Up to {money(pick.refundablePence)} can still be refunded.</Text>
                  {pick.type === 'collection' && (
                    <Chips options={[{ value: 'company_funded', label: 'Company pays customer' }, { value: 'supplier_return', label: 'Supplier returns it' }]} value={method} onChange={setMethod} />
                  )}
                  <Field label="Amount (£)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
                  <Field label="Reason *" value={reason} onChangeText={setReason} multiline />
                  {needsEvidence && <Field label="Evidence reference (signed slip, payout record) *" value={evidence} onChangeText={setEvidence} />}
                  <Btn title="Create refund" loading={act.busy === 'create'} disabled={!(Number(amount) > 0) || reason.trim().length < 5 || (needsEvidence && !evidence.trim())} onPress={submit} />
                </>
              )}
              <Btn title="Choose another booking" variant="secondary" onPress={() => setSources(null)} />
            </>
          )}
        </>
      )}

      <PromptModal visible={!!reject} title="Reject this refund?" inputLabel="Reason" required confirmLabel="Reject" danger onCancel={() => setReject(null)}
        onConfirm={async (t) => { const id = reject!; setReject(null); await act.run(`r${id}`, () => adminApi.rejectRefund(id, t), 'Rejected.'); }} />
      <PromptModal visible={!!confirm} title="Confirm the money went back" message="Enter the bank reference or receipt number as evidence." inputLabel="Evidence" required confirmLabel="Confirm"
        onCancel={() => setConfirm(null)}
        onConfirm={async (t) => { const id = confirm!; setConfirm(null); await act.run(`c${id}`, () => adminApi.confirmRefundReturn(id, t), 'Confirmed.'); }} />
    </AdminScreen>
  );
}
