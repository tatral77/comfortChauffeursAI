import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { getVehicleBySlug, getVehicles } from '../../../lib/api';
import { money } from '../../../lib/siteConfig';
import {
  Users,
  Briefcase,
  Clock,
  Calendar,
  Check,
  ArrowLeft,
  Shield,
  Plane
} from 'lucide-react';

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const vehicles = await getVehicles();
  return vehicles.map((v) => ({ slug: v.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const vehicle = await getVehicleBySlug(slug);
  if (!vehicle) return { title: 'Vehicle Not Found' };

  return {
    title: `${vehicle.displayName} Chauffeuring London — Rates & Specs`,
    description: `${vehicle.shortDescription} Book the ${vehicle.displayName} with Comfort Chauffeurs London. Hourly, daily, and airport transfer rates.`
  };
}

export default async function VehicleDetailPage({ params }: Props) {
  const { slug } = await params;
  const vehicle = await getVehicleBySlug(slug);
  if (!vehicle) notFound();

  const allVehicles = await getVehicles();
  const others = allVehicles.filter((v) => v.slug !== vehicle.slug);
  // Use cases come from the source site's own descriptions of each model.
  const bestFor = vehicle.slug.includes('v-class')
    ? ['Group travel', 'Family outings', 'Business trips', 'Corporate events', 'Airport transfers']
    : vehicle.slug.includes('e-class')
      ? ['Business trips', 'Airport transfers', 'Premium everyday travel']
      : ['Business transfers', 'Special occasions', 'Premium travel'];

  const hourlyFormatted = `£${(vehicle.publishedHourlyRatePence / 100).toFixed(0)}`;
  const dayFormatted = `£${(vehicle.priceSchedule.tenHourDayPence / 100).toFixed(0)}`;
  const excessFormatted = `£${(vehicle.priceSchedule.excessHourPence / 100).toFixed(0)}`;
  const mileFormatted = `£${(vehicle.priceSchedule.outsideLondonPerMilePence / 100).toFixed(2)}`;

  return (
    <>
      {/* Breadcrumb / Top Bar */}
      <div style={{ backgroundColor: '#0E1215', borderBottom: '1px solid #1E262E', padding: '16px 0' }}>
        <div className="container">
          <Link
            href="/our-fleet"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              color: '#94A3B8',
              fontSize: '0.88rem'
            }}
          >
            <ArrowLeft size={14} />
            <span>Back to Our Fleet</span>
          </Link>
        </div>
      </div>

      <section className="section section-dark">
        <div className="container">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '48px',
              alignItems: 'flex-start',
              marginBottom: '64px'
            }}
          >
            {/* Left: Vehicle Image & Badges */}
            <div>
              <div
                style={{
                  position: 'relative',
                  backgroundColor: '#0E1215',
                  border: '1px solid #232B32',
                  aspectRatio: '800/402',
                  overflow: 'hidden',
                  marginBottom: '24px'
                }}
              >
                <Image
                  src={vehicle.publicImagePath}
                  alt={vehicle.displayName}
                  fill
                  priority
                  sizes="(max-width: 768px) 100vw, 640px"
                  quality={80}
                  style={{ objectFit: 'cover' }}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: '16px',
                    left: '16px',
                    backgroundColor: 'rgba(14, 18, 21, 0.9)',
                    border: '1px solid var(--color-gold-border)',
                    padding: '6px 14px',
                    color: 'var(--color-gold)',
                    fontFamily: 'var(--font-serif)',
                    textTransform: 'uppercase',
                    fontSize: '0.85rem'
                  }}
                >
                  {vehicle.category}
                </div>
              </div>

              {/* Quick Spec Matrix */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: '16px',
                  backgroundColor: '#141A1F',
                  border: '1px solid #232B32',
                  padding: '24px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Users size={20} color="var(--color-gold)" />
                  <div>
                    <div style={{ fontSize: '0.8rem', color: '#94A3B8' }}>Capacity</div>
                    <div style={{ color: '#FFFFFF', fontWeight: 600 }}>{vehicle.publishedSeatLabel}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Briefcase size={20} color="var(--color-gold)" />
                  <div>
                    <div style={{ fontSize: '0.8rem', color: '#94A3B8' }}>Luggage</div>
                    <div style={{ color: '#FFFFFF', fontWeight: 600 }}>{vehicle.publishedBagLabel}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Clock size={20} color="var(--color-gold)" />
                  <div>
                    <div style={{ fontSize: '0.8rem', color: '#94A3B8' }}>Hourly Minimum</div>
                    <div style={{ color: '#FFFFFF', fontWeight: 600 }}>{vehicle.publishedMinHours} Hours</div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Shield size={20} color="var(--color-gold)" />
                  <div>
                    <div style={{ fontSize: '0.8rem', color: '#94A3B8' }}>Insurance</div>
                    <div style={{ color: '#FFFFFF', fontWeight: 600 }}>Insured</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Overview, Features & CTA */}
            <div>
              <span className="badge-gold" style={{ marginBottom: '12px' }}>
                Vehicle Details
              </span>
              <h1 style={{ marginBottom: '16px', fontSize: 'clamp(2rem, 3.5vw, 2.75rem)' }}>
                {vehicle.displayName}
              </h1>

              <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '24px' }}>
                <span
                  style={{
                    fontFamily: 'var(--font-serif)',
                    fontSize: '2.5rem',
                    fontWeight: 600,
                    color: 'var(--color-gold)'
                  }}
                >
                  {hourlyFormatted}
                </span>
                <span style={{ color: '#94A3B8', fontSize: '1rem' }}>
                  per hour (Min {vehicle.publishedMinHours} Hours Booking)
                </span>
              </div>

              <p style={{ color: '#E2E8F0', lineHeight: 1.8, fontSize: '1.05rem', marginBottom: '28px' }}>
                {vehicle.fullDescription}
              </p>

              {/* Key Features */}
              <div style={{ marginBottom: '32px' }}>
                <h3 style={{ fontSize: '1.25rem', marginBottom: '16px', color: '#FFFFFF' }}>
                  Key Vehicle Features:
                </h3>
                <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {vehicle.features.map((f, i) => (
                    <li key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#CBD5E1', fontSize: '0.95rem' }}>
                      <Check size={16} color="var(--color-gold)" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div style={{ marginBottom: '28px' }}>
                <h3 style={{ fontSize: '1.1rem', marginBottom: '10px', color: '#FFFFFF' }}>Well suited to</h3>
                <ul style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {bestFor.map((b) => (
                    <li key={b} className="badge-gold" style={{ margin: 0 }}>{b}</li>
                  ))}
                </ul>
                <p style={{ fontSize: '0.8rem', color: '#8E9BA6', marginTop: '10px' }}>
                  Seats and bags shown are published labels. Our team confirms suitability for your passengers and luggage.
                </p>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
                <Link href={`/book?vehicle=${vehicle.slug}`} className="btn btn-primary" style={{ padding: '16px 36px' }}>
                  <Calendar size={18} />
                  <span>Book This Vehicle</span>
                </Link>
                <Link href="/contact-us" className="btn btn-outline">
                  <span>Enquire via Contact</span>
                </Link>
              </div>
            </div>
          </div>

          {/* Published Price Schedule Schedule */}
          <div
            style={{
              backgroundColor: '#141A1F',
              border: '1px solid #232B32',
              padding: '36px',
              marginBottom: '48px'
            }}
          >
            <h3 style={{ fontSize: '1.5rem', marginBottom: '8px', color: '#FFFFFF' }}>
              Published Booking Rates Schedule
            </h3>
            <p style={{ color: '#94A3B8', fontSize: '0.9rem', marginBottom: '24px' }}>
              Reference rates as published. Final quotes confirmed by our office based on route, schedule, and waiting requirements.
            </p>

            <div className="grid-3" style={{ marginBottom: '32px' }}>
              <div style={{ backgroundColor: '#0E1215', padding: '20px', border: '1px solid #232B32' }}>
                <div style={{ color: '#94A3B8', fontSize: '0.85rem', marginBottom: '4px' }}>Daily Hire (10 Hours a day)</div>
                <div style={{ color: 'var(--color-gold)', fontSize: '1.6rem', fontWeight: 600, fontFamily: 'var(--font-serif)' }}>
                  {dayFormatted}
                </div>
              </div>

              <div style={{ backgroundColor: '#0E1215', padding: '20px', border: '1px solid #232B32' }}>
                <div style={{ color: '#94A3B8', fontSize: '0.85rem', marginBottom: '4px' }}>Excess Hour Rate</div>
                <div style={{ color: 'var(--color-gold)', fontSize: '1.6rem', fontWeight: 600, fontFamily: 'var(--font-serif)' }}>
                  {excessFormatted} / hour
                </div>
              </div>

              <div style={{ backgroundColor: '#0E1215', padding: '20px', border: '1px solid #232B32' }}>
                <div style={{ color: '#94A3B8', fontSize: '0.85rem', marginBottom: '4px' }}>Outside London Mileage</div>
                <div style={{ color: 'var(--color-gold)', fontSize: '1.6rem', fontWeight: 600, fontFamily: 'var(--font-serif)' }}>
                  {mileFormatted} / mile
                </div>
              </div>
            </div>

            {/* Airport Rates to Mayfair */}
            <h4 style={{ color: '#FFFFFF', fontSize: '1.2rem', marginBottom: '16px' }}>
              Airport Transfers to Central London (Mayfair)
            </h4>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', backgroundColor: '#0E1215', fontSize: '0.92rem' }}>
                <tbody>
                  <tr style={{ borderBottom: '1px solid #1E262E' }}>
                    <td style={{ padding: '14px 20px', color: '#FFFFFF' }}>London Heathrow (LHR) to Mayfair</td>
                    <td style={{ padding: '14px 20px', textAlign: 'right', color: 'var(--color-gold)', fontWeight: 600 }}>
                      £{(vehicle.priceSchedule.airportTransfersToMayfair.lhrPence / 100).toFixed(0)} + car park
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #1E262E' }}>
                    <td style={{ padding: '14px 20px', color: '#FFFFFF' }}>London Gatwick (LGW) to Mayfair</td>
                    <td style={{ padding: '14px 20px', textAlign: 'right', color: 'var(--color-gold)', fontWeight: 600 }}>
                      £{(vehicle.priceSchedule.airportTransfersToMayfair.gatwickPence / 100).toFixed(0)} + car park
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #1E262E' }}>
                    <td style={{ padding: '14px 20px', color: '#FFFFFF' }}>London Stansted (STN) to Mayfair</td>
                    <td style={{ padding: '14px 20px', textAlign: 'right', color: 'var(--color-gold)', fontWeight: 600 }}>
                      £{(vehicle.priceSchedule.airportTransfersToMayfair.stanstedPence / 100).toFixed(0)} + car park
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '14px 20px', color: '#FFFFFF' }}>London Luton (LTN) to Mayfair</td>
                    <td style={{ padding: '14px 20px', textAlign: 'right', color: 'var(--color-gold)', fontWeight: 600 }}>
                      £{(vehicle.priceSchedule.airportTransfersToMayfair.lutonPence / 100).toFixed(0)} + car park
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <p style={{ fontSize: '0.82rem', color: '#94A3B8', marginTop: '16px' }}>
              Note: All prices are subject to VAT, Car Park and Drop Off charges.
            </p>
          </div>

          <section aria-labelledby="others-title">
            <h2 id="others-title" style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', marginBottom: '20px' }}>Compare with our other vehicles</h2>
            <ul className="grid-3" style={{ listStyle: 'none' }}>
              {others.map((o) => (
                <li key={o.slug}>
                  <Link href={`/our-fleet/${o.slug}`} className="luxury-card" style={{ display: 'block', padding: '20px' }}>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: '#fff', marginBottom: '6px' }}>{o.displayName}</div>
                    <div style={{ color: '#94A3B8', fontSize: '0.9rem', marginBottom: '8px' }}>{o.publishedSeatLabel} | {o.publishedBagLabel || 'Bags not stated'}</div>
                    <div style={{ color: 'var(--color-gold)' }}>{money(o.publishedHourlyRatePence)} per hour</div>
                  </Link>
                </li>
              ))}
            </ul>
            <p style={{ marginTop: '16px' }}>
              <Link href="/our-fleet#compare" style={{ color: 'var(--color-gold)' }}>See the full side-by-side comparison</Link>
            </p>
          </section>
        </div>
      </section>
    </>
  );
}
