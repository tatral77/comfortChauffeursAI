'use client';

import React, { useEffect, useState } from 'react';
import { getChauffeurAvailability, requestChauffeurLeave } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function ChauffeurAvailabilityPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  async function loadData() {
    try {
      const res = await getChauffeurAvailability();
      setData(res);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleLeaveSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (endDate < startDate) {
      setMessage({ type: 'error', text: 'The end date cannot be before the start date.' });
      return;
    }
    setSubmitting(true);
    try {
      await requestChauffeurLeave({
        start_date: startDate,
        end_date: endDate,
        reason
      });
      setMessage({ type: 'success', text: 'Leave request submitted for operations review.' });
      setStartDate('');
      setEndDate('');
      setReason('');
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to submit leave request.' });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading availability roster..." />;
  }

  return (
    <div>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.8rem', color: '#F3F4F6', margin: 0 }}>
          Roster & Unavailability Management
        </h1>
        <p style={{ color: '#9CA3AF', margin: '4px 0 0 0' }}>
          Configured weekly shift windows and authorised annual leave requests
        </p>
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

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
        {/* Weekly Shifts */}
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '24px' }}>
          <h2 style={{ fontSize: '1.2rem', color: '#F3F4F6', margin: '0 0 16px 0', borderBottom: '1px solid #28313E', paddingBottom: '10px' }}>
            Weekly Shift Roster
          </h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {DAYS.map((dayName, idx) => {
              const shift = data?.shifts?.find((s: any) => s.day_of_week === idx);
              return (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 16px',
                    background: shift ? '#1F2937' : '#111827',
                    borderRadius: '6px'
                  }}
                >
                  <div style={{ fontWeight: 600, color: '#F3F4F6' }}>{dayName}</div>
                  <div>
                    {shift ? (
                      <span style={{ fontSize: '0.85rem', color: '#10B981', fontWeight: 600 }}>
                        {shift.start_time.slice(0, 5)} &ndash; {shift.end_time.slice(0, 5)} (Active Duty)
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.85rem', color: '#6B7280' }}>Scheduled Rest Day</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Leave Requests */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Request Form */}
          <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '24px' }}>
            <h2 style={{ fontSize: '1.2rem', color: '#F3F4F6', margin: '0 0 16px 0', borderBottom: '1px solid #28313E', paddingBottom: '10px' }}>
              Submit Leave Request
            </h2>

            <form onSubmit={handleLeaveSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Start Date</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>End Date</label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Reason / Notes</label>
                <textarea
                  rows={2}
                  required
                  placeholder="e.g. Annual holiday, medical appointment..."
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                style={{
                  background: '#D7B65D',
                  color: '#0F1318',
                  padding: '10px',
                  borderRadius: '6px',
                  fontWeight: 700,
                  border: 'none',
                  cursor: submitting ? 'not-allowed' : 'pointer'
                }}
              >
                {submitting ? 'Submitting...' : 'Request Leave'}
              </button>
            </form>
          </div>

          {/* Past Leave Requests */}
          <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '24px' }}>
            <h3 style={{ fontSize: '1rem', color: '#F3F4F6', margin: '0 0 12px 0' }}>
              Submitted Leave History
            </h3>

            {(!data?.leave_requests || data.leave_requests.length === 0) ? (
              <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>No leave requests on record.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {data.leave_requests.map((lr: any) => (
                  <div key={lr.id} style={{ padding: '10px 14px', background: '#1F2937', borderRadius: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#F3F4F6' }}>
                        {lr.start_date} to {lr.end_date}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>{lr.reason}</div>
                    </div>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '4px',
                        background: lr.status === 'approved' ? '#064E3B' : lr.status === 'rejected' ? '#7F1D1D' : '#1E293B',
                        color: lr.status === 'approved' ? '#34D399' : lr.status === 'rejected' ? '#F87171' : '#FBBF24'
                      }}
                    >
                      {lr.status.toUpperCase()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
