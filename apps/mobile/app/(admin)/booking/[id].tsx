import React, { useState } from 'react';
import { Linking, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../../src/auth/AuthContext';
import { adminApi } from '../../../src/admin/adminApi';
import {
  AdminScreen, Btn, Card, Chips, Field, Notice, Pill, PromptModal, Row, SectionTitle,
  fmtDateTime, label, money, statusTone, useAction, useLoad
} from '../../../src/admin/ui';
import { colors, spacing } from '../../../src/theme/tokens';
import { BookingOps } from '../../../src/admin/BookingOps';

type Line = { description: string; amount: string; qty: string };

export default function AdminBookingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const canEdit = !!user?.roles?.some((r) => ['admin', 'operations'].includes(r));

  const b = useLoad(() => adminApi.booking(String(id)), [id]);
  const act = useAction(b.reload);

  const [notes, setNotes] = useState<string | null>(null);
  const [showQuote, setShowQuote] = useState(false);
  const [lines, setLines] = useState<Line[]>([{ description: 'Chauffeur service', amount: '', qty: '1' }]);
  const [inclusions, setInclusions] = useState('');
  const [msg, setMsg] = useState('');
  const [vis, setVis] = useState<'customer' | 'internal'>('customer');
  const [prompt, setPrompt] = useState<null | { kind: 'change' | 'cancel'; id: string; approve: boolean }>(null);

  const d = b.data;
  const job = d?.job || {};
  const noteValue = notes ?? d?.internalNotes ?? '';
  const flight = job.airportDetails && typeof job.airportDetails === 'object' ? job.airportDetails : null;

  const createQuote = () => {
    const parsed = lines
      .filter((l) => l.description.trim() && parseFloat(l.amount) > 0)
      .map((l) => ({ lineType: 'base_rate' as const, description: l.description.trim(), unitPricePence: Math.round(parseFloat(l.amount) * 100), quantity: Math.max(1, parseInt(l.qty || '1', 10) || 1) }));
    if (parsed.length === 0) {
      act.setNotice({ type: 'error', text: 'Add at least one line with a description and an amount.' });
      return;
    }
    return act.run(
      'quote',
      async () => {
        await adminApi.createDraftQuote({
          bookingId: d.id,
          currency: 'GBP',
          lines: parsed,
          inclusions: inclusions.split('\n').map((x) => x.trim()).filter(Boolean),
          expiresInHours: 72
        });
        setShowQuote(false);
        setLines([{ description: 'Chauffeur service', amount: '', qty: '1' }]);
        setInclusions('');
      },
      'Draft quotation created. Issue it to send it to the client.'
    );
  };

  return (
    <AdminScreen title={d?.publicReference || 'Booking'} subtitle={d ? label(d.status) : undefined} back loading={b.loading && !d} error={b.error} onRetry={b.reload} onRefresh={b.pull} refreshing={b.refreshing}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      {d && (
        <>
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: colors.white, fontSize: 18 }}>{d.bookerName}</Text>
              <Pill text={label(d.status)} tone={statusTone(d.status)} />
            </View>
            <Row k="Email" v={d.bookerEmail} />
            <Row k="Phone" v={d.bookerPhone} />
            {!d.isPassengerBooker && <Row k="Passenger" v={[d.passengerName, d.passengerPhone].filter(Boolean).join(' · ')} />}
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
              {d.bookerPhone ? <Btn title="Call" small variant="secondary" onPress={() => Linking.openURL(`tel:${String(d.bookerPhone).replace(/\s+/g, '')}`)} /> : null}
              {d.bookerEmail ? <Btn title="Email" small variant="secondary" onPress={() => Linking.openURL(`mailto:${d.bookerEmail}`)} /> : null}
            </View>
          </Card>

          {d.payment && (() => {
            const p = d.payment;
            const paid = p.status === 'paid';
            const part = p.status === 'part_paid';
            const refunded = p.status === 'refunded' || p.status === 'part_refunded';
            const methodLabel: Record<string, string> = { card: 'Pay by card now', link: 'Payment link emailed', cash: 'Cash to the chauffeur', later: 'Pay later', bank_transfer: 'Bank transfer' };
            return (
              <>
                <SectionTitle>Payment</SectionTitle>
                <Card accent={paid ? '#16A34A' : '#FBBF24'}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ color: colors.white, fontSize: 16 }}>{paid ? 'Payment received' : part ? 'Part paid' : refunded ? 'Refunded' : 'Payment pending'}</Text>
                    <Pill text={label(p.status)} tone={paid ? 'good' : 'warn'} />
                  </View>
                  <Row k="Method chosen" v={p.method ? (paid && p.method === 'card' ? 'Paid by card' : methodLabel[p.method] || p.method) : 'Customer has not chosen yet'} />
                  <Row k="Chosen on" v={p.methodChosenAt ? fmtDateTime(p.methodChosenAt) : undefined} />
                  <Row k="Fare (incl. VAT)" v={p.farePence != null ? money(p.farePence) : 'Not priced yet'} />
                  <Row k="Received" v={money(p.paidPence || 0)} />
                  {!paid && p.farePence != null && <Row k="Still to pay" v={money(Math.max(0, p.farePence - (p.paidPence || 0)))} />}
                  <Row k="Paid on" v={p.paidAt ? fmtDateTime(p.paidAt) : undefined} />
                  {!paid && p.linkStatus === 'active' && <Row k="Card link" v={`Open until ${fmtDateTime(p.linkExpiresAt)}`} />}
                  {!paid && !!p.linkStatus && p.linkStatus !== 'active' && <Row k="Card link" v={label(p.linkStatus)} />}
                </Card>
              </>
            );
          })()}

          <SectionTitle>Journey</SectionTitle>
          <Card>
            <Row k="Service" v={label(job.serviceType)} />
            <Row k="Vehicle" v={job.vehicleName} />
            <Row k="Pickup" v={job.pickupAddress} />
            <Row k="Pickup time" v={fmtDateTime(job.pickupAt)} />
            <Row k="Drop-off" v={job.dropoffAddress} />
            <Row k="Drop-off time" v={job.requestedDropoffAt ? fmtDateTime(job.requestedDropoffAt) : undefined} />
            <Row k="Passengers" v={job.passengers !== undefined ? String(job.passengers) : undefined} />
            <Row k="Luggage" v={`${job.largeSuitcases || 0} large, ${job.cabinBags || 0} cabin`} />
            {flight && <Row k="Flight" v={[flight.airline, flight.flightNumber, flight.airport, flight.terminal].filter(Boolean).join(' ')} />}
            {flight?.signboardName ? <Row k="Signboard" v={flight.signboardName} /> : null}
            <Row k="Notes" v={job.notes} />
            {Array.isArray(job.reviewFlags) && job.reviewFlags.length > 0 && <Row k="Review flags" v={job.reviewFlags.map(label).join(', ')} vColor="#FBBF24" />}
          </Card>

          <SectionTitle>Internal notes</SectionTitle>
          <Card>
            <Field label="Visible to staff only" value={noteValue} onChangeText={setNotes} multiline editable={canEdit} />
            {canEdit && (
              <Btn title="Save notes" small loading={act.busy === 'notes'} disabled={notes === null} onPress={() => act.run('notes', () => adminApi.saveNotes(d.id, noteValue), 'Notes saved.')} />
            )}
          </Card>

          <SectionTitle right={canEdit ? <Btn title={showQuote ? 'Close' : 'New quote'} small variant="secondary" onPress={() => setShowQuote((v) => !v)} /> : undefined}>
            Quotations
          </SectionTitle>
          {showQuote && (
            <Card>
              {lines.map((l, i) => (
                <View key={i} style={{ gap: 4 }}>
                  <Field label={`Line ${i + 1}`} value={l.description} onChangeText={(t) => setLines((c) => c.map((x, k) => (k === i ? { ...x, description: t } : x)))} placeholder="Description" />
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <View style={{ flex: 2 }}>
                      <Field label="Price each (£)" value={l.amount} keyboardType="decimal-pad" onChangeText={(t) => setLines((c) => c.map((x, k) => (k === i ? { ...x, amount: t } : x)))} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Field label="Qty" value={l.qty} keyboardType="number-pad" onChangeText={(t) => setLines((c) => c.map((x, k) => (k === i ? { ...x, qty: t } : x)))} />
                    </View>
                  </View>
                </View>
              ))}
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Btn title="+ Add line" small variant="secondary" disabled={lines.length >= 6} onPress={() => setLines((c) => [...c, { description: '', amount: '', qty: '1' }])} />
                {lines.length > 1 && <Btn title="Remove last" small variant="secondary" onPress={() => setLines((c) => c.slice(0, -1))} />}
              </View>
              <Field label="Included (one per line, optional)" value={inclusions} onChangeText={setInclusions} multiline />
              <Btn title="Create draft quotation" loading={act.busy === 'quote'} onPress={createQuote} />
            </Card>
          )}
          {(d.quotes || []).length === 0 && !showQuote && <Text style={{ color: colors.textSecondary }}>No quotations yet.</Text>}
          {(d.quotes || []).map((q: any) => (
            <Card key={q.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.white }}>Version {q.version_number}</Text>
                <Pill text={label(q.status)} tone={statusTone(q.status)} />
              </View>
              <Row k="Total" v={money(q.total_pence)} />
              <Row k="Valid until" v={q.expires_at ? fmtDateTime(q.expires_at) : undefined} />
              {canEdit && q.status === 'draft' && <Btn title="Issue to client" small loading={act.busy === `i${q.id}`} onPress={() => act.run(`i${q.id}`, () => adminApi.issueQuote(q.id), 'Quotation issued and emailed to the client.')} />}
              {canEdit && q.status === 'issued' && <Btn title="Re-send email" small variant="secondary" loading={act.busy === `s${q.id}`} onPress={() => act.run(`s${q.id}`, () => adminApi.sendQuoteEmail(q.id), 'Quotation email sent again.')} />}
            </Card>
          ))}

          {(d.changeRequests || []).length > 0 && <SectionTitle>Change requests</SectionTitle>}
          {(d.changeRequests || []).map((c: any) => (
            <Card key={c.id} accent={c.status === 'pending' ? '#FBBF24' : undefined}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.white }}>{label(c.request_type)}</Text>
                <Pill text={label(c.status)} tone={statusTone(c.status)} />
              </View>
              <Text style={{ color: colors.textSecondary }}>{c.details}</Text>
              <Row k="Staff notes" v={c.staff_notes} />
              {canEdit && c.status === 'pending' && (
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <Btn title="Approve" small variant="good" onPress={() => setPrompt({ kind: 'change', id: c.id, approve: true })} />
                  <Btn title="Reject" small variant="danger" onPress={() => setPrompt({ kind: 'change', id: c.id, approve: false })} />
                </View>
              )}
            </Card>
          ))}

          {(d.cancellationRequests || []).length > 0 && <SectionTitle>Cancellation requests</SectionTitle>}
          {(d.cancellationRequests || []).map((c: any) => (
            <Card key={c.id} accent={c.status === 'pending' ? '#F87171' : undefined}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.white }}>Cancellation</Text>
                <Pill text={label(c.status)} tone={statusTone(c.status)} />
              </View>
              <Text style={{ color: colors.textSecondary }}>{c.reason}</Text>
              {c.cancellation_fee_pence ? <Row k="Fee" v={money(c.cancellation_fee_pence)} /> : null}
              <Row k="Staff notes" v={c.staff_notes} />
              {canEdit && c.status === 'pending' && (
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <Btn title="Approve" small variant="good" onPress={() => setPrompt({ kind: 'cancel', id: c.id, approve: true })} />
                  <Btn title="Reject" small variant="danger" onPress={() => setPrompt({ kind: 'cancel', id: c.id, approve: false })} />
                </View>
              )}
            </Card>
          ))}

          <SectionTitle>Messages</SectionTitle>
          {(d.messages || []).length === 0 && <Text style={{ color: colors.textSecondary }}>No messages yet.</Text>}
          {(d.messages || []).map((m: any) => (
            <Card key={m.id} accent={m.visibility === 'internal' ? '#A78BFA' : undefined}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.gold, fontWeight: '700' }}>{m.sender_name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 11 }}>{m.visibility === 'internal' ? 'Internal · ' : ''}{fmtDateTime(m.created_at)}</Text>
              </View>
              <Text style={{ color: colors.white }}>{m.message}</Text>
            </Card>
          ))}
          <Card>
            <Chips options={[{ value: 'customer', label: 'Reply to client' }, { value: 'internal', label: 'Internal note' }]} value={vis} onChange={setVis} />
            <Field label="Message" value={msg} onChangeText={setMsg} multiline />
            <Btn
              title={vis === 'customer' ? 'Send to client' : 'Add internal note'}
              loading={act.busy === 'msg'}
              disabled={!msg.trim()}
              onPress={() => act.run('msg', async () => { await adminApi.sendMessage(d.id, msg.trim(), vis); setMsg(''); }, vis === 'customer' ? 'Message sent. The client is notified.' : 'Internal note added.')}
            />
          </Card>

          <BookingOps bookingId={d.id} roles={user?.roles || []} onChanged={b.reload} />
        </>
      )}

      <PromptModal
        visible={!!prompt}
        title={prompt ? `${prompt.approve ? 'Approve' : 'Reject'} ${prompt.kind === 'change' ? 'change' : 'cancellation'} request` : ''}
        message={prompt?.kind === 'cancel' && prompt.approve ? 'Add a note for the client. Any cancellation fee must be agreed separately.' : 'Add a note for the client (optional).'}
        inputLabel="Note"
        confirmLabel={prompt?.approve ? 'Approve' : 'Reject'}
        danger={!!prompt && !prompt.approve}
        onCancel={() => setPrompt(null)}
        onConfirm={async (text) => {
          const p = prompt!;
          setPrompt(null);
          await act.run(
            `r${p.id}`,
            () => (p.kind === 'change' ? adminApi.reviewChange(p.id, p.approve, text || undefined) : adminApi.reviewCancellation(p.id, p.approve, text || undefined)),
            `Request ${p.approve ? 'approved' : 'rejected'}.`
          );
        }}
      />
    </AdminScreen>
  );
}
