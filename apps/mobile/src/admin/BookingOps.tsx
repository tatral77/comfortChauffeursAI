import React, { useCallback, useEffect, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { adminApi } from './adminApi';
import { Btn, Card, Chips, Empty, Field, Notice, Pill, PromptModal, Row, SectionTitle, label, money, useAction } from './ui';
import { londonToIso, isoToLondonParts } from './time';
import { ConversationCard } from '../components/ConversationCard';
import { colors, spacing } from '../theme/tokens';

/**
 * Everything a manager does with a booking after the quotation, on the phone: the vehicles and journeys (change, add,
 * cancel), messages with the chauffeur, waiting-time review, and payment requests. Each change asks for a reason.
 */
export function BookingOps({ bookingId, roles, onChanged }: { bookingId: string; roles: string[]; onChanged: () => void }) {
  const [w, setW] = useState<any | null>(null);
  const [pay, setPay] = useState<any | null>(null);
  const [err, setErr] = useState('');
  const act = useAction(() => { load(); onChanged(); });
  const canOps = roles.some((r) => ['admin', 'operations'].includes(r));
  const canCash = roles.some((r) => ['admin', 'finance'].includes(r));

  const [edit, setEdit] = useState<string | null>(null);
  const [f, setF] = useState({ pickup: '', dropoff: '', date: '', time: '', pax: '', notes: '', reason: '' });
  const [cancel, setCancel] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [slug, setSlug] = useState('');
  const [addReason, setAddReason] = useState('');
  const [chat, setChat] = useState<string>('');
  const [linkPounds, setLinkPounds] = useState('');
  const [cashPounds, setCashPounds] = useState('');
  const [cashRef, setCashRef] = useState('');
  const [dispute, setDispute] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([adminApi.waiting(bookingId), adminApi.paymentSources(bookingId).catch(() => null)]);
      setW(a);
      setPay(b);
      setChat((c) => c || a.jobs.find((j: any) => j.chauffeur)?.jobId || a.jobs[0]?.jobId || '');
      setErr('');
    } catch (e: any) {
      setErr(e?.message || 'Could not load.');
    }
  }, [bookingId]);
  useEffect(() => { load(); }, [load]);

  const startEdit = (j: any, p: any) => {
    setEdit(j.jobId);
    const parts = p?.pickupAt ? isoToLondonParts(p.pickupAt) : { date: '', time: '' };
    setF({ pickup: '', dropoff: '', date: parts.date, time: parts.time, pax: '', notes: '', reason: '' });
  };

  const saveEdit = (j: any) => {
    const body: Record<string, unknown> = { reason: f.reason };
    if (f.pickup.trim()) body.pickup_address = f.pickup.trim();
    if (f.dropoff.trim()) body.dropoff_address = f.dropoff.trim();
    if (f.pax.trim()) body.passengers = Number(f.pax);
    if (f.notes.trim()) body.notes = f.notes.trim();
    if (f.date.trim() && f.time.trim()) {
      const iso = londonToIso(f.date, f.time);
      if (!iso) { act.setNotice({ type: 'error', text: 'Enter the date as 2026-12-01 and the time as 14:30 (London time).' }); return; }
      body.pickup_at = iso;
    }
    return act.run('edit', async () => { const r = await adminApi.editJob(j.jobId, body); setEdit(null); return r; }, 'Journey changed. The chauffeur has been told and must confirm again if the time moved.');
  };

  const openAdd = async () => {
    setAdding(true);
    try { setVehicles((await adminApi.vehicleOptions()) || []); } catch { setVehicles([]); }
  };

  if (err) return <Notice type="error" text={err} />;
  if (!w) return null;
  const outstanding = pay?.outstanding?.outstandingPence;

  return (
    <>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}

      <SectionTitle right={canOps ? <Btn title="Add vehicle" small variant="secondary" onPress={openAdd} /> : undefined}>Vehicles and journeys</SectionTitle>
      {w.jobs.map((j: any, i: number) => (
        <Card key={j.jobId}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.white, fontWeight: '700' }}>Vehicle {i + 1}: {j.vehicle || 'Not set'}</Text>
            <Pill text={label(j.rideStatus || 'planned')} tone={j.rideStatus === 'completed' ? 'good' : j.rideStatus === 'cancelled' ? 'bad' : 'neutral'} />
          </View>
          <Row k="Chauffeur" v={j.chauffeur || 'Not assigned'} />
          {!!j.registration && <Row k="Car" v={j.registration} />}
          {canOps && edit !== j.jobId && !['completed', 'in_progress', 'passenger_onboard', 'arrived', 'en_route', 'cancelled'].includes(String(j.rideStatus)) && (
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Btn title="Change" small variant="secondary" onPress={() => startEdit(j, null)} />
              <Btn title="Cancel vehicle" small variant="danger" onPress={() => setCancel(j.jobId)} />
            </View>
          )}
          {edit === j.jobId && (
            <View style={{ gap: spacing.sm }}>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Fill in only what changes. Times are London time.</Text>
              <Field label="New pickup date (2026-12-01)" value={f.date} onChangeText={(x) => setF({ ...f, date: x })} />
              <Field label="New pickup time (14:30)" value={f.time} onChangeText={(x) => setF({ ...f, time: x })} />
              <Field label="New pickup address" value={f.pickup} onChangeText={(x) => setF({ ...f, pickup: x })} />
              <Field label="New drop-off address" value={f.dropoff} onChangeText={(x) => setF({ ...f, dropoff: x })} />
              <Field label="Passengers" value={f.pax} onChangeText={(x) => setF({ ...f, pax: x })} keyboardType="number-pad" />
              <Field label="Notes" value={f.notes} onChangeText={(x) => setF({ ...f, notes: x })} />
              <Field label="Why is it changing? *" value={f.reason} onChangeText={(x) => setF({ ...f, reason: x })} />
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Btn title="Save change" loading={act.busy === 'edit'} disabled={f.reason.trim().length < 5} onPress={() => saveEdit(j)} />
                <Btn title="Close" variant="secondary" onPress={() => setEdit(null)} />
              </View>
            </View>
          )}
        </Card>
      ))}
      {adding && (
        <Card>
          <Text style={{ color: colors.gold, fontWeight: '700' }}>Add another vehicle</Text>
          <Chips options={vehicles.slice(0, 12).map((v: any) => ({ value: v.slug, label: v.displayName || v.display_name || v.slug }))} value={slug} onChange={setSlug} />
          <Field label="Reason *" value={addReason} onChangeText={setAddReason} />
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>The journey is copied. The customer quotation does not include the new vehicle until you issue a revised one.</Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Btn title="Add" loading={act.busy === 'add'} disabled={!slug || addReason.trim().length < 5} onPress={() => act.run('add', async () => { await adminApi.addVehicle(bookingId, { vehicle_slug: slug, reason: addReason }); setAdding(false); setAddReason(''); }, 'Vehicle added.')} />
            <Btn title="Close" variant="secondary" onPress={() => setAdding(false)} />
          </View>
        </Card>
      )}

      {w.jobs.length > 1 && <Chips options={w.jobs.map((j: any, i: number) => ({ value: j.jobId, label: `Vehicle ${i + 1}` }))} value={chat} onChange={setChat} />}
      {!!chat && <ConversationCard jobId={chat} title="MESSAGES WITH THE CHAUFFEUR AND CUSTOMER" />}

      <SectionTitle>Waiting time</SectionTitle>
      {w.bookingTotals.sessions === 0 && <Empty text="No waiting recorded." />}
      {w.jobs.flatMap((j: any) => j.sessions.map((s: any) => ({ ...s, vehicle: j.vehicle }))).map((s: any) => (
        <Card key={s.id} accent={s.reviewFlag ? '#FBBF24' : undefined}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.white }}>{s.vehicle} • {Math.floor((s.durationSeconds || 0) / 60)} min</Text>
            <Pill text={label(s.status)} tone={['approved', 'adjusted'].includes(s.status) ? 'good' : s.status === 'disputed' ? 'bad' : 'warn'} />
          </View>
          <Row k="Customer charge" v={money(s.customerChargePence)} />
          <Row k="Chauffeur pay" v={money(s.supplierCompensationPence)} />
          {!!s.reviewFlag && <Text style={{ color: '#FBBF24', fontSize: 12 }}>Check: {s.reviewFlag}</Text>}
          {['ended', 'disputed'].includes(s.status) && canOps && (
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Btn title="Approve" small variant="good" loading={act.busy === `w${s.id}`} onPress={() => act.run(`w${s.id}`, () => adminApi.waitingDecision(s.id, 'approve'), 'Approved.')} />
              <Btn title="Dispute" small variant="secondary" onPress={() => setDispute(s.id)} />
            </View>
          )}
        </Card>
      ))}
      {w.bookingTotals.sessions > 0 && <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Booking total: {money(w.bookingTotals.customerChargeConfirmedPence)} confirmed, {money(w.bookingTotals.customerChargeAwaitingApprovalPence)} awaiting approval.</Text>}

      <SectionTitle>Payment</SectionTitle>
      {pay && (
        <Card>
          <Row k="Paid to the company" v={money(pay.totalPaidPence)} />
          <Row k="Refunded" v={money(pay.totalRefundedPence)} />
          <Row k="Still unpaid" v={outstanding == null ? 'No agreed fare yet' : money(outstanding)} vColor={outstanding ? '#FBBF24' : undefined} />
          {!!outstanding && (
            <>
              <Field label="Payment link amount (£, blank = all unpaid)" value={linkPounds} onChangeText={setLinkPounds} keyboardType="decimal-pad" />
              <Btn title="Create payment link" loading={act.busy === 'link'} onPress={() => act.run('link', async () => {
                const l = await adminApi.createPaymentLink({ booking_id: bookingId, amount_pence: linkPounds.trim() ? Math.round(Number(linkPounds) * 100) : undefined, idempotency_key: `m-${bookingId}-${linkPounds || 'all'}-${Date.now() >> 12}` });
                await Share.share({ message: `Pay securely for your Comfort Chauffeurs booking (valid until ${new Date(l.expiresAt).toLocaleDateString('en-GB')}): ${l.url.startsWith('http') ? l.url : `https://comfortchauffeur.com${l.url}`}` });
              }, 'Payment link created.')} />
              {canCash && (
                <>
                  <Field label="Cash received (£)" value={cashPounds} onChangeText={setCashPounds} keyboardType="decimal-pad" />
                  <Field label="Receipt reference" value={cashRef} onChangeText={setCashRef} />
                  <Btn title="Record cash" variant="secondary" disabled={!(Number(cashPounds) > 0)} loading={act.busy === 'cash'} onPress={() => act.run('cash', async () => { await adminApi.recordCash({ booking_id: bookingId, amount_pence: Math.round(Number(cashPounds) * 100), receipt_reference: cashRef || undefined, idempotency_key: `mc-${bookingId}-${Date.now()}` }); setCashPounds(''); setCashRef(''); }, 'Cash recorded and a receipt emailed.')} />
                </>
              )}
            </>
          )}
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Refunds are in More &gt; Refunds.</Text>
        </Card>
      )}

      <PromptModal visible={!!cancel} title="Cancel this vehicle?" message="The chauffeur and any supplier are told and the car is freed. Refunds and fees are handled separately." inputLabel="Reason" required confirmLabel="Cancel vehicle" danger onCancel={() => setCancel(null)}
        onConfirm={async (t) => { const id = cancel!; setCancel(null); await act.run('cancel', () => adminApi.cancelJob(id, t), 'Vehicle cancelled.'); }} />
      <PromptModal visible={!!dispute} title="Dispute this waiting time" inputLabel="Reason" required confirmLabel="Dispute" onCancel={() => setDispute(null)}
        onConfirm={async (t) => { const id = dispute!; setDispute(null); await act.run('dispute', () => adminApi.waitingDecision(id, 'dispute', { reason: t }), 'Marked disputed.'); }} />
    </>
  );
}
