'use client';

import React, { useEffect, useState } from 'react';
import { myAccount } from '@/lib/ledgerApi';
import { LoadingState } from '@/components/LoadingState';

const gbp = (p: number) => `£${(Math.abs(p) / 100).toFixed(2)}`;
const box: React.CSSProperties = { background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '16px' };

/** The supplier's own account and statement, in plain words. */
export default function SupplierAccountView() {
  const [a, setA] = useState<any | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { myAccount().then(setA).catch((e) => setErr(e.message)); }, []);
  if (err) return <div role="alert" style={{ color: '#FCA5A5' }}>{err}</div>;
  if (!a) return <LoadingState message="Loading..." />;
  const owes = a.position === 'Supplier owes company';
  return (
    <div>
      <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 6px 0' }}>My Account</h1>
      <div style={{ ...box, borderColor: owes ? '#F59E0B' : '#28313E', marginBottom: '14px' }}>
        <div style={{ color: '#9CA3AF', fontSize: '0.8rem', letterSpacing: '0.1em' }}>{a.position.toUpperCase()}</div>
        <div style={{ fontSize: '2rem', fontWeight: 800, color: owes ? '#FBBF24' : '#34D399' }}>{a.netPositionPence ? gbp(a.netPositionPence) : '£0.00'}</div>
        <div style={{ color: '#D1D5DB' }}>{a.explanation}</div>
        <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginTop: '6px' }}>
          Earned and owed to you: {gbp(a.companyOwesSupplierPence)} • Customer money you hold: {gbp(a.supplierOwesCompanyPence)}
          {a.awaitingVerification.count ? ` • Waiting to be checked: ${gbp(a.awaitingVerification.pence)}` : ''}
          {a.disputed.collectionsDisputedPence ? ` • Under dispute: ${gbp(a.disputed.collectionsDisputedPence)}` : ''}
        </div>
      </div>
      {a.hold && <div role="alert" style={{ ...box, borderColor: '#F59E0B', color: '#FBBF24', marginBottom: '14px' }}>Your account is on hold, so new jobs are paused: {a.hold.reason}</div>}
      {a.overdue.isOverdue && <div role="alert" style={{ ...box, borderColor: '#F59E0B', color: '#FBBF24', marginBottom: '14px' }}>{gbp(a.overdue.overduePence)} of customer money has been held for more than {a.overdue.overdueDays} days. Please send it to Comfort Chauffeurs.</div>}
      {a.pendingRequests.map((r: any) => <div key={r.reference} style={{ ...box, marginBottom: '10px' }}>{r.direction}: <strong>{gbp(r.amountPence)}</strong> ({r.reference}){r.dueAt ? `, by ${new Date(r.dueAt).toLocaleDateString('en-GB')}` : ''}</div>)}
      <h2 style={{ color: '#D7B65D', fontSize: '1rem', letterSpacing: '0.1em', margin: '18px 0 8px 0' }}>STATEMENT</h2>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead><tr style={{ color: '#9CA3AF', textAlign: 'left' }}>{['Date', 'Booking', 'What', 'Change', 'Position after'].map((h) => <th key={h} style={{ padding: '6px' }}>{h}</th>)}</tr></thead>
          <tbody>
            {[...a.statement.lines].reverse().map((l: any) => (
              <tr key={l.entryId} style={{ borderTop: '1px solid #28313E' }}>
                <td style={{ padding: '6px' }}>{new Date(l.date).toLocaleDateString('en-GB')}</td>
                <td style={{ padding: '6px' }}>{l.bookingReference || '-'}</td>
                <td style={{ padding: '6px' }}>{l.description}</td>
                <td style={{ padding: '6px', color: l.companyOwesSupplierChangePence >= 0 ? '#34D399' : '#FBBF24' }}>{l.companyOwesSupplierChangePence >= 0 ? '+' : '-'}{gbp(l.companyOwesSupplierChangePence)}</td>
                <td style={{ padding: '6px' }}>{l.runningPosition} {l.runningNetPence ? gbp(l.runningNetPence) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>+ means Comfort Chauffeurs owes you more. - means you owe Comfort Chauffeurs more.</p>
    </div>
  );
}
