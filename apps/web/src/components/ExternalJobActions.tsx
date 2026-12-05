'use client';

import React, { useState } from 'react';
import { dispatchRequest } from '../lib/api';
import { JobChat } from './JobChat';

const NEXT: Record<string, { action: string; label: string }> = {
  planned: { action: 'acknowledged', label: 'Accept the job' },
  acknowledged: { action: 'en_route', label: "I'm on my way" },
  en_route: { action: 'arrived', label: "I've arrived" },
  arrived: { action: 'passenger_onboard', label: 'Passenger on board' },
  passenger_onboard: { action: 'completed', label: 'Complete the job' },
  in_progress: { action: 'completed', label: 'Complete the job' }
};
const CATEGORIES: Array<[string, string]> = [['parking', 'Parking'], ['toll', 'Toll'], ['congestion_charge', 'Congestion charge'], ['airport_dropoff', 'Airport drop-off'], ['other', 'Other']];

const btn: React.CSSProperties = { padding: '10px 18px', background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: 4, fontWeight: 700, cursor: 'pointer' };
const ghost: React.CSSProperties = { padding: '8px 14px', background: 'transparent', color: '#D7B65D', border: '1px solid #374151', borderRadius: 4, cursor: 'pointer' };
const field: React.CSSProperties = { padding: '10px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: 4, color: '#FFF' };

interface Job { id: string; driver?: string | null; rideStatus?: string; cancelled?: boolean }
interface Vehicle { id: string; registration_plate: string; make: string; model: string; link_status: string; operating_status: string }
const messageOf = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** What a freelance chauffeur does with a job they won: pick their vehicle, run the ride, hand it back before it starts, claim an expense. */
export function ExternalJobActions({ job, onChanged }: { job: Job; onChanged: () => void }) {
  const [panel, setPanel] = useState<'' | 'vehicle' | 'back' | 'expense' | 'confirm' | 'chat'>('');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [reason, setReason] = useState('');
  const [cat, setCat] = useState('parking');
  const [amount, setAmount] = useState('');
  const [receipt, setReceipt] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const status: string = job.rideStatus || 'planned';
  const finished = ['completed', 'cancelled', 'no_show', 'failed'].includes(status);
  if (job.cancelled) return null;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setPanel(''); setReason(''); setAmount(''); setReceipt('');
      setMsg({ ok: true, text: ok });
      onChanged();
    } catch (e) {
      setMsg({ ok: false, text: messageOf(e, 'Could not do that.') });
    } finally {
      setBusy(false);
    }
  };
  const eventId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now()));
  const openVehicles = async () => {
    setPanel('vehicle');
    try {
      const r = (await dispatchRequest('GET', '/supplier/vehicles')) as { vehicles?: Vehicle[] };
      setVehicles((r.vehicles || []).filter((v) => v.link_status === 'approved' && v.operating_status === 'active'));
    } catch (e) {
      setMsg({ ok: false, text: messageOf(e, 'Could not load your vehicles.') });
    }
  };
  const step = NEXT[status];

  return (
    <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      {msg && <div style={{ padding: '8px 12px', borderRadius: 4, background: msg.ok ? '#064E3B' : '#7F1D1D', color: msg.ok ? '#A7F3D0' : '#FCA5A5' }}>{msg.text}</div>}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {!job.driver && !finished && <button style={btn} disabled={busy} onClick={openVehicles}>Choose my vehicle and drive this job</button>}
        {!!job.driver && !finished && step && (
          <button
            style={btn}
            disabled={busy}
            onClick={() => (step.action === 'completed' ? setPanel('confirm') : run(() => dispatchRequest('POST', `/chauffeur/jobs/${job.id}/actions/${step.action}`, { client_event_id: eventId() }), 'Updated.'))}
          >
            {step.label}
          </button>
        )}
        {!!job.driver && !finished && !['planned', 'passenger_onboard', 'in_progress'].includes(status) && (
          <button
            style={ghost}
            disabled={busy}
            onClick={() => window.confirm('Tell the office the passenger did not show? They review it before anything is charged.') &&
              run(() => dispatchRequest('POST', `/chauffeur/jobs/${job.id}/actions/no_show`, { client_event_id: eventId(), notes: 'Passenger did not show' }), 'The office has been told.')}
          >
            Passenger did not show
          </button>
        )}
        {!finished && ['planned', 'acknowledged'].includes(status) && <button style={ghost} onClick={() => setPanel('back')}>I cannot do this job</button>}
        {!!job.driver && <button style={ghost} onClick={() => setPanel(panel === 'chat' ? '' : 'chat')}>Journey chat</button>}
        {!!job.driver && <button style={ghost} onClick={() => setPanel('expense')}>Claim an expense</button>}
      </div>

      {panel === 'chat' && <JobChat jobId={job.id} />}

      {panel === 'vehicle' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {vehicles.length === 0 && <span style={{ color: '#9CA3AF' }}>You have no approved vehicle yet. Add one and upload its documents under Vehicles; the office approves it.</span>}
          {vehicles.map((v) => (
            <button key={v.id} style={ghost} disabled={busy} onClick={() => run(() => dispatchRequest('POST', `/external-chauffeur/jobs/${job.id}/start-driving`, { vehicleId: v.id }), `You are driving this job in ${v.registration_plate}.`)}>
              {v.registration_plate} · {v.make} {v.model}
            </button>
          ))}
        </div>
      )}

      {panel === 'confirm' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ color: '#E5E7EB' }}>Before you finish: have you entered every expense for this job (parking, tolls, congestion charge)? Costs the rate already covers still need logging.</span>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {([['I have entered all my expenses', false], ['I had no expenses', true]] as Array<[string, boolean]>).map(([label, none]) => (
              <button
                key={label}
                style={btn}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await dispatchRequest('POST', `/chauffeur/jobs/${job.id}/expenses-confirmation`, { no_expenses: none });
                    await dispatchRequest('POST', `/chauffeur/jobs/${job.id}/actions/completed`, { client_event_id: eventId() });
                  }, 'Job completed.')
                }
              >
                {label}
              </button>
            ))}
            <button style={ghost} onClick={() => setPanel('expense')}>Add an expense first</button>
            <button style={ghost} onClick={() => setPanel('')}>Cancel</button>
          </div>
        </div>
      )}

      {panel === 'back' && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input style={{ ...field, flex: 1, minWidth: 240 }} placeholder="Why can you not do it?" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button style={btn} disabled={busy || reason.trim().length < 5} onClick={() => run(() => dispatchRequest('POST', `/external-chauffeur/jobs/${job.id}/hand-back`, { reason }), 'The job is back with Comfort Chauffeurs.')}>Hand the job back</button>
          <button style={ghost} onClick={() => setPanel('')}>Keep the job</button>
        </div>
      )}

      {panel === 'expense' && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <select style={field} value={cat} onChange={(e) => setCat(e.target.value)}>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input style={{ ...field, width: 120 }} placeholder="Amount (£)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <input style={{ ...field, width: 200 }} placeholder="Receipt number (optional)" value={receipt} onChange={(e) => setReceipt(e.target.value)} />
          <button
            style={btn}
            disabled={busy || !(Number(amount) > 0)}
            onClick={() => run(() => dispatchRequest('POST', '/chauffeur/expenses', { job_id: job.id, category: cat, amount_pence: Math.round(Number(amount) * 100), receipt_reference: receipt || undefined }), 'Logged. If the rate already covers it nothing is added; otherwise the office will review it.')}
          >
            Send to the office
          </button>
          <button style={ghost} onClick={() => setPanel('')}>Close</button>
        </div>
      )}
    </div>
  );
}
