import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { Check } from 'lucide-react';
import { SERVICE_PAGES, getServicePage } from '../../../lib/servicePages';
import { getVehicles } from '../../../lib/api';
import { CtaPair, ServiceExtras } from '../../../components/ServiceSections';
import { VehicleCard } from '../../../components/VehicleCard';

// Vehicle photos and prices must be current on every visit, so these pages are built per request, not frozen at deploy time.
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = getServicePage(slug);
  if (!page) return {};
  return {
    title: page.metaTitle,
    description: page.metaDescription,
    alternates: { canonical: `/services/${page.slug}` }
  };
}

export default async function ServicePage({ params }: Props) {
  const { slug } = await params;
  const page = getServicePage(slug);
  if (!page) notFound();

  const vehicles = (await getVehicles()).slice(0, 3);

  return (
    <>
      <section style={{ padding: '80px 0 60px 0', backgroundColor: '#0E1215', borderBottom: '1px solid #1E262E', textAlign: 'center' }}>
        <div className="container">
          <span className="eyebrow">{page.eyebrow}</span>
          <h1 style={{ marginBottom: '16px' }}>{page.title}</h1>
          <p style={{ maxWidth: '680px', margin: '0 auto 28px', color: '#94A3B8', fontSize: '1.1rem' }}>{page.intro}</p>
          <CtaPair bookHref={page.bookHref} bookLabel={page.bookLabel} topic={page.topic} center />
        </div>
      </section>

      <section className="section tone-white public-light">
        <div className="container">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '48px', alignItems: 'center' }}>
            <div className="svc-prose">
              {page.sections.map((s) => (
                <div key={s.title}>
                  <h2 style={{ fontSize: 'clamp(1.4rem, 3vw, 1.9rem)', marginBottom: '14px' }}>{s.title}</h2>
                  {s.body.map((b) => <p key={b}>{b}</p>)}
                </div>
              ))}
              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '20px' }}>
                {page.highlights.map((h) => (
                  <li key={h} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                    <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} aria-hidden="true" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <Image src={page.image} alt={page.imageAlt} width={1200} height={800} sizes="(max-width: 768px) 100vw, 50vw" style={{ width: '100%', height: 'auto', border: '1px solid #232B32' }} />
            </div>
          </div>
        </div>
      </section>

      {vehicles.length > 0 && (
        <section className="section tone-gray" aria-labelledby="svc-fleet-title">
          <div className="container">
            <span className="eyebrow">Chauffeur-driven fleet</span>
            <h2 id="svc-fleet-title" style={{ marginBottom: '24px' }}>Vehicles for this service</h2>
            <div className="grid-3">
              {vehicles.map((v) => <VehicleCard key={v.id} vehicle={v} />)}
            </div>
            <p style={{ marginTop: '24px' }}><Link href="/our-fleet" style={{ color: 'var(--t-accent)' }}>Explore the whole fleet</Link></p>
          </div>
        </section>
      )}

      <ServiceExtras faqs={page.faqs} topic={page.topic} />
    </>
  );
}
