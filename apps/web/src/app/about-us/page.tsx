import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Calendar, Phone, Shield, Award, Users } from 'lucide-react';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

export const metadata: Metadata = {
  title: 'About Us — London Executive Chauffeuring',
  description:
    'With years of experience in the luxury transportation industry, Comfort Chauffeurs London provides premier executive travel, airport transfers, and wedding services.'
};

export default function AboutUsPage() {
  return (
    <>
      {/* Page Header */}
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
            Our Heritage & Story
          </span>
          <h1 style={{ marginBottom: '16px' }}>About Comfort Chauffeurs</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: 'var(--t-muted)', fontSize: '1.1rem' }}>
            Delivering uncompromised excellence, discretion, and comfort to private individuals, diplomats, and corporate leaders across London.
          </p>
        </div>
      </section>

      {/* Main Content */}
      <section className="section tone-white">
        <div className="container">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '48px',
              alignItems: 'center',
              marginBottom: '64px'
            }}
          >
            <div>
              <span className="badge-gold" style={{ marginBottom: '12px' }}>
                Introduction
              </span>
              <h2 style={{ marginBottom: '20px' }}>Excellence and Reliability in London</h2>
              <p style={{ color: 'var(--t-text)', lineHeight: 1.8, fontSize: '1.05rem', marginBottom: '20px' }}>
                With years of experience in the luxury transportation industry, our chauffeuring service
                in London has established an enviable reputation for excellence and reliability. Catering to a
                discerning clientele from around the world, we offer an extensive fleet of premium vehicles to
                meet your every requirement, ensuring an unparalleled travel experience.
              </p>
              <p style={{ color: 'var(--t-muted)', lineHeight: 1.8, marginBottom: '24px' }}>
                Whether you are attending a high-level business summit, arriving on an international flight,
                or celebrating your dream wedding, our licensed professional chauffeurs provide impeccable
                service, ensuring you arrive at your destination refreshed, relaxed, and strictly on time.
              </p>
              <p style={{ color: 'var(--t-muted)', lineHeight: 1.8, marginBottom: '32px' }}>
                Experience the ultimate in convenience and sophistication with our bespoke chauffeuring services,
                tailored to exceed expectations and deliver a remarkable journey every time.
              </p>

              <div style={{ display: 'flex', gap: '16px' }}>
                <Link href="/book" className="btn btn-primary">
                  <Calendar size={16} />
                  <span>Book a Journey</span>
                </Link>
                <Link href="/our-fleet" className="btn btn-outline">
                  <span>View Our Fleet</span>
                </Link>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <img loading="lazy" decoding="async"
                src="/images/about/chauffeurs-1.jpg"
                alt="Comfort Chauffeurs Team"
                style={{ width: '100%', height: 'auto', border: '1px solid var(--t-card-line)' }}
              />
              <img loading="lazy" decoding="async"
                src="/images/about/chauffeurs-2.jpg"
                alt="Executive Chauffeur Vehicle"
                style={{ width: '100%', height: 'auto', border: '1px solid var(--t-card-line)' }}
              />
            </div>
          </div>

          {/* Core Values */}
          <div className="grid-3">
            <div className="luxury-card" style={{ padding: '32px', backgroundColor: 'var(--t-card-bg)' }}>
              <Award size={28} color="var(--t-accent)" style={{ marginBottom: '16px' }} />
              <h3 style={{ fontSize: '1.3rem', marginBottom: '12px', color: 'var(--t-heading)' }}>
                Discretion & Protocol
              </h3>
              <p style={{ color: 'var(--t-muted)', fontSize: '0.92rem', lineHeight: 1.7, marginBottom: 0 }}>
                Our chauffeurs understand privacy protocol and sign rigorous non-disclosure agreements,
                ensuring confidential business discussions proceed in complete security.
              </p>
            </div>

            <div className="luxury-card" style={{ padding: '32px', backgroundColor: 'var(--t-card-bg)' }}>
              <Shield size={28} color="var(--t-accent)" style={{ marginBottom: '16px' }} />
              <h3 style={{ fontSize: '1.3rem', marginBottom: '12px', color: 'var(--t-heading)' }}>
                Fully Licensed Fleet
              </h3>
              <p style={{ color: 'var(--t-muted)', fontSize: '0.92rem', lineHeight: 1.7, marginBottom: 0 }}>
                Every vehicle in our fleet is licensed for private hire in London, regularly inspected,
                fully insured, and maintained to manufacturer specifications.
              </p>
            </div>

            <div className="luxury-card" style={{ padding: '32px', backgroundColor: 'var(--t-card-bg)' }}>
              <Users size={28} color="var(--t-accent)" style={{ marginBottom: '16px' }} />
              <h3 style={{ fontSize: '1.3rem', marginBottom: '12px', color: 'var(--t-heading)' }}>
                Dedicated Support
              </h3>
              <p style={{ color: 'var(--t-muted)', fontSize: '0.92rem', lineHeight: 1.7, marginBottom: 0 }}>
                Our operations team assists with complex multi-stop itineraries, flight schedule changes,
                and special luggage or child seat arrangements.
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
