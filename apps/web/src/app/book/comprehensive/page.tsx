import React, { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ComprehensiveBookingForm } from '../../../components/ComprehensiveBookingForm';
import { LoadingState } from '../../../components/LoadingState';
import { getVehicles } from '../../../lib/api';

export const metadata: Metadata = {
  title: 'Event and Multi-Vehicle Booking — Comfort Chauffeurs London',
  description:
    'Book several chauffeur vehicles for a wedding, conference, roadshow, delegation or private tour. Plan every vehicle and movement in one request.'
};

export default async function ComprehensiveBookingPage() {
  const vehicles = await getVehicles();

  return (
    <>
      <section style={{ padding: '60px 0 40px 0', backgroundColor: '#0E1215', borderBottom: '1px solid #1E262E', textAlign: 'center' }}>
        <div className="container">
          <span className="badge-gold" style={{ marginBottom: '12px' }}>Events and Multi-Vehicle</span>
          <h1 style={{ marginBottom: '12px' }}>Plan an Event or Multi-Vehicle Booking</h1>
          <p style={{ maxWidth: '680px', margin: '0 auto 18px', color: '#94A3B8', fontSize: '1.05rem' }}>
            Weddings, conferences, roadshows, delegations and tours. Tell us about the event, choose your vehicles, then set each movement.
            Our team checks availability and sends one itinerary and quotation for you to accept.
          </p>
          <Link href="/book" style={{ color: 'var(--color-gold)', fontSize: '0.9rem', textDecoration: 'underline' }}>Booking a single vehicle? Use the standard booking form</Link>
        </div>
      </section>

      <section className="section tone-white public-light">
        <div className="container">
          <Suspense fallback={<LoadingState message="Loading the event booking form..." />}>
            <ComprehensiveBookingForm vehicles={vehicles} />
          </Suspense>
        </div>
      </section>
    </>
  );
}
