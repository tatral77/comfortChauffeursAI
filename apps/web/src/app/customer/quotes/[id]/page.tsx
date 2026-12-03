'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { FileText, CheckCircle2, XCircle, ArrowLeft, Clock, Shield, AlertCircle } from 'lucide-react';
import { getQuote, acceptQuote, declineQuote } from '@/lib/api';
import { QuoteVersionDto } from '@comfort-chauffeurs/contracts';
import { useDialogs } from '@/components/DialogProvider';
import { QuoteDocument } from '@/components/QuoteDocument';
import { LoadingState } from '@/components/LoadingState';
import { CustomerChargesPanel } from '@/components/TripChargesPanels';
import { useLiveTick } from '@/lib/useLiveTick';

export default function CustomerQuotePage() {
  const dlg = useDialogs();
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;

  const [quote, setQuote] = useState<QuoteVersionDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [showDeclineModal, setShowDeclineModal] = useState(false);

  const loadQuote = async () => {
    try {
      const q = await getQuote(id);
      setQuote(q);
    } catch (err: any) {
      setError(err.message || 'Failed to load quote.');
    } finally {
      setLoading(false);
    }
  };

  const tick = useLiveTick();
  useEffect(() => {
    if (id) {
      loadQuote();
    }
  }, [id, tick]);

  const handleAccept = async () => {
    if (!(await dlg.confirm({ title: 'Accept this quotation', message: 'Do you accept this quote and its payment terms? Your reservation is confirmed once you do.', confirmLabel: 'Accept quotation' }))) {
      return;
    }
    setActionLoading(true);
    try {
      await acceptQuote(id);
      await loadQuote();
      dlg.notify('Quotation accepted. Your reservation is now confirmed.', 'success');
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to accept quote.', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDecline = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      await declineQuote(id, declineReason);
      setShowDeclineModal(false);
      await loadQuote();
      dlg.notify('Quotation declined. Your booking stays open and our team can send you a revised quotation. To cancel the journey, use Cancel Journey on the booking.', 'info');
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to decline quote.', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return <LoadingState message="Loading quote..." />;
  }

  if (error || !quote) {
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        <div style={{ color: 'var(--color-error)', marginBottom: '16px' }}>{error || 'Quote not found'}</div>
        <Link href="/customer/dashboard" className="btn btn-outline">
          &larr; Back to Dashboard
        </Link>
      </div>
    );
  }

  const isIssued = quote.status === 'issued';
  const isAccepted = quote.status === 'accepted';
  const isDeclined = quote.status === 'declined';
  const isExpired = quote.status === 'expired';
  const isSuperseded = quote.status === 'superseded';

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto' }}>
      <div style={{ marginBottom: '20px' }}>
        <button
          onClick={() => router.back()}
          style={{ background: 'none', border: 'none', color: 'var(--color-gold)', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.88rem' }}
        >
          <ArrowLeft size={16} /> Back
        </button>
      </div>

      <QuoteDocument
        quote={quote}
        footer={
          <>
        {/* Actions */}
        {isIssued && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '14px', borderTop: '1px solid var(--color-border)', paddingTop: '20px' }}>
            <button
              type="button"
              onClick={() => setShowDeclineModal(true)}
              disabled={actionLoading}
              style={{ background: 'transparent', border: '1px solid #EF4444', color: '#F87171', padding: '10px 20px', fontSize: '0.85rem', cursor: 'pointer' }}
            >
              Decline Quote
            </button>
            <button
              type="button"
              onClick={handleAccept}
              disabled={actionLoading}
              className="btn btn-primary"
              style={{ padding: '10px 28px', fontSize: '0.9rem' }}
            >
              {actionLoading ? 'Processing...' : 'Accept Quote & Confirm Reservation'}
            </button>
          </div>
        )}

        {isAccepted && (
          <div style={{ backgroundColor: 'rgba(34, 197, 94, 0.1)', border: '1px solid #22C55E', padding: '14px 20px', display: 'flex', alignItems: 'center', gap: '10px', color: '#86EFAC', fontSize: '0.9rem' }}>
            <CheckCircle2 size={20} />
            <span>This quotation was accepted. Your reservation itinerary is confirmed.</span>
          </div>
        )}
        {isAccepted && quote.itinerarySnapshot?.bookingReference && (
          <div style={{ marginTop: 16 }}><CustomerChargesPanel reference={quote.itinerarySnapshot.bookingReference} /></div>
        )}
          </>
        }
      />

      {/* Decline Reason Modal */}
      {showDeclineModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            zIndex: 999
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              padding: '32px',
              maxWidth: '460px',
              width: '100%'
            }}
          >
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: '#FFFFFF', marginBottom: '12px' }}>
              Decline Quotation
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginBottom: '16px' }}>
              Please let us know why you wish to decline. Operations can issue a revised quotation if needed.
            </p>

            <form onSubmit={handleDecline}>
              <textarea
                rows={3}
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                placeholder="Reason (optional, e.g. change of plans, price feedback)..."
                style={{ width: '100%', padding: '10px', backgroundColor: '#181E24', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.88rem', marginBottom: '16px' }}
              />

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowDeclineModal(false)}
                  className="btn btn-outline"
                  style={{ padding: '8px 16px', fontSize: '0.85rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  style={{ backgroundColor: '#EF4444', color: '#FFF', border: 'none', padding: '8px 18px', fontSize: '0.85rem', cursor: 'pointer' }}
                >
                  {actionLoading ? 'Declining...' : 'Confirm Decline'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
