import Link from 'next/link';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { Calendar, Phone } from 'lucide-react';

export const metadata = { title: 'Page not found', robots: { index: false } };

export default function NotFound() {
  return (
    <section className="section tone-white public-light" style={{ minHeight: '60vh', display: 'flex', alignItems: 'center' }}>
      <div className="container" style={{ textAlign: 'center', maxWidth: '680px' }}>
        <span className="badge-gold" style={{ marginBottom: '16px' }}>Error 404</span>
        <h1 style={{ marginBottom: '16px' }}>This road doesn&apos;t lead anywhere</h1>
        <p style={{ color: '#94A3B8', fontSize: '1.1rem', lineHeight: 1.7, marginBottom: '32px' }}>
          The page you are looking for has moved or does not exist. Let us get you back on route.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', justifyContent: 'center', marginBottom: '28px' }}>
          <Link href="/" className="btn btn-primary">Back to home</Link>
          <Link href="/our-fleet" className="btn btn-outline">View our fleet</Link>
          <Link href="/book" className="btn btn-outline">
            <Calendar size={16} aria-hidden="true" />
            <span>Book a journey</span>
          </Link>
        </div>
        <a href={BUSINESS_INFO.phoneTel} style={{ color: 'var(--color-gold)', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <Phone size={16} aria-hidden="true" />
          <span>{BUSINESS_INFO.phone}</span>
        </a>
      </div>
    </section>
  );
}
