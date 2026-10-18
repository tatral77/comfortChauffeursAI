'use client';

import React, { useEffect, useState } from 'react';
import {
  getDispatchOverview,
  assignJob,
  reassignJob,
  releaseAssignment,
  resolveDispatchTask,
  resolveAllDispatchTasks
} from '@/lib/api';

export default function AdminDispatchPage() {
  const [overview, setOverview] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Assign Modal State
  const [assignModalJob, setAssignModalJob] = useState<any | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState('');
  const [selectedChauffeur, setSelectedChauffeur] = useState('');
  const [bufferBefore, setBufferBefore] = useState(45);
  const [bufferAfter, setBufferAfter] = useState(45);
  const [assignNotes, setAssignNotes] = useState('');

  // Reassign Modal State
  const [reassignModalJob, setReassignModalJob] = useState<any | null>(null);
  const [newVehicle, setNewVehicle] = useState('');
  const [newChauffeur, setNewChauffeur] = useState('');
  const [reassignReason, setReassignReason] = useState('Operational adjustment');

  async function loadData() {
    try {
      const data = await getDispatchOverview();
      setOverview(data);
      if (data.vehicles?.length > 0) setSelectedVehicle(data.vehicles[0].id);
      if (data.chauffeurs?.length > 0) setSelectedChauffeur(data.chauffeurs[0].id);
      if (data.vehicles?.length > 0) setNewVehicle(data.vehicles[0].id);
      if (data.chauffeurs?.length > 0) setNewChauffeur(data.chauffeurs[0].id);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to load dispatch console.' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleAssignSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!assignModalJob) return;
    setSubmitting(true);
    setMessage(null);
    try {
      await assignJob({
        job_id: assignModalJob.id,
        vehicle_id: selectedVehicle,
        chauffeur_id: selectedChauffeur,
        buffer_before_minutes: bufferBefore,
        buffer_after_minutes: bufferAfter,
        notes: assignNotes || undefined
      });
      setMessage({ type: 'success', text: `Job ${assignModalJob.booking_reference} successfully assigned.` });
      setAssignModalJob(null);
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Assignment failed.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReassignSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reassignModalJob) return;
    setSubmitting(true);
    setMessage(null);
    try {
      await reassignJob(reassignModalJob.id, {
        new_vehicle_id: newVehicle,
        new_chauffeur_id: newChauffeur,
        reason: reassignReason
      });
      setMessage({ type: 'success', text: `Job ${reassignModalJob.booking_reference} successfully reassigned.` });
      setReassignModalJob(null);
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Reassignment failed.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRelease(jobId: string, ref: string) {
    if (!confirm(`Are you sure you want to release the assignment for ${ref}?`)) return;
    setSubmitting(true);
    try {
      await releaseAssignment(jobId, 'Released by operations dispatcher');
      setMessage({ type: 'success', text: `Assignment for ${ref} released.` });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to release assignment.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResolveTask(taskId: string) {
    try {
      await resolveDispatchTask(taskId);
      setMessage({ type: 'success', text: 'Operational task marked as resolved.' });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to resolve task.' });
    }
  }

  async function handleResolveAll() {
    if (!confirm('Mark all active operational escalation tasks as resolved?')) return;
    try {
      await resolveAllDispatchTasks();
      setMessage({ type: 'success', text: 'All operational escalation tasks resolved.' });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to resolve tasks.' });
    }
  }

  if (loading) {
    return <div style={{ color: '#D7B65D', padding: '40px 0' }}>Loading dispatch timeline & allocations...</div>;
  }

  return (
    <div>
      {/* Title */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#F3F4F6', margin: 0 }}>
            Dispatch & Allocation Workspace
          </h1>
          <p style={{ color: '#9CA3AF', margin: '4px 0 0 0' }}>
            London Chauffeur Operations &bull; Concurrency-Safe Resource Reservation Engine
          </p>
        </div>
      </div>

      {message && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '8px',
            marginBottom: '24px',
            background: message.type === 'success' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
            border: `1px solid ${message.type === 'success' ? '#10B981' : '#EF4444'}`,
            color: message.type === 'success' ? '#6EE7B7' : '#FCA5A5'
          }}
        >
          {message.text}
        </div>
      )}

      {/* Escalation Tasks / Alerts Banner */}
      {overview?.escalation_tasks?.length > 0 && (
        <div style={{ background: 'rgba(239, 68, 68, 0.08)', border: '1px solid #EF4444', borderRadius: '10px', padding: '16px 20px', marginBottom: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#F87171', fontWeight: 700, fontSize: '0.95rem' }}>
              &#9888; Active Operational Tasks & Escalations ({overview.escalation_tasks.length})
            </div>
            <button
              onClick={handleResolveAll}
              style={{
                background: 'rgba(239, 68, 68, 0.2)',
                border: '1px solid #EF4444',
                color: '#FCA5A5',
                padding: '4px 12px',
                borderRadius: '4px',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Clear / Resolve All
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {overview.escalation_tasks.map((task: any) => (
              <div key={task.id} style={{ fontSize: '0.85rem', color: '#E5E7EB', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.2)', padding: '8px 12px', borderRadius: '6px' }}>
                <div style={{ flex: 1, paddingRight: '12px' }}>
                  <strong style={{ color: '#FCA5A5' }}>[{task.task_type.toUpperCase()}]</strong> {task.title} &ndash; {task.description}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ color: '#9CA3AF', fontSize: '0.75rem' }}>Status: {task.status}</span>
                  <button
                    onClick={() => handleResolveTask(task.id)}
                    style={{
                      background: '#374151',
                      border: '1px solid #4B5563',
                      color: '#E5E7EB',
                      padding: '3px 10px',
                      borderRadius: '4px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Two-Column Grid: Unassigned Queue vs Timeline */}
      <div style={{ display: 'grid', gridTemplateColumns: '420px 1fr', gap: '24px' }}>
        {/* Left: Unassigned Queue */}
        <div style={{ background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid #28313E', paddingBottom: '10px' }}>
            <h2 style={{ fontSize: '1.1rem', color: '#F3F4F6', margin: 0 }}>
              Unassigned Queue ({overview?.unassigned_jobs?.length || 0})
            </h2>
            <span style={{ fontSize: '0.75rem', background: '#F59E0B', color: '#000', padding: '2px 8px', borderRadius: '4px', fontWeight: 800 }}>
              PENDING ALLOCATION
            </span>
          </div>

          {(!overview?.unassigned_jobs || overview.unassigned_jobs.length === 0) ? (
            <div style={{ color: '#9CA3AF', fontSize: '0.85rem', padding: '24px 0', textAlign: 'center' }}>
              All confirmed transfers are currently allocated.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {overview.unassigned_jobs.map((job: any) => (
                <div
                  key={job.id}
                  style={{
                    background: '#1A2127',
                    border: '1px solid #374151',
                    borderRadius: '8px',
                    padding: '14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#D7B65D' }}>{job.booking_reference}</span>
                    <span style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>
                      {new Date(job.pickup_at).toLocaleDateString('en-GB')} {new Date(job.pickup_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  <div style={{ fontSize: '0.85rem', color: '#F3F4F6', fontWeight: 600 }}>
                    {job.pickup_address} &rarr; {job.dropoff_address}
                  </div>

                  <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>
                    Requested: <strong style={{ color: '#E5E7EB' }}>{job.requested_vehicle_name}</strong> &bull; {job.passengers} Pax &bull; {job.large_suitcases} Bags
                  </div>

                  <button
                    onClick={() => setAssignModalJob(job)}
                    style={{
                      marginTop: '4px',
                      background: '#D7B65D',
                      color: '#0E1217',
                      padding: '8px',
                      borderRadius: '6px',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      border: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    Allocate Vehicle & Chauffeur &rarr;
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Active Dispatch Timeline */}
        <div style={{ background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid #28313E', paddingBottom: '10px' }}>
            <h2 style={{ fontSize: '1.1rem', color: '#F3F4F6', margin: 0 }}>
              Live Schedule & Allocated Transfers ({overview?.timeline_jobs?.length || 0})
            </h2>
            <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>
              Buffers: <span style={{ color: '#D7B65D' }}>45m Pre / 45m Post Included</span>
            </div>
          </div>

          {(!overview?.timeline_jobs || overview.timeline_jobs.length === 0) ? (
            <div style={{ color: '#9CA3AF', fontSize: '0.85rem', padding: '30px 0', textAlign: 'center' }}>
              No allocated transfers currently scheduled.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {overview.timeline_jobs.map((job: any) => (
                <div
                  key={job.id}
                  style={{
                    background: '#1A2127',
                    border: '1px solid #28313E',
                    borderRadius: '8px',
                    padding: '16px',
                    display: 'grid',
                    gridTemplateColumns: '1fr auto',
                    gap: '16px',
                    alignItems: 'center'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px' }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#D7B65D', background: '#0F1318', padding: '2px 8px', borderRadius: '4px' }}>
                        {job.booking_reference}
                      </span>
                      <span style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>
                        {new Date(job.pickup_at).toLocaleDateString('en-GB')} at {new Date(job.pickup_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: '#064E3B', color: '#34D399', fontWeight: 700 }}>
                        {job.service_status.toUpperCase()}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#F3F4F6' }}>
                      {job.pickup_address} &rarr; {job.dropoff_address}
                    </div>

                    <div style={{ fontSize: '0.8rem', color: '#9CA3AF', marginTop: '6px', display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                      <div>
                        Chauffeur: <strong style={{ color: '#D7B65D' }}>{job.chauffeur_callsign}</strong> ({job.chauffeur_name})
                      </div>
                      <div>
                        Vehicle: <strong style={{ color: '#38BDF8' }}>{job.registration_plate}</strong> ({job.vehicle_make} {job.vehicle_model})
                      </div>
                      <div>
                        Load: <strong style={{ color: '#E5E7EB' }}>{job.passengers} Pax</strong>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      onClick={() => setReassignModalJob(job)}
                      style={{
                        padding: '6px 12px',
                        background: '#1F2937',
                        border: '1px solid #374151',
                        color: '#F3F4F6',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        cursor: 'pointer'
                      }}
                    >
                      Reassign
                    </button>
                    <button
                      onClick={() => handleRelease(job.id, job.booking_reference)}
                      style={{
                        padding: '6px 12px',
                        background: 'transparent',
                        border: '1px solid #7F1D1D',
                        color: '#F87171',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        cursor: 'pointer'
                      }}
                    >
                      Release
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ASSIGN MODAL */}
      {assignModalJob && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div style={{ background: '#161C24', border: '1px solid #374151', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '500px' }}>
            <h3 style={{ color: '#F3F4F6', margin: '0 0 8px 0' }}>
              Allocate Service &bull; {assignModalJob.booking_reference}
            </h3>
            <p style={{ color: '#9CA3AF', fontSize: '0.85rem', margin: '0 0 16px 0' }}>
              {assignModalJob.pickup_address} &bull; {assignModalJob.passengers} Passengers &bull; Scheduled {new Date(assignModalJob.pickup_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
            </p>

            <form onSubmit={handleAssignSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Select Physical Vehicle</label>
                <select
                  value={selectedVehicle}
                  onChange={(e) => setSelectedVehicle(e.target.value)}
                  style={{ width: '100%', padding: '10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                >
                  {overview?.vehicles?.map((v: any) => (
                    <option key={v.id} value={v.id}>
                      {v.registration_plate} — {v.make} {v.model} ({v.seating_capacity} seats) [{v.operating_status}]
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Select Company Chauffeur</label>
                <select
                  value={selectedChauffeur}
                  onChange={(e) => setSelectedChauffeur(e.target.value)}
                  style={{ width: '100%', padding: '10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                >
                  {overview?.chauffeurs?.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.callsign} — {c.full_name} ({c.phone}) [{c.employment_status}]
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Buffer Before (Minutes)</label>
                  <input
                    type="number"
                    value={bufferBefore}
                    onChange={(e) => setBufferBefore(parseInt(e.target.value, 10))}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Buffer After (Minutes)</label>
                  <input
                    type="number"
                    value={bufferAfter}
                    onChange={(e) => setBufferAfter(parseInt(e.target.value, 10))}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Internal Dispatch Notes</label>
                <textarea
                  rows={2}
                  placeholder="Instructions for chauffeur..."
                  value={assignNotes}
                  onChange={(e) => setAssignNotes(e.target.value)}
                  style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setAssignModalJob(null)}
                  style={{ padding: '8px 16px', background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '8px 18px', background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', borderRadius: '6px', cursor: submitting ? 'not-allowed' : 'pointer' }}
                >
                  {submitting ? 'Verifying & Assigning...' : 'Commit Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REASSIGN MODAL */}
      {reassignModalJob && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div style={{ background: '#161C24', border: '1px solid #374151', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '500px' }}>
            <h3 style={{ color: '#F3F4F6', margin: '0 0 8px 0' }}>
              Reassign Resources &bull; {reassignModalJob.booking_reference}
            </h3>
            <p style={{ color: '#9CA3AF', fontSize: '0.85rem', margin: '0 0 16px 0' }}>
              Atomic replacement. If verification fails, current assignment remains intact.
            </p>

            <form onSubmit={handleReassignSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>New Physical Vehicle</label>
                <select
                  value={newVehicle}
                  onChange={(e) => setNewVehicle(e.target.value)}
                  style={{ width: '100%', padding: '10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                >
                  {overview?.vehicles?.map((v: any) => (
                    <option key={v.id} value={v.id}>
                      {v.registration_plate} — {v.make} {v.model} ({v.seating_capacity} seats)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>New Company Chauffeur</label>
                <select
                  value={newChauffeur}
                  onChange={(e) => setNewChauffeur(e.target.value)}
                  style={{ width: '100%', padding: '10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                >
                  {overview?.chauffeurs?.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.callsign} — {c.full_name} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Reason for Reassignment</label>
                <input
                  type="text"
                  required
                  value={reassignReason}
                  onChange={(e) => setReassignReason(e.target.value)}
                  style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setReassignModalJob(null)}
                  style={{ padding: '8px 16px', background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '8px 18px', background: '#38BDF8', color: '#0E1217', fontWeight: 700, border: 'none', borderRadius: '6px', cursor: submitting ? 'not-allowed' : 'pointer' }}
                >
                  {submitting ? 'Executing Reassignment...' : 'Confirm Reassignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
