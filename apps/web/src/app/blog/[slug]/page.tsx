import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { ARTICLES, getArticle } from '../../../lib/articles';
import { CtaPair } from '../../../components/ServiceSections';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

interface Props {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return ARTICLES.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const a = getArticle(slug);
  if (!a) return {};
  return {
    title: a.title,
    description: a.description,
    alternates: { canonical: `/blog/${a.slug}` },
    openGraph: { type: 'article', title: a.title, description: a.description, publishedTime: a.date, images: [a.image] }
  };
}

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const a = getArticle(slug);
  if (!a) notFound();

  const site = 'https://comfortchauffeur.com';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.title,
    description: a.description,
    datePublished: a.date,
    image: `${site}${a.image}`,
    author: { '@type': 'Organization', name: BUSINESS_INFO.name },
    publisher: { '@type': 'Organization', name: BUSINESS_INFO.name },
    mainEntityOfPage: `${site}/blog/${a.slug}`
  };
  const more = ARTICLES.filter((x) => x.slug !== a.slug).slice(0, 3);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <section style={{ padding: '70px 0 50px 0', backgroundColor: '#0E1215', borderBottom: '1px solid #1E262E', textAlign: 'center' }}>
        <div className="container" style={{ maxWidth: '820px' }}>
          <Link href="/blog" className="eyebrow">Journal</Link>
          <h1 style={{ marginBottom: '14px' }}>{a.title}</h1>
          <p style={{ color: '#94A3B8' }}><time dateTime={a.date}>{fmt(a.date)}</time> · {a.readMinutes} min read</p>
        </div>
      </section>

      <article className="section tone-white public-light">
        <div className="container svc-prose" style={{ maxWidth: '760px' }}>
          <Image src={a.image} alt="" width={1200} height={700} sizes="(max-width: 800px) 100vw, 760px" style={{ width: '100%', height: 'auto', marginBottom: '28px' }} priority />
          {a.body.map((line) =>
            line.startsWith('## ') ? <h2 key={line} style={{ fontSize: '1.45rem', marginTop: '28px' }}>{line.slice(3)}</h2> : <p key={line}>{line}</p>
          )}
          <p style={{ marginTop: '28px' }}>
            Related: <Link href={a.related.href} style={{ color: 'var(--t-accent)', fontWeight: 700 }}>{a.related.label}</Link>
          </p>
        </div>
      </article>

      <section className="section tone-gray" style={{ textAlign: 'center' }}>
        <div className="container">
          <h2 style={{ marginBottom: '12px' }}>Plan your journey with us</h2>
          <p style={{ maxWidth: '560px', margin: '0 auto 24px' }}>Book online, or send us your plans and we will come back to you with a price.</p>
          <CtaPair center />
        </div>
      </section>

      {more.length > 0 && (
        <section className="section tone-white" aria-labelledby="more-title">
          <div className="container">
            <h2 id="more-title" style={{ marginBottom: '20px' }}>More from the journal</h2>
            <ul style={{ listStyle: 'none', display: 'grid', gap: '12px', padding: 0 }}>
              {more.map((m) => (
                <li key={m.slug}><Link href={`/blog/${m.slug}`} style={{ color: 'var(--t-accent)', fontWeight: 700 }}>{m.title}</Link></li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
