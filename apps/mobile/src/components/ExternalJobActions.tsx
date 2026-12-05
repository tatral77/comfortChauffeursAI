import { useShareLocation } from '../hooks/useShareLocation';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { api } from '../api/client';
import { colors, spacing } from '../theme/tokens';
import { PrimaryButton } from './PrimaryButton';
import { newEventId } from '../storage/chauffeurOffline';

/** The next step of a ride, by current status. */
const NEXT: Record<string, { action: string; label: string }> = {
  planned: { action: 'acknowledged', label: 'ACCEPT THE JOB' },
  acknowledged: { action: 'en_route', label: "I'M ON MY WAY" },
  en_route: { action: 'arrived', label: "I'VE ARRIVED" },
  arrived: { action: 'passenger_onboard', label: 'PASSENGER ON BOARD' },
  passenger_onboard: { action: 'completed', label: 'COMPLETE THE JOB' },
  in_progress: { action: 'completed', label: 'COMPLETE THE JOB' }
};
const CATEGORIES = [['parking', 'Parking'], ['toll', 'Toll'], ['congestion_charge', 'Congestion'], ['airport_dropoff', 'Airport drop-off'], ['other', 'Other']] as const;

interface Job {
  id: string;
  driver?: string | null;
  vehicleRegistration?: string | null;
  rideStatus?: string;
  cancelled?: boolean;
}

/**
 * What a freelance chauffeur does with a job they won: name the vehicle they will drive, run the ride, hand the job back before it
 * starts, or claim an expense. The server decides what is allowed; this only offers the steps that make sense now.
 */
