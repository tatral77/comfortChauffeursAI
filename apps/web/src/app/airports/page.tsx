import type { Metadata } from 'next';
import Link from 'next/link';
import { Plane, ArrowRight } from 'lucide-react';
import { AIRPORTS } from '../../lib/landingContent';

export const metadata: Metadata = {
  title: 'Airport Chauffeur Transfers: Heathrow, Gatwick, Stansted & Luton',
  description: 'Chauffeured transfers to and from Heathrow, Gatwick, Stansted and Luton with reference rates to Mayfair.',
  alternates: { canonical: '/airports' }
};

export default function AirportsHub() {
  return (
    <>
      <section style={{ padding: '80px 0 56px', backgroundColor: '#0E1215', borderBottom: '1px solid #1E262E', textAlign: 'center' }}>
        <div className="container">
          <span className="badge-gold" style={{ marginBottom: '12px' }}>Airport transfers</span>
          <h1 style={{ marginBottom: '16px' }}>Airport Chauffeur Transfers</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: 'var(--t-muted)', fontSize: '1.1rem' }}>
            Choose your airport to see reference rates and how to request a pickup or drop-off.
          </p>
        </div>
      </section>
      <section className="section tone-gray">
        <div className="container">
          <ul className="grid-4" style={{ listStyle: 'none' }}>
            {AIRPORTS.map((a) => (
              <li key={a.slug}>
                <Link href={`/airports/${a.slug}`} className="luxury-card" style={{ display: 'block', padding: '28px 24px', height: '100%' }}>
                  <Plane size={26} color="var(--t-accent)" aria-hidden="true" />
                  <h2 style={{ fontSize: '1.35rem', margin: '14px 0 6px' }}>{a.name}</h2>
                  <p style={{ color: 'var(--t-muted)', marginBottom: '14px' }}>London {a.name} ({a.code})</p>
                  <span style={{ color: 'var(--t-accent)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    View transfers <ArrowRight size={16} aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p style={{ marginTop: '32px', color: 'var(--t-muted)', textAlign: 'center' }}>
            Another airport? Name it in your booking request or <Link href="/contact-us" style={{ color: 'var(--t-accent)' }}>contact us</Link>.
          </p>
        </div>
      </section>
    </>
  );
}
