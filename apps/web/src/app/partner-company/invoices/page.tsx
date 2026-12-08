'use client';

import React, { useEffect, useState } from 'react';
import { getMySupplierInvoices, submitSupplierInvoice } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function PartnerCompanyInvoices() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [amountPence, setAmountPence] = useState('');
  const [description, setDescription] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');

  const tick = useLiveTick();
  useEffect(() => {
    loadInvoices();
  }, [tick]);

  async function loadInvoices() {
    try {
      const data = await getMySupplierInvoices();
      setInvoices(data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load invoices');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const pence = Math.round(parseFloat(amountPence) * 100);
      await submitSupplierInvoice({
        invoiceNumber,
        totalAmountPence: pence,
        completionEvidenceUrl: evidenceUrl || undefined,
        lines: [
          {
            description: description || 'Fleet Transportation Services',
            lineType: 'job_fee',
            amountPence: pence
          }
        ]
      });
      setMessage('Company invoice submitted to accounts payable.');
      setInvoiceNumber('');
      setAmountPence('');
      setDescription('');
      setEvidenceUrl('');
      await loadInvoices();
    } catch (err: any) {
      setError(err.message || 'Failed to submit invoice');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading invoice records..." />;
  }

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 8px 0' }}>
          Company Invoices & VAT Summaries
        </h1>
        <p style={{ color: '#9CA3AF', margin: 0 }}>
          Submit VAT invoices for multi-vehicle jobs, corporate movements, and approved expense adjustments.
        </p>
      </div>

      {message && (
        <div style={{ background: '#064E3B', color: '#A7F3D0', padding: '12px 18px', borderRadius: '6px', marginBottom: '20px' }}>
          {message}
        </div>
      )}
      {error && (
        <div style={{ background: '#7F1D1D', color: '#FCA5A5', padding: '12px 18px', borderRadius: '6px', marginBottom: '20px' }}>
          {error}
        </div>
      )}

      {/* Invoice Form */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px', marginBottom: '32px' }}>
        <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '16px' }}>
          Submit Company Invoice
        </h2>
        <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Invoice Reference *</label>
            <input
              type="text"
              placeholder="e.g. CO-INV-2026-004"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              required
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Total Amount (£) *</label>
            <input
              type="number"
              step="0.01"
              placeholder="e.g. 1250.00"
              value={amountPence}
              onChange={(e) => setAmountPence(e.target.value)}
              required
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Description</label>
            <input
              type="text"
              placeholder="e.g. Mercedes S-Class Executive Transfer Services"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>PDF Invoice URL</label>
            <input
              type="text"
              placeholder="https://..."
              value={evidenceUrl}
              onChange={(e) => setEvidenceUrl(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button
              type="submit"
              disabled={submitting}
              style={{ padding: '8px 20px', background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer', height: '38px', width: '100%' }}
            >
              {submitting ? 'Submitting...' : 'Submit Invoice'}
            </button>
          </div>
        </form>
      </div>

      {/* History */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px' }}>
        <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '16px' }}>
          Company Invoices Log ({invoices.length})
        </h2>

        {invoices.length === 0 ? (
          <p style={{ color: '#9CA3AF', margin: 0 }}>No invoices submitted yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #28313E', color: '#9CA3AF' }}>
                  <th style={{ padding: '10px' }}>Invoice #</th>
                  <th style={{ padding: '10px' }}>Date</th>
                  <th style={{ padding: '10px' }}>Total Amount</th>
                  <th style={{ padding: '10px' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} style={{ borderBottom: '1px solid #1F2937' }}>
                    <td style={{ padding: '10px', color: '#FFF', fontWeight: 600 }}>{inv.invoice_number}</td>
                    <td style={{ padding: '10px', color: '#9CA3AF' }}>{new Date(inv.submitted_at || inv.created_at).toLocaleDateString()}</td>
                    <td style={{ padding: '10px', color: '#D7B65D', fontWeight: 600 }}>£{(inv.total_amount_pence / 100).toFixed(2)}</td>
                    <td style={{ padding: '10px' }}>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          background: inv.status === 'settled' ? '#065F46' : inv.status === 'approved' ? '#1E40AF' : '#78350F',
                          color: '#FFF'
                        }}
                      >
                        {inv.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
