import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { ARTICLES } from '../../lib/articles';

export const metadata: Metadata = {
  title: 'Journal — Chauffeur Travel Guides and News',
  description: 'Practical guides from Comfort Chauffeurs: planning airport transfers, wedding cars, events and business travel in London.',
  alternates: { canonical: '/blog' }
};

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export default function BlogPage() {
  const articles = [...ARTICLES].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <section style={{ padding: '80px 0 60px 0', backgroundColor: '#0E1215', borderBottom: '1px solid #1E262E', textAlign: 'center' }}>
        <div className="container">
          <span className="eyebrow">Journal</span>
          <h1 style={{ marginBottom: '16px' }}>Guides and news</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: '#94A3B8', fontSize: '1.1rem' }}>
            Practical advice for travelling in London with a chauffeur.
          </p>
        </div>
      </section>

      <section className="section tone-white public-light">
        <div className="container">
          <div className="grid-3">
            {articles.map((a) => (
              <article key={a.slug} className="luxury-card" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <Link href={`/blog/${a.slug}`} aria-label={a.title}>
                  <Image src={a.image} alt="" width={800} height={500} sizes="(max-width: 768px) 100vw, 33vw" style={{ width: '100%', height: 'auto' }} />
                </Link>
                <div style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '10px', flexGrow: 1 }}>
                  <time dateTime={a.date} style={{ fontSize: '0.78rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--t-muted)' }}>{fmt(a.date)}</time>
                  <h2 style={{ fontSize: '1.25rem', margin: 0 }}><Link href={`/blog/${a.slug}`}>{a.title}</Link></h2>
                  <p style={{ margin: 0, fontSize: '0.95rem' }}>{a.description}</p>
                  <Link href={`/blog/${a.slug}`} style={{ marginTop: 'auto', color: 'var(--t-accent)', fontWeight: 700 }}>Read article</Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
