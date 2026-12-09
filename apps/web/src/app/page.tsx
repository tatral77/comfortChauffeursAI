import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Hero } from '../components/Hero';
import { VehicleCard } from '../components/VehicleCard';
import { ServiceCard } from '../components/ServiceCard';
import { getVehicles, getTestimonials, getSiteStats, getGoogleReviews } from '../lib/api';
import { QuickQuote } from '../components/QuickQuote';
import { ValueStrip, WhyChooseUs, PriceGuide, FaqSection, TestimonialsSection, GoogleReviewsSection, StatsBand, PremiumService } from '../components/HomeSections';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { Phone, Calendar, Check, Users } from 'lucide-react';
import { ARTICLES } from '../lib/articles';
import { TrustedBy } from '../components/ServiceSections';

/**
 * Home page. Sections alternate tone so the page has a rhythm like the original site:
 * dark hero > white > grey > white > charcoal > grey > dark photo band > white > grey reviews > gold figures > charcoal > white > grey > dark.
 * Copy is limited to facts the owner's site and the booking system support (see HomeSections).
 */
const BENEFITS = [
  { title: 'Professional Chauffeurs', desc: 'Experienced chauffeurs with London route knowledge, courteous etiquette and complete discretion.' },
  { title: 'Luxury Vehicles Fleet', desc: 'Mercedes-Benz saloons and MPVs with leather interiors and air conditioning.' },
  { title: 'Punctual Service', desc: 'Pickup times and flight details are recorded with your booking so your journey runs to plan.' },
  { title: 'Well-Planned Routes', desc: 'Routes are planned around central London and the airport corridors to avoid delays where we can.' },
  { title: 'Well-Maintained Vehicles', desc: 'Our vehicles are regularly maintained and kept in excellent condition.' },
  { title: 'Insured Vehicles', desc: 'Every vehicle is insured, for peace of mind on every passenger journey.' }
];

export const metadata: Metadata = {
  title: { absolute: 'Comfort Chauffeurs — London Chauffeur Service for Airport Transfers, Business & Events' },
  description:
    'Book a professional chauffeur in London: Heathrow, Gatwick, Stansted and Luton transfers, hourly hire, business travel, weddings and events. Mercedes-Benz fleet, published rates and online booking.',
  alternates: { canonical: '/' }
};

