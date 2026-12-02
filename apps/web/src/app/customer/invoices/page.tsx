'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { getCustomerInvoices } from '@/lib/api';
import { useLiveTick } from '@/lib/useLiveTick';

export default function CustomerInvoicesPage() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const seen = useRef(false);
  const tick = useLiveTick();
  useEffect(() => {
    loadInvoices();
  }, [tick]);

  async function loadInvoices() {
    if (!seen.current) setLoading(true);
    seen.current = true;
    setError(null);
    try {
      const data = await getCustomerInvoices();
      setInvoices(data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch customer invoices.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#141A21] text-gray-200 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#2C353F] pb-6">
          <div>
            <Link href="/customer/dashboard" className="text-xs text-[#D7B65D] hover:underline mb-2 inline-block">
              &larr; Back to Dashboard
            </Link>
            <h1 className="text-3xl font-serif text-[#D7B65D]">Invoices & Receipts</h1>
            <p className="text-sm text-gray-400 mt-1">Official VAT invoices and payment receipts for your bookings</p>
          </div>
        </div>

        {error && (
          <div className="p-4 bg-red-900/30 border border-red-700/50 rounded-lg text-red-200 text-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-12 text-center text-gray-500">Loading invoices...</div>
        ) : invoices.length === 0 ? (
          <div className="bg-[#1F2732] border border-[#2C353F] p-12 rounded-lg text-center space-y-3">
            <div className="text-3xl text-gray-500">📄</div>
            <h2 className="text-xl font-serif text-gray-300">No Invoices Issued</h2>
            <p className="text-sm text-gray-400 max-w-md mx-auto">
              Invoices are issued automatically upon quotation acceptance or receipt of payment.
            </p>
          </div>
        ) : (
          <div className="bg-[#1F2732] border border-[#2C353F] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-gray-300">
                <thead className="bg-[#141A21] text-xs text-gray-400 uppercase">
                  <tr>
                    <th className="px-6 py-4">Invoice Number</th>
                    <th className="px-6 py-4">Booking Ref</th>
                    <th className="px-6 py-4">Date Issued</th>
                    <th className="px-6 py-4">Total Amount</th>
                    <th className="px-6 py-4">Paid Amount</th>
                    <th className="px-6 py-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2C353F]">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-[#1A222B] transition">
                      <td className="px-6 py-4 font-mono font-medium text-[#D7B65D]">{inv.invoice_number}</td>
                      <td className="px-6 py-4 font-mono text-gray-300">{inv.booking_reference || '—'}</td>
                      <td className="px-6 py-4 text-gray-400 text-xs">
                        {new Date(inv.issued_at).toLocaleDateString('en-GB')}
                      </td>
                      <td className="px-6 py-4 font-medium text-white">
                        £{(inv.total_gross_pence / 100).toFixed(2)}
                      </td>
                      <td className="px-6 py-4 font-medium text-emerald-400">
                        £{(inv.paid_amount_pence / 100).toFixed(2)}
                      </td>
                      <td className="px-6 py-4">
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
