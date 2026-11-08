'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { getAdminCustomers } from '@/lib/api';
import { decideAccountClosure, listAccountClosures } from '@/lib/account';
import { getStoredUser } from '@/lib/auth';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

const th: React.CSSProperties = { padding: '12px 16px', color: 'var(--color-gold)' };

export default function AdminCustomersPage() {
  const dlg = useDialogs();
  const isAdmin = !!getStoredUser()?.roles?.includes('admin');
  const [customers, setCustomers] = useState<any[]>([]);
  const [closures, setClosures] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    try {
      setCustomers(await getAdminCustomers());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
    listAccountClosures('pending').then((r: any) => setClosures(r)).catch(() => setClosures([]));
  }, []);
  const tick = useLiveTick();
  useEffect(() => { load(); }, [load, tick]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return customers.filter(
      (c) => (!status || (c.status || 'active') === status) && (!needle || [c.fullName, c.email, c.phone].some((v) => String(v || '').toLowerCase().includes(needle)))
    );
  }, [customers, q, status]);

  const decide = async (r: any, action: 'complete' | 'reject') => {
    let note: string | undefined;
    if (action === 'complete') {
      if (!(await dlg.confirm({ title: 'Close this account', message: `${r.full_name || r.email_at_request}'s name, phone and sign-in are removed now and they are told by email. Booking and payment records are kept. This cannot be undone.`, confirmLabel: 'Close the account', danger: true }))) return;
    } else {
      const reason = await dlg.prompt({ title: 'Keep this account open', message: 'The customer receives this reason by email.', inputLabel: 'Reason', required: true, minLength: 5, confirmLabel: 'Send' });
      if (reason === null) return;
      note = reason;
    }
    try {
      await decideAccountClosure(r.id, action, note);
      dlg.notify(action === 'complete' ? 'Account closed.' : 'Customer told the account stays open.', 'success');
      await load();
    } catch (e: any) {
      dlg.notify(e?.message || 'Could not record the decision.', 'error');
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '6px' }}>Customer Accounts</h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.92rem' }}>
          Registered clients with active itineraries, portal accounts, and booking statistics.
        </p>
      </div>

      {closures.length > 0 && (
        <section aria-label="Account closure requests" style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-gold)', padding: '20px', marginBottom: '24px' }}>
          <h2 style={{ fontFamily: 'var(--font-serif)', color: 'var(--color-gold)', fontSize: '1.15rem', marginBottom: '12px' }}>Account closure requests ({closures.length})</h2>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '14px' }}>
            {closures.map((r) => (
              <li key={r.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--color-border)', paddingTop: '12px' }}>
                <div style={{ color: '#FFF' }}>
                  <strong>{r.full_name || 'Customer'}</strong> <span style={{ color: '#AAA' }}>{r.email_at_request}</span>
                  <div style={{ color: '#AAA', fontSize: '0.82rem' }}>
                    Asked {new Date(r.created_at).toLocaleDateString('en-GB')} · {r.bookings} booking(s){r.reason ? ` · “${r.reason}”` : ''}
                  </div>
                </div>
                {isAdmin ? (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="button" className="btn btn-primary" style={{ padding: '8px 16px', fontSize: '0.82rem' }} onClick={() => decide(r, 'complete')}>Close account</button>
                    <button type="button" className="btn btn-outline" style={{ padding: '8px 16px', fontSize: '0.82rem' }} onClick={() => decide(r, 'reject')}>Keep open</button>
                  </div>
                ) : (
                  <span style={{ color: '#AAA', fontSize: '0.82rem' }}>An administrator decides.</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <label style={{ position: 'relative', flex: '1 1 260px' }}>
          <span className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search customers</span>
          <Search size={16} aria-hidden="true" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-gold)' }} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or phone" style={{ width: '100%', padding: '11px 14px 11px 38px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid var(--color-border)', color: '#FFF' }} />
        </label>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" style={{ padding: '11px 14px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid var(--color-border)', color: '#FFF' }}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="unverified">Unverified</option>
        </select>
      </div>

      <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', overflowX: 'auto' }}>
        {loading ? (
          <LoadingState message="Loading customer accounts..." />
        ) : shown.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>No customer accounts found.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'rgba(255,255,255,0.03)' }}>
                <th style={th}>Full Name</th>
                <th style={th}>Email</th>
                <th style={th}>Phone</th>
                <th style={th}>Bookings Count</th>
                <th style={th}>Status</th>
                <th style={th}>Joined</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '12px 16px', color: '#FFFFFF', fontWeight: 600 }}>{c.fullName}</td>
                  <td style={{ padding: '12px 16px', color: '#CCC' }}>{c.email}</td>
                  <td style={{ padding: '12px 16px', color: '#AAA' }}>{c.phone || 'N/A'}</td>
                  <td style={{ padding: '12px 16px', color: 'var(--color-gold)', fontWeight: 600 }}>{c.bookingCount}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        textTransform: 'uppercase',
                        padding: '2px 8px',
                        backgroundColor: (c.status || 'active') === 'active' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                        color: (c.status || 'active') === 'active' ? '#4ADE80' : '#FBBF24',
                        border: '1px solid currentColor'
                      }}
                    >
                      {c.status || 'Active'}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px', color: '#AAA', fontSize: '0.82rem' }}>{new Date(c.createdAt).toLocaleDateString('en-GB')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
