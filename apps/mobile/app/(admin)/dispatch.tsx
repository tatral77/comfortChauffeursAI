import React, { useState } from 'react';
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
  };

  const panel = (jobId: string, mode: Mode) => (
    <View style={{ gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.charcoalBorder, paddingTop: spacing.md }}>
      <Text style={{ color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>CHAUFFEUR</Text>
      {chauffeurs.length === 0 ? <Text style={{ color: colors.textSecondary }}>No active chauffeurs.</Text> : (
        <Chips options={chauffeurs.map((c: any) => ({ value: c.id, label: c.callsign }))} value={chauffeur} onChange={setChauffeur} />
      )}
      <Text style={{ color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>VEHICLE</Text>
      {vehicles.length === 0 ? <Text style={{ color: colors.textSecondary }}>No active vehicles.</Text> : (
        <Chips options={vehicles.map((v: any) => ({ value: v.id, label: v.registration_plate }))} value={vehicle} onChange={setVehicle} />
      )}
      <Field label={mode === 'reassign' ? 'Reason for the change *' : 'Note for the chauffeur (optional)'} value={reason} onChangeText={setReason} multiline />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Btn
          title={mode === 'reassign' ? 'Reassign' : 'Assign'}
          loading={act.busy === `a${jobId}`}
          disabled={!chauffeur || !vehicle || (mode === 'reassign' && !reason.trim())}
          onPress={() =>
            act.run(
              `a${jobId}`,
              async () => {
                if (mode === 'assign') await adminApi.assign({ job_id: jobId, vehicle_id: vehicle, chauffeur_id: chauffeur, notes: reason.trim() || undefined });
                else await adminApi.reassign(jobId, { new_vehicle_id: vehicle, new_chauffeur_id: chauffeur, reason: reason.trim() });
                setOpen(null);
              },
              mode === 'assign' ? 'Job assigned. The chauffeur has been notified.' : 'Job reassigned. Both chauffeurs have been notified.'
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
            <Card key={j.id} accent="#FBBF24">
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.gold, fontWeight: '700' }}>{j.booking_reference}</Text>
                <Text style={{ color: colors.white }}>{fmtDateTime(j.pickup_at)}</Text>
              </View>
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
