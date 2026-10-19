import React, { useState } from 'react';
import { Share, Text, View } from 'react-native';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Chips, Empty, Notice, Row, SectionTitle, label, money, useAction, useLoad } from '../../src/admin/ui';
import { colors } from '../../src/theme/tokens';

const TITLES: Record<string, string> = {
  'unassigned': 'Unassigned', 'quotation-comparison': 'Quotes', 'chauffeur-utilisation': 'Utilisation', 'completion': 'Completion', 'waiting': 'Waiting',
  'collections': 'Collections', 'supplier-balances': 'Supplier balances', 'overdue-remittances': 'Overdue', 'settlements': 'Settlements', 'refunds': 'Refunds', 'ratings': 'Ratings', 'margin': 'Margin'
};
const RANGES = [{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: '0', label: 'All' }];

const cell = (c: { key: string; money?: boolean }, v: unknown): string => {
  if (v === null || v === undefined || v === '') return '-';
  if (c.money) return money(v);
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  return String(v);
};
// Spreadsheet-safe: values starting with = + - @ are prefixed so they open as text.
const csvCell = (c: { key: string; money?: boolean }, v: unknown): string => {
  let s = v === null || v === undefined ? '' : c.money ? (Number(v) / 100).toFixed(2) : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !(c.money && /^-?\d+(\.\d+)?$/.test(s))) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Reports from the same API the web uses. What you may open depends on your role; the list only shows those. */
export default function AdminReportsScreen() {
  const list = useLoad(() => adminApi.reportList());
  const [name, setName] = useState('');
  const [days, setDays] = useState('30');
  const from = days === '0' ? undefined : new Date(Date.now() - Number(days) * 86400000).toISOString();
  const rep = useLoad(() => (name ? adminApi.report(name, { from }) : Promise.resolve(null)), [name, days]);
  const act = useAction();
  const r = rep.data;

  const exportCsv = () =>
    act.run('csv', async () => {
      const head = r.columns.map((c: any) => csvCell({ key: 'l' }, c.label)).join(',');
      const lines = r.rows.map((row: any) => r.columns.map((c: any) => csvCell(c, row[c.key])).join(','));
      await Share.share({ title: `${r.title}.csv`, message: [head, ...lines].join('\n') });
    }, 'Export ready.');

  return (
    <AdminScreen title="Reports" subtitle="Filter by period, export as CSV" back onRefresh={() => { list.pull(); rep.reload(); }} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <Chips options={(list.data || []).map((x) => ({ value: x.name, label: TITLES[x.name] || label(x.name) }))} value={name} onChange={setName} />
      {!name && <Empty text="Choose a report." />}
      {name && <Chips options={RANGES} value={days} onChange={setDays} />}
      {name && rep.loading && !r && <Text style={{ color: colors.textSecondary }}>Loading...</Text>}
      {name && rep.error && <Notice type="error" text={String(rep.error)} />}
      {r && (
        <>
          <SectionTitle>{r.title}</SectionTitle>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{r.definition}</Text>
          {r.totals && (
            <Card>
              {Object.entries(r.totals).map(([k, v]) => (
                <Row key={k} k={label(k.replace(/([A-Z])/g, ' $1').toLowerCase().replace('pence', ''))} v={/pence$/i.test(k) ? money(v) : String(v)} />
              ))}
            </Card>
          )}
          {r.rows.length === 0 && <Empty text="Nothing in this period." />}
          {r.rows.slice(0, 60).map((row: any, i: number) => (
            <Card key={i}>
              {r.columns.map((c: any) => (
                <View key={c.key} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{c.label}</Text>
                  <Text style={{ color: colors.white, fontSize: 12, flexShrink: 1, textAlign: 'right' }}>{cell(c, row[c.key])}</Text>
                </View>
              ))}
            </Card>
          ))}
          {r.rows.length > 60 && <Text style={{ color: colors.textSecondary, fontSize: 11 }}>Showing 60 of {r.rows.length}. The export has every row.</Text>}
          {r.rows.length > 0 && <Btn title="Export CSV" variant="secondary" loading={act.busy === 'csv'} onPress={exportCsv} />}
        </>
      )}
    </AdminScreen>
  );
}
