import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { QuoteVersionDto } from '@comfort-chauffeurs/contracts';

/** The quotation exactly as the client sees it. `footer` holds whatever actions the viewer may take (none for staff preview). */
export function QuoteDocument({ quote, footer }: { quote: QuoteVersionDto; footer?: React.ReactNode }) {
  const isAccepted = quote.status === 'accepted';
  const isDeclined = quote.status === 'declined';
  const isExpired = quote.status === 'expired';
  const isSuperseded = quote.status === 'superseded';

  return (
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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: '20px', marginBottom: '28px', borderTop: '1px dashed var(--color-border)', paddingTop: '20px' }}>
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

        {footer}
      </div>
  );
}
