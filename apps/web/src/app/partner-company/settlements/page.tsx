'use client';

import React, { useEffect, useState } from 'react';
import { getMyEarnings } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function PartnerCompanySettlements() {
  const [earnings, setEarnings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const tick = useLiveTick();
  useEffect(() => {
    async function load() {
      try {
        const data = await getMyEarnings();
        setEarnings(data);
      } catch (err: any) {
        setError(err.message || 'Failed to load settlements');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [tick]);

  if (loading) {
    return <LoadingState message="Loading company settlement ledger..." />;
  }

  const summary = earnings?.summary || {};
  const allocations = earnings?.allocations || [];
  const settledAllocations = allocations.filter((a: any) => a.status === 'settled');

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 8px 0' }}>
          Company Settlements & Disbursements
        </h1>
        <p style={{ color: '#9CA3AF', margin: 0 }}>
          Audited record of confirmed bank settlements executed and verified by Comfort Chauffeurs finance.
        </p>
      </div>

      {error && (
        <div style={{ background: '#7F1D1D', color: '#FCA5A5', padding: '12px 18px', borderRadius: '6px', marginBottom: '20px' }}>
          {error}
        </div>
      )}

      {/* Summary Banner */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px', marginBottom: '32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>Total Verified Disbursements</div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: '#10B981', marginTop: '4px' }}>
            £{((summary.settled_pence || 0) / 100).toFixed(2)}
          </div>
        </div>
        <div>
          <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>Approved Awaiting Next Batch</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#D7B65D', marginTop: '4px' }}>
            £{((summary.approved_pence || 0) / 100).toFixed(2)}
          </div>
        </div>
      </div>

      {/* Settlements Table */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px' }}>
        <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '16px' }}>
          Settled Allocations Ledger
        </h2>

        {settledAllocations.length === 0 ? (
          <p style={{ color: '#9CA3AF', margin: 0 }}>No settled allocations found in ledger yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #28313E', color: '#9CA3AF' }}>
                  <th style={{ padding: '10px' }}>Allocation ID</th>
                  <th style={{ padding: '10px' }}>Job Ref</th>
                  <th style={{ padding: '10px' }}>Amount Disbursed</th>
                  <th style={{ padding: '10px' }}>Settled Date</th>
                  <th style={{ padding: '10px' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {settledAllocations.map((alloc: any) => (
                  <tr key={alloc.id} style={{ borderBottom: '1px solid #1F2937' }}>
                    <td style={{ padding: '10px', color: '#FFF' }}>#{alloc.id.slice(0, 8)}</td>
                    <td style={{ padding: '10px', color: '#E5E7EB' }}>#{alloc.job_id.slice(0, 8)}</td>
                    <td style={{ padding: '10px', color: '#10B981', fontWeight: 700 }}>£{(alloc.amount_pence / 100).toFixed(2)}</td>
                    <td style={{ padding: '10px', color: '#9CA3AF' }}>{new Date(alloc.updated_at).toLocaleDateString()}</td>
                    <td style={{ padding: '10px' }}>
                      <span style={{ background: '#065F46', color: '#A7F3D0', padding: '2px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 700 }}>
                        SETTLED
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
