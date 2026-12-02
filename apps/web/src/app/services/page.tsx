import React from 'react';
import { SERVICE_PAGES } from '../../lib/servicePages';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ServiceCard } from '../../components/ServiceCard';
import { Calendar, Phone } from 'lucide-react';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

export const metadata: Metadata = {
  title: 'Chauffeuring Services London — Airport, Corporate & Events',
  description:
    'Overview of chauffeuring services by Comfort Chauffeurs London: Airport transfers, corporate business travel, wedding chauffeuring, and event hire.'
};

export default function ServicesPage() {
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
            Bespoke Transportation
          </span>
          <h1 style={{ marginBottom: '16px' }}>Our Chauffeuring Services</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: 'var(--t-muted)', fontSize: '1.1rem' }}>
            Comprehensive chauffeured transport across London and the UK, tailored to your exact schedule, comfort, and group requirements.
          </p>
        </div>
      </section>

      <section className="section tone-gray">
        <div className="container">
          <div className="grid-2" style={{ gap: '36px', marginBottom: '56px' }}>
            <ServiceCard
              title="Airport Transfers"
              description="Plan your journey to or from London Heathrow, Gatwick, Luton, or Stansted. Includes scheduled flight coordination, terminal meet-and-greet, and generous luggage capacity."
              href="/services/airport-transfers"
              iconType="airport"
              image="/images/hero/slide-2.jpg"
            />

            <ServiceCard
              title="Business Travel"
              description="Professional chauffeuring for executive meetings, financial summits, and corporate roadshows. Quiet cabins equipped with Wi-Fi to keep you productive between appointments."
              href="/services/business-travel"
              iconType="business"
              image="/images/hero/slide-1.jpg"
            />

            <ServiceCard
              title="Weddings"
              description="Arrange luxury travel for your special day with vehicles dressed to your specifications. Professional chauffeurs guarantee a memorable, punctual arrival for the bridal party."
              href="/services/weddings"
              iconType="wedding"
              image="/images/hero/slide-4.jpg"
            />

            <ServiceCard
              title="Events & VIP Occasions"
              description="Travel in style to London premieres, sporting tournaments, and galas. For multi-vehicle requirements or complex delegate movements, our operations desk provides complete coordination."
              href="/services/events"
              iconType="event"
              image="/images/hero/slide-3.jpg"
            />
          </div>

          <div style={{ marginBottom: '48px' }}>
            <span className="eyebrow">More ways we can help</span>
            <h2 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', marginBottom: '20px' }}>Arranged with our team</h2>
            <ul className="included-grid">
              {SERVICE_PAGES.map((p) => (
                <li key={p.slug} className="luxury-card">
                  <h3><Link href={`/services/${p.slug}`}>{p.title}</Link></h3>
                  <p>{p.metaDescription}</p>
                </li>
              ))}
            </ul>
          </div>

          <div
            style={{
              backgroundColor: 'var(--t-card-bg)',
              border: '1px solid var(--color-gold-border)',
              padding: '40px',
              textAlign: 'center'
            }}
          >
            <h3 style={{ fontSize: '1.6rem', color: 'var(--t-heading)', marginBottom: '12px' }}>
              Have Custom or Multi-Vehicle Requirements?
            </h3>
            <p style={{ maxWidth: '640px', margin: '0 auto 24px auto', color: 'var(--t-muted)' }}>
              For complex itineraries, multi-car delegations, or bespoke all-day tours, our office team
              will prepare a customised quotation.
            </p>
            <div style={{ display: 'flex', gap: '16px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <Link href="/contact-us" className="btn btn-primary">
                Contact Our Office
              </Link>
              <a href={BUSINESS_INFO.phoneTel} className="btn btn-outline">
                <Phone size={16} />
                <span>Call {BUSINESS_INFO.phone}</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
