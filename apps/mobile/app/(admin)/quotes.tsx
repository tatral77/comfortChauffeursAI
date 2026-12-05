import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Chips, Empty, Notice, Pill, Row, fmtDate, label, money, statusTone, useAction, useLoad } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

/** Every quotation and its status, as on the website's Admin > Quotations. */
export default function AdminQuotesScreen() {
  const router = useRouter();
  const [status, setStatus] = useState('');
  const list = useLoad(() => adminApi.allQuotes(status || undefined), [status]);
  const act = useAction(() => list.reload());
  const rows = list.data || [];
  return (
    <AdminScreen title="Quotations" subtitle="Drafts, issued and accepted" back onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      <Chips
        options={[{ value: '', label: 'All' }, { value: 'draft', label: 'Draft' }, { value: 'issued', label: 'Issued' }, { value: 'accepted', label: 'Accepted' }, { value: 'declined', label: 'Declined' }]}
        value={status}
        onChange={setStatus}
      />
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      {!list.loading && rows.length === 0 && <Empty text="No quotations in this list." />}
      {rows.slice(0, 60).map((q: any) => (
        <Card key={q.id} onPress={q.bookingId ? () => router.push({ pathname: '/(admin)/booking/[id]', params: { id: q.bookingId } } as any) : undefined}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: colors.gold, fontWeight: '700' }}>{q.publicReference || 'Quotation'} · v{q.versionNumber}</Text>
            <Pill text={label(q.status)} tone={statusTone(q.status)} />
          </View>
          <Row k="Client" v={q.bookerName || '—'} />
          <Row k="Total" v={money(q.totalPence)} />
          <Row k="Created" v={fmtDate(q.createdAt)} />
          {q.status === 'draft' && (
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Btn title="Issue to client" small loading={act.busy === q.id} onPress={() => act.run(q.id, () => adminApi.issueQuote(q.id), 'Quotation issued and emailed to the client.')} />
            </View>
          )}
          {q.status === 'issued' && (
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Btn title="Email again" small variant="secondary" loading={act.busy === q.id} onPress={() => act.run(q.id, () => adminApi.sendQuoteEmail(q.id), 'Quotation emailed again.')} />
            </View>
          )}
        </Card>
      ))}
    </AdminScreen>
  );
}
