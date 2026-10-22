'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { FileText, CheckCircle2, XCircle, ArrowLeft, Clock, Shield, AlertCircle } from 'lucide-react';
import { getQuote, acceptQuote, declineQuote } from '@/lib/api';
import { QuoteVersionDto } from '@comfort-chauffeurs/contracts';
import { useDialogs } from '@/components/DialogProvider';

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

  useEffect(() => {
    if (id) {
      loadQuote();
    }
  }, [id]);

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
      dlg.notify('Quotation declined.', 'info');
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to decline quote.', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return <div style={{ padding: '60px', textAlign: 'center', color: '#888' }}>Loading quote...</div>;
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

      <div
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-gold-border)',
          padding: '40px 36px',
          boxShadow: '0 20px 40px rgba(0,0,0,0.5)'
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--color-border)', paddingBottom: '24px', marginBottom: '28px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ fontSize: '0.8rem', color: 'var(--color-gold)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '4px' }}>
              Comfort Chauffeurs London
            </div>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.8rem', color: '#FFFFFF' }}>
              Official Quotation &bull; v{quote.versionNumber}
            </h1>
            <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              Issued: {quote.issuedAt ? new Date(quote.issuedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Pending'}
            </div>
          </div>

          <div>
            <span
              style={{
                fontSize: '0.82rem',
                textTransform: 'uppercase',
                padding: '6px 14px',
                fontWeight: 600,
                letterSpacing: '0.05em',
                backgroundColor:
                  isAccepted
                    ? 'rgba(34, 197, 94, 0.2)'
                    : isDeclined || isExpired || isSuperseded
                    ? 'rgba(239, 68, 68, 0.2)'
                    : 'rgba(215, 182, 93, 0.2)',
                color:
                  isAccepted
                    ? '#4ADE80'
                    : isDeclined || isExpired || isSuperseded
                    ? '#F87171'
                    : 'var(--color-gold)',
                border: '1px solid currentColor'
              }}
            >
              {quote.status}
            </span>
          </div>
        </div>

        {/* Line Items Table */}
        <div style={{ marginBottom: '28px' }}>
          <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: '#FFFFFF', marginBottom: '16px' }}>
            Quotation Breakdown
          </h2>

          <div style={{ border: '1px solid var(--color-border)', overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ backgroundColor: 'rgba(255,255,255,0.03)', borderBottom: '1px solid var(--color-border)' }}>
                  <th style={{ padding: '12px 16px', color: 'var(--color-gold)', fontWeight: 600 }}>Description</th>
                  <th style={{ padding: '12px 16px', color: 'var(--color-gold)', fontWeight: 600, textAlign: 'center' }}>Qty</th>
                  <th style={{ padding: '12px 16px', color: 'var(--color-gold)', fontWeight: 600, textAlign: 'right' }}>Unit Price</th>
                  <th style={{ padding: '12px 16px', color: 'var(--color-gold)', fontWeight: 600, textAlign: 'right' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {quote.lines?.map((line) => (
                  <tr key={line.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    <td style={{ padding: '12px 16px', color: '#FFFFFF' }}>{line.description}</td>
                    <td style={{ padding: '12px 16px', color: '#CCC', textAlign: 'center' }}>{line.quantity}</td>
                    <td style={{ padding: '12px 16px', color: '#CCC', textAlign: 'right' }}>
                      £{(line.unitPricePence / 100).toFixed(2)}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#FFFFFF', fontWeight: 500, textAlign: 'right' }}>
                      £{(line.totalPricePence / 100).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Totals Summary */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '32px' }}>
          <div style={{ width: '280px', fontSize: '0.9rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', color: 'var(--color-text-muted)' }}>
              <span>Subtotal:</span>
              <span style={{ color: '#FFF' }}>£{(quote.subtotalPence / 100).toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', color: 'var(--color-text-muted)' }}>
              <span>VAT (20%):</span>
              <span style={{ color: '#FFF' }}>£{(quote.vatPence / 100).toFixed(2)}</span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '12px 0 6px',
                borderTop: '1px solid var(--color-gold)',
                marginTop: '6px',
                fontSize: '1.25rem',
                fontFamily: 'var(--font-serif)',
                color: 'var(--color-gold)',
                fontWeight: 600
              }}
            >
              <span>Total:</span>
              <span>£{(quote.totalPence / 100).toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Inclusions & Exclusions */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '20px', marginBottom: '28px', borderTop: '1px dashed var(--color-border)', paddingTop: '20px' }}>
          <div>
            <div style={{ color: '#4ADE80', fontWeight: 600, fontSize: '0.85rem', marginBottom: '8px' }}>
              &check; Inclusions
            </div>
            <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.82rem', color: '#CCC', lineHeight: 1.6 }}>
              {quote.inclusions?.map((inc, i) => (
                <li key={i}>{inc}</li>
              ))}
            </ul>
          </div>

          <div>
            <div style={{ color: '#F87171', fontWeight: 600, fontSize: '0.85rem', marginBottom: '8px' }}>
              &times; Exclusions / Disclaimers
            </div>
            <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.82rem', color: '#CCC', lineHeight: 1.6 }}>
              {quote.exclusions?.map((exc, i) => (
                <li key={i}>{exc}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* Terms Note */}
        <div style={{ backgroundColor: 'rgba(255,255,255,0.02)', border: '1px solid var(--color-border)', padding: '16px', fontSize: '0.8rem', color: 'var(--color-text-muted)', lineHeight: 1.5, marginBottom: '28px' }}>
          <strong>Payment & Commercial Terms:</strong> {quote.termsAndConditions || 'Payment via commercial offline bank transfer or corporate account invoicing upon service completion. Acceptance of this quotation constitutes a binding reservation agreement.'}
        </div>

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
      </div>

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
