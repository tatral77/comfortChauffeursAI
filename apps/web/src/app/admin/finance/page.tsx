'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  getFinancialReportsSummary,
  createSettlementBatch,
  executePayoutBatch,
  getCustomerInvoices
} from '@/lib/api';
import { useLiveTick } from '@/lib/useLiveTick';

// The web app has no utility-CSS framework; admin pages style with inline objects.
const GOLD = '#D7B65D';
const panel: React.CSSProperties = { background: '#12171B', border: '1px solid #28313E', borderRadius: 12, padding: 20, color: '#E5E7EB' };
const btn: React.CSSProperties = { padding: '8px 14px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: 8, fontSize: '0.85rem', cursor: 'pointer' };
const goldBtn: React.CSSProperties = { ...btn, background: GOLD, color: '#0E1217', border: 'none', fontWeight: 700 };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '9px 11px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: 8, fontSize: '0.9rem' };
const label: React.CSSProperties = { display: 'block', fontSize: '0.78rem', color: '#9CA3AF', marginBottom: 4 };
const h2: React.CSSProperties = { margin: 0, fontSize: '1.15rem', color: GOLD, fontFamily: 'var(--font-playfair, Georgia, serif)' };
const th: React.CSSProperties = { textAlign: 'left', padding: '10px 14px', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#9CA3AF', background: '#0E1217', whiteSpace: 'nowrap' };
const td: React.CSSProperties = { padding: '12px 14px', borderTop: '1px solid #28313E', fontSize: '0.88rem' };

const gbp = (pence: number) => '£' + ((pence || 0) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const STATUS_COLOURS: Record<string, { bg: string; fg: string }> = {
  paid: { bg: '#052e1b', fg: '#166534' },
  partially_paid: { bg: '#3a2a07', fg: '#92400E' },
};

export default function AdminFinancePage() {
  const [summary, setSummary] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [confirmSettle, setConfirmSettle] = useState(false);

  const [batchRef, setBatchRef] = useState('');
  const [payableIdsInput, setPayableIdsInput] = useState('');
  const [submittingBatch, setSubmittingBatch] = useState(false);
  const [execBatchId, setExecBatchId] = useState('');
  const [executingPayout, setExecutingPayout] = useState(false);

  const seen = useRef(false);
  const tick = useLiveTick();
  useEffect(() => { loadData(); }, [tick]);

  async function loadData() {
    if (!seen.current) setLoading(true);
    seen.current = true;
    setError(null);
    try {
      const [sumData, invData] = await Promise.all([getFinancialReportsSummary(), getCustomerInvoices()]);
      setSummary(sumData);
      setInvoices(invData || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load financial data.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateBatch(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingBatch(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const ids = payableIdsInput.split('\n').map((s) => s.trim()).filter((s) => s.length > 0);
      if (ids.length === 0) throw new Error('Please enter at least one valid payable UUID.');
      const res = await createSettlementBatch({
        batchReference: batchRef || undefined,
        payableIds: ids,
        paymentMethod: 'bacs_manual',
        manualSettlementNotes: 'Admin finance portal generated settlement batch'
      });
      setSuccessMsg(`Settlement batch ${res.batchReference} created successfully with ${res.itemCount} payable item(s)!`);
      setBatchRef('');
      setPayableIdsInput('');
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to create settlement batch.');
    } finally {
      setSubmittingBatch(false);
    }
  }

  async function handleExecutePayout(e: React.FormEvent) {
    e.preventDefault();
    if (!execBatchId.trim()) return;
    if (!confirmSettle) { setError('Tick the confirmation box first: settling a batch is permanent.'); return; }
    setExecutingPayout(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await executePayoutBatch(execBatchId.trim());
      setSuccessMsg(`Batch ${res.batchReference} successfully transitioned to settled! Paid ${res.providersPaid} provider(s).`);
      setExecBatchId('');
      setConfirmSettle(false);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to execute payout.');
    } finally {
      setExecutingPayout(false);
    }
  }

  function handleExport(entity: string) {
    // Same-origin gateway: the HttpOnly session cookie authorises the download.
    window.open(`/api/proxy/api/v1/finance/export?entity=${encodeURIComponent(entity)}&format=csv`, '_blank');
  }

  const statuses = useMemo(() => Array.from(new Set(invoices.map((i) => i.status).filter(Boolean))) as string[], [invoices]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((i) =>
      (statusFilter === 'all' || i.status === statusFilter) &&
      (!q || [i.invoice_number, i.booking_reference, i.billing_name].some((v) => String(v || '').toLowerCase().includes(q)))
    );
  }, [invoices, search, statusFilter]);
  const totals = useMemo(() => shown.reduce((a, i) => ({ gross: a.gross + (i.total_gross_pence || 0), paid: a.paid + (i.paid_amount_pence || 0) }), { gross: 0, paid: 0 }), [shown]);

  const kpis = summary ? [
    { t: 'Total cash received', v: summary.totalReceivedPence, c: '#166534', d: 'Net collected payments' },
    { t: 'Total invoiced', v: summary.totalInvoicedPence, c: GOLD, d: 'Issued customer invoices' },
    { t: 'Outstanding receivables', v: summary.outstandingReceivablesPence, c: '#92400E', d: 'Uncollected customer balances' },
    { t: 'Supplier liabilities', v: summary.supplierLiabilitiesPence, c: '#5B21B6', d: 'Approved payables pending settlement' },
  ] : [];

  const links = [
    { href: '/admin/payments', title: 'Payments & Refunds', hint: 'Record payments, approve refunds' },
    { href: '/admin/expenses', title: 'Chauffeur Expenses', hint: 'Approve and reimburse claims' },
    { href: '/admin/supplier-accounts', title: 'Supplier accounts', hint: 'Balances, collections, holds' },
    { href: '/admin/reports', title: 'Reports', hint: 'Export figures by period' },
  ];

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: 24, display: 'grid', gap: 22 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between', alignItems: 'flex-end', borderBottom: '1px solid #D8D2C4', paddingBottom: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.8rem', fontFamily: 'var(--font-playfair, Georgia, serif)', color: '#1B222B' }}>Finance Console</h1>
          <p style={{ margin: '4px 0 0', color: '#5B6470', fontSize: '0.92rem' }}>Receivables, supplier settlements and exports.</p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button onClick={loadData} disabled={loading} style={{ ...goldBtn, opacity: loading ? 0.6 : 1 }}>{loading ? 'Refreshing…' : 'Refresh'}</button>
          <button onClick={() => handleExport('invoices')} style={btn}>Export invoices</button>
          <button onClick={() => handleExport('payments')} style={btn}>Export payments</button>
          <button onClick={() => handleExport('settlements')} style={btn}>Export settlements</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12 }}>
        {links.map((l) => (
          <Link key={l.href} href={l.href} style={{ ...panel, padding: '12px 16px', textDecoration: 'none', display: 'block' }}>
            <span style={{ fontWeight: 600, color: '#F3F4F6' }}>{l.title} →</span>
            <span style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF' }}>{l.hint}</span>
          </Link>
        ))}
      </div>

      {error && (
        <div role="alert" style={{ background: '#3b1111', border: '1px solid #7f1d1d', color: '#fecaca', borderRadius: 10, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '0.9rem' }}>
          <span>{error}</span>
          <button onClick={() => setError(null)} aria-label="Dismiss" style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>✕</button>
        </div>
      )}
      {successMsg && (
        <div role="status" style={{ background: '#052e1b', border: '1px solid #065f46', color: '#166534', borderRadius: 10, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '0.9rem' }}>
          <span>{successMsg}</span>
          <button onClick={() => setSuccessMsg(null)} aria-label="Dismiss" style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 14 }}>
        {loading && !summary
          ? [0, 1, 2, 3].map((i) => <div key={i} style={{ ...panel, height: 104, opacity: 0.5 }} />)
          : kpis.map((k) => (
            <div key={k.t} style={panel}>
              <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#9CA3AF' }}>{k.t}</div>
              <div style={{ fontSize: '1.7rem', fontWeight: 700, color: k.c, margin: '6px 0 2px' }}>{gbp(k.v)}</div>
              <div style={{ fontSize: '0.78rem', color: '#6B7280' }}>{k.d}</div>
            </div>
          ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 18 }}>
        <div style={panel}>
          <h2 style={h2}>Create supplier settlement batch</h2>
          <p style={{ fontSize: '0.82rem', color: '#9CA3AF', margin: '6px 0 14px' }}>
            Group approved supplier payables into one audited BACS batch. A payable can only be in one batch.
          </p>
          <form onSubmit={handleCreateBatch} style={{ display: 'grid', gap: 12 }}>
            <div>
              <label style={label}>Batch reference (optional)</label>
              <input style={inp} value={batchRef} onChange={(e) => setBatchRef(e.target.value)} placeholder="e.g. BATCH-2026-W42" />
            </div>
            <div>
              <label style={label}>Payable IDs (one per line)</label>
              <textarea style={{ ...inp, fontFamily: 'monospace', resize: 'vertical' }} rows={4} value={payableIdsInput} onChange={(e) => setPayableIdsInput(e.target.value)} placeholder="550e8400-e29b-41d4-a716-446655440000" required />
            </div>
            <button type="submit" disabled={submittingBatch} style={{ ...goldBtn, opacity: submittingBatch ? 0.6 : 1 }}>{submittingBatch ? 'Creating…' : 'Create settlement batch'}</button>
          </form>
        </div>

        <div style={panel}>
          <h2 style={h2}>Settle a batch (payout)</h2>
          <p style={{ fontSize: '0.82rem', color: '#9CA3AF', margin: '6px 0 14px' }}>
            Moves a batch from <b style={{ color: '#92400E' }}>draft</b> to <b style={{ color: '#166534' }}>settled</b>, creates the payout records and locks its payables. Payouts need validated bank details; this is permanent and audited.
          </p>
          <form onSubmit={handleExecutePayout} style={{ display: 'grid', gap: 12 }}>
            <div>
              <label style={label}>Settlement batch ID</label>
              <input style={{ ...inp, fontFamily: 'monospace' }} value={execBatchId} onChange={(e) => setExecBatchId(e.target.value)} placeholder="Batch ID" required />
            </div>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.82rem', color: '#D1D5DB' }}>
              <input type="checkbox" checked={confirmSettle} onChange={(e) => setConfirmSettle(e.target.checked)} style={{ marginTop: 3 }} />
              <span>I have checked the batch and bank details and understand settling is permanent.</span>
            </label>
            <button type="submit" disabled={executingPayout || !execBatchId.trim()} style={{ ...btn, background: '#047857', border: 'none', fontWeight: 700, opacity: executingPayout || !execBatchId.trim() ? 0.5 : 1 }}>
              {executingPayout ? 'Settling…' : 'Confirm and settle batch'}
            </button>
          </form>
        </div>
      </div>

      <div style={{ ...panel, padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={h2}>Customer invoices</h2>
          <span style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>{shown.length} of {invoices.length}</span>
        </div>
        <div style={{ padding: '0 20px 16px', display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <input type="search" style={{ ...inp, flex: '1 1 240px', width: 'auto' }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search invoice number, booking or client" />
          <select style={{ ...inp, width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option>
            {statuses.map((x) => <option key={x} value={x}>{x.replace(/_/g, ' ')}</option>)}
          </select>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {['Invoice', 'Booking', 'Client', 'Total', 'Paid', 'Balance', 'Status', 'Issued'].map((h, i) => (
                  <th key={h} style={{ ...th, textAlign: i >= 3 && i <= 5 ? 'right' : 'left' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <tr><td colSpan={8} style={{ ...td, textAlign: 'center', color: '#6B7280', padding: 28 }}>
                  {loading ? 'Loading…' : invoices.length ? 'No invoices match your search.' : 'No customer invoices yet.'}
                </td></tr>
              ) : shown.map((inv) => {
                const bal = (inv.total_gross_pence || 0) - (inv.paid_amount_pence || 0);
                const sc = STATUS_COLOURS[inv.status] || { bg: '#0b2447', fg: '#93c5fd' };
                return (
                  <tr key={inv.id}>
                    <td style={{ ...td, fontFamily: 'monospace', color: GOLD }}>{inv.invoice_number}</td>
                    <td style={{ ...td, fontFamily: 'monospace' }}>{inv.booking_reference || '—'}</td>
                    <td style={td}>{inv.billing_name}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{gbp(inv.total_gross_pence)}</td>
                    <td style={{ ...td, textAlign: 'right', color: '#166534' }}>{gbp(inv.paid_amount_pence)}</td>
                    <td style={{ ...td, textAlign: 'right', color: bal > 0 ? '#92400E' : '#6B7280' }}>{gbp(bal)}</td>
                    <td style={td}>
                      <span style={{ background: sc.bg, color: sc.fg, borderRadius: 99, padding: '2px 10px', fontSize: '0.72rem', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                        {String(inv.status || '').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td style={{ ...td, color: '#9CA3AF', whiteSpace: 'nowrap' }}>{inv.issued_at ? new Date(inv.issued_at).toLocaleDateString('en-GB') : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
            {shown.length > 0 && (
              <tfoot>
                <tr style={{ background: '#0E1217', fontWeight: 600 }}>
                  <td style={td} colSpan={3}>Totals for the {shown.length} shown</td>
                  <td style={{ ...td, textAlign: 'right' }}>{gbp(totals.gross)}</td>
                  <td style={{ ...td, textAlign: 'right', color: '#166534' }}>{gbp(totals.paid)}</td>
                  <td style={{ ...td, textAlign: 'right', color: '#92400E' }}>{gbp(totals.gross - totals.paid)}</td>
                  <td style={td} colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
