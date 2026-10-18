'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  getFinancialReportsSummary,
  createSettlementBatch,
  executePayoutBatch,
  getCustomerInvoices
} from '@/lib/api';

export default function AdminFinancePage() {
  const [summary, setSummary] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Settlement Batch Form State
  const [batchRef, setBatchRef] = useState('');
  const [payableIdsInput, setPayableIdsInput] = useState('');
  const [submittingBatch, setSubmittingBatch] = useState(false);

  // Execution Batch State
  const [execBatchId, setExecBatchId] = useState('');
  const [executingPayout, setExecutingPayout] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [sumData, invData] = await Promise.all([
        getFinancialReportsSummary(),
        getCustomerInvoices()
      ]);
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
      const ids = payableIdsInput
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      if (ids.length === 0) {
        throw new Error('Please enter at least one valid payable UUID.');
      }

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
    setExecutingPayout(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await executePayoutBatch(execBatchId.trim());
      setSuccessMsg(`Batch ${res.batchReference} successfully transitioned to settled! Paid ${res.providersPaid} provider(s).`);
      setExecBatchId('');
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to execute payout.');
    } finally {
      setExecutingPayout(false);
    }
  }

  function handleExport(entity: string) {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const token = typeof window !== 'undefined' ? localStorage.getItem('cc_auth_token') || sessionStorage.getItem('cc_auth_token') : '';
    window.open(`${apiBase}/api/v1/finance/export?entity=${entity}&format=csv`, '_blank');
  }

  return (
    <div className="space-y-8 p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-[#2C353F] pb-6">
        <div>
          <h1 className="text-3xl font-serif text-[#D7B65D]">Financial Management & Settlements</h1>
          <p className="text-gray-400 mt-1">Authoritative general ledger, receivables ageing, and supplier payouts</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handleExport('invoices')}
            className="px-3 py-2 bg-[#1A222B] text-gray-200 border border-[#2C353F] rounded hover:border-[#D7B65D] text-sm transition"
          >
            Export Invoices (CSV)
          </button>
          <button
            onClick={() => handleExport('payments')}
            className="px-3 py-2 bg-[#1A222B] text-gray-200 border border-[#2C353F] rounded hover:border-[#D7B65D] text-sm transition"
          >
            Export Payments (CSV)
          </button>
          <button
            onClick={() => handleExport('settlements')}
            className="px-3 py-2 bg-[#1A222B] text-gray-200 border border-[#2C353F] rounded hover:border-[#D7B65D] text-sm transition"
          >
            Export Settlements (CSV)
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-900/30 border border-red-700/50 rounded-lg text-red-200 text-sm">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="p-4 bg-emerald-900/30 border border-emerald-700/50 rounded-lg text-emerald-200 text-sm">
          {successMsg}
        </div>
      )}

      {/* KPI Cards */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#1F2732] border border-[#2C353F] p-5 rounded-lg">
            <span className="text-xs uppercase tracking-wider text-gray-400">Total Cash Received</span>
            <div className="text-2xl font-bold text-emerald-400 mt-1">
              £{(summary.totalReceivedPence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2 })}
            </div>
            <span className="text-xs text-gray-500 mt-1 block">Net collected payments</span>
          </div>

          <div className="bg-[#1F2732] border border-[#2C353F] p-5 rounded-lg">
            <span className="text-xs uppercase tracking-wider text-gray-400">Total Invoiced</span>
            <div className="text-2xl font-bold text-[#D7B65D] mt-1">
              £{(summary.totalInvoicedPence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2 })}
            </div>
            <span className="text-xs text-gray-500 mt-1 block">Issued customer invoices</span>
          </div>

          <div className="bg-[#1F2732] border border-[#2C353F] p-5 rounded-lg">
            <span className="text-xs uppercase tracking-wider text-gray-400">Outstanding Receivables</span>
            <div className="text-2xl font-bold text-amber-400 mt-1">
              £{(summary.outstandingReceivablesPence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2 })}
            </div>
            <span className="text-xs text-gray-500 mt-1 block">Uncollected customer balances</span>
          </div>

          <div className="bg-[#1F2732] border border-[#2C353F] p-5 rounded-lg">
            <span className="text-xs uppercase tracking-wider text-gray-400">Supplier Liabilities</span>
            <div className="text-2xl font-bold text-purple-400 mt-1">
              £{(summary.supplierLiabilitiesPence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2 })}
            </div>
            <span className="text-xs text-gray-500 mt-1 block">Approved payables pending settlement</span>
          </div>
        </div>
      )}

      {/* Settlement Batches & Payout Execution Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Create Batch Card */}
        <div className="bg-[#1F2732] border border-[#2C353F] p-6 rounded-lg space-y-4">
          <h2 className="text-xl font-serif text-[#D7B65D]">Create Supplier Settlement Batch</h2>
          <p className="text-xs text-gray-400">
            Group approved supplier payables into a single audited BACS settlement batch. The system strictly prevents duplicate allocation across batches.
          </p>
          <form onSubmit={handleCreateBatch} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1">Batch Reference (Optional)</label>
              <input
                type="text"
                value={batchRef}
                onChange={(e) => setBatchRef(e.target.value)}
                placeholder="e.g. BATCH-2026-W42-CHAUFFEURS"
                className="w-full bg-[#141A21] border border-[#2C353F] rounded px-3 py-2 text-sm text-gray-200 focus:border-[#D7B65D] outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1">Payable Allocation UUIDs (One per line)</label>
              <textarea
                value={payableIdsInput}
                onChange={(e) => setPayableIdsInput(e.target.value)}
                rows={4}
                placeholder="e.g.&#10;550e8400-e29b-41d4-a716-446655440000&#10;6ba7b810-9dad-11d1-80b4-00c04fd430c8"
                className="w-full bg-[#141A21] border border-[#2C353F] rounded px-3 py-2 text-sm font-mono text-gray-200 focus:border-[#D7B65D] outline-none"
                required
              />
            </div>
            <button
              type="submit"
              disabled={submittingBatch}
              className="w-full py-2.5 bg-[#D7B65D] hover:bg-[#C2A34E] text-[#141A21] font-semibold rounded text-sm transition disabled:opacity-50"
            >
              {submittingBatch ? 'Creating Batch...' : 'Create Settlement Batch'}
            </button>
          </form>
        </div>

        {/* Execute Payout Card */}
        <div className="bg-[#1F2732] border border-[#2C353F] p-6 rounded-lg space-y-4">
          <h2 className="text-xl font-serif text-[#D7B65D]">Execute Batch Payout (Settlement)</h2>
          <p className="text-xs text-gray-400">
            Transition a settlement batch from <code className="text-amber-400">draft</code> to <code className="text-emerald-400">settled</code>.
            This generates immutable payout records and locks the associated payables.
          </p>
          <form onSubmit={handleExecutePayout} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1">Settlement Batch UUID</label>
              <input
                type="text"
                value={execBatchId}
                onChange={(e) => setExecBatchId(e.target.value)}
                placeholder="Enter Settlement Batch UUID"
                className="w-full bg-[#141A21] border border-[#2C353F] rounded px-3 py-2 text-sm font-mono text-gray-200 focus:border-[#D7B65D] outline-none"
                required
              />
            </div>
            <div className="p-3 bg-[#141A21] border border-[#2C353F] rounded text-xs text-gray-400 space-y-1">
              <span className="font-semibold text-gray-300">Audited Payout Safety:</span>
              <p>Payouts require validated provider bank details. State transitions are permanent and audited in the general ledger.</p>
            </div>
            <button
              type="submit"
              disabled={executingPayout}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded text-sm transition disabled:opacity-50"
            >
              {executingPayout ? 'Executing Payout...' : 'Confirm & Settle Payout Batch'}
            </button>
          </form>
        </div>
      </div>

      {/* Customer Invoices Table */}
      <div className="bg-[#1F2732] border border-[#2C353F] rounded-lg overflow-hidden">
        <div className="p-5 border-b border-[#2C353F] flex items-center justify-between">
          <h2 className="text-lg font-serif text-[#D7B65D]">Recent Customer Invoices</h2>
          <span className="text-xs text-gray-400">{invoices.length} total invoice(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-300">
            <thead className="bg-[#141A21] text-xs text-gray-400 uppercase">
              <tr>
                <th className="px-5 py-3">Invoice #</th>
                <th className="px-5 py-3">Booking Ref</th>
                <th className="px-5 py-3">Client</th>
                <th className="px-5 py-3">Gross Total</th>
                <th className="px-5 py-3">Paid Amount</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Issued Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2C353F]">
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-6 text-center text-gray-500">
                    No customer invoices found.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-[#1A222B] transition">
                    <td className="px-5 py-4 font-mono text-[#D7B65D] font-medium">{inv.invoice_number}</td>
                    <td className="px-5 py-4 font-mono text-gray-300">{inv.booking_reference || '—'}</td>
                    <td className="px-5 py-4 text-gray-200">{inv.billing_name}</td>
                    <td className="px-5 py-4 font-medium text-gray-200">
                      £{(inv.total_gross_pence / 100).toFixed(2)}
                    </td>
                    <td className="px-5 py-4 font-medium text-emerald-400">
                      £{(inv.paid_amount_pence / 100).toFixed(2)}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded text-xs font-medium uppercase ${
                          inv.status === 'paid'
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            : inv.status === 'partially_paid'
                            ? 'bg-amber-950 text-amber-400 border border-amber-800'
                            : 'bg-blue-950 text-blue-400 border border-blue-800'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-gray-400 text-xs">
                      {new Date(inv.issued_at).toLocaleDateString('en-GB')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