export function ExternalJobActions({ job, onChanged }: { job: Job; onChanged: () => void }) {
  useShareLocation(job.id, job.rideStatus);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<'' | 'vehicle' | 'back' | 'expense' | 'confirm'>('');
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [reason, setReason] = useState('');
  const [cat, setCat] = useState<string>('parking');
  const [amount, setAmount] = useState('');
  const [receipt, setReceipt] = useState('');
  const status = job.rideStatus || 'planned';
  const finished = ['completed', 'cancelled', 'no_show', 'failed'].includes(status);
  if (job.cancelled) return null;

  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    try { await fn(); setPanel(''); setReason(''); setAmount(''); setReceipt(''); Alert.alert('Done', ok); onChanged(); }
    catch (e: any) { Alert.alert('Could not do that', e?.message || 'Please try again.'); }
    finally { setBusy(false); }
  };
  const post = (path: string, body: unknown) => api.request(path, { method: 'POST', body: JSON.stringify(body) });

  const openVehicles = async () => {
    setPanel('vehicle');
    try {
      const r: any = await api.request('/supplier/vehicles');
      setVehicles((r.vehicles || []).filter((v: any) => v.link_status === 'approved' && v.operating_status === 'active'));
    } catch (e: any) { Alert.alert('Vehicles', e?.message || 'Could not load your vehicles.'); }
  };

  const step = NEXT[status];
  return (
    <View style={{ marginTop: spacing.sm, gap: spacing.xs }}>
      {!job.driver && !finished && (
        <PrimaryButton title="CHOOSE MY VEHICLE AND DRIVE THIS JOB" onPress={openVehicles} disabled={busy} />
      )}
      {panel === 'vehicle' && (
        <View style={{ gap: 6 }}>
          {vehicles.length === 0 && <Text style={s.meta}>You have no approved vehicle yet. Add one and upload its documents under Vehicles; the office approves it.</Text>}
          {vehicles.map((v) => (
            <TouchableOpacity key={v.id} style={s.pick} onPress={() => run(() => post(`/external-chauffeur/jobs/${job.id}/start-driving`, { vehicleId: v.id }), `You are driving this job in ${v.registration_plate}.`)}>
              <Text style={s.pickText}>{v.registration_plate} · {v.make} {v.model}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {!!job.driver && !finished && step && (
        <PrimaryButton
          title={step.label}
          disabled={busy}
          onPress={() => (step.action === 'completed' ? setPanel('confirm') : run(() => post(`/chauffeur/jobs/${job.id}/actions/${step.action}`, { client_event_id: newEventId() }), 'Updated.'))}
        />
      )}
      {!!job.driver && !finished && status !== 'planned' && status !== 'passenger_onboard' && status !== 'in_progress' && (
        <TouchableOpacity
          onPress={() => Alert.alert('Passenger did not show?', 'This tells the office the passenger did not turn up. They review it before anything is charged.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Passenger no-show', style: 'destructive', onPress: () => run(() => post(`/chauffeur/jobs/${job.id}/actions/no_show`, { client_event_id: newEventId(), notes: 'Passenger did not show' }), 'The office has been told.') }
          ])}
        >
          <Text style={s.link}>Passenger did not show</Text>
        </TouchableOpacity>
      )}

      {panel === 'confirm' && (
        <View style={{ gap: 6 }}>
          <Text style={s.meta}>Before you finish: have you entered every expense for this job? Costs the rate already covers still need logging.</Text>
          {([['I HAVE ENTERED ALL MY EXPENSES', false], ['I HAD NO EXPENSES', true]] as Array<[string, boolean]>).map(([label, none]) => (
            <PrimaryButton
              key={label}
              title={label}
              disabled={busy}
              onPress={() => run(async () => {
                await post(`/chauffeur/jobs/${job.id}/expenses-confirmation`, { no_expenses: none });
                await post(`/chauffeur/jobs/${job.id}/actions/completed`, { client_event_id: newEventId() });
              }, 'Job completed.')}
            />
          ))}
          <TouchableOpacity onPress={() => setPanel('expense')}><Text style={s.link}>Add an expense first</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => setPanel('')}><Text style={s.link}>Cancel</Text></TouchableOpacity>
        </View>
      )}

      {!finished && ['planned', 'acknowledged'].includes(status) && panel !== 'back' && (
        <TouchableOpacity onPress={() => setPanel('back')}><Text style={s.link}>I cannot do this job (hand it back)</Text></TouchableOpacity>
      )}
      {panel === 'back' && (
        <View style={{ gap: 6 }}>
          <TextInput style={s.input} value={reason} onChangeText={setReason} placeholder="Why can you not do it?" placeholderTextColor={colors.textSecondary} multiline />
          <PrimaryButton title="HAND THE JOB BACK" disabled={busy || reason.trim().length < 5} onPress={() => run(() => post(`/external-chauffeur/jobs/${job.id}/hand-back`, { reason }), 'The job is back with Comfort Chauffeurs.')} />
          <TouchableOpacity onPress={() => setPanel('')}><Text style={s.link}>Keep the job</Text></TouchableOpacity>
        </View>
      )}

      {!!job.driver && panel !== 'expense' && (
        <TouchableOpacity onPress={() => setPanel('expense')}><Text style={s.link}>Claim an expense (parking, toll...)</Text></TouchableOpacity>
      )}
      {panel === 'expense' && (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {CATEGORIES.map(([k, l]) => (
              <TouchableOpacity key={k} onPress={() => setCat(k)} style={[s.chip, cat === k && s.chipOn]}><Text style={[s.chipText, cat === k && { color: colors.gold }]}>{l}</Text></TouchableOpacity>
            ))}
          </View>
          <TextInput style={s.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Amount (£)" placeholderTextColor={colors.textSecondary} />
          <TextInput style={s.input} value={receipt} onChangeText={setReceipt} placeholder="Receipt number (optional)" placeholderTextColor={colors.textSecondary} />
          <PrimaryButton
            title="SEND TO THE OFFICE"
            disabled={busy || !(Number(amount) > 0)}
            onPress={() => run(() => post('/chauffeur/expenses', { job_id: job.id, category: cat, amount_pence: Math.round(Number(amount) * 100), receipt_reference: receipt || undefined }), 'Sent. The office will approve it and pay you back.')}
          />
          <TouchableOpacity onPress={() => setPanel('')}><Text style={s.link}>Close</Text></TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  meta: { color: colors.gold, fontSize: 12 },
  link: { color: colors.gold, fontSize: 13, fontWeight: '700', marginTop: 4 },
  pick: { borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 8, padding: spacing.sm },
  pickText: { color: colors.white, fontWeight: '600' },
  input: { backgroundColor: colors.charcoalSurface, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 6, color: colors.white, padding: spacing.sm },
  chip: { borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 16, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  chipOn: { borderColor: colors.gold, backgroundColor: 'rgba(215,182,93,0.15)' },
  chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' }
});
