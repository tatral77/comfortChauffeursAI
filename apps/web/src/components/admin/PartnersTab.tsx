'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { getPartners } from '@/lib/api';
import { LoadingState } from '@/components/LoadingState';

export const statusTone = (s: string) => (s === 'active' ? 'good' : s === 'suspended' ? 'warn' : 'bad');

/** Every approved partner (freelance chauffeur or company), with what still needs doing for each. */
export function PartnersTab() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setRows((await getPartners({ q, type, status })) as any[]);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load partners.');
      setRows([]);
    }
  }, [q, type, status]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div>
      <div className="pm-filters">
        <label className="pm-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone or registration" aria-label="Search partners" />
        </label>
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Partner type">
          <option value="">All types</option>
          <option value="independent_chauffeur">Freelance chauffeurs</option>
          <option value="company">Companies</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {error && <div role="alert" className="pm-error">{error}</div>}
      {rows === null ? (
        <LoadingState message="Loading partners..." />
      ) : rows.length === 0 ? (
        <p className="pm-empty">No partners match. Approved applications appear here.</p>
      ) : (
        <div className="pm-table-wrap">
          <table className="pm-table">
            <thead>
              <tr><th>Partner</th><th>Type</th><th>Status</th><th>Vehicles</th><th>Documents</th><th>Groups</th><th>Joined</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link href={`/admin/providers/${r.id}`} className="pm-name">{r.business_name}</Link>
                    <div className="pm-sub">{r.contact_name} · {r.contact_email}</div>
                  </td>
                  <td>{r.type === 'company' ? 'Company' : 'Freelance chauffeur'}</td>
                  <td><span className={`pm-chip pm-${statusTone(r.status)}`}>{r.status}</span></td>
                  <td>
                    {r.vehicles_approved} approved
                    {r.vehicles_pending > 0 && <div className="pm-sub pm-warn-text">{r.vehicles_pending} to review</div>}
                    {r.vehicles_total === 0 && <div className="pm-sub">none added yet</div>}
                  </td>
                  <td>{r.documents_pending > 0 ? <span className="pm-warn-text">{r.documents_pending} to review</span> : <span className="pm-sub">up to date</span>}</td>
                  <td>
                    {r.groups_approved} approved
                    {r.groups_pending > 0 && <div className="pm-sub pm-warn-text">{r.groups_pending} pending</div>}
                  </td>
                  <td>{new Date(r.created_at).toLocaleDateString('en-GB')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
