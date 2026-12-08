import React from 'react';
import { ServiceExtras } from '../../../components/ServiceSections';
import { SERVICE_FAQS } from '../../../lib/serviceFaqs';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Briefcase, Check, Calendar, Phone, ArrowRight } from 'lucide-react';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

export const metadata: Metadata = {
  title: 'Corporate & Business Chauffeuring London — Executive Travel',
  description:
    'Executive business chauffeuring in London. Onboard Wi-Fi, confidential executive travel, roadshows, and corporate account arrangements.'
};

export default function BusinessTravelPage() {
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
            Corporate Mobility
          </span>
          <h1 style={{ marginBottom: '16px' }}>Business Travel Chauffeuring</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: '#94A3B8', fontSize: '1.1rem' }}>
            Professional chauffeuring for meetings, financial summits, and corporate travel. Tell us your schedule and preferred vehicle.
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
                Executive Standards
              </span>
              <h2 style={{ marginBottom: '20px' }}>Your Mobile London Office</h2>
              <p style={{ color: '#E2E8F0', lineHeight: 1.8, fontSize: '1.05rem', marginBottom: '20px' }}>
                Time is your most valuable commodity. Comfort Chauffeurs transforms travel time into
                productive work time, providing a quiet, acoustic cabin equipped with complimentary Wi-Fi,
                device charging ports, and discreet, professionally trained chauffeurs.
              </p>
              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '32px' }}>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', color: '#CBD5E1' }}>
                  <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                  <span><strong>Roadshows & Multi-Stop Days:</strong> Reserve an S-Class or V-Class on an hourly or full-day standby schedule.</span>
                </li>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', color: '#CBD5E1' }}>
                  <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                  <span><strong>Discretion & Confidentiality:</strong> Complete confidentiality guaranteed for diplomatic and boardroom conversations.</span>
                </li>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', color: '#CBD5E1' }}>
                  <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                  <span><strong>Airport to Boardroom:</strong> Immediate pickup from London City, Heathrow, or private aviation terminals directly to meetings.</span>
                </li>
              </ul>
              <div className="cta-row cta-stack">
                <Link href="/book" className="btn btn-primary">
                  <Calendar size={16} />
                  <span>Book Business Travel</span>
                </Link>
                <Link href="/book/comprehensive" className="btn btn-outline-gold">
                  <span>Plan a Multi-Vehicle Corporate Booking</span>
                </Link>
                <Link href="/contact-us" className="btn btn-outline">
                  <span>Corporate Enquiries</span>
                </Link>
              </div>
            </div>

            <div>
              <img loading="lazy" decoding="async"
                src="/images/hero/slide-1.jpg"
                alt="Executive Business Travel Chauffeur"
                style={{ width: '100%', height: 'auto', border: '1px solid #232B32' }}
              />
            </div>
          </div>
        </div>
      </section>
      <ServiceExtras faqs={SERVICE_FAQS['business-travel']} topic="Business travel" />
    </>
  );
}
