'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Eye, Send } from 'lucide-react';
import { getQuote, issueQuote } from '@/lib/api';
import { QuoteVersionDto } from '@comfort-chauffeurs/contracts';
import { QuoteDocument } from '@/components/QuoteDocument';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';

/** Staff view of a quotation, inside the admin area, exactly as the client sees it (without the client's accept/decline buttons). */
export default function AdminQuotePreviewPage() {
  const dlg = useDialogs();
  const params = useParams();
  const id = params?.id as string;
  const [quote, setQuote] = useState<QuoteVersionDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [issuing, setIssuing] = useState(false);

  const load = async () => {
    try {
      setQuote(await getQuote(id));
    } catch (err: any) {
      setError(err.message || 'Failed to load the quotation.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) load();
  }, [id]);

  const handleIssue = async () => {
    if (!quote) return;
    if (!(await dlg.confirm({ title: 'Issue this quotation', message: 'The client is told by email and can accept it online.', confirmLabel: 'Issue to client' }))) return;
    setIssuing(true);
    try {
      await issueQuote(quote.id);
      await load();
      dlg.notify('Quotation issued and emailed to the customer.', 'success');
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to issue quote.', 'error');
    } finally {
      setIssuing(false);
    }
  };

  if (loading) return <LoadingState message="Loading quotation..." />;

  if (error || !quote) {
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        <div style={{ color: 'var(--color-error)', marginBottom: '16px' }}>{error || 'Quotation not found'}</div>
        <Link href="/admin/quotes" className="btn btn-outline">&larr; Back to Quotations</Link>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '860px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <Link href="/admin/quotes" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--color-gold)', fontSize: '0.88rem' }}>
          <ArrowLeft size={16} /> Back to Quotations
        </Link>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <Link href={`/admin/bookings/${quote.bookingId}`} className="btn btn-outline" style={{ padding: '6px 14px', fontSize: '0.8rem' }}>View booking</Link>
          {quote.status === 'draft' && (
            <button type="button" onClick={handleIssue} disabled={issuing} className="btn btn-primary" style={{ padding: '6px 14px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Send size={14} />
              <span>{issuing ? 'Issuing...' : 'Issue to Client'}</span>
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', marginBottom: '16px', border: '1px solid var(--color-gold-border)', background: 'rgba(215, 182, 93, 0.1)', fontSize: '0.85rem' }}>
        <Eye size={16} aria-hidden="true" />
        <span>
          Staff preview of what the client sees.
          {quote.status === 'draft' ? ' This draft has not been issued, so the client cannot see it yet.' : ''}
        </span>
      </div>

      <QuoteDocument quote={quote} />
    </div>
  );
}
