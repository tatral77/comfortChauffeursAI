import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { VehicleCard } from '../../components/VehicleCard';
import { getVehicles } from '../../lib/api';
import { FleetCompare } from '../../components/FleetCompare';
import { Calendar, Info } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Our Luxury Fleet — Mercedes-Benz S-Class, E-Class & V-Class',
  description:
    'Explore our London chauffeured fleet: Mercedes-Benz S-Class (580 E & S 350), E-Class, and V-Class MPV. Transparent hourly and daily rate schedules.'
};

export default async function OurFleetPage() {
  const vehicles = await getVehicles();

  return (
    <>
      <section
        style={{
          padding: '80px 0 60px 0',
          backgroundColor: '#0E1215',
          borderBottom: '1px solid #1E262E',
          textAlign: 'center'
        }}
      >
        <div className="container">
          <span className="badge-gold" style={{ marginBottom: '12px' }}>
            Flagship Automobiles
          </span>
          <h1 style={{ marginBottom: '16px' }}>Our Luxury Fleet</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: 'var(--t-muted)', fontSize: '1.1rem' }}>
            Impeccably prepared, insured, and equipped with luxury amenities for personal, corporate, and event travel across London.
          </p>
        </div>
      </section>

      <section className="section tone-gray">
        <div className="container">
          <div className="grid-2" style={{ gap: '36px', marginBottom: '56px' }}>
            {vehicles.map((v) => (
              <VehicleCard key={v.slug} vehicle={v} />
            ))}
          </div>

          <FleetCompare vehicles={vehicles} />

          {/* Pricing Policy Disclaimer */}
          <div
            style={{
              marginTop: '48px',
              backgroundColor: 'var(--t-card-bg)',
              border: '1px solid var(--t-card-line)',
              padding: '28px',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '16px'
            }}
          >
            <Info size={22} color="var(--t-accent)" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div style={{ fontSize: '0.88rem', color: 'var(--t-muted)', lineHeight: 1.7 }}>
              <strong style={{ color: 'var(--t-heading)' }}>Commercial Rate Information:</strong> Published rates
              are reference prices. All prices are subject to VAT, car park, and airport drop-off charges.
              Hourly hire listings are subject to a minimum 6-hour continuous reservation. For multi-vehicle
              itineraries or custom journeys outside London, please contact our office for a detailed quote.
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
