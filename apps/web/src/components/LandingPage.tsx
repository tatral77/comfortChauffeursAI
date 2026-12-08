import React from 'react';
import { TempNote } from './TempNote';
import Link from 'next/link';
import Image from 'next/image';
import { Calendar, Check, Phone, Users } from 'lucide-react';
import { BUSINESS_INFO, Vehicle } from '@comfort-chauffeurs/contracts';
import { money } from '../lib/siteConfig';

export interface RateRow {
  vehicle: Vehicle;
  /** label -> pence + optional suffix */
  cells: Array<{ label: string; pence: number; suffix?: string }>;
}

export interface LandingProps {
  path: string;
  eyebrow: string;
  h1: string;
  intro: string;
  image: string;
  imageAlt: string;
  points: string[];
  rateTitle?: string;
  rateColumns?: string[];
  rates?: RateRow[];
  rateNote?: string;
  /** Id of the temporary note shown before the rate note, e.g. TN-03. */
  rateNoteId?: string;
  sections?: Array<{ title: string; body: string }>;
  faqs: Array<{ q: string; a: string }>;
  related: Array<{ href: string; label: string }>;
  bookQuery?: string;
  /** Show the event and multi-vehicle booking button (weddings, events, business travel, hourly hire). */
  multiVehicleCta?: boolean;
}

const json = (o: unknown) => JSON.stringify(o).replace(/</g, '\\u003c');

/** Shared layout for service and airport landing pages. All content comes from the caller (facts only). */
export const LandingPage: React.FC<LandingProps> = ({
  path, eyebrow, h1, intro, image, imageAlt, points, rateTitle, rateColumns, rates, rateNote, rateNoteId, sections, faqs, related, bookQuery, multiVehicleCta
}) => {
  const base = 'https://comfortchauffeur.com';
  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: h1,
      serviceType: eyebrow,
      areaServed: BUSINESS_INFO.serviceArea,
      provider: { '@type': 'Organization', name: BUSINESS_INFO.name, telephone: BUSINESS_INFO.phone, url: base }
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: base },
        { '@type': 'ListItem', position: 2, name: h1, item: `${base}${path}` }
      ]
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
    }
  ];

  return (
    <>
      <section style={{ position: 'relative', padding: '88px 0 72px', backgroundColor: '#0E1215', borderBottom: '1px solid #1E262E', overflow: 'hidden' }}>
        <Image src={image} alt={imageAlt} fill priority sizes="100vw" quality={65} style={{ objectFit: 'cover', opacity: 0.28 }} />
        <div className="container" style={{ position: 'relative', textAlign: 'center' }}>
          <nav aria-label="Breadcrumb" style={{ fontSize: '0.85rem', color: 'var(--t-muted)', marginBottom: '16px' }}>
            <Link href="/">Home</Link> <span aria-hidden="true">/</span> <span>{h1}</span>
          </nav>
          <span className="badge-gold" style={{ marginBottom: '12px' }}>{eyebrow}</span>
          <h1 style={{ marginBottom: '16px' }}>{h1}</h1>
          <p style={{ maxWidth: '720px', margin: '0 auto 28px', color: 'var(--t-text)', fontSize: '1.1rem', lineHeight: 1.7 }}>{intro}</p>
          <div className="cta-row cta-center">
            <Link href={`/book${bookQuery || ''}`} className="btn btn-primary">
              <Calendar size={18} aria-hidden="true" />
              <span>Request a booking</span>
            </Link>
            {multiVehicleCta && (
              <Link href="/book/comprehensive" className="btn btn-outline-gold">
                <Users size={18} aria-hidden="true" />
                <span>Event or multi-vehicle booking</span>
              </Link>
            )}
            <a href={BUSINESS_INFO.phoneTel} className="btn btn-outline">
              <Phone size={18} aria-hidden="true" />
              <span>{BUSINESS_INFO.phone}</span>
            </a>
          </div>
        </div>
      </section>

      <section className="section tone-white">
        <div className="container" style={{ maxWidth: '980px' }}>
          <ul style={{ listStyle: 'none', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: '14px', marginBottom: '56px' }}>
            {points.map((p) => (
              <li key={p} style={{ display: 'flex', gap: '12px', color: 'var(--t-text)', alignItems: 'flex-start', lineHeight: 1.6 }}>
                <Check size={18} color="var(--t-accent)" style={{ flexShrink: 0, marginTop: '4px' }} aria-hidden="true" />
                <span>{p}</span>
              </li>
            ))}
          </ul>

          {sections?.map((s) => (
            <div key={s.title} style={{ marginBottom: '40px' }}>
              <h2 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', marginBottom: '12px' }}>{s.title}</h2>
              <p style={{ color: 'var(--t-text)', lineHeight: 1.8 }}>{s.body}</p>
            </div>
          ))}

          {rates && rateColumns && (
            <div style={{ margin: '48px 0' }}>
              <h2 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', marginBottom: '16px' }}>{rateTitle}</h2>
              <div className="rates-table-wrap">
                <table className="rates-table">
                  <caption className="sr-only">{rateTitle}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Vehicle</th>
                      {rateColumns.map((c) => (<th scope="col" key={c}>{c}</th>))}
                      <th scope="col"><span className="sr-only">Book</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rates.map((r) => (
                      <tr key={r.vehicle.slug}>
                        <th scope="row" data-label="Vehicle">{r.vehicle.displayName}</th>
                        {r.cells.map((c) => (
                          <td key={c.label} data-label={c.label}>{money(c.pence)}{c.suffix || ''}</td>
                        ))}
                        <td>
                          <Link href={`/book?vehicle=${r.vehicle.slug}`} className="btn btn-primary rates-book">
                            Book<span className="sr-only"> {r.vehicle.displayName}</span>
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="rates-note">{rateNoteId && <TempNote id={rateNoteId} />}{rateNote}</p>
            </div>
          )}

          <h2 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', margin: '48px 0 16px' }}>Frequently asked questions</h2>
          <div className="faq-list">
            {faqs.map((f) => (
              <details key={f.q} className="faq-item">
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>

          <div style={{ marginTop: '48px', padding: '28px', border: '1px solid var(--t-accent-line)', background: 'var(--t-card-bg)' }}>
            <h2 style={{ fontSize: '1.3rem', marginBottom: '10px' }}>Related</h2>
            <ul style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: '10px 24px' }}>
              {related.map((r) => (
                <li key={r.href}><Link href={r.href} style={{ color: 'var(--t-accent)' }}>{r.label}</Link></li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json(ld) }} />
    </>
  );
};
