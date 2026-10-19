import React, { useState } from 'react';
import { Share, Text, View } from 'react-native';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Chips, Empty, Field, Notice, Pill, PromptModal, Row, SectionTitle, fmtDate, label, money, useAction, useLoad } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

/**
 * Who owes what between Comfort Chauffeurs and each supplier. Customer money a supplier collected counts only after finance
 * verifies it. Positive and negative are always spelled out in words.
 */
export default function AdminSupplierAccountsScreen() {
  const list = useLoad(() => adminApi.supplierAccounts());
  const [sel, setSel] = useState('');
  const acct = useLoad(() => (sel ? Promise.all([adminApi.supplierAccount(sel), adminApi.supplierStatement(sel), adminApi.supplierCollections(sel), adminApi.supplierSettlements(sel)]) : Promise.resolve(null)), [sel]);
  const act = useAction(() => { list.reload(); acct.reload(); });
  const [kind, setKind] = useState<'request' | 'received' | 'paid'>('request');
  const [pounds, setPounds] = useState('');
  const [ref, setRef] = useState('');
  const [ask, setAsk] = useState<null | { id: string; action: 'reject' | 'dispute' }>(null);

  const [a, st, cols, setts] = acct.data || [null, null, [], []];

  const submit = () =>
    act.run(
      'settle',
      async () => {
        const body: Record<string, unknown> = { amount_pence: Math.round(Number(pounds) * 100), external_reference: ref || undefined, idempotency_key: `m-${Date.now()}` };
        if (kind === 'request') Object.assign(body, { direction: 'supplier_pays_company', due_in_days: 7 });
        if (kind === 'received') Object.assign(body, { direction: 'supplier_pays_company', completed: true, method: 'bank_transfer' });
        if (kind === 'paid') Object.assign(body, { direction: 'company_pays_supplier', completed: true, method: 'bank_transfer' });
        await adminApi.createSettlement(sel, body);
        setPounds(''); setRef('');
      },
      kind === 'request' ? 'Request sent to the supplier.' : 'Recorded in the account.'
    );

  return (
    <AdminScreen title="Supplier accounts" subtitle="Balances, collections and settlements" back onRefresh={() => { list.pull(); acct.reload(); }} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      {(list.data || []).length === 0 && <Empty text="No supplier has a balance, a collection to check or a hold." />}
      <Chips options={(list.data || []).map((s: any) => ({ value: s.supplier.id, label: `${s.supplier.name}${s.awaitingVerification.count ? ` (${s.awaitingVerification.count})` : ''}` }))} value={sel} onChange={setSel} />

      {a && (
        <>
          <Card accent={a.position === 'Supplier owes company' ? '#FBBF24' : '#34D399'}>
            <Text style={{ color: colors.textSecondary, fontSize: 11, letterSpacing: 1 }}>{a.position.toUpperCase()}</Text>
            <Text style={{ color: a.position === 'Supplier owes company' ? '#FBBF24' : '#34D399', fontSize: 28, fontWeight: '700' }}>{a.netPositionPence ? money(a.netPositionPence) : '£0.00'}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{a.explanation}</Text>
            <Row k="Earned (company owes)" v={money(a.companyOwesSupplierPence)} />
            <Row k="Customer money held (supplier owes)" v={money(a.supplierOwesCompanyPence)} />
            <Row k="Disputed, not in balance" v={money(a.disputed.collectionsDisputedPence)} />
            {a.overdue.isOverdue && <Text style={{ color: '#F87171' }}>{money(a.overdue.overduePence)} held more than {a.overdue.overdueDays} days.</Text>}
            {a.hold && <Pill text="On hold" tone="bad" />}
          </Card>

          <SectionTitle>Collections by the supplier</SectionTitle>
          {cols.length === 0 && <Empty text="None." />}
          {cols.map((c: any) => (
            <Card key={c.id} accent={c.status === 'verified' ? '#34D399' : '#FBBF24'}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.white, fontWeight: '700' }}>{c.bookingReference} • {money(c.amountPence)}</Text>
                <Pill text={label(c.status)} tone={c.status === 'verified' ? 'good' : 'warn'} />
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{label(c.method)}{c.method === 'card_terminal' ? ' (supplier-held)' : ''} • {fmtDate(c.collectedOn)}{c.receiptReference ? ` • ${c.receiptReference}` : ''}</Text>
              {['declared', 'disputed'].includes(c.status) && (
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <Btn title="Verify" small variant="good" loading={act.busy === `v${c.id}`} onPress={() => act.run(`v${c.id}`, () => adminApi.decideCollection(c.id, 'verify'), 'Verified and added to the account.')} />
                  {c.status === 'declared' && <Btn title="Reject" small variant="secondary" onPress={() => setAsk({ id: c.id, action: 'reject' })} />}
                  {c.status === 'declared' && <Btn title="Dispute" small variant="secondary" onPress={() => setAsk({ id: c.id, action: 'dispute' })} />}
                </View>
              )}
            </Card>
          ))}

          <SectionTitle>Settle</SectionTitle>
          {setts.filter((s: any) => s.status === 'pending').map((s: any) => (
            <Card key={s.id}>
              <Text style={{ color: colors.white, fontWeight: '700' }}>{s.reference} • {money(s.amountPence)} • {label(s.direction)}</Text>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Btn title="Money received" small variant="good" onPress={() => act.run(`c${s.id}`, () => adminApi.completeSettlement(s.id, { method: 'bank_transfer' }), 'Recorded as received.')} />
                <Btn title="Share pay link" small variant="secondary" onPress={() => act.run(`l${s.id}`, async () => { const l = await adminApi.remittanceLink(s.id); await Share.share({ message: `Pay Comfort Chauffeurs ${money(s.amountPence)} (${s.reference}): https://comfortchauffeur.com${l.url}` }); }, 'Link created.')} />
              </View>
            </Card>
          ))}
          <Card>
            <Chips options={[{ value: 'request', label: 'Ask supplier to send' }, { value: 'received', label: 'Money received' }, { value: 'paid', label: 'We paid them' }]} value={kind} onChange={setKind} />
            <Field label="Amount (£)" value={pounds} onChangeText={setPounds} keyboardType="decimal-pad" />
            <Field label="Reference" value={ref} onChangeText={setRef} />
            <Btn title="Save" loading={act.busy === 'settle'} disabled={!(Number(pounds) > 0)} onPress={submit} />
          </Card>

          <SectionTitle>Statement</SectionTitle>
          {(st?.lines || []).slice(-25).reverse().map((l: any) => (
            <View key={l.entryId} style={{ borderTopWidth: 1, borderTopColor: colors.charcoalBorder, paddingVertical: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.white }}>{l.bookingReference || label(l.type)}</Text>
                <Text style={{ color: l.companyOwesSupplierChangePence >= 0 ? '#34D399' : '#FBBF24', fontWeight: '700' }}>{l.companyOwesSupplierChangePence >= 0 ? '+' : '-'}{money(Math.abs(l.companyOwesSupplierChangePence))}</Text>
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: 11 }}>{l.description}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 11 }}>then: {l.runningPosition} {l.runningNetPence ? money(l.runningNetPence) : ''}</Text>
            </View>
          ))}
          <Text style={{ color: colors.textSecondary, fontSize: 11 }}>+ means Comfort Chauffeurs owes the supplier more; - means the supplier owes Comfort Chauffeurs more.</Text>
        </>
      )}
      <PromptModal visible={!!ask} title={ask?.action === 'reject' ? 'Reject this collection?' : 'Dispute this collection?'} inputLabel="Reason" required confirmLabel={ask?.action === 'reject' ? 'Reject' : 'Dispute'} danger onCancel={() => setAsk(null)}
        onConfirm={async (t) => { const x = ask!; setAsk(null); await act.run('d', () => adminApi.decideCollection(x.id, x.action, t), 'Saved.'); }} />
    </AdminScreen>
  );
}
