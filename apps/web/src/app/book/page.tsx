import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { BookingWizard } from '../../components/BookingWizard';
import { LoadingState } from '../../components/LoadingState';
import { getVehicles } from '../../lib/api';

export const metadata: Metadata = {
  title: 'Book a Luxury Journey — Comfort Chauffeurs London',
  description:
    'Single-vehicle chauffeuring booking request. Point-to-point, airport transfers (Heathrow, Gatwick, Luton, Stansted), and hourly hire across London.'
};

export default async function BookPage() {
  const vehicles = await getVehicles();

  return (
    <>
      <section
        style={{
          padding: '60px 0 40px 0',
          backgroundColor: '#0E1215',
          borderBottom: '1px solid #1E262E',
          textAlign: 'center'
        }}
      >
        <div className="container">
          <span className="badge-gold" style={{ marginBottom: '12px' }}>
            Single-Vehicle Request
          </span>
          <h1 style={{ marginBottom: '12px' }}>Book Your Chauffeur</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: '#94A3B8', fontSize: '1.05rem' }}>
            Complete your journey details below. Our operations team will verify vehicle availability,
            confirm pricing, and send your formal reservation receipt.
          </p>
        </div>
      </section>

      <section className="section section-dark">
        <div className="container">
          <Suspense fallback={<LoadingState message="Loading booking form..." />}>
            <BookingWizard vehicles={vehicles} />
          </Suspense>
        </div>
      </section>
    </>
  );
}
