import React, { useState } from 'react';
import { Alert, Linking, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api/client';
import { AdminScreen, Btn, Card, Empty, Field, Notice, Pill, Row, SectionTitle, fmtDateTime, label, money, statusTone, useAction, useLoad } from '../../../src/admin/ui';
import { colors, spacing } from '../../../src/theme/tokens';

const OFFICE_TEL = 'tel:+442036171118';

/** An event booking: the quotation to accept, each vehicle's journey, change requests and cancelling journeys. */
export default function CustomerEventScreen() {
  const { reference } = useLocalSearchParams<{ reference: string }>();
  const q = useLoad(() => api.getEventBooking(String(reference)), [reference]);
  const act = useAction(() => q.reload());
  const [change, setChange] = useState('');
  const [showChange, setShowChange] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [showCancel, setShowCancel] = useState(false);
  const [reason, setReason] = useState('');
  const b: any = q.data;

  const revisions: any[] = b?.revisions || [];
  const current = revisions.find((r) => r.status === 'issued') || revisions.find((r) => r.status === 'accepted');
  const jobs: any[] = b?.jobs || [];
  const active = jobs.filter((j) => !j.isCancelled);
  const pendingChange = (b?.variations || []).some((v: any) => v.status === 'pending');
  const ev = b?.eventDetails || {};

  const accept = () =>
    Alert.alert('Accept the itinerary?', `This confirms the whole itinerary at ${money(current.total_gross_pence)}. If you would like something different, request a change instead.`, [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Accept and confirm', onPress: () => act.run('accept', () => api.acceptEventItinerary(b.id, current.revision_number), 'Itinerary accepted. Your event booking is now confirmed.') }
    ]);

  const cancelSelected = () =>
    Alert.alert('Cancel journeys?', `Cancel ${selected.length} journey(s)? This cannot be undone here. Our team confirms any cancellation charge with you.`, [
      { text: 'Keep them', style: 'cancel' },
      { text: 'Cancel journeys', style: 'destructive', onPress: () => act.run('cancel', async () => { await api.cancelEventJourneys(b.id, selected, reason.trim()); setSelected([]); setReason(''); setShowCancel(false); }, 'The selected journeys have been cancelled.') }
    ]);

  return (
    <AdminScreen title={ev.eventName || 'Event booking'} subtitle={String(reference || '')} back onRefresh={q.pull} refreshing={q.refreshing} loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      {b && (
        <>
          <Card>
            <Row k="Status" v={<Pill text={label(b.status)} tone={statusTone(b.status)} />} />
            <Row k="Dates" v={`${String(ev.startDate || '').slice(0, 10)}${ev.endDate && ev.endDate !== ev.startDate ? ` to ${String(ev.endDate).slice(0, 10)}` : ''}`} />
            <Row k="Organiser" v={ev.organiserName} />
            <Row k="Passengers (approx.)" v={String(ev.planningPassengerTotal ?? '-')} />
            <Btn title="Call the office" variant="secondary" small onPress={() => Linking.openURL(OFFICE_TEL)} />
          </Card>

          {b.status === 'requested' && !current && (
            <Notice type="success" text="We have your request. Our team is checking availability and will send you an itinerary and quotation to accept. Nothing is confirmed or charged yet." />
          )}

          {current && (
            <>
              <SectionTitle>Quotation, version {current.revision_number}</SectionTitle>
              <Card accent={current.status === 'issued' ? colors.gold : undefined}>
                {(current.items || []).map((it: any) => (
                  <Row key={it.id} k={`${it.description}${Number(it.quantity) > 1 ? ` x${it.quantity}` : ''}`} v={money(it.total_price_pence)} />
                ))}
                <Row k="Subtotal" v={money(current.total_net_pence)} />
                {Number(current.discount_pence) > 0 && <Row k="Discount" v={`-${money(current.discount_pence)}`} />}
                <Row k="VAT" v={money(current.tax_pence)} />
                <Row k="Total" v={money(current.total_gross_pence)} vColor={colors.gold} />
                {current.terms_snapshot?.paymentPolicy ? <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6 }}>Payment: {current.terms_snapshot.paymentPolicy}</Text> : null}
                {current.terms_snapshot?.cancellationPolicy ? <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>Cancellation: {current.terms_snapshot.cancellationPolicy}</Text> : null}
                {current.status === 'issued' ? <Btn title="Accept and confirm" loading={act.busy === 'accept'} onPress={accept} /> : <Pill text="Accepted" tone="good" />}
              </Card>
            </>
          )}

          <SectionTitle right={active.length > 0 && b.status !== 'cancelled' ? <Btn title={showCancel ? 'Close' : 'Cancel some'} small variant="secondary" onPress={() => setShowCancel(!showCancel)} /> : undefined}>
            Vehicles and journeys ({active.length})
          </SectionTitle>
          {jobs.map((j) => (
            <Card key={j.id} style={{ opacity: j.isCancelled ? 0.55 : 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ color: colors.white, fontWeight: '700', flexShrink: 1 }}>{j.sequence}. {j.vehicle?.name}</Text>
                {j.isCancelled ? <Pill text="cancelled" tone="bad" /> : j.assignedStatus === 'acknowledged' ? <Pill text="chauffeur confirmed" tone="good" /> : <Pill text="being arranged" tone="warn" />}
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Day {j.dayNumber} · {label(j.jobType)}</Text>
              <Row k="Pickup" v={`${j.pickupAddress}\n${fmtDateTime(j.pickupAt)}`} />
              <Row k="Drop-off" v={`${j.dropoffAddress}\n${fmtDateTime(j.dropoffAt)}`} />
              <Row k="Passengers" v={String(j.passengers)} />
              {showCancel && !j.isCancelled && j.serviceStatus !== 'completed' && (
                <Btn title={selected.includes(j.id) ? '☑ Selected to cancel' : '☐ Select to cancel'} small variant={selected.includes(j.id) ? 'danger' : 'secondary'} onPress={() => setSelected(selected.includes(j.id) ? selected.filter((x) => x !== j.id) : [...selected, j.id])} />
              )}
            </Card>
          ))}
          {showCancel && (
            <Card>
              <Field label="Why are you cancelling? *" value={reason} onChangeText={setReason} multiline />
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: spacing.sm }}>Cancellation charges, if any, follow the terms in your quotation.</Text>
              <Btn title={`Cancel ${selected.length || ''} selected`} variant="danger" loading={act.busy === 'cancel'} disabled={!selected.length || reason.trim().length < 3} onPress={cancelSelected} />
            </Card>
          )}

          <SectionTitle right={b.status !== 'cancelled' && current ? <Btn title={pendingChange ? 'Request being reviewed' : showChange ? 'Close' : 'Request a change'} small variant="secondary" disabled={pendingChange} onPress={() => setShowChange(!showChange)} /> : undefined}>Changes</SectionTitle>
          {showChange && !pendingChange && current && (
            <Card>
              <Field label="What would you like to change?" value={change} onChangeText={setChange} multiline placeholder="For example: add a vehicle on day 2, move the pickup to 08:00" />
              <Btn title="Send change request" loading={act.busy === 'change'} disabled={change.trim().length < 5} onPress={() => act.run('change', async () => { await api.requestEventChange(b.id, current.id, change.trim()); setChange(''); setShowChange(false); }, 'Your change request has been sent to our team.')} />
            </Card>
          )}
          {(b.variations || []).length === 0 && !showChange && <Empty text="No change requests. Your itinerary stays as quoted until you ask for something different." />}
          {(b.variations || []).map((v: any) => (
            <Card key={v.id}>
              <Text style={{ color: colors.white }}>{v.customer_reason}</Text>
              <Pill text={label(v.status)} tone={statusTone(v.status)} />
              {v.admin_review_notes ? <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>Our reply: {v.admin_review_notes}</Text> : null}
            </Card>
          ))}
        </>
      )}
    </AdminScreen>
  );
}
