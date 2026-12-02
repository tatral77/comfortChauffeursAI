import React from 'react';
import Link from 'next/link';
import { Calendar, Check, MessageSquare } from 'lucide-react';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { StatsBand } from './HomeSections';
import { getSiteStats } from '../lib/api';
import { TRUSTED_BY } from '../lib/siteConfig';

export interface Faq { q: string; a: string }

/** "Book online" and "Request a quote" side by side: the customer picks how they want to proceed. */
export const CtaPair: React.FC<{ bookHref?: string; bookLabel?: string; topic?: string; center?: boolean }> = ({ bookHref = '/book', bookLabel = 'Book online', topic, center }) => (
  <div className="cta-row cta-stack" style={center ? { justifyContent: 'center' } : undefined}>
    <Link href={bookHref} className="btn btn-primary">
      <Calendar size={16} />
      <span>{bookLabel}</span>
    </Link>
    <Link href={topic ? `/contact-us?topic=${encodeURIComponent(topic)}` : '/contact-us'} className="btn btn-outline-gold">
      <MessageSquare size={16} />
      <span>Request a quote</span>
    </Link>
  </div>
);

const INCLUDED = [
  { t: 'A professional chauffeur', d: 'Experienced, courteous and discreet, with London route knowledge.' },
  { t: 'Insured, well-maintained vehicles', d: 'Every vehicle is insured and kept in excellent condition.' },
  { t: 'Journey details recorded', d: 'Pickup times, addresses and flight details are stored with your booking.' },
  { t: 'Rates confirmed before you travel', d: 'Reference rates are published; our team confirms the price for your journey.' },
  { t: 'Support by phone and email', d: `${BUSINESS_INFO.operatingHours} Call ${BUSINESS_INFO.phone}.` }
];

export const WhatsIncluded: React.FC<{ title?: string; intro?: string }> = ({ title = 'What is included with every booking', intro }) => (
  <section className="section tone-gray" aria-labelledby="included-title">
    <div className="container">
      <span className="eyebrow">Service standard</span>
      <h2 id="included-title" style={{ marginBottom: '12px' }}>{title}</h2>
      {intro && <p style={{ maxWidth: '680px', marginBottom: '28px' }}>{intro}</p>}
      <ul className="included-grid">
        {INCLUDED.map((i) => (
          <li key={i.t} className="luxury-card">
            <Check size={18} color="var(--t-accent)" aria-hidden="true" />
            <h3>{i.t}</h3>
            <p>{i.d}</p>
          </li>
        ))}
      </ul>
    </div>
  </section>
);

const STEPS = [
  { t: 'Send your journey details', d: 'Choose a vehicle and share the date, time, pickup, destination and any requirements, online, by phone or by email.' },
  { t: 'We confirm availability and price', d: 'Our team reviews your request and confirms availability and the price with you. Until then it is a request, not a confirmed reservation.' },
  { t: 'Meet your chauffeur', d: 'Your chauffeur arrives at the agreed place and time. For airport pickups your landing time and flight number are recorded with the booking.' },
  { t: 'Enjoy your journey', d: 'Travel in comfort. You can follow and manage the booking from your account and message your chauffeur once one is assigned.' }
];

export const HowToBook: React.FC<{ title?: string }> = ({ title = 'How to book' }) => (
  <section className="section tone-white" aria-labelledby="how-title">
    <div className="container">
      <span className="eyebrow">Simple and transparent</span>
      <h2 id="how-title" style={{ marginBottom: '28px' }}>{title}</h2>
      <ol className="steps-grid">
        {STEPS.map((s, i) => (
          <li key={s.t} className="luxury-card">
            <span className="step-no" aria-hidden="true">{i + 1}</span>
            <h3>{s.t}</h3>
            <p>{s.d}</p>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

export const FaqBlock: React.FC<{ faqs: Faq[]; title?: string }> = ({ faqs, title = 'Frequently asked questions' }) => {
  if (faqs.length === 0) return null;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
  };
  return (
    <section className="section tone-gray" aria-labelledby="svc-faq-title">
      <div className="container">
        <span className="eyebrow">FAQ</span>
        <h2 id="svc-faq-title" style={{ marginBottom: '24px' }}>{title}</h2>
        <div className="faq-list">
          {faqs.map((f) => (
            <details key={f.q} className="faq-item">
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </section>
  );
};

/** Published figures (from the admin "site stats") shown on service pages too. Renders nothing until staff publish some. */
export async function TrustStrip() {
  const stats = await getSiteStats();
  return <StatsBand items={stats} />;
}

/** "Trusted by" names. Only shown when the owner has supplied real client names (NEXT_PUBLIC_TRUSTED_BY, comma separated). */
export const TrustedBy: React.FC = () => {
  if (TRUSTED_BY.length === 0) return null;
  return (
    <section className="section tone-white trusted-by" aria-label="Trusted by">
      <div className="container">
        <span className="eyebrow">Trusted by</span>
        <ul className="trusted-list">
          {TRUSTED_BY.map((n) => <li key={n}>{n}</li>)}
        </ul>
      </div>
    </section>
  );
};

/** Everything a service page adds under its own content: figures, what is included, how to book, FAQ and a closing call to action. */
export async function ServiceExtras({ faqs, topic }: { faqs: Faq[]; topic: string }) {
  // Pages that already carry their own FAQ pass an empty list; FaqBlock then renders nothing.
  return (
    <>
      <TrustStrip />
      <WhatsIncluded />
      <HowToBook />
      <FaqBlock faqs={faqs} />
      <TrustedBy />
      <section className="section tone-white" style={{ textAlign: 'center' }}>
        <div className="container">
          <h2 style={{ marginBottom: '12px' }}>Ready to arrange your journey?</h2>
          <p style={{ maxWidth: '560px', margin: '0 auto 24px' }}>Book online, or send us your plans and we will come back to you with a price.</p>
          <CtaPair topic={topic} center />
        </div>
      </section>
    </>
  );
}
