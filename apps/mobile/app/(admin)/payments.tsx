import React, { useState } from 'react';
import { Share, Text, View } from 'react-native';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Chips, Empty, Field, Notice, Pill, PromptModal, Row, SearchField, SectionTitle, fmtDateTime, label, money, statusTone, useAction, useLoad } from '../../src/admin/ui';
import { WEB_BASE_URL } from '../../src/components/FareCard';
import { colors, spacing } from '../../src/theme/tokens';

/** Card payment links: send one for the amount still owed on a booking, share it again, or cancel it. */
export default function AdminPaymentLinksScreen() {
  const list = useLoad(() => adminApi.paymentLinks());
  const act = useAction(() => list.reload());
  const [tab, setTab] = useState<'links' | 'new'>('links');
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<any[]>([]);
  const [booking, setBooking] = useState<any | null>(null);
  const [pounds, setPounds] = useState('');
  const [cancel, setCancel] = useState<string | null>(null);

  const find = async (t: string) => {
    setSearch(t);
    if (t.trim().length < 3) return setFound([]);
    try { setFound((await adminApi.bookings(undefined, t.trim())).slice(0, 6)); } catch { setFound([]); }
  };
  const share = (l: any) => Share.share({ message: `Pay securely for your chauffeur booking: ${WEB_BASE_URL}${l.url}` });
  const create = () => act.run('new', async () => {
    const amount = pounds.trim() ? Math.round(Number(pounds) * 100) : undefined;
    if (amount !== undefined && !(amount > 0)) throw new Error('Enter a valid amount, or leave it empty for the full balance.');
    const l = await adminApi.createPaymentLink({ booking_id: booking.id, ...(amount ? { amount_pence: amount } : {}) });
    setBooking(null); setSearch(''); setFound([]); setPounds(''); setTab('links');
    await share(l);
  }, 'Payment link created.');

  return (
    <AdminScreen title="Payment links" subtitle="Card links sent to customers" back onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      <Chips options={[{ value: 'links', label: 'Links' }, { value: 'new', label: 'New link' }]} value={tab} onChange={setTab} />
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}

      {tab === 'new' && (
        <Card>
          <SectionTitle>Create a link</SectionTitle>
          {!booking ? (
            <>
              <SearchField placeholder="Booking reference or name" value={search} onChangeText={find} />
              {found.map((b: any) => (
                <Card key={b.id} onPress={() => setBooking(b)}>
                  <Text style={{ color: colors.gold, fontWeight: '700' }}>{b.publicReference || b.reference}</Text>
                  <Row k="Client" v={b.bookerName || b.customerName || '—'} />
                </Card>
              ))}
            </>
          ) : (
            <>
              <Row k="Booking" v={booking.publicReference || booking.reference} />
              <Field label="Amount in £ (empty = full balance)" keyboardType="decimal-pad" value={pounds} onChangeText={setPounds} />
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Btn title="Create and share" loading={act.busy === 'new'} onPress={create} />
                <Btn title="Change" variant="secondary" onPress={() => setBooking(null)} />
              </View>
            </>
          )}
        </Card>
      )}

      {tab === 'links' && (
        <>
          {!list.loading && (list.data || []).length === 0 && <Empty text="No payment links yet." />}
          {(list.data || []).slice(0, 60).map((l: any) => (
            <Card key={l.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: colors.gold, fontWeight: '700' }}>{l.bookingReference || label(l.purpose)}</Text>
                <Pill text={label(l.status)} tone={statusTone(l.status)} />
              </View>
              <Row k="Amount" v={money(l.amountPence)} />
              <Row k={l.paidAt ? 'Paid' : 'Expires'} v={fmtDateTime(l.paidAt || l.expiresAt)} />
              {l.status === 'active' && (
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <Btn title="Share link" small onPress={() => share(l)} />
                  <Btn title="Cancel" small variant="danger" loading={act.busy === l.id} onPress={() => setCancel(l.id)} />
                </View>
              )}
            </Card>
          ))}
        </>
      )}

      <PromptModal visible={!!cancel} title="Cancel this link?" inputLabel="Reason" required confirmLabel="Cancel link" danger onCancel={() => setCancel(null)}
        onConfirm={async (t) => { const id = cancel!; setCancel(null); await act.run(id, () => adminApi.cancelPaymentLink(id, t), 'Link cancelled.'); }} />
    </AdminScreen>
  );
}
