import React from 'react';
import { TempNote } from '../../../components/TempNote';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getVehicleBySlug, getVehicles } from '../../../lib/api';
import { money } from '../../../lib/siteConfig';
import { BUSINESS_INFO, FUEL_LABELS, TRANSMISSION_LABELS } from '@comfort-chauffeurs/contracts';
import VehicleGallery from '../../../components/VehicleGallery';
import { CtaPair, FaqBlock, HowToBook, TrustedBy, WhatsIncluded } from '../../../components/ServiceSections';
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

// Vehicle photos and prices must be current on every visit, so these pages are built per request, not frozen at deploy time.
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const vehicle = await getVehicleBySlug(slug);
  if (!vehicle) return { title: 'Vehicle Not Found' };

  return {
    title: vehicle.seoTitle || `${vehicle.displayName} Chauffeuring London — Rates & Specs`,
    description:
      vehicle.seoDescription ||
      `${vehicle.shortDescription} Book the ${vehicle.displayName} with Comfort Chauffeurs London. Hourly, daily, and airport transfer rates.`
  };
}

export default async function VehicleDetailPage({ params }: Props) {
  const { slug } = await params;
  const vehicle = await getVehicleBySlug(slug);
  if (!vehicle) notFound();

  const allVehicles = await getVehicles();
  const others = allVehicles.filter((v) => v.slug !== vehicle.slug);
  // Use cases come from the source site's own descriptions of each model.
  const fallbackBestFor = vehicle.slug.includes('v-class')
    ? ['Group travel', 'Family outings', 'Business trips', 'Corporate events', 'Airport transfers']
    : vehicle.slug.includes('e-class')
      ? ['Business trips', 'Airport transfers', 'Premium everyday travel']
      : ['Business transfers', 'Special occasions', 'Premium travel'];
  const bestFor = vehicle.bestFor && vehicle.bestFor.length > 0 ? vehicle.bestFor : fallbackBestFor;
  const gallery =
    vehicle.images && vehicle.images.length > 0
      ? vehicle.images
      : [{ id: 'primary', url: vehicle.publicImagePath, altText: vehicle.displayName }];

  const specRows: Array<[string, string]> = [
    ['Category', vehicle.category],
    ['Passenger seats', vehicle.publishedSeatLabel],
    ['Luggage', vehicle.publishedBagLabel],
    ['Fuel', vehicle.fuelType ? FUEL_LABELS[vehicle.fuelType] || vehicle.fuelType : ''],
    ['Transmission', vehicle.transmission ? TRANSMISSION_LABELS[vehicle.transmission] || vehicle.transmission : ''],
    ['Hourly hire minimum', `${vehicle.publishedMinHours} hours`]
  ].filter(([, v]) => !!v) as Array<[string, string]>;
  const groups = (vehicle.featureGroups || []).filter((g) => g.items.length > 0);

  const site = 'https://comfortchauffeur.com';
  const absolute = (u: string) => (u.startsWith('http') ? u : `${site}${u}`);
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: vehicle.displayName,
      description: vehicle.seoDescription || vehicle.shortDescription,
      category: vehicle.category,
      image: (vehicle.images && vehicle.images.length > 0 ? vehicle.images.map((i) => i.url) : [vehicle.publicImagePath]).map(absolute),
      url: `${site}/our-fleet/${vehicle.slug}`,
      brand: vehicle.displayName.startsWith('Mercedes') ? { '@type': 'Brand', name: 'Mercedes-Benz' } : undefined,
      offers: {
        '@type': 'Offer',
        url: `${site}/our-fleet/${vehicle.slug}`,
        priceCurrency: vehicle.currency || 'GBP',
        priceSpecification: {
          '@type': 'UnitPriceSpecification',
          price: (vehicle.publishedHourlyRatePence / 100).toFixed(2),
          priceCurrency: vehicle.currency || 'GBP',
          unitCode: 'HUR',
          eligibleQuantity: { '@type': 'QuantitativeValue', minValue: vehicle.publishedMinHours, unitCode: 'HUR' }
        },
        seller: { '@type': 'Organization', name: BUSINESS_INFO.name, telephone: BUSINESS_INFO.phone, url: site }
      }
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: site },
        { '@type': 'ListItem', position: 2, name: 'Our Fleet', item: `${site}/our-fleet` },
        { '@type': 'ListItem', position: 3, name: vehicle.displayName, item: `${site}/our-fleet/${vehicle.slug}` }
      ]
    }
  ];

  const hourlyFormatted = `£${(vehicle.publishedHourlyRatePence / 100).toFixed(0)}`;
  const dayFormatted = `£${(vehicle.priceSchedule.tenHourDayPence / 100).toFixed(0)}`;
  const excessFormatted = `£${(vehicle.priceSchedule.excessHourPence / 100).toFixed(0)}`;
  const mileFormatted = `£${(vehicle.priceSchedule.outsideLondonPerMilePence / 100).toFixed(2)}`;

  const vehicleFaqs = [
    { q: `How many passengers and bags does the ${vehicle.displayName} take?`, a: `Published as ${vehicle.publishedSeatLabel} and ${vehicle.publishedBagLabel}. Our team confirms suitability for your passengers and luggage when we confirm the booking.` },
    { q: 'How is the price worked out?', a: `Temporary note [TN-06]: Reference rates are published above (from ${hourlyFormatted} an hour, with a ${vehicle.publishedMinHours}-hour minimum for hourly hire). They are subject to VAT, car park and drop-off charges, and our team confirms the price for your journey.` },
    { q: 'Is my booking confirmed straight away?', a: 'No. Online requests are reviewed by our team, who confirm availability and price with you. Until then it is a request, not a confirmed reservation.' },
    { q: 'Can I book this vehicle for an airport transfer or a wedding?', a: 'Yes. Choose the service in the booking form, or use Request a quote if you would like us to plan it with you.' }
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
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

      <section className="section tone-white">
        <div className="container">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
              gap: '48px',
              alignItems: 'flex-start',
              marginBottom: '64px'
            }}
          >
            {/* Left: Vehicle Image & Badges */}
            <div>
              <VehicleGallery images={gallery} name={vehicle.displayName} category={vehicle.category} />

              {/* Quick Spec Matrix */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: '16px',
                  backgroundColor: 'var(--t-card-bg)',
                  border: '1px solid var(--t-card-line)',
                  padding: '24px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Users size={20} color="var(--t-accent)" />
                  <div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--t-muted)' }}>Capacity</div>
                    <div style={{ color: 'var(--t-heading)', fontWeight: 600 }}>{vehicle.publishedSeatLabel}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Briefcase size={20} color="var(--t-accent)" />
                  <div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--t-muted)' }}>Luggage</div>
                    <div style={{ color: 'var(--t-heading)', fontWeight: 600 }}>{vehicle.publishedBagLabel}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Clock size={20} color="var(--t-accent)" />
                  <div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--t-muted)' }}>Hourly Minimum</div>
                    <div style={{ color: 'var(--t-heading)', fontWeight: 600 }}>{vehicle.publishedMinHours} Hours</div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Shield size={20} color="var(--t-accent)" />
                  <div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--t-muted)' }}>Insurance</div>
                    <div style={{ color: 'var(--t-heading)', fontWeight: 600 }}>Insured</div>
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
                    color: 'var(--t-accent)'
                  }}
                >
                  {hourlyFormatted}
                </span>
                <span style={{ color: 'var(--t-muted)', fontSize: '1rem' }}>
                  per hour (Min {vehicle.publishedMinHours} Hours Booking)
                </span>
              </div>

              <p style={{ color: 'var(--t-text)', lineHeight: 1.8, fontSize: '1.05rem', marginBottom: '28px' }}>
                {vehicle.fullDescription}
              </p>

              {/* Key Features */}
              <div style={{ marginBottom: '32px' }}>
                <h3 style={{ fontSize: '1.25rem', marginBottom: '16px', color: 'var(--t-heading)' }}>
                  Key Vehicle Features:
                </h3>
                <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {vehicle.features.map((f, i) => (
                    <li key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--t-text)', fontSize: '0.95rem' }}>
                      <Check size={16} color="var(--t-accent)" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div style={{ marginBottom: '28px' }}>
                <h3 style={{ fontSize: '1.1rem', marginBottom: '10px', color: 'var(--t-heading)' }}>Well suited to</h3>
                <ul style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {bestFor.map((b) => (
                    <li key={b} className="badge-gold" style={{ margin: 0 }}>{b}</li>
                  ))}
                </ul>
                <p style={{ fontSize: '0.8rem', color: 'var(--t-muted)', marginTop: '10px' }}>
                  Seats and bags shown are published labels. Our team confirms suitability for your passengers and luggage.
                </p>
              </div>

              <CtaPair bookHref={`/book?vehicle=${vehicle.slug}`} topic={`${vehicle.displayName} chauffeur hire`} />
            </div>
          </div>

          {/* Specifications and full feature list */}
          {(specRows.length > 0 || groups.length > 0) && (
            <div style={{ marginBottom: '48px' }}>
              {specRows.length > 0 && (
                <div style={{ marginBottom: groups.length > 0 ? '40px' : 0 }}>
                  <h2 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', marginBottom: '16px' }}>Specifications</h2>
                  <div style={{ border: '1px solid var(--t-card-line)', backgroundColor: 'var(--t-card-bg)' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <caption className="sr-only">{vehicle.displayName} specifications</caption>
                      <tbody>
                        {specRows.map(([label, value], i) => (
                          <tr key={label} style={{ borderTop: i === 0 ? 'none' : '1px solid var(--t-card-line)' }}>
                            <th scope="row" style={{ textAlign: 'left', padding: '14px 20px', width: '42%', fontWeight: 500, color: 'var(--t-muted)', fontSize: '0.95rem' }}>
                              {label}
                            </th>
                            <td style={{ padding: '14px 20px', color: 'var(--t-heading)', fontWeight: 600 }}>{value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {groups.length > 0 && (
                <div>
                  <h2 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', marginBottom: '16px' }}>Full feature list</h2>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: '20px' }}>
                    {groups.map((g) => (
                      <section key={g.title} className="luxury-card" style={{ padding: '24px' }} aria-label={g.title}>
                        <h3 style={{ fontSize: '1.15rem', marginBottom: '14px' }}>{g.title}</h3>
                        <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '9px', padding: 0 }}>
                          {g.items.map((item) => (
                            <li key={item} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', color: 'var(--t-text)', fontSize: '0.92rem', lineHeight: 1.55 }}>
                              <Check size={16} color="var(--t-accent)" style={{ flexShrink: 0, marginTop: '4px' }} aria-hidden="true" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Published Price Schedule Schedule */}
          <div
            style={{
              backgroundColor: 'var(--t-card-bg)',
              border: '1px solid var(--t-card-line)',
              padding: '36px',
              marginBottom: '48px'
            }}
          >
            <h3 style={{ fontSize: '1.5rem', marginBottom: '8px', color: 'var(--t-heading)' }}>
              Published Booking Rates Schedule
            </h3>
            <p style={{ color: 'var(--t-muted)', fontSize: '0.9rem', marginBottom: '24px' }}>
              <TempNote id="TN-05" />Reference rates as published. Final quotes confirmed by our office based on route, schedule, and waiting requirements.
            </p>

            <div className="grid-3" style={{ marginBottom: '32px' }}>
              <div style={{ backgroundColor: 'var(--t-bg)', padding: '20px', border: '1px solid var(--t-card-line)' }}>
                <div style={{ color: 'var(--t-muted)', fontSize: '0.85rem', marginBottom: '4px' }}>Daily Hire (10 Hours a day)</div>
                <div style={{ color: 'var(--t-accent)', fontSize: '1.6rem', fontWeight: 600, fontFamily: 'var(--font-serif)' }}>
                  {dayFormatted}
                </div>
              </div>

              <div style={{ backgroundColor: 'var(--t-bg)', padding: '20px', border: '1px solid var(--t-card-line)' }}>
                <div style={{ color: 'var(--t-muted)', fontSize: '0.85rem', marginBottom: '4px' }}>Excess Hour Rate</div>
                <div style={{ color: 'var(--t-accent)', fontSize: '1.6rem', fontWeight: 600, fontFamily: 'var(--font-serif)' }}>
                  {excessFormatted} / hour
                </div>
              </div>

              <div style={{ backgroundColor: 'var(--t-bg)', padding: '20px', border: '1px solid var(--t-card-line)' }}>
                <div style={{ color: 'var(--t-muted)', fontSize: '0.85rem', marginBottom: '4px' }}>Outside London Mileage</div>
                <div style={{ color: 'var(--t-accent)', fontSize: '1.6rem', fontWeight: 600, fontFamily: 'var(--font-serif)' }}>
                  {mileFormatted} / mile
                </div>
              </div>
            </div>

            {/* Airport Rates to Mayfair */}
            <h4 style={{ color: 'var(--t-heading)', fontSize: '1.2rem', marginBottom: '16px' }}>
              Airport Transfers to Central London (Mayfair)
            </h4>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', backgroundColor: 'var(--t-bg)', fontSize: '0.92rem' }}>
                <tbody>
                  <tr style={{ borderBottom: '1px solid var(--t-card-line)' }}>
                    <td style={{ padding: '14px 20px', color: 'var(--t-heading)' }}>London Heathrow (LHR) to Mayfair</td>
                    <td style={{ padding: '14px 20px', textAlign: 'right', color: 'var(--t-accent)', fontWeight: 600 }}>
                      £{(vehicle.priceSchedule.airportTransfersToMayfair.lhrPence / 100).toFixed(0)} + car park
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid var(--t-card-line)' }}>
                    <td style={{ padding: '14px 20px', color: 'var(--t-heading)' }}>London Gatwick (LGW) to Mayfair</td>
                    <td style={{ padding: '14px 20px', textAlign: 'right', color: 'var(--t-accent)', fontWeight: 600 }}>
                      £{(vehicle.priceSchedule.airportTransfersToMayfair.gatwickPence / 100).toFixed(0)} + car park
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid var(--t-card-line)' }}>
                    <td style={{ padding: '14px 20px', color: 'var(--t-heading)' }}>London Stansted (STN) to Mayfair</td>
                    <td style={{ padding: '14px 20px', textAlign: 'right', color: 'var(--t-accent)', fontWeight: 600 }}>
                      £{(vehicle.priceSchedule.airportTransfersToMayfair.stanstedPence / 100).toFixed(0)} + car park
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '14px 20px', color: 'var(--t-heading)' }}>London Luton (LTN) to Mayfair</td>
                    <td style={{ padding: '14px 20px', textAlign: 'right', color: 'var(--t-accent)', fontWeight: 600 }}>
                      £{(vehicle.priceSchedule.airportTransfersToMayfair.lutonPence / 100).toFixed(0)} + car park
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <p style={{ fontSize: '0.82rem', color: 'var(--t-muted)', marginTop: '16px' }}>
              Note: All prices are subject to VAT, Car Park and Drop Off charges.
            </p>
          </div>

          <section aria-labelledby="others-title">
            <h2 id="others-title" style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', marginBottom: '20px' }}>Compare with our other vehicles</h2>
            <ul className="grid-3" style={{ listStyle: 'none' }}>
              {others.map((o) => (
                <li key={o.slug}>
                  <Link href={`/our-fleet/${o.slug}`} className="luxury-card" style={{ display: 'block', padding: '20px' }}>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: 'var(--t-heading)', marginBottom: '6px' }}>{o.displayName}</div>
                    <div style={{ color: 'var(--t-muted)', fontSize: '0.9rem', marginBottom: '8px' }}>{o.publishedSeatLabel} | {o.publishedBagLabel || 'Bags not stated'}</div>
                    <div style={{ color: 'var(--t-accent)' }}>{money(o.publishedHourlyRatePence)} per hour</div>
                  </Link>
                </li>
              ))}
            </ul>
            <p style={{ marginTop: '16px' }}>
              <Link href="/our-fleet#compare" style={{ color: 'var(--t-accent)' }}>See the full side-by-side comparison</Link>
            </p>
          </section>
        </div>
      </section>
      <WhatsIncluded title={`What is included with your ${vehicle.displayName}`} />
      <HowToBook title={`How to book the ${vehicle.displayName}`} />
      <FaqBlock title={`${vehicle.displayName} FAQs`} faqs={vehicleFaqs} />
      <TrustedBy />
      <section className="section tone-white" style={{ textAlign: 'center' }}>
        <div className="container">
          <h2 style={{ marginBottom: '12px' }}>Hire the {vehicle.displayName}</h2>
          <p style={{ maxWidth: '560px', margin: '0 auto 24px' }}>Book online, or tell us about your journey and we will send you a price.</p>
          <CtaPair bookHref={`/book?vehicle=${vehicle.slug}`} topic={`${vehicle.displayName} chauffeur hire`} center />
        </div>
      </section>
    </>
  );
}
