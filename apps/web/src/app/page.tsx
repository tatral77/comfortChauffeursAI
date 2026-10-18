import React from 'react';
import Link from 'next/link';
import { Hero } from '../components/Hero';
import { VehicleCard } from '../components/VehicleCard';
import { ServiceCard } from '../components/ServiceCard';
import { getVehicles } from '../lib/api';
import { QuickQuote } from '../components/QuickQuote';
import { ValueStrip, WhyChooseUs, PriceGuide, FaqSection } from '../components/HomeSections';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { Phone, Calendar, Shield, Clock, MapPin, Check } from 'lucide-react';

export default async function HomePage() {
  const vehicles = await getVehicles();

  return (
    <>
      {/* 1. Hero Section */}
      <Hero />
      <QuickQuote />
      <ValueStrip />

      {/* 2. Popular Vehicles Section */}
      <section className="section section-dark" id="fleet">
        <div className="container">
          <div style={{ textAlign: 'center', marginBottom: '56px' }}>
            <span className="badge-gold" style={{ marginBottom: '12px' }}>
              Prestige Fleet
            </span>
            <h2 style={{ marginBottom: '16px' }}>Popular Vehicles</h2>
            <p style={{ maxWidth: '680px', margin: '0 auto', color: '#94A3B8', fontSize: '1.05rem' }}>
              Meticulously maintained executive saloons and luxury MPVs, chauffeured by vetted professionals
              across London and the Home Counties.
            </p>
          </div>

          <div className="grid-4">
            {vehicles.map((v) => (
              <VehicleCard key={v.slug} vehicle={v} />
            ))}
          </div>

          <div style={{ textAlign: 'center', marginTop: '48px' }}>
            <Link href="/our-fleet" className="btn btn-outline-gold">
              Explore Complete Fleet & Full Price Schedules
            </Link>
          </div>
        </div>
      </section>

      <PriceGuide vehicles={vehicles} />

      {/* 3. Services Overview Section */}
      <section className="section section-charcoal" id="services">
        <div className="container">
          <div style={{ textAlign: 'center', marginBottom: '56px' }}>
            <span className="badge-gold" style={{ marginBottom: '12px' }}>
              Tailored Chauffeuring
            </span>
            <h2 style={{ marginBottom: '16px' }}>Our Services</h2>
            <p style={{ maxWidth: '680px', margin: '0 auto', color: '#94A3B8', fontSize: '1.05rem' }}>
              From corporate roadshows and airport transfers to dream weddings and VIP summits,
              every journey is managed with discretion and punctuality.
            </p>
          </div>

          <div className="grid-4">
            <ServiceCard
              title="Business Travel"
              description="Professional chauffeuring for meetings, financial summits, and corporate travel. Tell us your schedule and preferred vehicle."
              href="/services/business-travel"
              iconType="business"
            />
            <ServiceCard
              title="Airport Transfers"
              description="Seamless transfers to and from Heathrow, Gatwick, Luton, and Stansted with scheduled flight coordination and terminal meet & greet."
              href="/services/airport-transfers"
              iconType="airport"
            />
            <ServiceCard
              title="Weddings"
              description="Arrange luxury travel for your special day with vehicles dressed to your specifications and coordinated by our operations team."
              href="/services/weddings"
              iconType="wedding"
            />
            <ServiceCard
              title="Events"
              description="Travel to VIP galas, film premieres, and sporting fixtures in supreme comfort. Contact us for multi-vehicle coordination."
              href="/services/events"
              iconType="event"
            />
          </div>
        </div>
      </section>

      <WhyChooseUs />

      {/* 4. High Comfort / Elegant Journey Callout */}
      <section
        style={{
          position: 'relative',
          padding: '80px 0',
          backgroundImage: 'url(/images/comfort-bg.jpg)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundColor: '#0E1215'
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(90deg, rgba(14,18,21,0.95) 0%, rgba(14,18,21,0.85) 60%, rgba(14,18,21,0.95) 100%)'
          }}
        />
        <div className="container" style={{ position: 'relative', zIndex: 2 }}>
          <div style={{ maxWidth: '640px' }}>
            <span className="badge-gold" style={{ marginBottom: '14px' }}>
              Uncompromising Standards
            </span>
            <h2 style={{ fontSize: 'clamp(2rem, 4vw, 3.2rem)', marginBottom: '16px', color: '#FFFFFF' }}>
              High comfort. Elegant journey.
            </h2>
            <p style={{ color: '#E2E8F0', fontSize: '1.1rem', lineHeight: 1.7, marginBottom: '32px' }}>
              Experience the pinnacle of London chauffeuring. Every vehicle is deep cleaned, climate
              controlled, and equipped with onboard Wi-Fi and amenities for an effortless travel experience.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
              <Link href="/book" className="btn btn-primary">
                <Calendar size={18} />
                <span>Book a Journey</span>
              </Link>
              <a href={BUSINESS_INFO.phoneTel} className="btn btn-outline">
                <Phone size={18} color="var(--color-gold)" />
                <span>Call {BUSINESS_INFO.phone}</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Message from CEO */}
      <section className="section section-dark">
        <div className="container">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '48px',
              alignItems: 'center'
            }}
          >
            <div style={{ position: 'relative' }}>
              <div
                style={{
                  position: 'absolute',
                  top: '-12px',
                  left: '-12px',
                  right: '12px',
                  bottom: '12px',
                  border: '2px solid var(--color-gold-border)',
                  zIndex: 0
                }}
              />
              <img loading="lazy" decoding="async"
                src="/images/ceo.jpg"
                alt="Comfort Chauffeurs CEO"
                style={{
                  position: 'relative',
                  zIndex: 1,
                  width: '100%',
                  aspectRatio: '1/1',
                  objectFit: 'cover'
                }}
              />
            </div>

            <div>
              <span className="badge-gold" style={{ marginBottom: '12px' }}>
                Leadership Message
              </span>
              <h2 style={{ marginBottom: '20px' }}>Message from CEO</h2>
              <blockquote
                style={{
                  borderLeft: '3px solid var(--color-gold)',
                  paddingLeft: '20px',
                  margin: '0 0 24px 0',
                  fontFamily: 'var(--font-serif)',
                  fontSize: '1.15rem',
                  color: '#F3F4F6',
                  lineHeight: 1.8,
                  fontStyle: 'italic'
                }}
              >
                &ldquo;At Comfort Chauffeurs, we believe that every journey is more than just a ride;
                it&apos;s an experience. As the CEO of this dedicated team, I want to personally extend
                my gratitude for choosing us to be a part of your travels.&rdquo;
              </blockquote>
              <p style={{ color: '#94A3B8', lineHeight: 1.8, marginBottom: '28px' }}>
                Our mission is to provide you with unparalleled comfort, style, and reliability,
                whether you&apos;re heading to an important business meeting, a special event, or your dream
                wedding. We understand that your time is precious and your experience matters, which is
                why we are committed to delivering excellence with every trip.
              </p>
              <div>
                <div style={{ color: '#FFFFFF', fontWeight: 600, fontSize: '1.1rem' }}>
                  CEO, Comfort Chauffeurs
                </div>
                <div style={{ color: 'var(--color-gold)', fontSize: '0.9rem' }}>London, United Kingdom</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Airport Transfer Feature Section */}
      <section className="section section-charcoal">
        <div className="container">
          <div
            style={{
              backgroundColor: '#0E1215',
              border: '1px solid var(--color-gold-border)',
              padding: 'clamp(32px, 6vw, 64px)'
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                gap: '36px',
                alignItems: 'center'
              }}
            >
              <div>
                <span className="badge-gold" style={{ marginBottom: '12px' }}>
                  Fixed Transfer Rates
                </span>
                <h2 style={{ fontSize: 'clamp(1.8rem, 3.5vw, 2.6rem)', marginBottom: '16px' }}>
                  To the airport with maximum comfort
                </h2>
                <p style={{ color: '#94A3B8', lineHeight: 1.7, marginBottom: '24px' }}>
                  We value the time and quality of travel for each of our clients. Enjoy direct chauffeured
                  transfers between Central London (Mayfair, City, Westminster) and Heathrow (LHR), Gatwick,
                  Luton, and Stansted.
                </p>
                <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '32px' }}>
                  <li style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#E2E8F0', fontSize: '0.95rem' }}>
                    <Check size={18} color="var(--color-gold)" />
                    <span>Meet & Greet service inside arrivals terminal</span>
                  </li>
                  <li style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#E2E8F0', fontSize: '0.95rem' }}>
                    <Check size={18} color="var(--color-gold)" />
                    <span>Complimentary 60 minutes waiting time from flight landing</span>
                  </li>
                  <li style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#E2E8F0', fontSize: '0.95rem' }}>
                    <Check size={18} color="var(--color-gold)" />
                    <span>Ample luggage capacity for long-haul suitcases</span>
                  </li>
                </ul>
                <Link href="/services/airport-transfers" className="btn btn-primary">
                  View Airport Transfers
                </Link>
              </div>

              <div style={{ textAlign: 'center' }}>
                <img loading="lazy" decoding="async"
                  src="/images/hero/slide-2.jpg"
                  alt="Airport Transfer Chauffeur"
                  style={{ width: '100%', height: 'auto', border: '1px solid #232B32' }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Our Benefits Section */}
      <section className="section section-dark">
        <div className="container">
          <div style={{ textAlign: 'center', marginBottom: '56px' }}>
            <span className="badge-gold" style={{ marginBottom: '12px' }}>
              Our Benefits
            </span>
            <h2 style={{ marginBottom: '16px' }}>We Care About Your Comfort & Safety</h2>
            <p style={{ maxWidth: '640px', margin: '0 auto', color: '#94A3B8' }}>
              Dedicated to delivering the highest level of passenger care, safety, and reliability on every journey.
            </p>
          </div>

          <div className="grid-3">
            {[
              {
                title: 'Professional Chauffeurs',
                desc: 'Licensed, experienced chauffeurs with extensive London route knowledge, courteous etiquette, and complete discretion.'
              },
              {
                title: 'Luxury Vehicles Fleet',
                desc: 'Contemporary Mercedes-Benz saloons and MPVs fitted with leather upholstery, climate control, and privacy glass.'
              },
              {
                title: 'Punctual Service',
                desc: 'We arrive 15 minutes before scheduled pickup times to ensure your departure proceeds effortlessly without delays.'
              },
              {
                title: 'Well-Planned Routes',
                desc: 'Proactive route monitoring avoids congested choke points across Central London and arterial airport corridors.'
              },
              {
                title: 'Well-Maintained Vehicles',
                desc: 'Every vehicle undergoes regular mechanical inspections, valet sanitisation, and routine safety servicing.'
              },
              {
                title: 'Licensed & Insured',
                desc: 'Comprehensive public hire insurance and full regulatory licensing providing total peace of mind for every passenger.'
              }
            ].map((b) => (
              <div
                key={b.title}
                className="luxury-card"
                style={{ padding: '28px', backgroundColor: '#141A1F' }}
              >
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    backgroundColor: 'var(--color-gold-muted)',
                    border: '1px solid var(--color-gold-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '16px'
                  }}
                >
                  <Check size={18} color="var(--color-gold)" />
                </div>
                <h3 style={{ fontSize: '1.2rem', marginBottom: '10px', color: '#FFFFFF' }}>
                  {b.title}
                </h3>
                <p style={{ fontSize: '0.9rem', color: '#94A3B8', lineHeight: 1.7, marginBottom: 0 }}>
                  {b.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <FaqSection />

      {/* 8. Bottom Booking / Contact Call to Action */}
      <section
        style={{
          backgroundColor: '#0A0D10',
          borderTop: '1px solid #1E262E',
          padding: '64px 0'
        }}
      >
        <div className="container" style={{ textAlign: 'center' }}>
          <h2 style={{ marginBottom: '16px', color: '#FFFFFF' }}>Ready to Schedule Your Journey?</h2>
          <p style={{ maxWidth: '600px', margin: '0 auto 32px auto', color: '#94A3B8' }}>
            Submit your single-vehicle booking request online, or reach out to our team directly for bespoke itineraries and delegations.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', justifyContent: 'center' }}>
            <Link href="/book" className="btn btn-primary">
              <Calendar size={18} />
              <span>Book Online</span>
            </Link>
            <Link href="/contact-us" className="btn btn-outline">
              <span>Contact Us</span>
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
