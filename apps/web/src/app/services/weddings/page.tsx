import React from 'react';
import { ServiceExtras } from '../../../components/ServiceSections';
import { SERVICE_FAQS } from '../../../lib/serviceFaqs';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Heart, Check, Calendar, Phone } from 'lucide-react';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

export const metadata: Metadata = {
  title: 'Wedding Chauffeuring London — Luxury Bridal & Guest Transport',
  description:
    'Luxury wedding chauffeuring in London. Mercedes-Benz S-Class bridal cars and V-Class MPVs for family and bridal party delegations.'
};

export default function WeddingsPage() {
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
            Your Dream Day
          </span>
          <h1 style={{ marginBottom: '16px' }}>Wedding Chauffeuring</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: '#94A3B8', fontSize: '1.1rem' }}>
            Arrange luxury travel for your special day with a vehicle and schedule suited to your plans. Contact our team for additional vehicles or coordinated movements.
          </p>
        </div>
      </section>

      <section className="section tone-white public-light">
        <div className="container">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
              gap: '48px',
              alignItems: 'center',
              marginBottom: '64px'
            }}
          >
            <div>
              <span className="badge-gold" style={{ marginBottom: '12px' }}>
                Impeccable Arrival
              </span>
              <h2 style={{ marginBottom: '20px' }}>Your Dream Day, Perfectly Arrived</h2>
              <p style={{ color: '#E2E8F0', lineHeight: 1.8, fontSize: '1.05rem', marginBottom: '20px' }}>
                Every detail of your wedding should be effortless and unforgettable. Our fleet of pristine
                Mercedes-Benz vehicles, led by the flagship S-Class and spacious V-Class MPV, provides
                unmatched elegance for brides, grooms, family members, and VIP guests.
              </p>
              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '32px' }}>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', color: '#CBD5E1' }}>
                  <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                  <span><strong>Bridal Car Ribbons:</strong> Traditional matching silk ribbons and immaculate showroom preparation.</span>
                </li>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', color: '#CBD5E1' }}>
                  <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                  <span><strong>Bridal Party Coordination:</strong> V-Class MPVs seating up to 7 passengers for bridesmaids, groomsmen, and close family.</span>
                </li>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', color: '#CBD5E1' }}>
                  <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                  <span><strong>Multi-Vehicle Booking Enquiries:</strong> Send us your timetable and pickup locations for a bespoke quote.</span>
                </li>
              </ul>
              <div className="cta-row cta-stack">
                <Link href="/book" className="btn btn-primary">
                  <Calendar size={16} />
                  <span>Book Single Vehicle</span>
                </Link>
                <Link href="/book/comprehensive" className="btn btn-outline-gold">
                  <span>Plan a Multi-Car Wedding</span>
                </Link>
                <Link href="/contact-us" className="btn btn-outline">
                  <span>Contact Us</span>
                </Link>
              </div>
            </div>

            <div>
              <img loading="lazy" decoding="async"
                src="/images/hero/slide-4.jpg"
                alt="Luxury Wedding Chauffeur Car"
                style={{ width: '100%', height: 'auto', border: '1px solid #232B32' }}
              />
            </div>
          </div>
        </div>
      </section>
      <ServiceExtras faqs={SERVICE_FAQS['weddings']} topic="Wedding chauffeur" />
    </>
  );
}
