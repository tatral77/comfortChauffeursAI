import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Chips, Empty, Field, Notice, Pill, PromptModal, Row, SectionTitle, daysUntil, expiryColor, fmtDate, label, statusTone, useAction, useLoad } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

const STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'decommissioned', label: 'Decommissioned' }
];
const DATE_FIELDS: Array<[string, string]> = [
  ['mot_expiry_date', 'MOT expiry'],
  ['insurance_expiry_date', 'Insurance expiry'],
  ['phv_licence_expiry_date', 'PHV licence expiry'],
  ['road_tax_expiry_date', 'Road tax expiry'],
  ['next_service_due_date', 'Next service due']
];
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00`).getTime());

export default function AdminFleetScreen() {
  const vehicles = useLoad(() => adminApi.vehicles());
  const chauffeurs = useLoad(() => adminApi.chauffeurs());
  const leave = useLoad(() => adminApi.leaveRequests());
  const defects = useLoad(() => adminApi.defects());
  const reloadAll = () => { vehicles.reload(); chauffeurs.reload(); leave.reload(); defects.reload(); };
  const act = useAction(reloadAll);

  const [tab, setTab] = useState<'vehicles' | 'chauffeurs' | 'leave' | 'defects'>('vehicles');
  const [edit, setEdit] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [resolving, setResolving] = useState<string | null>(null);
  const [leavePrompt, setLeavePrompt] = useState<{ id: string; status: 'approved' | 'rejected' } | null>(null);

  const openLeave = (leave.data || []).filter((l: any) => l.status === 'pending');
  const openDefects = (defects.data || []).filter((x: any) => x.status !== 'resolved');

  const startEdit = (v: any) => {
    setEdit(v.id);
    setForm({ operating_status: v.operating_status, ...Object.fromEntries(DATE_FIELDS.map(([k]) => [k, v[k] ? String(v[k]).slice(0, 10) : ''])), odometer_miles: v.odometer_miles ? String(v.odometer_miles) : '' });
  };

  const saveVehicle = (v: any) => {
    const body: Record<string, unknown> = { operating_status: form.operating_status };
    for (const [k, l] of DATE_FIELDS) {
      const val = (form[k] || '').trim();
      if (val && !isDate(val)) { act.setNotice({ type: 'error', text: `${l} must be a date like 2027-03-31.` }); return; }
      if (val !== (v[k] ? String(v[k]).slice(0, 10) : '')) body[k] = val || null;
    }
    const odo = (form.odometer_miles || '').trim();
    if (odo && !/^\d+$/.test(odo)) { act.setNotice({ type: 'error', text: 'Odometer must be a whole number of miles.' }); return; }
    if (odo !== (v.odometer_miles ? String(v.odometer_miles) : '')) body.odometer_miles = odo ? parseInt(odo, 10) : null;
    // a mandatory date cannot be cleared
    for (const k of ['mot_expiry_date', 'insurance_expiry_date', 'phv_licence_expiry_date']) {
      if (body[k] === null) { act.setNotice({ type: 'error', text: 'MOT, insurance and PHV licence dates are required.' }); return; }
    }
    return act.run(`v${v.id}`, async () => { await adminApi.updateVehicle(v.id, body); setEdit(null); }, `Vehicle ${v.registration_plate} saved.`);
  };

  return (
    <AdminScreen title="Fleet & Chauffeurs" subtitle="Vehicles, compliance, leave and defects" onRefresh={() => { vehicles.pull(); chauffeurs.pull(); leave.pull(); defects.pull(); }} refreshing={vehicles.refreshing} loading={vehicles.loading && !vehicles.data} error={vehicles.error} onRetry={reloadAll}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <Chips
        options={[
          { value: 'vehicles', label: `Vehicles (${vehicles.data?.length ?? 0})` },
          { value: 'chauffeurs', label: `Chauffeurs (${chauffeurs.data?.length ?? 0})` },
          { value: 'leave', label: `Leave (${openLeave.length})` },
          { value: 'defects', label: `Defects (${openDefects.length})` }
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'vehicles' && (
        <>
          {(vehicles.data || []).length === 0 && <Empty text="No vehicles." />}
          {(vehicles.data || []).map((v: any) => {
            const worst = DATE_FIELDS.slice(0, 3).map(([k]) => daysUntil(v[k])).filter((x): x is number => x !== null).sort((a, b) => a - b)[0];
            return (
              <Card key={v.id} accent={worst !== undefined && worst < 0 ? '#F87171' : worst !== undefined && worst <= 30 ? '#FBBF24' : undefined}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: colors.gold, fontWeight: '700', fontSize: 16 }}>{v.registration_plate}</Text>
                  <Pill text={label(v.operating_status)} tone={statusTone(v.operating_status)} />
                </View>
                <Text style={{ color: colors.white }}>{v.make} {v.model} ({v.year}, {v.colour})</Text>
                {DATE_FIELDS.map(([k, l]) => (v[k] ? <Row key={k} k={l} v={fmtDate(v[k])} vColor={expiryColor(v[k])} /> : null))}
                <Row k="Website listing" v={v.marketing_vehicle_name} />
                {edit === v.id ? (
                  <View style={{ gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.charcoalBorder, paddingTop: spacing.md }}>
                    <Text style={{ color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>STATUS</Text>
                    <Chips options={STATUSES} value={form.operating_status} onChange={(x) => setForm({ ...form, operating_status: x })} />
                    {DATE_FIELDS.map(([k, l]) => (
                      <Field key={k} label={`${l} (YYYY-MM-DD)`} value={form[k] || ''} onChangeText={(t) => setForm({ ...form, [k]: t })} placeholder="2027-03-31" keyboardType="numbers-and-punctuation" />
                    ))}
                    <Field label="Odometer (miles)" value={form.odometer_miles || ''} onChangeText={(t) => setForm({ ...form, odometer_miles: t })} keyboardType="number-pad" />
                    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                      <Btn title="Save" loading={act.busy === `v${v.id}`} onPress={() => saveVehicle(v)} />
                      <Btn title="Cancel" variant="secondary" onPress={() => setEdit(null)} />
                    </View>
                  </View>
                ) : (
                  <Btn title="Edit status and dates" small variant="secondary" onPress={() => startEdit(v)} />
                )}
              </Card>
            );
          })}
        </>
      )}

      {tab === 'chauffeurs' && (
        <>
          {(chauffeurs.data || []).length === 0 && <Empty text="No chauffeurs." />}
          {(chauffeurs.data || []).map((c: any) => (
            <Card key={c.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: colors.gold, fontWeight: '700', fontSize: 16 }}>{c.callsign}</Text>
                <Pill text={label(c.employment_status)} tone={statusTone(c.employment_status)} />
              </View>
              <Text style={{ color: colors.white }}>{c.full_name}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{c.phone} · {c.email}</Text>
              <Row k="PHV driver licence" v={fmtDate(c.phv_driver_licence_expiry)} vColor={expiryColor(c.phv_driver_licence_expiry)} />
              <Row k="Driving licence" v={fmtDate(c.dvla_driving_licence_expiry)} vColor={expiryColor(c.dvla_driving_licence_expiry)} />
              <Row k="DBS check" v={fmtDate(c.dbs_check_expiry)} vColor={expiryColor(c.dbs_check_expiry)} />
              <Row k="Medical check" v={fmtDate(c.medical_check_expiry)} vColor={expiryColor(c.medical_check_expiry)} />
            </Card>
          ))}
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>To add a chauffeur or change licence details, use the website admin.</Text>
        </>
      )}

      {tab === 'leave' && (
        <>
          {openLeave.length === 0 && <Empty text="No leave requests waiting." />}
          {openLeave.map((l: any) => (
            <Card key={l.id} accent="#FBBF24">
              <Text style={{ color: colors.gold, fontWeight: '700' }}>{l.callsign} · {l.full_name}</Text>
              <Row k="From" v={fmtDate(l.start_date)} />
              <Row k="To" v={fmtDate(l.end_date)} />
              <Text style={{ color: colors.textSecondary }}>{l.reason}</Text>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Btn title="Approve" small variant="good" onPress={() => setLeavePrompt({ id: l.id, status: 'approved' })} />
                <Btn title="Reject" small variant="danger" onPress={() => setLeavePrompt({ id: l.id, status: 'rejected' })} />
              </View>
            </Card>
          ))}
          {(leave.data || []).filter((l: any) => l.status !== 'pending').slice(0, 10).length > 0 && <SectionTitle>Recently decided</SectionTitle>}
          {(leave.data || []).filter((l: any) => l.status !== 'pending').slice(0, 10).map((l: any) => (
            <Card key={l.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.white }}>{l.callsign}: {fmtDate(l.start_date)} to {fmtDate(l.end_date)}</Text>
                <Pill text={label(l.status)} tone={statusTone(l.status)} />
              </View>
            </Card>
          ))}
        </>
      )}

      {tab === 'defects' && (
        <>
          {openDefects.length === 0 && <Empty text="No open defect reports." />}
          {openDefects.map((x: any) => (
            <Card key={x.id} accent={x.severity === 'critical' ? '#F87171' : '#FBBF24'}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.gold, fontWeight: '700' }}>{x.registration_plate} · {x.make} {x.model}</Text>
                <Pill text={x.severity} tone={statusTone(x.severity)} />
              </View>
              <Text style={{ color: colors.white }}>{x.description}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Reported by {x.callsign} · {label(x.status)}</Text>
              <Btn title="Mark resolved" small variant="good" onPress={() => setResolving(x.id)} />
            </Card>
          ))}
        </>
      )}

      <PromptModal
        visible={!!resolving}
        title="Resolve defect"
        message="Say what was done. If this was the last critical defect, the vehicle returns to service."
        inputLabel="Action taken"
        required
        confirmLabel="Resolve"
        onCancel={() => setResolving(null)}
        onConfirm={async (text) => { const id = resolving!; setResolving(null); await act.run(`d${id}`, () => adminApi.resolveDefect(id, text), 'Defect resolved.'); }}
      />
      <PromptModal
        visible={!!leavePrompt}
        title={leavePrompt?.status === 'approved' ? 'Approve leave' : 'Reject leave'}
        message={leavePrompt?.status === 'approved' ? 'Approving blocks the chauffeur from new jobs on those dates.' : 'Say why, so the chauffeur knows.'}
        inputLabel="Note (optional)"
        confirmLabel={leavePrompt?.status === 'approved' ? 'Approve' : 'Reject'}
        danger={leavePrompt?.status === 'rejected'}
        onCancel={() => setLeavePrompt(null)}
        onConfirm={async (text) => { const p = leavePrompt!; setLeavePrompt(null); await act.run(`l${p.id}`, () => adminApi.reviewLeave(p.id, p.status, text || undefined), `Leave ${p.status}.`); }}
      />
    </AdminScreen>
  );
}
