'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  getChauffeurJobById,
  progressChauffeurJob,
  submitChauffeurExpense
} from '../../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';
import { ChauffeurTripPanel } from '@/components/TripChargesPanels';

const MILESTONES = [
  { key: 'planned', label: 'Assigned' },
  { key: 'acknowledged', label: 'Acknowledged' },
  { key: 'en_route', label: 'En Route' },
  { key: 'arrived', label: 'Arrived at Pickup' },
  { key: 'passenger_onboard', label: 'Passenger on Board' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'completed', label: 'Completed' }
];

export default function ChauffeurJobDetailPage() {
  const params = useParams();
  const id = params?.id as string;

  const [job, setJob] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Expense Form State
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expenseCategory, setExpenseCategory] = useState('parking');
  const [expenseAmount, setExpenseAmount] = useState('15.00');
  const [expenseReceipt, setExpenseReceipt] = useState('');

  // Incident / No Show Form State
  const [showIncidentModal, setShowIncidentModal] = useState(false);
  const [incidentType, setIncidentType] = useState('no_show');
  const [incidentNotes, setIncidentNotes] = useState('');

  async function loadJob() {
    try {
      setError(null);
      const data = await getChauffeurJobById(id);
      setJob(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load job details.');
    } finally {
      setLoading(false);
    }
  }

  const tick = useLiveTick();
  useEffect(() => {
    if (id) loadJob();
  }, [id, tick]);

  async function handleAction(actionKey: string, notes?: string) {
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await progressChauffeurJob(id, actionKey, { notes });
      setSuccessMsg(`Status updated to: ${actionKey.toUpperCase().replace('_', ' ')}`);
      await loadJob();
    } catch (err: any) {
      setError(err.message || `Failed to update to ${actionKey}`);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleExpenseSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const pence = Math.round(parseFloat(expenseAmount) * 100);
      await submitChauffeurExpense({
        job_id: id,
        category: expenseCategory,
        amount_pence: pence,
        receipt_reference: expenseReceipt || undefined
      });
      setShowExpenseModal(false);
      setSuccessMsg('Expense submitted for operational review.');
    } catch (err: any) {
      setError(err.message || 'Failed to submit expense.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleIncidentSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await handleAction(incidentType, incidentNotes);
      setShowIncidentModal(false);
    } catch (err: any) {
      setError(err.message || 'Failed to record exception.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading journey workspace..." />;
  }

  if (!job) {
    return (
      <div style={{ background: '#161C24', padding: '30px', borderRadius: '8px', color: '#EF4444' }}>
        {error || 'Job not found or access denied.'}
      </div>
    );
  }

  const currentIdx = MILESTONES.findIndex((m) => m.key === job.service_status);
  const nextMilestone = currentIdx >= 0 && currentIdx < MILESTONES.length - 1 ? MILESTONES[currentIdx + 1] : null;

  return (
    <div>
      {/* Top Breadcrumb */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <Link href="/chauffeur/jobs" style={{ color: '#9CA3AF', textDecoration: 'none', fontSize: '0.875rem' }}>
          &larr; Back to My Jobs
        </Link>
        <div style={{ fontSize: '0.85rem', color: '#9CA3AF' }}>
          Operations Contact: <strong style={{ color: '#D7B65D' }}>+44 20 3617 1118</strong>
        </div>
      </div>

      {/* Main Title & Status Card */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '12px', padding: '24px', marginBottom: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#D7B65D', background: '#1F2937', padding: '4px 10px', borderRadius: '4px' }}>
                {job.booking_reference}
              </span>
              <span style={{ fontSize: '0.85rem', color: '#9CA3AF' }}>
                {job.service_type.toUpperCase()} TRANSFER
              </span>
            </div>
            <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.8rem', color: '#F3F4F6', margin: 0 }}>
              {job.pickup_address} &rarr; {job.dropoff_address}
            </h1>
            <p style={{ color: '#9CA3AF', marginTop: '6px' }}>
              Pickup scheduled for: <strong style={{ color: '#D7B65D' }}>{new Date(job.pickup_at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} at {new Date(job.pickup_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</strong>
            </p>
          </div>

          {/* Quick External Actions */}
          <div style={{ display: 'flex', gap: '10px' }}>
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(job.pickup_address)}`}
              target="_blank"
              rel="noreferrer"
              style={{
                background: '#1F2937',
                border: '1px solid #374151',
                color: '#38BDF8',
                padding: '8px 16px',
                borderRadius: '6px',
                fontSize: '0.85rem',
                textDecoration: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              &#128506; Navigate to Pickup
            </a>
            <a
              href={`tel:${job.passenger_phone}`}
              style={{
                background: '#1F2937',
                border: '1px solid #374151',
                color: '#34D399',
                padding: '8px 16px',
                borderRadius: '6px',
                fontSize: '0.85rem',
                textDecoration: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              &#128222; Call Passenger
            </a>
          </div>
        </div>

        {error && (
          <div style={{ marginTop: '16px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid #EF4444', color: '#FCA5A5', padding: '10px 14px', borderRadius: '6px' }}>
            {error}
          </div>
        )}

        {successMsg && (
          <div style={{ marginTop: '16px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid #10B981', color: '#6EE7B7', padding: '10px 14px', borderRadius: '6px' }}>
            {successMsg}
          </div>
        )}

        {/* Milestone Steps Progress Bar */}
        <div style={{ marginTop: '28px', borderTop: '1px solid #28313E', paddingTop: '24px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${MILESTONES.length}, 1fr)`, gap: '8px', textAlign: 'center' }}>
            {MILESTONES.map((m, idx) => {
              const isPast = idx <= currentIdx;
              const isCurrent = idx === currentIdx;
              return (
                <div key={m.key}>
                  <div
                    style={{
                      height: '6px',
                      borderRadius: '3px',
                      background: isCurrent ? '#D7B65D' : isPast ? '#10B981' : '#374151',
                      marginBottom: '8px'
                    }}
                  />
                  <span
                    style={{
                      fontSize: '0.72rem',
                      color: isCurrent ? '#D7B65D' : isPast ? '#E5E7EB' : '#6B7280',
                      fontWeight: isCurrent || isPast ? 700 : 500
                    }}
                  >
                    {m.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Big Progression Action Button */}
        {nextMilestone && job.service_status !== 'completed' && job.service_status !== 'no_show' && (
          <div style={{ marginTop: '24px', background: '#1F2937', padding: '16px', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>NEXT OPERATIONAL STEP</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#F3F4F6' }}>
                Advance status to &ldquo;{nextMilestone.label}&rdquo;
              </div>
            </div>
            <button
              onClick={() => handleAction(nextMilestone.key)}
              disabled={submitting}
              style={{
                background: '#D7B65D',
                color: '#0F1318',
                padding: '12px 28px',
                borderRadius: '8px',
                fontWeight: 800,
                fontSize: '1rem',
                border: 'none',
                cursor: submitting ? 'not-allowed' : 'pointer'
              }}
            >
              {submitting ? 'Updating...' : `Confirm: ${nextMilestone.label} \u2192`}
            </button>
          </div>
        )}

        {job.service_status === 'completed' && (
          <div style={{ marginTop: '20px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid #10B981', color: '#34D399', padding: '16px', borderRadius: '8px', textAlign: 'center', fontWeight: 700 }}>
            &#10004; Transfer completed successfully. Resources released for subsequent assignments.
          </div>
        )}

        {job.service_status === 'no_show' && (
          <div style={{ marginTop: '20px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid #EF4444', color: '#F87171', padding: '16px', borderRadius: '8px', textAlign: 'center', fontWeight: 700 }}>
            &#9888; Marked as Passenger No-Show. Escalated to Dispatcher review console.
          </div>
        )}
      </div>

      {/* Details Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: '24px' }}>
        {/* Left Column: Itinerary Details */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '20px' }}>
            <h3 style={{ fontSize: '1.1rem', color: '#F3F4F6', margin: '0 0 16px 0', borderBottom: '1px solid #28313E', paddingBottom: '10px' }}>
              Passenger & Journey Specifications
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div>
                <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>PASSENGER NAME</div>
                <div style={{ fontSize: '1rem', fontWeight: 600, color: '#F3F4F6', marginTop: '2px' }}>{job.passenger_name}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>DIRECT CONTACT NUMBER</div>
                <div style={{ fontSize: '1rem', fontWeight: 600, color: '#38BDF8', marginTop: '2px' }}>{job.passenger_phone}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>PASSENGERS & LUGGAGE</div>
                <div style={{ fontSize: '0.95rem', color: '#E5E7EB', marginTop: '2px' }}>
                  {job.passengers} Passengers &bull; {job.large_suitcases} Large Suitcases &bull; {job.cabin_bags} Cabin Bags
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>ASSIGNED PHYSICAL VEHICLE</div>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#E5E7EB', marginTop: '2px' }}>
                  {job.vehicle_registration || 'Company Fleet'} ({job.vehicle_model})
                </div>
              </div>
            </div>

            {job.airport_details && (
              <div style={{ marginTop: '16px', background: '#1F2937', padding: '12px', borderRadius: '6px' }}>
                <div style={{ fontSize: '0.75rem', color: '#9CA3AF', textTransform: 'uppercase' }}>Flight Details</div>
                <div style={{ fontSize: '0.9rem', color: '#F3F4F6', marginTop: '2px' }}>
                  {job.airport_details.airportName ? `${job.airport_details.airportName} · ` : ''}Flight: {job.airport_details.flight_number || job.airport_details.flightNumber || 'N/A'} &bull; Terminal: {job.airport_details.terminal || 'Main'}{job.airport_details.airportPointName ? ` · ${job.airport_details.airportPointName}` : ''}
                </div>
              </div>
            )}

            {Array.isArray(job.services) && job.services.length > 0 && (
              <div style={{ marginTop: '16px', background: '#1F2937', padding: '12px', borderRadius: '6px' }}>
                <div style={{ fontSize: '0.75rem', color: '#9CA3AF', textTransform: 'uppercase' }}>Services requested</div>
                {job.services.map((sv: any) => (
                  <div key={sv.code} style={{ fontSize: '0.9rem', color: '#F3F4F6', marginTop: '2px' }}>{sv.name}{sv.perPassenger ? ` · ${sv.quantity} passenger${sv.quantity === 1 ? '' : 's'}` : ''}</div>
                ))}
              </div>
            )}

            {job.notes && (
              <div style={{ marginTop: '16px', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.2)', padding: '12px', borderRadius: '6px' }}>
                <div style={{ fontSize: '0.75rem', color: '#FBBF24', textTransform: 'uppercase' }}>Customer Notes / Requests</div>
                <div style={{ fontSize: '0.9rem', color: '#F3F4F6', marginTop: '2px' }}>{job.notes}</div>
              </div>
            )}
          </div>

          {/* Service Milestones Audit Log */}
          <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '20px' }}>
            <h3 style={{ fontSize: '1.1rem', color: '#F3F4F6', margin: '0 0 16px 0', borderBottom: '1px solid #28313E', paddingBottom: '10px' }}>
              Recorded Service Events
            </h3>

            {(!job.events || job.events.length === 0) ? (
              <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>No progression events recorded yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {job.events.map((ev: any) => (
                  <div key={ev.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: '#1F2937', borderRadius: '6px', fontSize: '0.85rem' }}>
                    <div>
                      <strong style={{ color: '#D7B65D' }}>{ev.event_type.toUpperCase().replace('_', ' ')}</strong>
                      {ev.notes && <span style={{ color: '#9CA3AF', marginLeft: '8px' }}>({ev.notes})</span>}
                    </div>
                    <div style={{ color: '#9CA3AF' }}>
                      {new Date(ev.occurred_at).toLocaleTimeString('en-GB')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Exception Reporting & Expenses */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Quick Action Buttons */}
          <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '20px' }}>
            <h3 style={{ fontSize: '1rem', color: '#F3F4F6', margin: '0 0 14px 0' }}>
              On-Duty Actions
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button
                onClick={() => setShowExpenseModal(true)}
                style={{
                  width: '100%',
                  padding: '10px',
                  background: '#1F2937',
                  border: '1px solid #374151',
                  color: '#F3F4F6',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontSize: '0.875rem'
                }}
              >
                + Record Parking / Toll Expense
              </button>

              <button
                onClick={() => setShowIncidentModal(true)}
                style={{
                  width: '100%',
                  padding: '10px',
                  background: '#7F1D1D',
                  border: '1px solid #991B1B',
                  color: '#FCA5A5',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontSize: '0.875rem'
                }}
              >
                Report Exception / No-Show
              </button>
            </div>
          </div>

          {/* Mileage and costs for billing */}
          <ChauffeurTripPanel jobId={job.id} status={job.service_status} />

          {/* Emergency Operations Protocol */}
          <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '20px' }}>
            <h4 style={{ color: '#D7B65D', margin: '0 0 8px 0', fontSize: '0.9rem', textTransform: 'uppercase' }}>
              Comfort Chauffeurs Protocol
            </h4>
            <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.8rem', color: '#9CA3AF', lineHeight: '1.6' }}>
              <li>Arrive 15 minutes prior to scheduled pickup.</li>
              <li>Dress code: Black suit, white shirt, dark tie.</li>
              <li>Vehicle bottled water & Wi-Fi refreshed.</li>
              <li>For flight delays over 45 minutes, notify Dispatch immediately.</li>
            </ul>
          </div>
        </div>
      </div>

      {/* EXPENSE MODAL */}
      {showExpenseModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div style={{ background: '#161C24', border: '1px solid #374151', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '440px' }}>
            <h3 style={{ color: '#F3F4F6', margin: '0 0 16px 0' }}>Record Incurred Expense</h3>
            <form onSubmit={handleExpenseSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Expense Category</label>
                <select
                  value={expenseCategory}
                  onChange={(e) => setExpenseCategory(e.target.value)}
                  style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                >
                  <option value="parking">Parking Fee</option>
                  <option value="toll">Road / Bridge Toll</option>
                  <option value="congestion_charge">London Congestion Charge</option>
                  <option value="airport_dropoff">Airport Dropoff Charge</option>
                  <option value="other">Other Out-of-Pocket</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Amount (GBP &pound;)</label>
                <input
                  type="number"
                  step="0.01"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  required
                  style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Receipt Reference / Card Slip</label>
                <input
                  type="text"
                  placeholder="e.g. Heathrow T5 Terminal Parking Slip #882"
                  value={expenseReceipt}
                  onChange={(e) => setExpenseReceipt(e.target.value)}
                  style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowExpenseModal(false)}
                  style={{ padding: '8px 16px', background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '8px 18px', background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Submit Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* INCIDENT / NO SHOW MODAL */}
      {showIncidentModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div style={{ background: '#161C24', border: '1px solid #991B1B', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '440px' }}>
            <h3 style={{ color: '#FCA5A5', margin: '0 0 16px 0' }}>Report Service Exception</h3>
            <form onSubmit={handleIncidentSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Exception Type</label>
                <select
                  value={incidentType}
                  onChange={(e) => setIncidentType(e.target.value)}
                  style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                >
                  <option value="no_show">Passenger No-Show (Past Grace Period)</option>
                  <option value="en_route">Severe Traffic Delay</option>
                  <option value="in_progress">Mechanical / Vehicle Breakdown</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Detailed Reason / Notes for Dispatch</label>
                <textarea
                  rows={4}
                  required
                  placeholder="Explain waiting time, customer contact attempts, or incident specifics..."
                  value={incidentNotes}
                  onChange={(e) => setIncidentNotes(e.target.value)}
                  style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowIncidentModal(false)}
                  style={{ padding: '8px 16px', background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '8px 18px', background: '#EF4444', color: '#FFFFFF', fontWeight: 700, border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Confirm Exception
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
