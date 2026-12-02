'use client';

import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { staffCall } from '@/lib/staffApi';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';

const TITLES: Record<string, string> = {
  unassigned: 'Unassigned and overdue', 'quotation-comparison': 'Supplier quotation comparison', 'chauffeur-utilisation': 'Chauffeur utilisation', completion: 'Completion and cancellation',
  waiting: 'Waiting time', collections: 'Customer collections', 'supplier-balances': 'Supplier balances', 'overdue-remittances': 'Overdue remittances', settlements: 'Settlement history',
  refunds: 'Refund history', ratings: 'Customer ratings', margin: 'Revenue, cost and margin'
};
const RANGES = [{ v: '7', l: 'Last 7 days' }, { v: '30', l: 'Last 30 days' }, { v: '90', l: 'Last 90 days' }, { v: '365', l: 'Last 12 months' }, { v: '0', l: 'All time' }];

const cell = (c: { money?: boolean }, v: unknown): string => {
  if (v === null || v === undefined || v === '') return '-';
  if (c.money) return `£${(Number(v) / 100).toFixed(2)}`;
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  return String(v);
};
const totalLabel = (k: string) => k.replace(/([A-Z])/g, ' $1').replace(/pence$/i, '').replace(/_/g, ' ').trim().toLowerCase();

/** Operational and financial reports. What each person sees depends on their role; CSV export is recorded in the audit log. */
export default function AdminReportsPage() {
  const dlg = useDialogs();
  const [list, setList] = useState<Array<{ name: string; kind: string }> | null>(null);
  const [name, setName] = useState('');
  const [days, setDays] = useState('30');
  const [rep, setRep] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const query = () => (days === '0' ? '' : `from=${encodeURIComponent(new Date(Date.now() - Number(days) * 86400000).toISOString())}`);

  useEffect(() => {
    staffCall('GET', 'admin/reports').then((r) => setList(r)).catch((e) => { setError(e.message); setList([]); });
  }, []);

  useEffect(() => {
    if (!name) { setRep(null); return; }
    setLoading(true);
    setError('');
    staffCall('GET', `admin/reports/${name}${query() ? `?${query()}` : ''}`)
      .then(setRep)
      .catch((e) => { setError(e.message); setRep(null); })
      .finally(() => setLoading(false));
  }, [name, days]); // eslint-disable-line react-hooks/exhaustive-deps

  const exportCsv = async () => {
    try {
      const res = await fetch(`/api/proxy/admin/reports/${name}?format=csv${query() ? `&${query()}` : ''}`);
      if (!res.ok) throw new Error('Could not export the report.');
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `${name}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      dlg.notify(e.message, 'error');
    }
  };

  return (
    <div className="pm-wrap">
      <header className="pm-head">
        <div>
          <h1>Reports</h1>
          <div className="pm-sub">Read-only. Each report explains how its numbers are worked out. Exports are recorded in the audit log.</div>
        </div>
      </header>
      {error && <div role="alert" className="pm-error">{error}</div>}
      {!list ? <LoadingState message="Loading reports..." /> : (
        <>
          <div className="pm-filters">
            <select value={name} onChange={(e) => setName(e.target.value)} aria-label="Report">
              <option value="">Choose a report...</option>
              {list.map((r) => <option key={r.name} value={r.name}>{TITLES[r.name] || r.name}{r.kind === 'finance' ? ' (finance)' : ''}</option>)}
            </select>
            <select value={days} onChange={(e) => setDays(e.target.value)} aria-label="Period">
              {RANGES.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}
            </select>
            {rep && <button type="button" className="btn btn-outline pm-btn" onClick={exportCsv}><Download size={16} aria-hidden="true" /> Export CSV</button>}
          </div>
          {!name && <p className="pm-empty">Choose a report.</p>}
          {loading && <LoadingState message="Running the report..." />}
          {rep && !loading && (
            <section className="pm-card" aria-label={rep.title}>
              <h2>{rep.title}</h2>
              <p className="pm-sub">{rep.definition}</p>
              {rep.totals && (
                <dl className="pm-details">
                  {Object.entries(rep.totals).map(([k, v]) => (
                    <div key={k}><dt>{totalLabel(k)}</dt><dd>{/pence$/i.test(k) ? `£${(Number(v) / 100).toFixed(2)}` : String(v)}</dd></div>
                  ))}
                </dl>
              )}
              {rep.rows.length === 0 ? <p className="pm-empty">Nothing in this period.</p> : (
                <div className="pm-table-wrap">
                  <table className="pm-table">
                    <thead><tr>{rep.columns.map((c: any) => <th key={c.key}>{c.label}</th>)}</tr></thead>
                    <tbody>
                      {rep.rows.slice(0, 500).map((row: any, i: number) => (
                        <tr key={i}>{rep.columns.map((c: any) => <td key={c.key}>{cell(c, row[c.key])}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {rep.rows.length > 500 && <p className="pm-sub">Showing the first 500 of {rep.rows.length} rows. Export to see them all.</p>}
              <p className="pm-sub">Generated {new Date(rep.generatedAt).toLocaleString('en-GB')}</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