export default async function HomePage() {
  const [vehicles, testimonials, siteStats, googleReviews] = await Promise.all([getVehicles(), getTestimonials(), getSiteStats(), getGoogleReviews()]);

  return (
    <>
      {/* 1. Hero (dark photo) */}
      <Hero />
      <QuickQuote />
      <ValueStrip />

      {/* 2. Popular Vehicles (grey, white cards) */}
      <section className="section tone-gray" id="fleet">
        <div className="container">
          <div className="section-head" style={{ marginBottom: '56px' }}>
            <span className="badge-gold" style={{ marginBottom: '12px' }}>
              Prestige Fleet
            </span>
            <h2 style={{ marginBottom: '16px' }}>Popular Vehicles</h2>
            <p>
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

      {/* 3. Services (charcoal) */}
      <section className="section tone-charcoal" id="services">
        <div className="container">
          <div className="section-head" style={{ marginBottom: '56px' }}>
            <span className="badge-gold" style={{ marginBottom: '12px' }}>
              Tailored Chauffeuring
            </span>
            <h2 style={{ marginBottom: '16px' }}>Our Services</h2>
            <p>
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
              description="Transfers to and from Heathrow, Gatwick, Luton, and Stansted. Share your flight details and we plan the pickup around them."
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

      {/* 4. High Comfort / Elegant Journey (dark photo band) */}
      <section
        className="tone-dark"
        style={{
          position: 'relative',
          padding: '80px 0',
          backgroundImage: 'url(/images/comfort-bg.jpg)',
          backgroundSize: 'cover',
          backgroundPosition: 'center'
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
            <h2 style={{ fontSize: 'clamp(2rem, 4vw, 3.2rem)', marginBottom: '16px' }}>
              High comfort. Elegant journey.
            </h2>
            <p style={{ color: 'var(--t-text)', fontSize: '1.1rem', lineHeight: 1.7, marginBottom: '32px' }}>
              Experience refined London chauffeuring. Leather interiors, air conditioning and a quiet,
              comfortable cabin make every journey an effortless one.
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

      {/* 5. Message from CEO (white) */}
      <section className="section tone-white">
        <div className="container">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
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
                  border: '2px solid var(--t-accent-line)',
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
                  color: 'var(--t-heading)',
                  lineHeight: 1.8,
                  fontStyle: 'italic'
                }}
              >
                &ldquo;At Comfort Chauffeurs, we believe that every journey is more than just a ride;
                it&apos;s an experience. As the CEO of this dedicated team, I want to personally extend
                my gratitude for choosing us to be a part of your travels.&rdquo;
              </blockquote>
              <p className="t-muted" style={{ lineHeight: 1.8, marginBottom: '28px' }}>
                Our mission is to provide you with unparalleled comfort, style, and reliability,
                whether you&apos;re heading to an important business meeting, a special event, or your dream
                wedding. We understand that your time is precious and your experience matters, which is
                why we are committed to delivering excellence with every trip.
              </p>
              <div>
                <div style={{ color: 'var(--t-heading)', fontWeight: 600, fontSize: '1.1rem' }}>
                  CEO, Comfort Chauffeurs
                </div>
                <div className="t-accent" style={{ fontSize: '0.9rem' }}>London, United Kingdom</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5a. Premium Chauffeuring Service (as on the live site, directly after the CEO message) */}
      <PremiumService />

      {/* 7. Our Benefits (white, grey cards) */}
      <section className="section tone-white">
        <div className="container">
          <div className="section-head" style={{ marginBottom: '56px' }}>
            <span className="badge-gold" style={{ marginBottom: '12px' }}>
              Our Benefits
            </span>
            <h2 style={{ marginBottom: '16px' }}>We Care About Your Comfort & Safety</h2>
            <p>
              Dedicated to delivering the highest level of passenger care, safety, and reliability on every journey.
            </p>
          </div>

          <div className="grid-3">
            {BENEFITS.map((b) => (
              <div key={b.title} className="luxury-card" style={{ padding: '28px' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    backgroundColor: 'var(--t-accent-bg)',
                    border: '1px solid var(--t-accent-line)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '16px'
                  }}
                >
                  <Check size={18} color="var(--t-accent)" />
                </div>
                <h3 style={{ fontSize: '1.2rem', marginBottom: '10px' }}>{b.title}</h3>
                <p className="t-muted" style={{ fontSize: '0.92rem', lineHeight: 1.7, marginBottom: 0 }}>
                  {b.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5b. Reviews (grey) and headline figures (gold): each is hidden until staff publish content */}
      <TestimonialsSection items={testimonials} />
      <GoogleReviewsSection data={googleReviews} />
      <StatsBand items={siteStats} />
      <TrustedBy />

      {/* 6. Airport transfers (charcoal) */}
      <section className="section tone-charcoal">
        <div className="container">
          <div
            style={{
              backgroundColor: 'var(--color-dark)',
              border: '1px solid var(--t-accent-line)',
              padding: 'clamp(32px, 6vw, 64px)'
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
                gap: '36px',
                alignItems: 'center'
              }}
            >
              <div>
                <span className="badge-gold" style={{ marginBottom: '12px' }}>
                  Airport Transfer Rates
                </span>
                <h2 style={{ fontSize: 'clamp(1.8rem, 3.5vw, 2.6rem)', marginBottom: '16px' }}>
                  To the airport with maximum comfort
                </h2>
                <p className="t-muted" style={{ lineHeight: 1.7, marginBottom: '24px' }}>
                  We value the time and quality of travel for each of our clients. Enjoy direct chauffeured
                  transfers between Central London (Mayfair, City, Westminster) and Heathrow (LHR), Gatwick,
                  Luton, and Stansted.
                </p>
                <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '32px' }}>
                  {[
                    'Flight number and landing time recorded with your booking',
                    'Landing time and pickup time kept separate',
                    'Published airport rates for every vehicle'
                  ].map((t) => (
                    <li key={t} style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--t-text)', fontSize: '0.95rem' }}>
                      <Check size={18} color="var(--color-gold)" />
                      <span>{t}</span>
                    </li>
                  ))}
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

      <section className="section tone-white" aria-labelledby="journal-title">
        <div className="container">
          <span className="eyebrow">Journal</span>
          <h2 id="journal-title" style={{ marginBottom: '24px' }}>Guides and news</h2>
          <ul className="included-grid">
            {[...ARTICLES].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).map((a) => (
              <li key={a.slug} className="luxury-card">
                <time dateTime={a.date} style={{ fontSize: '0.75rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--t-muted)' }}>
                  {new Date(a.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}
                </time>
                <h3><Link href={`/blog/${a.slug}`}>{a.title}</Link></h3>
                <p>{a.description}</p>
              </li>
            ))}
          </ul>
          <p style={{ marginTop: '20px' }}><Link href="/blog" style={{ color: 'var(--t-accent)', fontWeight: 700 }}>Read the journal</Link></p>
        </div>
      </section>
      <FaqSection />

      {/* 8. Bottom booking call to action (dark) */}
      <section
        className="tone-dark"
        style={{ backgroundColor: '#0A0D10', borderTop: '1px solid #1E262E', padding: '64px 0' }}
      >
        <div className="container" style={{ textAlign: 'center' }}>
          <h2 style={{ marginBottom: '16px' }}>Ready to Schedule Your Journey?</h2>
          <p className="t-muted" style={{ maxWidth: '600px', margin: '0 auto 32px auto' }}>
            Submit a single-vehicle booking request online, plan an event with several vehicles, or reach out to our team directly for bespoke itineraries and delegations.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', justifyContent: 'center' }}>
            <Link href="/book" className="btn btn-primary">
              <Calendar size={18} />
              <span>Book Online</span>
            </Link>
            <Link href="/book/comprehensive" className="btn btn-outline-gold">
              <Users size={18} />
              <span>Event &amp; Multi-Vehicle Booking</span>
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
