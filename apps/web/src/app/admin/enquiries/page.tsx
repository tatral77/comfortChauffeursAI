'use client';

import React, { useEffect, useState } from 'react';
import { Mail, RefreshCw, Eye, CheckCircle2, AlertCircle } from 'lucide-react';
import { getAdminEnquiries, resendAdminEnquiry } from '@/lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function AdminEnquiriesPage() {
  const [enquiries, setEnquiries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEnquiry, setSelectedEnquiry] = useState<any>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [resendStatus, setResendStatus] = useState<{ id: string; success: boolean; msg: string } | null>(null);

  const fetchEnquiries = async () => {
    try {
      const data = await getAdminEnquiries();
      setEnquiries(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const tick = useLiveTick();
  useEffect(() => {
    fetchEnquiries();
  }, [tick]);

  const handleResend = async (id: string) => {
    setResendingId(id);
    setResendStatus(null);
    try {
      const res = await resendAdminEnquiry(id);
      setResendStatus({ id, success: true, msg: 'Acknowledgement queued to email_outbox.' });
    } catch (err: any) {
      setResendStatus({ id, success: false, msg: err.message || 'Failed to resend.' });
    } finally {
      setResendingId(null);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '6px' }}>
          Customer Enquiries & Messages
        </h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.92rem' }}>
          All contact inquiries with full original message formatting and email outbox delivery controls.
        </p>
      </div>

      {resendStatus && (
        <div
          style={{
            backgroundColor: resendStatus.success ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)',
            border: `1px solid ${resendStatus.success ? '#22C55E' : 'var(--color-error)'}`,
            padding: '12px 18px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            color: resendStatus.success ? '#86EFAC' : '#FCA5A5',
            fontSize: '0.88rem'
          }}
        >
          {resendStatus.success ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{resendStatus.msg}</span>
        </div>
      )}

      {/* Enquiries Table */}
      <div
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          overflowX: 'auto'
        }}
      >
        {loading ? (
          <LoadingState message="Loading enquiries..." />
        ) : enquiries.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>No enquiries received yet.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'rgba(255,255,255,0.03)' }}>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Ref</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Sender</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Subject</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Message Preview</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Date</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {enquiries.map((enq) => (
                <tr key={enq.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '12px 16px', color: 'var(--color-gold)', fontWeight: 600 }}>
                    {enq.reference}
                  </td>
                  <td style={{ padding: '12px 16px', color: '#FFF' }}>
                    {enq.name} <br />
                    <span style={{ fontSize: '0.78rem', color: '#888' }}>{enq.email}</span>
                  </td>
                  <td style={{ padding: '12px 16px', color: '#CCC' }}>
                    {enq.subject || 'General Enquiry'}
                  </td>
                  <td style={{ padding: '12px 16px', color: '#AAA', maxWidth: '300px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {enq.message}
                  </td>
                  <td style={{ padding: '12px 16px', color: '#AAA', fontSize: '0.82rem' }}>
                    {new Date(enq.submittedAt).toLocaleString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setSelectedEnquiry(enq)}
                        className="btn btn-outline"
                        style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                      >
                        <Eye size={13} />
                        <span>View Full</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResend(enq.id)}
                        disabled={resendingId === enq.id}
                        className="btn btn-primary"
                        style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                      >
                        <RefreshCw size={13} className={resendingId === enq.id ? 'spin' : ''} />
                        <span>Resend Email</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Untruncated Full Message Modal */}
      {selectedEnquiry && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.85)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            zIndex: 999
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-gold)',
              padding: '32px',
              maxWidth: '600px',
              width: '100%'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', borderBottom: '1px solid var(--color-border)', paddingBottom: '16px' }}>
              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--color-gold)', textTransform: 'uppercase' }}>
                  Enquiry {selectedEnquiry.reference}
                </span>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: '#FFF' }}>
                  {selectedEnquiry.subject || 'Direct Client Enquiry'}
                </h3>
                <div style={{ fontSize: '0.85rem', color: '#AAA', marginTop: '4px' }}>
                  From: <strong>{selectedEnquiry.name}</strong> ({selectedEnquiry.email})
                </div>
              </div>
            </div>

            <div style={{ marginBottom: '24px' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
                Complete Original Message (Untruncated)
              </div>
              <div
                style={{
                  backgroundColor: '#12171B',
                  border: '1px solid var(--color-border)',
                  padding: '16px',
                  color: '#FFFFFF',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  fontFamily: 'inherit',
                  lineHeight: 1.6,
                  maxHeight: '300px',
                  overflowY: 'auto'
                }}
              >
                {selectedEnquiry.message}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              <button
                type="button"
                onClick={() => setSelectedEnquiry(null)}
                className="btn btn-outline"
                style={{ padding: '8px 18px', fontSize: '0.85rem' }}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleResend(selectedEnquiry.id)}
                disabled={resendingId === selectedEnquiry.id}
                className="btn btn-primary"
                style={{ padding: '8px 18px', fontSize: '0.85rem' }}
              >
                <RefreshCw size={14} />
                <span>Resend Outbox Email</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
