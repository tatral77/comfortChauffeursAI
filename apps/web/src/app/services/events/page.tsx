import React from 'react';
import { ServiceExtras } from '../../../components/ServiceSections';
import { SERVICE_FAQS } from '../../../lib/serviceFaqs';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Calendar, Check, Phone } from 'lucide-react';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

export const metadata: Metadata = {
  title: 'Event & VIP Chauffeuring London — Galas, Summits & Sports',
  description:
    'VIP event chauffeuring across London. Film premieres, red carpet galas, Wimbledon, Royal Ascot, and corporate functions.'
};

export default function EventsPage() {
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
            VIP Occasions
          </span>
          <h1 style={{ marginBottom: '16px' }}>Events Ride Chauffeuring</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: '#94A3B8', fontSize: '1.1rem' }}>
            Travel to functions and events in comfort. For several vehicles, different pickup points, or a detailed itinerary, send your requirements through Contact Us.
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
                Arrive In Style
              </span>
              <h2 style={{ marginBottom: '20px' }}>Seamless Chauffeuring for Every Occasion</h2>
              <p style={{ color: '#E2E8F0', lineHeight: 1.8, fontSize: '1.05rem', marginBottom: '20px' }}>
                Whether you are attending the Royal Ascot, Wimbledon Championships, a BAFTA film premiere,
                or a prestigious gala at the Grosvenor House, our chauffeurs ensure you arrive relaxed,
                unhurried, and in peerless luxury.
              </p>
              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '32px' }}>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', color: '#CBD5E1' }}>
                  <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                  <span><strong>Standby Chauffeur Service:</strong> Your dedicated chauffeur remains on standby throughout the function for immediate departure.</span>
                </li>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', color: '#CBD5E1' }}>
                  <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                  <span><strong>Multi-Venue Itineraries:</strong> Coordinate dinner reservations, theater arrivals, and hotel returns smoothly.</span>
                </li>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', color: '#CBD5E1' }}>
                  <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                  <span><strong>Group Transport:</strong> Luxury V-Class MPVs for delegations, production crews, or extended party groups.</span>
                </li>
              </ul>
              <div className="cta-row cta-stack">
                <Link href="/book" className="btn btn-primary">
                  <Calendar size={16} />
                  <span>Book Single Vehicle</span>
                </Link>
                <Link href="/book/comprehensive" className="btn btn-outline-gold">
                  <span>Plan a Multi-Vehicle Event</span>
                </Link>
                <Link href="/contact-us" className="btn btn-outline">
                  <span>Contact Us</span>
                </Link>
              </div>
            </div>

            <div>
              <img loading="lazy" decoding="async"
                src="/images/hero/slide-3.jpg"
                alt="VIP Event Chauffeur"
                style={{ width: '100%', height: 'auto', border: '1px solid #232B32' }}
              />
            </div>
          </div>
        </div>
      </section>
      <ServiceExtras faqs={SERVICE_FAQS['events']} topic="Event chauffeur" />
    </>
  );
}
