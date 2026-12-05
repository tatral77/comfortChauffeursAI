import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Chips, Empty, Field, Notice, Pill, PromptModal, Row, SectionTitle, fmtDateTime, label, money, statusTone, useAction, useLoad } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

type Mode = 'assign' | 'reassign';

export default function AdminDispatchScreen() {
  const dispatch = useLoad(() => adminApi.dispatch());
  const act = useAction(dispatch.reload);
  const d = dispatch.data;

  const router = useRouter();
  const board = useLoad(() => adminApi.board());
  const opps = useLoad(() => adminApi.opportunities('open'));
  const [tab, setTab] = useState<'unassigned' | 'scheduled' | 'live' | 'chauffeurs' | 'offered' | 'tasks'>('unassigned');
  const [pub, setPub] = useState<string | null>(null);
  const [groups, setGroups] = useState<any[]>([]);
  const [pf, setPf] = useState({ mode: 'fixed_rate', groups: [] as string[], pounds: '', hours: '6', method: 'admin_approval', instructions: '', cong: false, park: false, toll: false });
  const [cmp, setCmp] = useState<Record<string, any>>({});
  const [award, setAward] = useState<null | { oppId: string; qid: string; name: string; counter: boolean; rate: number }>(null);
  const [awardRate, setAwardRate] = useState('');
  const [withdraw, setWithdraw] = useState<string | null>(null);
  const [unavail, setUnavail] = useState<string | null>(null);
  const [open, setOpen] = useState<{ jobId: string; mode: Mode } | null>(null);
  const [chauffeur, setChauffeur] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [reason, setReason] = useState('');
  const [override, setOverride] = useState('');
  const [eligible, setEligible] = useState<any | null>(null);
  const [eligibleError, setEligibleError] = useState('');
  const [release, setRelease] = useState<string | null>(null);

  const chauffeurs = (d?.chauffeurs || []).filter((c: any) => (c.employment_status || 'active') === 'active' && (c.account_status || 'active') === 'active');
  const vehicles = (d?.vehicles || []).filter((v: any) => v.operating_status === 'active');
  const unassigned = d?.unassigned_jobs || [];
  const scheduled = d?.timeline_jobs || [];
  const tasks = (d?.escalation_tasks || []).filter((t: any) => t.status !== 'resolved');

  const openPublish = async (jobId: string) => {
    setPub(jobId);
    setPf({ mode: 'fixed_rate', groups: [], pounds: '', hours: '6', method: 'admin_approval', instructions: '', cong: false, park: false, toll: false });
    try { setGroups((await adminApi.groups()).filter((g: any) => g.is_active)); } catch { setGroups([]); }
  };

  const submitPublish = () =>
    act.run(
      'publish',
      async () => {
        const pence = pf.pounds.trim() ? Math.round(Number(pf.pounds) * 100) : undefined;
        await adminApi.publish(pub!, {
          mode: pf.mode,
          group_ids: pf.groups.length ? pf.groups : undefined,
          include_congestion_charge: pf.cong,
          include_parking: pf.park,
          include_tolls: pf.toll,
          offered_supplier_price_pence: pf.mode === 'fixed_rate' ? pence : undefined,
          target_price_pence: pf.mode === 'target_price' ? pence : undefined,
          quotation_deadline: pf.mode === 'fixed_rate' ? undefined : new Date(Date.now() + Number(pf.hours || 6) * 3600000).toISOString(),
          acceptance_method: pf.mode === 'fixed_rate' ? pf.method : 'admin_approval',
          instructions: pf.instructions.trim() || undefined
        });
        setPub(null);
        opps.reload();
      },
      'Published to suppliers. Customer details stay hidden until you award it.'
    );

  const compare = async (id: string) => {
    try { setCmp({ ...cmp, [id]: await adminApi.comparison(id) }); } catch (e: any) { act.setNotice({ type: 'error', text: e?.message || 'Could not load the comparison.' }); }
  };

  const startPanel = (jobId: string, mode: Mode) => {
    setOpen({ jobId, mode });
    setChauffeur('');
    setVehicle('');
    setReason('');
    setOverride('');
    setEligible(null);
    setEligibleError('');
  };

  // Who can actually take the job: preferred first, then free, then those with a conflict.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    adminApi
      .eligible(open.jobId)
      .then((e) => {
        if (!alive) return;
        setEligible(e);
        const first = e.chauffeurs.find((c: any) => c.eligible) || e.chauffeurs[0];
        if (first) {
          setChauffeur(first.chauffeur_id);
          setVehicle(first.suggested_vehicle_id || e.vehicles.find((v: any) => v.eligible)?.id || '');
        }
      })
      .catch((err: any) => alive && setEligibleError(err?.message || 'Could not check who is free.'));
    return () => {
      alive = false;
    };
  }, [open?.jobId, open?.mode]);

  const pick = eligible?.chauffeurs?.find((c: any) => c.chauffeur_id === chauffeur);
  const pickVehicle = eligible?.vehicles?.find((v: any) => v.id === vehicle);
  const problems = [...(pick?.issues || []), ...(pickVehicle?.issues || [])];
  const hardStop = problems.some((i: any) => !i.overridable);
  const needsOverride = problems.length > 0 && !hardStop;

  const panel = (jobId: string, mode: Mode) => (
    <View style={{ gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.charcoalBorder, paddingTop: spacing.md }}>
      <Text style={{ color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>CHAUFFEUR (PREFERRED AND FREE FIRST)</Text>
      {eligibleError ? <Text style={{ color: '#F87171' }}>{eligibleError}</Text> : !eligible ? <Text style={{ color: colors.textSecondary }}>Checking who is free...</Text> : eligible.chauffeurs.length === 0 ? (
        <Text style={{ color: colors.textSecondary }}>No chauffeurs found.</Text>
      ) : (
        <Chips
          options={eligible.chauffeurs.map((c: any) => ({
            value: c.chauffeur_id,
            label: `${c.preferred ? '★ ' : ''}${c.callsign}${c.eligible ? '' : c.can_override ? ' (conflict)' : ' (not eligible)'}`
          }))}
          value={chauffeur}
          onChange={(id: string) => {
            setChauffeur(id);
            const c = eligible.chauffeurs.find((x: any) => x.chauffeur_id === id);
            if (c?.suggested_vehicle_id) setVehicle(c.suggested_vehicle_id);
          }}
        />
      )}
      <Text style={{ color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>VEHICLE</Text>
      {eligible && (
        <Chips
          options={eligible.vehicles.map((v: any) => ({ value: v.id, label: `${v.registration_plate}${v.eligible ? '' : ' (issue)'}` }))}
          value={vehicle}
          onChange={setVehicle}
        />
      )}
      {problems.map((i: any) => (
        <Text key={i.code} style={{ color: i.overridable ? '#FBBF24' : '#F87171', fontSize: 12 }}>{i.message}</Text>
      ))}
      {pick?.outside_working_hours && <Text style={{ color: '#FBBF24', fontSize: 12 }}>Outside their usual working hours.</Text>}
      {hardStop && <Text style={{ color: '#F87171', fontSize: 12 }}>This choice cannot be assigned and cannot be overridden.</Text>}
      {needsOverride && (
        <Field label="Administrator override: why is this acceptable? *" value={override} onChangeText={setOverride} multiline />
      )}
      <Field label={mode === 'reassign' ? 'Reason for the change *' : 'Note for the chauffeur (optional)'} value={reason} onChangeText={setReason} multiline />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Btn
          title={mode === 'reassign' ? 'Reassign' : 'Assign'}
          loading={act.busy === `a${jobId}`}
          disabled={!chauffeur || !vehicle || hardStop || (needsOverride && override.trim().length < 5) || (mode === 'reassign' && !reason.trim())}
          onPress={() =>
            act.run(
              `a${jobId}`,
              async () => {
                const ov = needsOverride ? override.trim() : undefined;
                if (mode === 'assign') await adminApi.assign({ job_id: jobId, vehicle_id: vehicle, chauffeur_id: chauffeur, notes: reason.trim() || undefined, override_reason: ov });
                else await adminApi.reassign(jobId, { new_vehicle_id: vehicle, new_chauffeur_id: chauffeur, reason: reason.trim(), override_reason: ov });
                setOpen(null);
              },
              mode === 'assign' ? 'Job assigned. The chauffeur has been asked to confirm.' : 'Job reassigned. Both chauffeurs have been notified.'
            )
          }
        />
        <Btn title="Cancel" variant="secondary" onPress={() => setOpen(null)} />
      </View>
    </View>
  );

  return (
    <AdminScreen title="Dispatch" subtitle="Allocate chauffeurs and vehicles" onRefresh={() => { dispatch.pull(); board.reload(); opps.reload(); }} refreshing={dispatch.refreshing} loading={dispatch.loading && !d} error={dispatch.error} onRetry={dispatch.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <Chips
        options={[
          { value: 'unassigned', label: `Unassigned (${unassigned.length})` },
          { value: 'scheduled', label: `Scheduled (${scheduled.length})` },
          { value: 'live', label: `Live (${(board.data?.in_progress || []).length})` },
          { value: 'offered', label: `Offered (${(opps.data || []).length})` },
          { value: 'chauffeurs', label: 'Chauffeurs' },
          { value: 'tasks', label: `Escalations (${tasks.length})` }
        ]}
        value={tab}
        onChange={setTab}
      />

      {d && tab === 'unassigned' && (
        <>
          {unassigned.length === 0 && <Empty text="Every job has a chauffeur." />}
          {unassigned.slice(0, 40).map((j: any) => (
            <Card key={j.id} accent={j.dispatch_state === 'reassignment_required' ? '#F87171' : '#FBBF24'}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.gold, fontWeight: '700' }}>{j.booking_reference}</Text>
                <Text style={{ color: colors.white }}>{fmtDateTime(j.pickup_at)}</Text>
              </View>
              {j.dispatch_state === 'offered_externally' && (
                <Text style={{ color: '#38BDF8', fontWeight: '700', fontSize: 12 }}>Offered to suppliers. Approve or withdraw it on the website (Supplier Marketplace).</Text>
              )}
              {j.dispatch_state === 'reassignment_required' && (
                <Text style={{ color: '#F87171', fontWeight: '700', fontSize: 12 }}>Declined or not acknowledged: choose another chauffeur.</Text>
              )}
              <Text style={{ color: colors.white }}>{j.booker_name}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }} numberOfLines={2}>{j.pickup_address} to {j.dropoff_address}</Text>
              <Row k="Vehicle asked for" v={j.requested_vehicle_name} />
              <Row k="Passengers" v={String(j.passengers)} />
              {open !== null && open.jobId === j.id && open.mode === 'assign' ? panel(j.id, 'assign') : (
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <Btn title="Assign chauffeur" small onPress={() => startPanel(j.id, 'assign')} />
                  <Btn title="Publish to suppliers" small variant="secondary" onPress={() => openPublish(j.id)} />
                </View>
              )}
              {pub === j.id && (
                <View style={{ gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.charcoalBorder, paddingTop: spacing.md }}>
                  <Text style={{ color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>HOW SUPPLIERS RESPOND</Text>
                  <Chips options={[{ value: 'fixed_rate', label: 'Fixed rate' }, { value: 'request_for_quotation', label: 'Ask for quotes' }, { value: 'target_price', label: 'Target price' }]} value={pf.mode} onChange={(v) => setPf({ ...pf, mode: v })} />
                  <Text style={{ color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>VEHICLE MODEL GROUPS (TAP TO SELECT, NONE = BEST MATCH)</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                    {groups.map((g: any) => {
                      const on = pf.groups.includes(g.id);
                      return (
                        <Btn key={g.id} title={`${on ? '✓ ' : ''}${g.name}`} small variant={on ? 'good' : 'secondary'} onPress={() => setPf({ ...pf, groups: on ? pf.groups.filter((x) => x !== g.id) : [...pf.groups, g.id] })} />
                      );
                    })}
                  </View>
                  <Text style={{ color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>INCLUDED IN CHAUFFEUR RATE</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                    <Btn title={`${pf.cong ? '✓ ' : ''}Congestion charge`} small variant={pf.cong ? 'good' : 'secondary'} onPress={() => setPf({ ...pf, cong: !pf.cong })} />
                    <Btn title={`${pf.park ? '✓ ' : ''}Parking fees`} small variant={pf.park ? 'good' : 'secondary'} onPress={() => setPf({ ...pf, park: !pf.park })} />
                    <Btn title={`${pf.toll ? '✓ ' : ''}Tolls`} small variant={pf.toll ? 'good' : 'secondary'} onPress={() => setPf({ ...pf, toll: !pf.toll })} />
                  </View>
                  {pf.mode !== 'request_for_quotation' && <Field label={pf.mode === 'fixed_rate' ? 'Price you will pay (£) *' : 'Target price (£) *'} value={pf.pounds} onChangeText={(v) => setPf({ ...pf, pounds: v })} keyboardType="decimal-pad" />}
                  {pf.mode !== 'fixed_rate' && <Field label="Quotes close in (hours)" value={pf.hours} onChangeText={(v) => setPf({ ...pf, hours: v })} keyboardType="number-pad" />}
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Favourite chauffeurs see this job for the first 30 minutes; everyone else with a fitting approved vehicle sees it after that.</Text>
                  {pf.mode === 'fixed_rate' && <Chips options={[{ value: 'admin_approval', label: 'I approve who gets it' }, { value: 'first_accept', label: 'First to accept wins' }]} value={pf.method} onChange={(v) => setPf({ ...pf, method: v })} />}
                  <Field label="Instructions suppliers may see (no customer details)" value={pf.instructions} onChangeText={(v) => setPf({ ...pf, instructions: v })} multiline />
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <Btn title="Publish" loading={act.busy === 'publish'} disabled={pf.mode !== 'request_for_quotation' && !(Number(pf.pounds) > 0)} onPress={submitPublish} />
                    <Btn title="Cancel" variant="secondary" onPress={() => setPub(null)} />
                  </View>
                </View>
              )}
            </Card>
          ))}
          {unassigned.length > 40 && <Text style={{ color: colors.textSecondary, textAlign: 'center' }}>Showing the 40 soonest of {unassigned.length}.</Text>}
        </>
      )}

      {d && tab === 'scheduled' && (
        <>
          {scheduled.length === 0 && <Empty text="No scheduled jobs." />}
          {scheduled.slice(0, 40).map((j: any) => (
            <Card key={j.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.gold, fontWeight: '700' }}>{j.booking_reference}</Text>
                <Pill text={label(j.service_status || j.assigned_status)} tone={statusTone(j.service_status || j.assigned_status)} />
              </View>
              <Row k="Pickup" v={fmtDateTime(j.pickup_at)} />
              <Text style={{ color: colors.textSecondary, fontSize: 12 }} numberOfLines={2}>{j.pickup_address} to {j.dropoff_address}</Text>
              <Row k="Chauffeur" v={j.chauffeur_callsign} />
              <Row k="Reply" v={j.assignment_status === 'acknowledged' ? 'Acknowledged' : j.acknowledgement_due_at ? `Awaiting, due ${fmtDateTime(j.acknowledgement_due_at)}` : '-'} />
              <Row k="Vehicle" v={[j.registration_plate, j.vehicle_make, j.vehicle_model].filter(Boolean).join(' ')} />
              {open !== null && open.jobId === j.id && open.mode === 'reassign' ? (
                panel(j.id, 'reassign')
              ) : (
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <Btn title="Reassign" small variant="secondary" onPress={() => startPanel(j.id, 'reassign')} />
                  <Btn title="Release" small variant="danger" onPress={() => setRelease(j.id)} />
                </View>
              )}
            </Card>
          ))}
        </>
      )}

      {tab === 'live' && (
        <>
          {(board.data?.in_progress || []).length === 0 && <Empty text="No journeys in progress right now." />}
          {(board.data?.in_progress || []).map((j: any) => (
            <Card key={j.id} accent="#38BDF8" onPress={() => router.push(`/(admin)/booking/${j.booking_id}` as any)}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.gold, fontWeight: '700' }}>{j.booking_reference}</Text>
                <Pill text={label(j.service_status)} tone="good" />
              </View>
              <Row k="Chauffeur" v={j.chauffeur_callsign || j.supplier_name || '-'} />
              <Row k="Pickup" v={fmtDateTime(j.pickup_at)} />
              <Text style={{ color: colors.textSecondary, fontSize: 12 }} numberOfLines={2}>{j.pickup_address} to {j.dropoff_address}</Text>
            </Card>
          ))}
          <SectionTitle>Awaiting a reply from the chauffeur</SectionTitle>
          {(board.data?.assigned || []).filter((j: any) => j.assignment_status === 'assigned').length === 0 && <Empty text="Everyone has confirmed." />}
          {(board.data?.assigned || []).filter((j: any) => j.assignment_status === 'assigned').map((j: any) => (
            <Card key={j.id} accent="#FBBF24" onPress={() => router.push(`/(admin)/booking/${j.booking_id}` as any)}>
              <Text style={{ color: colors.gold, fontWeight: '700' }}>{j.booking_reference} • {j.chauffeur_callsign}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Due {j.acknowledgement_due_at ? fmtDateTime(j.acknowledgement_due_at) : '-'} • pickup {fmtDateTime(j.pickup_at)}</Text>
            </Card>
          ))}
          <Btn title="Refresh" variant="secondary" onPress={() => board.reload()} />
        </>
      )}

      {tab === 'chauffeurs' && (
        <>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>The status shows what each chauffeur is doing from their assigned jobs; the button pauses or allows new work. Jobs are only offered to chauffeurs who are free, in date and not on leave.</Text>
          {(d?.chauffeurs || []).map((c: any) => (
            <Card key={c.id} accent={c.availability_status === 'unavailable' ? '#FBBF24' : '#34D399'}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.white, fontWeight: '700' }}>{c.callsign} <Text style={{ color: colors.textSecondary, fontWeight: '400' }}>{c.full_name}</Text></Text>
                {c.active_jobs > 0 ? <Pill text="On a job" tone="good" /> : c.upcoming_jobs > 0 ? <Pill text={`${c.upcoming_jobs} assigned`} tone="warn" /> : <Pill text="Free" tone="good" />}
              </View>
              {c.active_jobs > 0 && <Text style={{ color: colors.white, fontSize: 12 }}>On a job now{c.current_ref ? ` (${c.current_ref})` : ''}</Text>}
              {c.active_jobs === 0 && c.upcoming_jobs > 0 && <Text style={{ color: colors.white, fontSize: 12 }}>Next: {c.next_job_ref} {c.next_job_at ? fmtDateTime(c.next_job_at) : ''}{c.awaiting_ack > 0 ? ` (${c.awaiting_ack} awaiting confirmation)` : ''}</Text>}
              {c.availability_status === 'unavailable' && <Text style={{ color: '#FBBF24', fontSize: 12 }}>Paused for new work{c.availability_note ? `: ${c.availability_note}` : ''}</Text>}
              <Btn title={c.availability_status === 'unavailable' ? 'Allow new work' : 'Make unavailable'} small variant="secondary" loading={act.busy === `v${c.id}`}
                onPress={() => (c.availability_status === 'unavailable' ? act.run(`v${c.id}`, () => adminApi.setAvailability(c.id, { availability_status: 'available' }), 'Marked available.') : setUnavail(c.id))} />
            </Card>
          ))}
          <Btn title="Preferred suppliers and groups" variant="secondary" onPress={() => router.push('/(admin)/marketplace' as any)} />
        </>
      )}

      {tab === 'offered' && (
        <>
          {(opps.data || []).length === 0 && <Empty text="Nothing is published to suppliers right now." />}
          {(opps.data || []).map((o: any) => {
            const c = cmp[o.id];
            return (
              <Card key={o.id} accent="#38BDF8">
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ color: colors.gold, fontWeight: '700' }}>{o.short_code} • {o.booking_reference}</Text>
                  <Pill text={label(o.mode)} tone="neutral" />
                </View>
                <Row k="Group" v={o.group_name} />
                <Text style={{ color: '#FBBF24', fontSize: 12 }}>
                  {[o.include_congestion_charge && 'congestion charge', o.include_parking && 'parking', o.include_tolls && 'tolls'].filter(Boolean).join(', ') ? `Rate includes: ${[o.include_congestion_charge && 'congestion charge', o.include_parking && 'parking', o.include_tolls && 'tolls'].filter(Boolean).join(', ')}` : 'Rate includes no extra charges'}
                </Text>
                <Row k="Suppliers" v={`${o.recipients} sent, ${o.viewed} viewed, ${o.pending_responses} replied`} />
                {o.offered_supplier_price_pence ? <Row k="Offered" v={money(o.offered_supplier_price_pence)} /> : null}
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <Btn title={o.mode === 'fixed_rate' ? 'See replies' : 'Compare quotes'} small variant="secondary" onPress={() => compare(o.id)} />
                  <Btn title="Withdraw" small variant="danger" onPress={() => setWithdraw(o.id)} />
                </View>
                {c && c.quotations.length === 0 && <Text style={{ color: colors.textSecondary }}>No replies yet.</Text>}
                {c && c.quotations.map((q: any) => (
                  <View key={q.quotationId} style={{ borderTopWidth: 1, borderTopColor: colors.charcoalBorder, paddingTop: spacing.sm, gap: 2 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.white, fontWeight: '700' }}>{q.supplier}{q.preferred ? ' ★' : ''}{q.isCounter ? ' (counter offer)' : ''}</Text>
                      <Text style={{ color: q.isLowest ? '#34D399' : colors.white, fontWeight: '700' }}>{money(q.totalPricePence)}{q.isLowest ? ' (lowest)' : ''}</Text>
                    </View>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{q.isCounter && q.publishedRatePence != null ? `Published ${money(q.publishedRatePence)}, asks ${money(q.totalPricePence)}. ` : ''}{q.vatNote}. {q.vehicle ? `${q.vehicle.name}, ${q.vehicle.seats} seats${q.vehicle.fitsPassengers ? '' : ' (too small)'}` : 'Vehicle not named'}. {q.rating.reviews ? `${q.rating.average}/5 from ${q.rating.reviews} reviews` : 'No reviews'}; {q.completedJobs} done, {q.cancelledJobs} cancelled, {q.handedBackJobs || 0} handed back (12 months).</Text>
                    {!!q.conditions.additionalChargeConditions && <Text style={{ color: '#FBBF24', fontSize: 12 }}>{q.conditions.additionalChargeConditions}</Text>}
                    {q.canAward && (
                      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                        <Btn title="Award" small variant="good" onPress={() => { setAwardRate((q.totalPricePence / 100).toFixed(2)); setAward({ oppId: o.id, qid: q.quotationId, name: q.supplier, counter: !!q.isCounter, rate: q.totalPricePence }); }} />
                        <Btn title="Reject" small variant="secondary" onPress={() => act.run(`x${q.quotationId}`, async () => { await adminApi.rejectResponse(o.id, q.quotationId, 'Not selected'); await compare(o.id); }, 'Rejected.')} />
                      </View>
                    )}
                  </View>
                ))}
                {c && <Text style={{ color: colors.textSecondary, fontSize: 11 }}>{c.note}</Text>}
              </Card>
            );
          })}
        </>
      )}

      {d && tab === 'tasks' && (
        <>
          {tasks.length === 0 && <Empty text="No open escalations." />}
          {tasks.length > 1 && <Btn title="Resolve all" variant="secondary" loading={act.busy === 'all'} onPress={() => act.run('all', () => adminApi.resolveAllTasks(), 'All escalations resolved.')} />}
          {tasks.map((t: any) => (
            <Card key={t.id} accent="#F87171">
              <Text style={{ color: colors.white, fontWeight: '700' }}>{t.title}</Text>
              <Text style={{ color: colors.textSecondary }}>{t.description}</Text>
              <Btn title="Mark resolved" small variant="good" loading={act.busy === `t${t.id}`} onPress={() => act.run(`t${t.id}`, () => adminApi.resolveTask(t.id), 'Escalation resolved.')} />
            </Card>
          ))}
        </>
      )}

      <PromptModal visible={!!award} title={award ? `Award to ${award.name}?` : ''} message={award ? `Agreed rate ${money(Math.round((Number(awardRate) || 0) * 100))}${award.counter ? ' (accepting their counter offer)' : ''}. Say why this is the best overall choice. It is kept on record.` : ''} inputLabel="Reason" required confirmLabel="Award" onCancel={() => setAward(null)}
        onConfirm={async (t) => { const a = award!; setAward(null); await act.run('award', async () => { await adminApi.award(a.oppId, a.qid, t, a.rate); opps.reload(); dispatch.reload(); }, 'Awarded. The winner and the other suppliers have been told.'); }} />
      <PromptModal visible={!!withdraw} title="Withdraw from suppliers?" message="Suppliers stop seeing it at once." inputLabel="Reason" required confirmLabel="Withdraw" danger onCancel={() => setWithdraw(null)}
        onConfirm={async (t) => { const id = withdraw!; setWithdraw(null); await act.run('withdraw', async () => { await adminApi.withdrawOpportunity(id, t); opps.reload(); }, 'Withdrawn.'); }} />
      <PromptModal visible={!!unavail} title="Mark unavailable" inputLabel="Reason (optional)" confirmLabel="Mark unavailable" onCancel={() => setUnavail(null)}
        onConfirm={async (t) => { const id = unavail!; setUnavail(null); await act.run(`v${id}`, () => adminApi.setAvailability(id, { availability_status: 'unavailable', availability_note: t || undefined }), 'Marked unavailable.'); }} />

      <PromptModal
        visible={!!release}
        title="Release this job?"
        message="The chauffeur and vehicle are freed and the job returns to the unassigned list. The chauffeur is notified."
        inputLabel="Reason"
        required
        confirmLabel="Release"
        danger
        onCancel={() => setRelease(null)}
        onConfirm={async (text) => {
          const id = release!;
          setRelease(null);
          await act.run(`rel${id}`, () => adminApi.release(id, text), 'Job released.');
        }}
      />
    </AdminScreen>
  );
}
