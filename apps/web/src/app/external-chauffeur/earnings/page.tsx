'use client';

import React, { useEffect, useState } from 'react';
import { ChauffeurBalance } from '@/components/ChauffeurBalance';
import { getMyEarnings, updateBankDetails } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function ExternalChauffeurEarnings() {
  const [earnings, setEarnings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Bank Details Step-up State
  const [accountName, setAccountName] = useState('');
  const [bankName, setBankName] = useState('');
  const [sortCode, setSortCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [updatingBank, setUpdatingBank] = useState(false);

  const tick = useLiveTick();
  useEffect(() => {
    loadEarnings();
  }, [tick]);

  async function loadEarnings() {
    try {
      const data = await getMyEarnings();
      setEarnings(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load earnings');
    } finally {
      setLoading(false);
    }
  }

  async function handleBankSubmit(e: React.FormEvent) {
    e.preventDefault();
    setUpdatingBank(true);
    setError(null);
    setMessage(null);
    try {
      await updateBankDetails({ accountName, bankName, sortCode, accountNumber });
      setMessage('Beneficiary banking details updated and verified.');
      setAccountNumber('');
    } catch (err: any) {
      setError(err.message || 'Failed to update bank details');
    } finally {
      setUpdatingBank(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading earnings summary..." />;
  }

  const summary = earnings?.summary || {};

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 8px 0' }}>
          Supplier Earnings & Settlement Status
        </h1>
        <p style={{ color: '#9CA3AF', margin: 0 }}>
          Transparent breakdown of completed assignments, approved disbursements, and manual verified settlement batches.
        </p>
      </div>

      <section style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '18px', marginBottom: '24px' }}>
        <h2 style={{ color: '#D7B65D', fontSize: '1rem', letterSpacing: '0.1em', margin: '0 0 10px 0' }}>BALANCE WITH COMFORT CHAUFFEURS</h2>
        <ChauffeurBalance />
      </section>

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

      {/* Financial Projections Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '16px', marginBottom: '32px' }}>
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '20px' }}>
          <div style={{ color: '#9CA3AF', fontSize: '0.8rem', textTransform: 'uppercase' }}>Pending Review</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#F59E0B', marginTop: '6px' }}>
            £{((summary.pending_review_pence || 0) / 100).toFixed(2)}
          </div>
          <div style={{ color: '#6B7280', fontSize: '0.75rem', marginTop: '4px' }}>Awaiting operational audit</div>
        </div>

        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '20px' }}>
          <div style={{ color: '#9CA3AF', fontSize: '0.8rem', textTransform: 'uppercase' }}>Approved for Settlement</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#10B981', marginTop: '6px' }}>
            £{((summary.approved_pence || 0) / 100).toFixed(2)}
          </div>
          <div style={{ color: '#6B7280', fontSize: '0.75rem', marginTop: '4px' }}>Ready for next disbursement batch</div>
        </div>

        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '20px' }}>
          <div style={{ color: '#9CA3AF', fontSize: '0.8rem', textTransform: 'uppercase' }}>On Hold / Compliance Block</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#EF4444', marginTop: '6px' }}>
            £{((summary.on_hold_pence || 0) / 100).toFixed(2)}
          </div>
          <div style={{ color: '#6B7280', fontSize: '0.75rem', marginTop: '4px' }}>Held due to missing or expired docs</div>
        </div>

        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '20px' }}>
          <div style={{ color: '#9CA3AF', fontSize: '0.8rem', textTransform: 'uppercase' }}>Settled (Total Paid)</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#D7B65D', marginTop: '6px' }}>
            £{((summary.settled_pence || 0) / 100).toFixed(2)}
          </div>
          <div style={{ color: '#6B7280', fontSize: '0.75rem', marginTop: '4px' }}>Verified bank transfer records</div>
        </div>
      </div>

      {/* Payables Allocations Table */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px', marginBottom: '32px' }}>
        <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '16px' }}>
          Payable Allocations History
        </h2>

        {!earnings?.allocations || earnings.allocations.length === 0 ? (
          <p style={{ color: '#9CA3AF', margin: 0 }}>No payable records found yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #28313E', color: '#9CA3AF' }}>
                  <th style={{ padding: '10px' }}>Reference</th>
                  <th style={{ padding: '10px' }}>Service Type</th>
                  <th style={{ padding: '10px' }}>Date</th>
                  <th style={{ padding: '10px' }}>Amount</th>
                  <th style={{ padding: '10px' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {earnings.allocations.map((alloc: any) => (
                  <tr key={alloc.id} style={{ borderBottom: '1px solid #1F2937' }}>
                    <td style={{ padding: '10px', color: '#FFF' }}>#{alloc.id.slice(0, 8)}</td>
                    <td style={{ padding: '10px', color: '#E5E7EB' }}>{alloc.service_type?.replace('_', ' ')}</td>
                    <td style={{ padding: '10px', color: '#9CA3AF' }}>{new Date(alloc.pickup_at || alloc.created_at).toLocaleDateString()}</td>
                    <td style={{ padding: '10px', color: '#D7B65D', fontWeight: 600 }}>£{(alloc.amount_pence / 100).toFixed(2)}</td>
                    <td style={{ padding: '10px' }}>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          background: alloc.status === 'settled' ? '#065F46' : alloc.status === 'approved' ? '#1E40AF' : alloc.status === 'on_hold' ? '#7F1D1D' : '#78350F',
                          color: '#FFF'
                        }}
                      >
                        {alloc.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Step-up Verified Bank Details Manager */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px' }}>
        <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '8px' }}>
          Disbursement Bank Details
        </h2>
        <p style={{ color: '#9CA3AF', fontSize: '0.85rem', marginBottom: '20px' }}>
          Banking credentials are strictly encrypted and verified against Companies House or UK photo ID. Account numbers are masked in audit logs.
        </p>

        <form onSubmit={handleBankSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Account Beneficiary Name *</label>
            <input
              type="text"
              placeholder="e.g. John Doe Chauffeur Ltd"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              required
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Bank Name *</label>
            <input
              type="text"
              placeholder="e.g. Barclays Bank UK"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              required
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Sort Code *</label>
            <input
              type="text"
              placeholder="e.g. 20-00-00"
              value={sortCode}
              onChange={(e) => setSortCode(e.target.value)}
              required
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Account Number *</label>
            <input
              type="password"
              placeholder="8 digit account number"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              required
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button
              type="submit"
              disabled={updatingBank}
              style={{ padding: '8px 20px', background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer', height: '38px', width: '100%' }}
            >
              {updatingBank ? 'Verifying...' : 'Save Bank Details'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
