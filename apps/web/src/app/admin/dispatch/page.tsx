'use client';

import { JobTimelineStrip } from '@/components/StatusTimeline';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getDispatchOverview,
  getDispatchBoard,
  getEligibleChauffeurs,
  getAssignmentHistory,
  setChauffeurAvailability,
  assignJob,
  reassignJob,
  publishOpportunity,
  listDispatchGroups,
  releaseAssignment,
  resolveDispatchTask,
  resolveAllDispatchTasks
} from '@/lib/api';
import { getStoredUser } from '@/lib/auth';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';
import { DateTimeInput } from '@/components/DateTimeInput';

type GroupKey = 'unassigned' | 'offered_externally' | 'assigned' | 'in_progress' | 'completed' | 'cancelled';
const GROUPS: Array<{ key: GroupKey; label: string }> = [
  { key: 'unassigned', label: 'Unassigned' },
  { key: 'offered_externally', label: 'Offered externally' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' }
];
const EMPTY_FILTERS = {
  date_from: '', date_to: '', service_type: '', pickup_area: '', destination_area: '', vehicle: '',
  dispatch_state: '', ride_status: '', preferred: '', availability: ''
};

const field: React.CSSProperties = { width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' };
const label: React.CSSProperties = { fontSize: '0.8rem', color: '#9CA3AF' };
const when = (v: string) => `${new Date(v).toLocaleDateString('en-GB')} ${new Date(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
const money = (p: number) => `£${(p / 100).toFixed(2)}`;

export default function AdminDispatchPage() {
  const dlg = useDialogs();
  const isAdmin = useMemo(() => !!getStoredUser()?.roles?.includes('admin'), []);
  const [overview, setOverview] = useState<any>(null);
  const [board, setBoard] = useState<any>(null);
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS });
  const [group, setGroup] = useState<GroupKey>('unassigned');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [pubError, setPubError] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Allocation panel: one dialog for assigning and reassigning
  const [alloc, setAlloc] = useState<{ job: any; mode: 'assign' | 'reassign'; data: any | null; history: any | null } | null>(null);
  const [chauffeurId, setChauffeurId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [compType, setCompType] = useState('none');
  const [compPounds, setCompPounds] = useState('');
  const [overrideReason, setOverrideReason] = useState('');

  // Publish to external suppliers
  const [pub, setPub] = useState<any | null>(null);
  const [groupsList, setGroupsList] = useState<any[]>([]);
  const EMPTY_PUB = {
    mode: 'fixed_rate', group_ids: [] as string[], pounds: '', deadline: '', method: 'admin_approval', collector: 'company', instructions: '',
    inc_congestion: false, inc_parking: false, inc_tolls: false
  };
  const [pubForm, setPubForm] = useState(EMPTY_PUB);

  const openPublish = async (job: any) => {
    setPub(job); setPubError("");
    setPubForm(EMPTY_PUB);
    try { setGroupsList((await listDispatchGroups()).filter((g: any) => g.is_active)); } catch { setGroupsList([]); }
  };

  async function submitPublish(e: React.FormEvent) {
    e.preventDefault();
    if (!pub) return;
    setSubmitting(true);
    setMessage(null);
    setPubError('');
    try {
      const pence = pubForm.pounds.trim() === '' ? undefined : Math.round(Number(pubForm.pounds) * 100);
      if (pence !== undefined && (!Number.isFinite(pence) || pence <= 0)) throw new Error('Enter the price in pounds, for example 180.00.');
      const r = await publishOpportunity(pub.id, {
        mode: pubForm.mode,
        group_ids: pubForm.group_ids.length ? pubForm.group_ids : undefined,
        include_congestion_charge: pubForm.inc_congestion,
        include_parking: pubForm.inc_parking,
        include_tolls: pubForm.inc_tolls,
        offered_supplier_price_pence: pubForm.mode === 'fixed_rate' ? pence : undefined,
        target_price_pence: pubForm.mode === 'target_price' ? pence : undefined,
        quotation_deadline: pubForm.deadline ? new Date(pubForm.deadline).toISOString() : undefined,
        acceptance_method: pubForm.mode === 'fixed_rate' ? pubForm.method : 'admin_approval',
        customer_payment_collector: pubForm.collector,
        instructions: pubForm.instructions || undefined
      });
      setMessage({ type: 'success', text: `${pub.booking_reference} published to ${r.recipients} supplier(s) (${r.preferred_recipients} preferred). Track it under Supplier Marketplace.` });
      setPub(null);
      await load(filters);
    } catch (err: any) {
      // Shown inside the dialog: the page banner sits behind it, so an error there would never be seen.
      setPubError(err.message || 'Could not publish.');
    } finally {
      setSubmitting(false);
    }
  }

  const load = useCallback(async (f = filters) => {
    try {
      const [b, o] = await Promise.all([getDispatchBoard(f), getDispatchOverview()]);
      setBoard(b);
      setOverview(o);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to load the dispatch console.' });
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tick = useLiveTick();
  useEffect(() => { load(EMPTY_FILTERS); }, [load, tick]);

  const openAlloc = async (job: any, mode: 'assign' | 'reassign') => {
    setAlloc({ job, mode, data: null, history: null });
    setChauffeurId(''); setVehicleId(''); setNotes(''); setReason(mode === 'reassign' ? 'Operational adjustment' : '');
    setCompType('none'); setCompPounds(''); setOverrideReason('');
    try {
      const [data, history] = await Promise.all([getEligibleChauffeurs(job.id), getAssignmentHistory(job.id)]);
      setAlloc({ job, mode, data, history });
      const first = data.chauffeurs.find((c: any) => c.eligible) || data.chauffeurs[0];
      if (first) { setChauffeurId(first.chauffeur_id); setVehicleId(first.suggested_vehicle_id || data.vehicles.find((v: any) => v.eligible)?.id || ''); }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Could not load eligible chauffeurs.' });
      setAlloc(null);
    }
  };

  const chosen = alloc?.data?.chauffeurs.find((c: any) => c.chauffeur_id === chauffeurId);
  const chosenVehicle = alloc?.data?.vehicles.find((v: any) => v.id === vehicleId);
  const issues = [...(chosen?.issues || []), ...(chosenVehicle?.issues || [])];
  const blocking = issues.filter((i: any) => !i.overridable);
  const needsOverride = issues.length > 0 && blocking.length === 0;

  const pickChauffeur = (id: string) => {
    setChauffeurId(id);
    const c = alloc?.data?.chauffeurs.find((x: any) => x.chauffeur_id === id);
    if (c?.suggested_vehicle_id) setVehicleId(c.suggested_vehicle_id);
    setCompType(c?.employment === 'supplier' ? 'supplier_fee' : 'none');
  };

  async function submitAlloc(e: React.FormEvent) {
    e.preventDefault();
    if (!alloc) return;
    setSubmitting(true);
    setMessage(null);
    try {
      const pence = compPounds.trim() === '' ? undefined : Math.round(Number(compPounds) * 100);
      if (pence !== undefined && !Number.isFinite(pence)) throw new Error('Enter the compensation as pounds, for example 85.00.');
      const comp = {
        compensation_type: compType,
        compensation_pence: compType === 'none' || compType === 'salaried' ? undefined : pence,
        override_reason: needsOverride ? overrideReason : undefined
      };
      if (alloc.mode === 'assign') {
        await assignJob({ job_id: alloc.job.id, vehicle_id: vehicleId, chauffeur_id: chauffeurId, notes: notes || undefined, ...comp });
      } else {
        await reassignJob(alloc.job.id, { new_vehicle_id: vehicleId, new_chauffeur_id: chauffeurId, reason: reason || 'Operational adjustment', ...comp });
      }
      setMessage({ type: 'success', text: `${alloc.job.booking_reference} ${alloc.mode === 'assign' ? 'assigned' : 'reassigned'}. The chauffeur has been asked to confirm.` });
      setAlloc(null);
      await load(filters);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Assignment failed.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRelease(job: any) {
    const why = await dlg.prompt({ title: 'Release this assignment', message: `Why is the assignment for ${job.booking_reference} being released?`, inputLabel: 'Reason', defaultValue: 'Released by dispatch', required: true, confirmLabel: 'Release', danger: true });
    if (!why) return;
    setSubmitting(true);
    try {
      await releaseAssignment(job.id, why);
      setMessage({ type: 'success', text: `Assignment for ${job.booking_reference} released.` });
      await load(filters);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to release assignment.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleAvailability(c: any) {
    try {
      if (c.availability_status === 'unavailable') {
        await setChauffeurAvailability(c.id, { availability_status: 'available' });
      } else {
        const note = await dlg.prompt({ title: `Make ${c.callsign} unavailable`, message: 'They will not be offered new work until you allow it again.', inputLabel: 'Reason (optional)', confirmLabel: 'Make unavailable' });
        if (note === null) return;
        await setChauffeurAvailability(c.id, { availability_status: 'unavailable', availability_note: note });
      }
      await load(filters);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Could not change availability.' });
    }
  }

  async function handleResolveTask(taskId: string) {
    try { await resolveDispatchTask(taskId); await load(filters); }
    catch (err: any) { setMessage({ type: 'error', text: err.message || 'Failed to resolve task.' }); }
  }
  async function handleResolveAll() {
    if (!(await dlg.confirm({ title: 'Resolve all tasks', message: 'Mark all active operational escalation tasks as resolved?', confirmLabel: 'Resolve all' }))) return;
    try { await resolveAllDispatchTasks(); await load(filters); }
    catch (err: any) { setMessage({ type: 'error', text: err.message || 'Failed to resolve tasks.' }); }
  }

  const apply = (e: React.FormEvent) => { e.preventDefault(); load(filters); };
  const clear = () => { setFilters({ ...EMPTY_FILTERS }); load(EMPTY_FILTERS); };
  const setF = (k: keyof typeof EMPTY_FILTERS) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setFilters((f) => ({ ...f, [k]: e.target.value }));

  if (loading) return <LoadingState message="Loading dispatch board..." />;

  const rows: any[] = board?.[group] || [];

  return (
    <div>
      <div style={{ marginBottom: '20px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#F3F4F6', margin: 0 }}>Dispatch</h1>
        <p style={{ color: '#9CA3AF', margin: '4px 0 0 0' }}>
          Assign a chauffeur and vehicle, track acknowledgement, and handle declines. Nothing is offered to another chauffeur automatically.
        </p>
      </div>

      {message && (
        <div role="status" style={{ padding: '12px 16px', borderRadius: '8px', marginBottom: '20px', background: message.type === 'success' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)', border: `1px solid ${message.type === 'success' ? '#10B981' : '#EF4444'}`, color: message.type === 'success' ? '#6EE7B7' : '#FCA5A5' }}>
          {message.text}
        </div>
      )}

      {overview?.escalation_tasks?.length > 0 && (
        <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid #EF4444', borderRadius: '10px', padding: '16px 20px', marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <div style={{ color: '#F87171', fontWeight: 700 }}>&#9888; Needs attention ({overview.escalation_tasks.length})</div>
            <button onClick={handleResolveAll} style={{ background: 'rgba(239,68,68,0.2)', border: '1px solid #EF4444', color: '#FCA5A5', padding: '4px 12px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}>Resolve all</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {overview.escalation_tasks.map((task: any) => (
              <div key={task.id} style={{ fontSize: '0.85rem', color: '#E5E7EB', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.2)', padding: '8px 12px', borderRadius: '6px', gap: '12px' }}>
                <div><strong style={{ color: '#FCA5A5' }}>[{String(task.task_type).replace(/_/g, ' ').toUpperCase()}]</strong> {task.title} &ndash; {task.description}</div>
                <button onClick={() => handleResolveTask(task.id)} style={{ background: '#374151', border: '1px solid #4B5563', color: '#E5E7EB', padding: '3px 10px', borderRadius: '4px', fontSize: '0.75rem', cursor: 'pointer', whiteSpace: 'nowrap' }}>Resolve</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <form onSubmit={apply} style={{ background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '16px', marginBottom: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: '10px', alignItems: 'end' }}>
        <div><label style={label}>From date</label><input type="date" value={filters.date_from} onChange={setF('date_from')} style={field} /></div>
        <div><label style={label}>To date</label><input type="date" value={filters.date_to} onChange={setF('date_to')} style={field} /></div>
        <div>
          <label style={label}>Booking type</label>
          <select value={filters.service_type} onChange={setF('service_type')} style={field}>
            <option value="">Any</option><option value="point-to-point">Point to point</option><option value="hourly">Hourly</option><option value="multi-day">Multi-day</option>
          </select>
        </div>
        <div><label style={label}>Pickup area</label><input value={filters.pickup_area} onChange={setF('pickup_area')} placeholder="e.g. Heathrow" style={field} /></div>
        <div><label style={label}>Destination area</label><input value={filters.destination_area} onChange={setF('destination_area')} placeholder="e.g. Mayfair" style={field} /></div>
        <div><label style={label}>Vehicle type, make, model</label><input value={filters.vehicle} onChange={setF('vehicle')} placeholder="e.g. S-Class" style={field} /></div>
        <div>
          <label style={label}>Dispatch status</label>
          <select value={filters.dispatch_state} onChange={setF('dispatch_state')} style={field}>
            <option value="">Any</option><option value="unassigned">Unassigned</option><option value="offered_externally">Offered externally</option><option value="assigned">Assigned</option><option value="reassignment_required">Needs reassignment</option>
          </select>
        </div>
        <div>
          <label style={label}>Ride status</label>
          <select value={filters.ride_status} onChange={setF('ride_status')} style={field}>
            <option value="">Any</option><option value="planned">Planned</option><option value="acknowledged">Acknowledged</option><option value="en_route">En route</option><option value="completed">Completed</option><option value="no_show">No-show</option>
          </select>
        </div>
        <div>
          <label style={label}>Availability</label>
          <select value={filters.availability} onChange={setF('availability')} style={field}>
            <option value="">Any</option><option value="available">No chauffeur yet</option><option value="unavailable">Chauffeur marked unavailable</option>
          </select>
        </div>
        <div>
          <label style={label}>Preferred</label>
          <select value={filters.preferred} onChange={setF('preferred')} style={field}>
            <option value="">Any</option><option value="true">Preferred chauffeurs only</option>
          </select>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="submit" style={{ padding: '9px 16px', background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', borderRadius: '6px', cursor: 'pointer' }}>Apply</button>
          <button type="button" onClick={clear} style={{ padding: '9px 14px', background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', borderRadius: '6px', cursor: 'pointer' }}>Clear</button>
        </div>
      </form>

      {/* Group tabs */}
      <div role="tablist" aria-label="Dispatch groups" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
        {GROUPS.map((g) => (
          <button key={g.key} role="tab" aria-selected={group === g.key} onClick={() => setGroup(g.key)}
            style={{ padding: '8px 14px', borderRadius: '999px', border: `1px solid ${group === g.key ? '#D7B65D' : '#374151'}`, background: group === g.key ? 'rgba(215,182,93,0.15)' : '#12171B', color: group === g.key ? '#D7B65D' : '#E5E7EB', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}>
            {g.label} ({board?.counts?.[g.key] ?? 0})
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div style={{ color: '#9CA3AF', padding: '28px 0', textAlign: 'center', background: '#12171B', border: '1px solid #28313E', borderRadius: '10px' }}>
          No jobs in this group{Object.values(filters).some(Boolean) ? ' for these filters' : ''}.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {rows.map((job) => {
            const needsAction = job.dispatch_state === 'reassignment_required';
            const overdue = job.assignment_status === 'assigned' && job.acknowledgement_due_at && new Date(job.acknowledgement_due_at) < new Date();
            return (
              <div key={job.id} style={{ background: '#1A2127', border: `1px solid ${needsAction ? '#EF4444' : '#28313E'}`, borderRadius: '8px', padding: '16px', display: 'grid', gridTemplateColumns: '1fr auto', gap: '16px', alignItems: 'center' }}>
                <div style={{ gridColumn: '1 / -1', paddingBottom: 10, borderBottom: '1px solid #28313E' }}><JobTimelineStrip items={job.timeline || []} /></div>
                <div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap' }}>
                    <a href={`/admin/bookings/${job.booking_id}`} style={{ fontSize: '0.75rem', fontWeight: 800, color: '#D7B65D', background: '#0F1318', padding: '2px 8px', borderRadius: '4px', textDecoration: 'none' }}>{job.booking_reference}</a>
                    <span style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>{when(job.pickup_at)}</span>
                    <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '4px', background: '#1F2937', color: '#E5E7EB', fontWeight: 700 }}>{String(job.dispatch_state).replace(/_/g, ' ').toUpperCase()}</span>
                    {job.assigned_chauffeur_id && <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '4px', background: job.assignment_status === 'acknowledged' ? '#064E3B' : '#78350F', color: job.assignment_status === 'acknowledged' ? '#34D399' : '#FBBF24', fontWeight: 700 }}>{job.assignment_status === 'acknowledged' ? 'ACKNOWLEDGED' : 'AWAITING ACKNOWLEDGEMENT'}</span>}
                    {overdue && <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '4px', background: '#7F1D1D', color: '#FCA5A5', fontWeight: 700 }}>OVERDUE</span>}
                    {job.chauffeur_preferred && <span style={{ fontSize: '0.7rem', color: '#D7B65D' }}>&#9733; preferred</span>}
                  </div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#F3F4F6' }}>{job.pickup_address} &rarr; {job.dropoff_address}</div>
                  <div style={{ fontSize: '0.8rem', color: '#9CA3AF', marginTop: '6px', display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                    <span>{job.requested_vehicle_name || 'Vehicle not specified'} &bull; {job.passengers} pax &bull; ride: {String(job.service_status).replace(/_/g, ' ')}</span>
                    {job.chauffeur_callsign && <span>Chauffeur: <strong style={{ color: '#D7B65D' }}>{job.chauffeur_callsign}</strong> ({job.chauffeur_name}){job.availability_status === 'unavailable' ? ' — marked unavailable' : ''}</span>}
                    {job.supplier_name && <span>Supplier: <strong style={{ color: '#D7B65D' }}>{job.supplier_name}</strong>{job.agreed_supplier_price_pence != null ? ` at £${(job.agreed_supplier_price_pence / 100).toFixed(2)}` : ''}{job.provider_commitment_status === 'awaiting_named_resources' ? ` — driver pending${job.nomination_due_at ? `, due ${new Date(job.nomination_due_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}` : ''}</span>}
                    {job.registration_plate && <span>Vehicle: <strong style={{ color: '#38BDF8' }}>{job.registration_plate}</strong> ({job.vehicle_make} {job.vehicle_model})</span>}
                    {job.acknowledgement_due_at && job.assignment_status === 'assigned' && <span>Reply due by {new Date(job.acknowledgement_due_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {(group === 'unassigned') && (
                    <button onClick={() => openAlloc(job, 'assign')} style={{ padding: '8px 14px', background: '#D7B65D', color: '#0E1217', borderRadius: '6px', fontWeight: 700, fontSize: '0.8rem', border: 'none', cursor: 'pointer' }}>
                      {needsAction ? 'Choose another chauffeur' : 'Choose chauffeur'}
                    </button>
                  )}
                  {group === 'unassigned' && (
                    <button onClick={() => openPublish(job)} style={{ padding: '8px 14px', background: '#1F2937', border: '1px solid #D7B65D', color: '#D7B65D', borderRadius: '6px', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}>
                      Publish to suppliers
                    </button>
                  )}
                  {group === 'offered_externally' && (
                    <a href="/admin/marketplace" style={{ padding: '8px 14px', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', fontSize: '0.8rem', textDecoration: 'none' }}>View responses</a>
                  )}
                  {group === 'assigned' && (
                    <>
                      <button onClick={() => openAlloc(job, 'reassign')} style={{ padding: '6px 12px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer' }}>Reassign</button>
                      <button onClick={() => handleRelease(job)} style={{ padding: '6px 12px', background: 'transparent', border: '1px solid #7F1D1D', color: '#F87171', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer' }}>Release</button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Chauffeur availability */}
      <div style={{ marginTop: '28px', background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '20px' }}>
        <h2 style={{ fontSize: '1.1rem', color: '#F3F4F6', margin: '0 0 4px 0' }}>Chauffeur availability</h2>
        <p style={{ color: '#9CA3AF', fontSize: '0.8rem', margin: '0 0 12px 0' }}>
          The status line shows what each chauffeur is doing from their assigned jobs. The button only marks whether they take new work. Availability for a job also considers leave, blocks, existing jobs and travel buffers.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))', gap: '10px' }}>
          {overview?.chauffeurs?.map((c: any) => (
            <div key={c.id} style={{ background: '#1A2127', border: '1px solid #28313E', borderRadius: '8px', padding: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
              <div>
                <div style={{ color: '#F3F4F6', fontWeight: 700 }}>{c.callsign} <span style={{ color: '#9CA3AF', fontWeight: 400 }}>{c.full_name}</span></div>
                {(() => {
                  // What the chauffeur is doing now comes from their jobs; the button below only sets whether they take new work.
                  const fmt = (d: string) => new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
                  let text = 'Free: no jobs assigned';
                  let color = '#34D399';
                  if (c.active_jobs > 0) { text = `On a job now${c.current_ref ? ` (${c.current_ref})` : ''}`; color = '#60A5FA'; }
                  else if (c.upcoming_jobs > 0) {
                    text = `Assigned: ${c.upcoming_jobs} job${c.upcoming_jobs > 1 ? 's' : ''}, next ${c.next_job_ref || ''} ${c.next_job_at ? fmt(c.next_job_at) : ''}${c.awaiting_ack > 0 ? ` (${c.awaiting_ack} awaiting confirmation)` : ''}`;
                    color = '#FBBF24';
                  }
                  return (
                    <>
                      <div style={{ fontSize: '0.75rem', color, fontWeight: 600 }}>{text}</div>
                      {c.availability_status === 'unavailable' && <div style={{ fontSize: '0.72rem', color: '#F87171' }}>Marked unavailable for new work{c.availability_note ? `: ${c.availability_note}` : ''}</div>}
                    </>
                  );
                })()}
                {Array.isArray(c.service_areas) && c.service_areas.length > 0 && <div style={{ fontSize: '0.7rem', color: '#9CA3AF' }}>Areas: {c.service_areas.join(', ')}</div>}
              </div>
              <button onClick={() => toggleAvailability(c)} style={{ padding: '5px 10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                {c.availability_status === 'unavailable' ? 'Allow new work' : 'Make unavailable'}
              </button>
            </div>
          ))}
        </div>
      </div>


      {/* Publish dialog */}
      {pub && (
        <div role="dialog" aria-modal="true" aria-label="Publish to suppliers" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' }}>
          <div style={{ background: '#161C24', border: '1px solid #374151', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '560px', maxHeight: '92vh', overflowY: 'auto' }}>
            <h3 style={{ color: '#F3F4F6', margin: '0 0 4px 0' }}>Publish to suppliers &bull; {pub.booking_reference}</h3>
            <p style={{ color: '#9CA3AF', fontSize: '0.85rem', margin: '0 0 14px 0' }}>
              Suppliers see only an approximate area, the time, vehicle and passenger numbers. Customer details and exact addresses stay hidden until the job is awarded.
            </p>
            <form onSubmit={submitPublish} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label htmlFor="pub-mode" style={label}>How suppliers respond</label>
                <select id="pub-mode" value={pubForm.mode} onChange={(e) => setPubForm({ ...pubForm, mode: e.target.value })} style={field}>
                  <option value="fixed_rate">Fixed rate: suppliers accept your price</option>
                  <option value="request_for_quotation">Request for quotations: suppliers send a price</option>
                  <option value="target_price">Target price: show a target, allow other quotes</option>
                </select>
              </div>
              <fieldset style={{ border: '1px solid #374151', borderRadius: '6px', padding: '8px 10px', margin: 0 }}>
                <legend style={label}>Vehicle model groups (tick one or more; none = best match for this vehicle)</legend>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
                  {groupsList.map((g) => (
                    <label key={g.id} style={{ color: '#E5E7EB', fontSize: '0.85rem' }}>
                      <input
                        type="checkbox"
                        checked={pubForm.group_ids.includes(g.id)}
                        onChange={(e) => setPubForm({ ...pubForm, group_ids: e.target.checked ? [...pubForm.group_ids, g.id] : pubForm.group_ids.filter((x) => x !== g.id) })}
                      />{' '}
                      {g.name} ({g.approved_members} approved)
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset style={{ border: '1px solid #374151', borderRadius: '6px', padding: '8px 10px', margin: 0 }}>
                <legend style={label}>Included in chauffeur rate (the chauffeur is not paid these on top)</legend>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
                  <label style={{ color: '#E5E7EB', fontSize: '0.85rem' }}><input type="checkbox" checked={pubForm.inc_congestion} onChange={(e) => setPubForm({ ...pubForm, inc_congestion: e.target.checked })} /> Congestion charge</label>
                  <label style={{ color: '#E5E7EB', fontSize: '0.85rem' }}><input type="checkbox" checked={pubForm.inc_parking} onChange={(e) => setPubForm({ ...pubForm, inc_parking: e.target.checked })} /> Parking fees</label>
                  <label style={{ color: '#E5E7EB', fontSize: '0.85rem' }}><input type="checkbox" checked={pubForm.inc_tolls} onChange={(e) => setPubForm({ ...pubForm, inc_tolls: e.target.checked })} /> Tolls</label>
                </div>
              </fieldset>
              {pubForm.mode !== 'request_for_quotation' && (
                <div>
                  <label htmlFor="pub-price" style={label}>{pubForm.mode === 'fixed_rate' ? 'Price you will pay the supplier (£)' : 'Target price (£)'}</label>
                  <input id="pub-price" required inputMode="decimal" value={pubForm.pounds} onChange={(e) => setPubForm({ ...pubForm, pounds: e.target.value })} placeholder="180.00" style={field} />
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label htmlFor="pub-deadline" style={label}>{pubForm.mode === 'fixed_rate' ? 'Closes (optional)' : 'Quotation deadline'}</label>
                  <DateTimeInput id="pub-deadline" required={pubForm.mode !== 'fixed_rate'} value={pubForm.deadline} onChange={(e) => setPubForm({ ...pubForm, deadline: e.target.value })} style={field} />
                </div>
                <div style={{ color: '#9CA3AF', fontSize: '0.85rem', gridColumn: '1 / -1' }}>Favourite chauffeurs see this job for the first 30 minutes; everyone else with a fitting approved vehicle sees it after that.</div>
              </div>
              {pubForm.mode === 'fixed_rate' && (
                <div>
                  <label htmlFor="pub-method" style={label}>Who gets the job</label>
                  <select id="pub-method" value={pubForm.method} onChange={(e) => setPubForm({ ...pubForm, method: e.target.value })} style={field}>
                    <option value="admin_approval">An administrator approves the supplier (recommended)</option>
                    <option value="first_accept">The first eligible supplier to accept gets it automatically</option>
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="pub-collector" style={label}>Who collects payment from the customer</label>
                <select id="pub-collector" value={pubForm.collector} onChange={(e) => setPubForm({ ...pubForm, collector: e.target.value })} style={field}>
                  <option value="company">Comfort Chauffeurs</option><option value="supplier">The supplier</option><option value="mixed">Part each</option><option value="to_be_confirmed">To be confirmed</option>
                </select>
              </div>
              <div>
                <label htmlFor="pub-instr" style={label}>Instructions suppliers may see (do not include customer details)</label>
                <textarea id="pub-instr" rows={2} value={pubForm.instructions} onChange={(e) => setPubForm({ ...pubForm, instructions: e.target.value })} style={field} />
              </div>
              {pubError && <div role="alert" style={{ color: '#FCA5A5', background: 'rgba(248,113,113,0.1)', border: '1px solid #7F1D1D', borderRadius: '6px', padding: '8px 10px' }}>{pubError}</div>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" onClick={() => setPub(null)} style={{ padding: '8px 16px', background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', borderRadius: '6px', cursor: 'pointer' }}>Cancel</button>
                <button type="submit" disabled={submitting} style={{ padding: '8px 18px', background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', borderRadius: '6px', cursor: submitting ? 'not-allowed' : 'pointer' }}>
                  {submitting ? 'Publishing...' : 'Publish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Allocation dialog */}
      {alloc && (
        <div role="dialog" aria-modal="true" aria-label="Choose chauffeur" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' }}>
          <div style={{ background: '#161C24', border: '1px solid #374151', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '640px', maxHeight: '92vh', overflowY: 'auto' }}>
            <h3 style={{ color: '#F3F4F6', margin: '0 0 4px 0' }}>{alloc.mode === 'assign' ? 'Choose chauffeur' : 'Reassign'} &bull; {alloc.job.booking_reference}</h3>
            <p style={{ color: '#9CA3AF', fontSize: '0.85rem', margin: '0 0 14px 0' }}>
              {alloc.job.pickup_address} &bull; {alloc.job.passengers} passengers &bull; {when(alloc.job.pickup_at)}
            </p>

            {!alloc.data ? (
              <div style={{ color: '#D7B65D', padding: '20px 0' }}>Checking who is free...</div>
            ) : (
              <form onSubmit={submitAlloc} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {alloc.history?.assignments?.length > 0 && (
                  <div style={{ background: '#1A2127', border: '1px solid #28313E', borderRadius: '8px', padding: '10px 12px', fontSize: '0.8rem', color: '#9CA3AF' }}>
                    <strong style={{ color: '#E5E7EB' }}>Earlier assignments</strong>
                    {alloc.history.assignments.map((a: any) => (
                      <div key={a.id}>{a.callsign || 'Unknown'} &ndash; {String(a.status).replace('_', ' ')}{a.decline_reason ? ` (${a.decline_reason})` : ''}</div>
                    ))}
                  </div>
                )}

                <div>
                  <label style={label}>Chauffeurs (preferred first, then available, then others)</label>
                  <div role="listbox" aria-label="Eligible chauffeurs" style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '240px', overflowY: 'auto' }}>
                    {alloc.data.chauffeurs.map((c: any) => (
                      <button type="button" role="option" aria-selected={chauffeurId === c.chauffeur_id} key={c.chauffeur_id} onClick={() => pickChauffeur(c.chauffeur_id)}
                        style={{ textAlign: 'left', padding: '10px 12px', borderRadius: '8px', cursor: 'pointer', background: chauffeurId === c.chauffeur_id ? 'rgba(215,182,93,0.12)' : '#1A2127', border: `1px solid ${chauffeurId === c.chauffeur_id ? '#D7B65D' : '#28313E'}`, color: '#F3F4F6' }}>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                          <strong>{c.callsign}</strong><span style={{ color: '#9CA3AF' }}>{c.full_name}</span>
                          {c.preferred && <span style={{ color: '#D7B65D', fontSize: '0.75rem' }}>&#9733; preferred{c.preference_rank ? ` #${c.preference_rank}` : ''}</span>}
                          <span style={{ fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', background: '#1F2937', color: '#9CA3AF' }}>{c.employment === 'supplier' ? `supplier: ${c.supplier?.name || ''}` : 'company'}</span>
                          <span style={{ marginLeft: 'auto', fontSize: '0.75rem', fontWeight: 700, color: c.eligible ? '#34D399' : c.can_override ? '#FBBF24' : '#F87171' }}>
                            {c.eligible ? 'Available' : c.can_override ? 'Conflict' : 'Not eligible'}
                          </span>
                        </div>
                        {c.outside_working_hours && <div style={{ fontSize: '0.75rem', color: '#FBBF24' }}>Outside their usual working hours</div>}
                        {c.issues.map((i: any) => <div key={i.code} style={{ fontSize: '0.75rem', color: i.overridable ? '#FBBF24' : '#F87171' }}>{i.message}</div>)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="alloc-vehicle" style={label}>Vehicle</label>
                  <select id="alloc-vehicle" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} style={field} required>
                    <option value="" disabled>Select a vehicle</option>
                    {alloc.data.vehicles.map((v: any) => (
                      <option key={v.id} value={v.id}>
                        {v.registration_plate} — {v.make} {v.model} ({v.seating_capacity} seats){v.eligible ? '' : ' — has issues'}
                      </option>
                    ))}
                  </select>
                  {chosenVehicle?.issues?.map((i: any) => <div key={i.code} style={{ fontSize: '0.75rem', color: i.overridable ? '#FBBF24' : '#F87171', marginTop: '4px' }}>{i.message}</div>)}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label htmlFor="alloc-comp" style={label}>Chauffeur compensation</label>
                    <select id="alloc-comp" value={compType} onChange={(e) => setCompType(e.target.value)} style={field}>
                      <option value="none">Not set yet</option>
                      {chosen?.employment !== 'supplier' && <option value="salaried">Salaried (no extra pay)</option>}
                      {chosen?.employment !== 'supplier' && <option value="per_job">Fixed pay for this job</option>}
                      {chosen?.employment === 'supplier' && <option value="supplier_fee">Supplier fee (payable)</option>}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="alloc-amt" style={label}>Amount (£)</label>
                    <input id="alloc-amt" inputMode="decimal" disabled={compType === 'none' || compType === 'salaried'} value={compPounds} onChange={(e) => setCompPounds(e.target.value)} placeholder="85.00" style={field} />
                  </div>
                </div>
                {chosen?.employment === 'supplier' && <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>This chauffeur works for a supplier, so the amount is recorded as a payable supplier fee.</div>}

                {alloc.mode === 'assign' ? (
                  <div><label htmlFor="alloc-notes" style={label}>Instructions for the chauffeur</label><textarea id="alloc-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} style={field} /></div>
                ) : (
                  <div><label htmlFor="alloc-reason" style={label}>Reason for reassignment (kept in the history)</label><input id="alloc-reason" required value={reason} onChange={(e) => setReason(e.target.value)} style={field} /></div>
                )}

                {blocking.length > 0 && (
                  <div role="alert" style={{ color: '#FCA5A5', fontSize: '0.85rem', border: '1px solid #7F1D1D', borderRadius: '6px', padding: '8px 10px' }}>
                    This combination cannot be assigned (documents, capacity or status) and cannot be overridden.
                  </div>
                )}
                {needsOverride && (
                  isAdmin ? (
                    <div style={{ border: '1px solid #92400E', borderRadius: '8px', padding: '10px 12px' }}>
                      <div style={{ color: '#FBBF24', fontSize: '0.85rem', fontWeight: 700 }}>Schedule or availability conflict</div>
                      <label htmlFor="alloc-override" style={label}>Administrator override: say why this is acceptable (recorded in the audit log)</label>
                      <input id="alloc-override" required minLength={5} value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} style={field} />
                    </div>
                  ) : (
                    <div role="alert" style={{ color: '#FBBF24', fontSize: '0.85rem', border: '1px solid #92400E', borderRadius: '6px', padding: '8px 10px' }}>
                      There is a conflict. Only an administrator can override it, so please choose someone else or ask an administrator.
                    </div>
                  )
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                  <button type="button" onClick={() => setAlloc(null)} style={{ padding: '8px 16px', background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', borderRadius: '6px', cursor: 'pointer' }}>Cancel</button>
                  <button type="submit" disabled={submitting || !chauffeurId || !vehicleId || blocking.length > 0 || (needsOverride && !isAdmin)}
                    style={{ padding: '8px 18px', background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', borderRadius: '6px', cursor: submitting || blocking.length > 0 ? 'not-allowed' : 'pointer', opacity: submitting || blocking.length > 0 || (needsOverride && !isAdmin) ? 0.5 : 1 }}>
                    {submitting ? 'Checking and assigning...' : needsOverride ? 'Assign with override' : alloc.mode === 'assign' ? 'Assign and notify' : 'Reassign and notify'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
