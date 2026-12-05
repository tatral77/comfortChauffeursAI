'use client';

import React, { useEffect, useState } from 'react';
import { getChauffeurBalance, getMyChauffeurBalance } from '@/lib/api';

interface Charges { congestionCharge?: boolean; parking?: boolean; tolls?: boolean }
interface BookingBalance {
  jobId: string; bookingReference: string; jobStatus: string; agreedRatePence: number; includedCharges: Charges | null;
  approvedReimbursementsPence: number; expensesCoveredByRatePence: number; expensesAwaitingReviewPence: number; entitlementPence: number;
  collectedByChauffeurPence: number; customerFareUnpaidPence: number | null; paidToChauffeurPence: number; paidToCompanyPence: number;
  balancePence: number; owes: string;
}
interface Balance { summary: string; formula: string; owes: string; unallocatedPaymentsPence: number; bookings: BookingBalance[] }
const gbp = (p?: number | null) => (p == null ? '-' : `£${(p / 100).toFixed(2)}`);
const th: React.CSSProperties = { padding: '6px', borderBottom: '1px solid #28313E', textAlign: 'left', color: '#9CA3AF', fontWeight: 600 };
const td: React.CSSProperties = { padding: '6px', borderBottom: '1px solid #1F2937', verticalAlign: 'top' };

/**
 * What Comfort and one chauffeur owe each other, booking by booking, with a running total that names who owes whom.
 * Pass a providerId from the office; leave it out for the chauffeur's own view.
 */
export function ChauffeurBalance({ providerId }: { providerId?: string }) {
  const [data, setData] = useState<Balance | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    (providerId ? getChauffeurBalance(providerId) : getMyChauffeurBalance())
      .then((d) => live && setData(d as Balance))
      .catch((e: unknown) => live && setError(e instanceof Error && e.message ? e.message : 'Could not load the balance.'));
    return () => { live = false; };
  }, [providerId]);

  if (error) return <div role="alert" style={{ color: '#FCA5A5' }}>{error}</div>;
  if (!data) return <div style={{ color: '#9CA3AF' }}>Loading the balance...</div>;
  const colour = data.owes === 'settled' ? '#9CA3AF' : data.owes === 'comfort_owes_chauffeur' ? '#34D399' : '#FBBF24';

  return (
    <div style={{ display: 'grid', gap: '10px' }}>
      <div>
        <div style={{ fontSize: '1.3rem', fontWeight: 800, color: colour }}>{data.summary}</div>
        <div style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>{data.formula}</div>
        {data.unallocatedPaymentsPence !== 0 && <div style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>Includes {gbp(Math.abs(data.unallocatedPaymentsPence))} of payments not tied to a booking.</div>}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', color: '#F3F4F6' }}>
          <thead>
            <tr>
              {['Booking', 'Agreed rate', 'Approved expenses', 'Entitlement', 'Customer paid chauffeur', 'Paid / received', 'Balance'].map((h) => <th key={h} style={th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.bookings.length === 0 && <tr><td style={td} colSpan={7}>No jobs with an agreed rate yet.</td></tr>}
            {data.bookings.map((b) => (
              <tr key={b.jobId}>
                <td style={td}>{b.bookingReference}<div style={{ color: '#9CA3AF' }}>{b.jobStatus}</div></td>
                <td style={td}>{gbp(b.agreedRatePence)}
                  {b.includedCharges && <div style={{ color: '#9CA3AF' }}>includes {[b.includedCharges.congestionCharge && 'congestion', b.includedCharges.parking && 'parking', b.includedCharges.tolls && 'tolls'].filter(Boolean).join(', ') || 'no extras'}</div>}
                </td>
                <td style={td}>{gbp(b.approvedReimbursementsPence)}
                  {b.expensesCoveredByRatePence > 0 && <div style={{ color: '#9CA3AF' }}>{gbp(b.expensesCoveredByRatePence)} covered by rate</div>}
                  {b.expensesAwaitingReviewPence > 0 && <div style={{ color: '#FBBF24' }}>{gbp(b.expensesAwaitingReviewPence)} awaiting review</div>}
                </td>
                <td style={td}>{gbp(b.entitlementPence)}</td>
                <td style={td}>{gbp(b.collectedByChauffeurPence)}
                  {b.customerFareUnpaidPence ? <div style={{ color: '#FBBF24' }}>{gbp(b.customerFareUnpaidPence)} fare still unpaid</div> : null}
                </td>
                <td style={td}>to chauffeur {gbp(b.paidToChauffeurPence)}<div style={{ color: '#9CA3AF' }}>to Comfort {gbp(b.paidToCompanyPence)}</div></td>
                <td style={{ ...td, color: b.owes === 'settled' ? '#9CA3AF' : b.owes === 'comfort_owes_chauffeur' ? '#34D399' : '#FBBF24', fontWeight: 700 }}>{gbp(Math.abs(b.balancePence))}<div style={{ fontWeight: 400, fontSize: '0.75rem' }}>{b.owes === 'settled' ? 'settled' : b.owes === 'comfort_owes_chauffeur' ? 'Comfort owes' : 'chauffeur owes'}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
