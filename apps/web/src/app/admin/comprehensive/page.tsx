'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { listComprehensiveBookings } from '@/lib/api';
import { Notice, Panel, Pill, fmtDate, input, poundsFromPence, td, th } from '@/components/EventUi';
import { useLiveTick } from '@/lib/useLiveTick';

const STATUSES = [
  { value: '', label: 'All statuses' }, { value: 'requested', label: 'Requested' }, { value: 'quoted', label: 'Quotation issued' },
  { value: 'confirmed', label: 'Confirmed' }, { value: 'partially_cancelled', label: 'Partly cancelled' }, { value: 'cancelled', label: 'Cancelled' }
];

export default function AdminEventBookingsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadedOnce = useRef(false);
  const load = useCallback(async () => {
    if (!loadedOnce.current) setLoading(true);
    try { setRows(await listComprehensiveBookings({ status, search: search.trim() })); setError(''); }
    catch (e: any) { setError(e.message || 'Could not load event bookings.'); }
    finally { setLoading(false); loadedOnce.current = true; }
  }, [status, search]);
  const tick = useLiveTick();
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load, tick]);

  const needsAction = rows.filter((r) => r.latestRevisionStatus !== 'issued' && r.latestRevisionStatus !== 'accepted' && r.status !== 'cancelled').length;
  const variations = rows.reduce((a, r) => a + (r.pendingVariations || 0), 0);
  const toAssign = rows.reduce((a, r) => a + (r.unassignedJobs || 0), 0);

  return (
    <div>
      <div style={{ marginBottom: 22 }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', margin: '0 0 6px', color: '#1B2430' }}>Event and Multi-Vehicle Bookings</h1>
        <p style={{ color: '#5B6672', margin: 0 }}>Weddings, conferences, roadshows and tours: one booking with many vehicles. Quote, assign and manage them here.</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 14, marginBottom: 20 }}>
        {[['Waiting for a quotation', needsAction, '#9A6A0B'], ['Change requests to review', variations, '#B42318'], ['Journeys to assign', toAssign, '#2F5FC0']].map(([k, v, c]) => (
          <div key={k as string} style={{ background: '#fff', border: '1px solid #E3DED0', padding: '14px 18px' }}>
            <div style={{ fontSize: '0.74rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: '#5B6672' }}>{k}</div>
            <div style={{ fontSize: '1.8rem', fontFamily: 'var(--font-serif)', color: c as string }}>{v}</div>
          </div>
        ))}
      </div>

      <Panel>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <input aria-label="Search" style={{ ...input, flex: '1 1 260px', width: 'auto' }} placeholder="Search reference, event or organiser" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select aria-label="Status" style={{ ...input, width: 220 }} value={status} onChange={(e) => setStatus(e.target.value)}>{STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        </div>
        {error && <Notice kind="error">{error}</Notice>}
        {loading ? <p style={{ color: '#5B6672' }}>Loading...</p> : rows.length === 0 ? <p style={{ color: '#5B6672' }}>No event bookings match.</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
              <thead><tr><th style={th}>Reference</th><th style={th}>Event</th><th style={th}>Dates</th><th style={th}>Organiser</th><th style={th}>Vehicles</th><th style={th}>Quotation</th><th style={th}>Status</th><th style={th} /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td style={{ ...td, fontFamily: 'monospace', color: '#8A6A12' }}>{r.reference}<div style={{ fontFamily: 'inherit', color: '#5B6672', fontSize: '0.78rem' }}>{fmtDate(r.createdAt)}</div></td>
                    <td style={td}><strong>{r.eventName}</strong><div style={{ color: '#5B6672', fontSize: '0.8rem' }}>{r.passengers} passengers</div></td>
                    <td style={td}>{fmtDate(r.startDate)}{r.endDate !== r.startDate ? <> to<br />{fmtDate(r.endDate)}</> : null}</td>
                    <td style={td}>{r.organiserName}<div style={{ color: '#5B6672', fontSize: '0.8rem' }}>{r.organiserEmail}</div></td>
                    <td style={td}>{r.jobs}{r.unassignedJobs ? <div style={{ color: '#9A6A0B', fontSize: '0.8rem' }}>{r.unassignedJobs} to assign</div> : null}</td>
                    <td style={td}>{r.latestTotalPence !== null ? <>{poundsFromPence(r.latestTotalPence)}<div><Pill text={r.latestRevisionStatus || ''} /></div></> : <span style={{ color: '#9A6A0B' }}>Needs quotation</span>}{r.pendingVariations ? <div style={{ color: '#B42318', fontSize: '0.8rem' }}>{r.pendingVariations} change request(s)</div> : null}</td>
                    <td style={td}><Pill text={r.status} /></td>
                    <td style={{ ...td, textAlign: 'right' }}><Link href={`/admin/comprehensive/${r.id}`} className="btn btn-outline" style={{ padding: '6px 14px', fontSize: '0.78rem' }}>Manage &rarr;</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
