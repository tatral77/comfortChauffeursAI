'use client';

import React, { useEffect, useState } from 'react';
import { Users, Mail, Phone, Calendar, ShieldCheck } from 'lucide-react';
import { getAdminCustomers } from '@/lib/api';
import { LoadingState } from '@/components/LoadingState';

export default function AdminCustomersPage() {
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAdminCustomers()
      .then((data) => setCustomers(data))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '6px' }}>
          Customer Accounts
        </h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.92rem' }}>
          Registered clients with active itineraries, portal accounts, and booking statistics.
        </p>
      </div>

      <div
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          overflowX: 'auto'
        }}
      >
        {loading ? (
          <LoadingState message="Loading customer accounts..." />
        ) : customers.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>No customer accounts found.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'rgba(255,255,255,0.03)' }}>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Full Name</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Email</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Phone</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Bookings Count</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Status</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Joined</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '12px 16px', color: '#FFFFFF', fontWeight: 600 }}>
                    {c.fullName}
                  </td>
                  <td style={{ padding: '12px 16px', color: '#CCC' }}>{c.email}</td>
                  <td style={{ padding: '12px 16px', color: '#AAA' }}>{c.phone || 'N/A'}</td>
                  <td style={{ padding: '12px 16px', color: 'var(--color-gold)', fontWeight: 600 }}>
                    {c.bookingCount}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        textTransform: 'uppercase',
                        padding: '2px 8px',
                        backgroundColor: 'rgba(34, 197, 94, 0.15)',
                        color: '#4ADE80',
                        border: '1px solid currentColor'
                      }}
                    >
                      {c.status || 'Active'}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px', color: '#AAA', fontSize: '0.82rem' }}>
                    {new Date(c.createdAt).toLocaleDateString('en-GB')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
