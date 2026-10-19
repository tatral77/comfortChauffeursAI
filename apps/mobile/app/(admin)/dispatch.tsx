import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Chips, Empty, Field, Notice, Pill, PromptModal, Row, SectionTitle, fmtDateTime, label, statusTone, useAction, useLoad } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

type Mode = 'assign' | 'reassign';

export default function AdminDispatchScreen() {
  const dispatch = useLoad(() => adminApi.dispatch());
  const act = useAction(dispatch.reload);
  const d = dispatch.data;

  const [tab, setTab] = useState<'unassigned' | 'scheduled' | 'tasks'>('unassigned');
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
    <AdminScreen title="Dispatch" subtitle="Allocate chauffeurs and vehicles" onRefresh={dispatch.pull} refreshing={dispatch.refreshing} loading={dispatch.loading && !d} error={dispatch.error} onRetry={dispatch.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <Chips
        options={[
          { value: 'unassigned', label: `Unassigned (${unassigned.length})` },
          { value: 'scheduled', label: `Scheduled (${scheduled.length})` },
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
              {open !== null && open.jobId === j.id && open.mode === 'assign' ? panel(j.id, 'assign') : <Btn title="Assign chauffeur" small onPress={() => startPanel(j.id, 'assign')} />}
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
