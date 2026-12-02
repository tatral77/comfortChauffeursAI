'use client';

import React, { useEffect, useState } from 'react';
import { getMyPayments } from '@/lib/paymentsApi';

const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;

/** The customer's own payments with receipt numbers, and any refunds in plain words. */
export default function CustomerPayments({ reference }: { reference: string }) {
  const [d, setD] = useState<any | null>(null);
  useEffect(() => { getMyPayments(reference).then(setD).catch(() => setD(null)); }, [reference]);
  if (!d || (d.payments.length === 0 && d.refunds.length === 0)) return null;
  return (
    <section aria-label="Payments and refunds" style={{ marginTop: '24px' }}>
      <h3 style={{ margin: '0 0 6px 0' }}>Payments and refunds</h3>
      <table style={{ width: '100%', fontSize: '0.88rem', borderCollapse: 'collapse' }}>
        <thead><tr style={{ textAlign: 'left' }}><th>Date</th><th>What</th><th>Receipt</th><th>Amount</th></tr></thead>
        <tbody>
          {d.payments.map((p: any, i: number) => <tr key={`p${i}`}><td>{new Date(p.date).toLocaleDateString('en-GB')}</td><td>{p.method} payment</td><td>{p.receiptNumber}</td><td>{gbp(p.amountPence)}</td></tr>)}
          {d.refunds.map((r: any, i: number) => <tr key={`r${i}`}><td>{new Date(r.completedOn || r.requestedOn).toLocaleDateString('en-GB')}</td><td>Refund: {r.status}</td><td></td><td>-{gbp(r.amountPence)}</td></tr>)}
        </tbody>
      </table>
      <p style={{ fontWeight: 700 }}>Paid {gbp(d.totalPaidPence)}{d.totalRefundedPence ? `, refunded ${gbp(d.totalRefundedPence)}, net ${gbp(d.netPaidPence)}` : ''}.</p>
    </section>
  );
}
