'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getCustomerBookings } from '@/lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

interface Doc { id: string; bookingRef: string; type: string; title: string; date: string; status: string; amount?: number; href: string }

/** Quotations and booking confirmations in one list, the same records as Documents & Billing in the mobile app. */
export default function CustomerDocumentsPage() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const tick = useLiveTick();

  useEffect(() => {
    getCustomerBookings()
      .then((bookings: any[]) => {
        const out: Doc[] = [];
        for (const b of Array.isArray(bookings) ? bookings : []) {
          for (const q of Array.isArray(b.quotes) ? b.quotes : []) {
            out.push({
              id: q.id, bookingRef: b.publicReference, type: 'Quotation', title: `Quotation V${q.version_number || q.versionNumber}`,
              date: q.created_at || q.createdAt, status: q.status, amount: q.total_pence || q.totalPence, href: `/customer/quotes/${q.id}`
            });
          }
          if (b.status === 'confirmed') {
            out.push({
              id: `rec-${b.id}`, bookingRef: b.publicReference, type: 'Confirmation', title: 'Commercial Reservation Confirmation',
              date: b.submittedAt || b.created_at, status: 'confirmed', href: `/customer/bookings/${b.publicReference}`
            });
          }
        }
        out.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        setDocs(out);
        setError('');
      })
      .catch((e) => setError(e?.message || 'Could not load your documents.'))
      .finally(() => setLoading(false));
  }, [tick]);

  return (
    <div>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '8px' }}>Documents & Billing</h1>
        <p style={{ color: 'var(--color-text-muted)', margin: 0 }}>
          Your quotations and booking confirmations. VAT invoices and receipts are under <Link href="/customer/invoices" style={{ color: 'var(--color-gold)' }}>Invoices</Link>.
        </p>
      </div>
      {error && <p style={{ color: '#F87171' }}>{error}</p>}
      {loading ? <LoadingState message="Loading documents..." /> : docs.length === 0 ? (
        <div className="luxury-card" style={{ padding: 32, textAlign: 'center', color: 'var(--color-text-muted)' }}>
          No documents yet. Quotations and confirmations appear here once they are issued.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '12px' }}>
          {docs.map((d) => (
            <Link key={d.id} href={d.href} className="luxury-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '16px 20px', textDecoration: 'none' }}>
              <div>
                <div style={{ color: 'var(--color-gold)', fontSize: '0.72rem', letterSpacing: '0.14em', textTransform: 'uppercase' }}>{d.type}</div>
                <div style={{ color: '#FFFFFF', fontFamily: 'var(--font-serif)', fontSize: '1.1rem' }}>{d.title}</div>
                <div style={{ color: 'var(--color-text-muted)', fontSize: '0.82rem' }}>
                  Ref {d.bookingRef} · {d.date ? new Date(d.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ color: '#CBD5E1', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{String(d.status || '').replace(/_/g, ' ')}</div>
                {d.amount ? <div style={{ color: '#FFFFFF', fontWeight: 600 }}>£{(d.amount / 100).toFixed(2)}</div> : <div style={{ color: 'var(--color-gold)', fontSize: '0.85rem' }}>View →</div>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
