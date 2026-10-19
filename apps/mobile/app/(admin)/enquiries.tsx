import React, { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { useAuth } from '../../src/auth/AuthContext';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Chips, Empty, Notice, Pill, Row, SearchField, fmtDateTime, label, statusTone, useAction, useLoad } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

export default function AdminEnquiriesScreen() {
  const { user } = useAuth();
  const canResend = !!user?.roles?.some((r) => ['admin', 'customer_support'].includes(r));
  const list = useLoad(() => adminApi.enquiries());
  const act = useAction(list.reload);
  const [filter, setFilter] = useState<'all' | 'received'>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const rows = (list.data || []).filter((e: any) => (filter === 'all' || e.status === filter) && (!q.trim() || `${e.name} ${e.email} ${e.reference} ${e.subject || ''}`.toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <AdminScreen title="Enquiries" subtitle={`${rows.length} shown`} back onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <SearchField value={q} onChangeText={setQ} placeholder="Search name, email or reference" />
      <Chips options={[{ value: 'all', label: 'All' }, { value: 'received', label: 'New' }]} value={filter} onChange={setFilter} />
      {!list.loading && rows.length === 0 && <Empty text="No enquiries." />}
      {rows.slice(0, 50).map((e: any) => (
        <Card key={e.id} onPress={() => setOpen(open === e.id ? null : e.id)} accent={e.status === 'received' ? '#FBBF24' : undefined}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: colors.gold, fontWeight: '700' }}>{e.reference}</Text>
            <Pill text={label(e.status)} tone={statusTone(e.status)} />
          </View>
          <Text style={{ color: colors.white }}>{e.name}{e.subject ? ` · ${e.subject}` : ''}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{fmtDateTime(e.submittedAt || e.createdAt)}</Text>
          {open === e.id ? (
            <View style={{ gap: spacing.sm }}>
              <Text style={{ color: colors.white, lineHeight: 20 }}>{e.message}</Text>
              <Row k="Email" v={e.email} />
              <Row k="Phone" v={e.phone} />
              <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
                <Btn title="Reply by email" small onPress={() => Linking.openURL(`mailto:${e.email}?subject=${encodeURIComponent(`Re: ${e.subject || e.reference}`)}`)} />
                {e.phone ? <Btn title="Call" small variant="secondary" onPress={() => Linking.openURL(`tel:${String(e.phone).replace(/\s+/g, '')}`)} /> : null}
                {canResend && <Btn title="Re-send office copy" small variant="secondary" loading={act.busy === e.id} onPress={() => act.run(e.id, () => adminApi.resendEnquiry(e.id), 'The enquiry email was sent again.')} />}
              </View>
            </View>
          ) : (
            <Text style={{ color: colors.textSecondary }} numberOfLines={2}>{e.message}</Text>
          )}
        </Card>
      ))}
    </AdminScreen>
  );
}
