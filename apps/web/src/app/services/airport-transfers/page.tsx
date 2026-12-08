import React from 'react';
import { ServiceExtras } from '../../../components/ServiceSections';
import { SERVICE_FAQS } from '../../../lib/serviceFaqs';
import type { Metadata } from 'next';
import Link from 'next/link';
import { TempNote } from '../../../components/TempNote';
import { Plane, Check, Clock, Shield, Calendar, ArrowRight } from 'lucide-react';
import { AIRPORT_MILES_FROM_CENTRAL_LONDON } from '@comfort-chauffeurs/contracts';
import { getVehicles } from '../../../lib/api';

// Refresh the rates every few minutes so a change in Admin > Pricing shows here without a new release.
export const revalidate = 300;

const gbp = (pence: number) => `£${Math.round(pence / 100).toLocaleString('en-GB')}`;

export const metadata: Metadata = {
  title: 'Airport Transfers London — Heathrow, Gatwick, Luton, Stansted',
  description:
    'Luxury airport chauffeuring between London and Heathrow (LHR), Gatwick, Stansted, and Luton. Fixed rates, inside terminal meet-and-greet, and flight coordination.'
};

export default async function AirportTransfersPage() {
  const vehicles = await getVehicles();
  const miles = AIRPORT_MILES_FROM_CENTRAL_LONDON;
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
            London & Major Airports
          </span>
          <h1 style={{ marginBottom: '16px' }}>Airport Transfers</h1>
          <p style={{ maxWidth: '680px', margin: '0 auto', color: '#94A3B8', fontSize: '1.1rem' }}>
            Plan your journey to or from the airport with flight details, passenger numbers, and luggage requirements included in one seamless request.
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
                Arrivals & Departures
              </span>
              <h2 style={{ marginBottom: '20px' }}>Punctual & Stress-Free Airport Travel</h2>
              <p style={{ color: '#E2E8F0', lineHeight: 1.8, fontSize: '1.05rem', marginBottom: '20px' }}>
                Navigating London airports should be an experience of absolute calm. Whether you are arriving on an overnight transatlantic flight or departing for an urgent European conference, Comfort Chauffeurs delivers seamless door-to-terminal travel.
              </p>
              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '32px' }}>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', color: '#CBD5E1' }}>
                  <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                  <span><strong>Flight Arrival Tracking:</strong> We monitor your landing time so your chauffeur is stationed in the terminal at the ideal moment.</span>
                </li>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', color: '#CBD5E1' }}>
                  <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                  <span><strong>Terminal Meet & Greet:</strong> Your chauffeur welcomes you in the arrivals hall with a personalised signboard and luggage assistance.</span>
                </li>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', color: '#CBD5E1' }}>
                  <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                  <span><strong>60 Minutes Complimentary Waiting Time:</strong> Take your time through immigration and baggage reclaim without rushing.</span>
                </li>
              </ul>
              <div className="cta-row cta-stack">
                <Link href="/book" className="btn btn-primary">
                  <Calendar size={16} />
                  <span>Book an Airport Transfer</span>
                </Link>
                <Link href="/contact-us" className="btn btn-outline">
                  <span>Contact Us</span>
                </Link>
              </div>
            </div>

            <div>
              <img loading="lazy" decoding="async"
                src="/images/hero/slide-2.jpg"
                alt="Airport Chauffeur Terminal Service"
                style={{ width: '100%', height: 'auto', border: '1px solid #232B32' }}
              />
            </div>
          </div>

          {/* Reference Airport Price Guide */}
          <div style={{ marginBottom: '64px' }}>
            <div style={{ textAlign: 'center', marginBottom: '40px' }}>
              <span className="badge-gold" style={{ marginBottom: '12px' }}>
                Reference Rates
              </span>
              <h2 style={{ marginBottom: '12px' }}>Transfer Rates to Central London (Mayfair)</h2>
              <p style={{ color: '#94A3B8', fontSize: '0.92rem', maxWidth: '640px', margin: '0 auto' }}>
                <TempNote id="TN-01" />Reference rates between Central London and each airport, worked out from the distance (about {miles.LHR} miles to Heathrow, {miles.LGW} to Gatwick, {miles.STN} to Stansted and {miles.LTN} to Luton) at each vehicle's rate per mile, rounded to the nearest £5. All rates are before VAT and exclude car park and airport drop-off charges. Your exact fare is shown when you enter your journey.
              </p>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  backgroundColor: '#141A1F',
                  border: '1px solid #232B32',
                  fontSize: '0.95rem'
                }}
              >
                <thead>
                  <tr style={{ backgroundColor: '#0E1215', borderBottom: '2px solid var(--color-gold-border)' }}>
                    <th style={{ padding: '16px 20px', textAlign: 'left', color: '#FFFFFF', fontFamily: 'var(--font-serif)' }}>Vehicle Model</th>
                    <th style={{ padding: '16px 20px', textAlign: 'center', color: '#FFFFFF', fontFamily: 'var(--font-serif)' }}>Heathrow (LHR)</th>
                    <th style={{ padding: '16px 20px', textAlign: 'center', color: '#FFFFFF', fontFamily: 'var(--font-serif)' }}>Gatwick (LGW)</th>
                    <th style={{ padding: '16px 20px', textAlign: 'center', color: '#FFFFFF', fontFamily: 'var(--font-serif)' }}>Stansted (STN)</th>
                    <th style={{ padding: '16px 20px', textAlign: 'center', color: '#FFFFFF', fontFamily: 'var(--font-serif)' }}>Luton (LTN)</th>
                  </tr>
                </thead>
                <tbody>
                  {vehicles.map((v, i) => {
                    const t = v.priceSchedule?.airportTransfersToMayfair;
                    const cell = { padding: '16px 20px', textAlign: 'center' as const, color: 'var(--color-gold)' };
                    return (
                      <tr key={v.slug} style={i < vehicles.length - 1 ? { borderBottom: '1px solid #1E262E' } : undefined}>
                        <td style={{ padding: '16px 20px', color: '#FFFFFF', fontWeight: 600 }}>{v.displayName}</td>
                        <td style={cell}>{t ? gbp(t.lhrPence) : '—'}</td>
                        <td style={cell}>{t ? gbp(t.gatwickPence) : '—'}</td>
                        <td style={cell}>{t ? gbp(t.stanstedPence) : '—'}</td>
                        <td style={cell}>{t ? gbp(t.lutonPence) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p style={{ fontSize: '0.82rem', color: '#94A3B8', marginTop: '12px', textAlign: 'center' }}>
              <TempNote id="TN-02" />Car park and drop-off charges are charged at cost. The minimum hours for hourly hire do not apply to fixed-rate airport transfers.
            </p>
          </div>

          <div className="cta-row cta-center">
            <Link href="/book" className="btn btn-primary">
              <span>Book Your Airport Journey Now</span>
            </Link>
            <Link href="/contact-us" className="btn btn-outline">
              <span>Contact Us</span>
            </Link>
          </div>
        </div>
      </section>
      <ServiceExtras faqs={SERVICE_FAQS['airport-transfers']} topic="Airport transfer" />
    </>
  );
}
