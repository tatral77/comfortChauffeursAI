import React from 'react';
import Link from 'next/link';
import { UserCheck, Car, Clock, Wrench, ClipboardList, BadgePoundSterling, Plane, Headset, ArrowRight } from 'lucide-react';
import { SiteStat, Testimonial, Vehicle } from '@comfort-chauffeurs/contracts';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { money } from '../lib/siteConfig';
import type { GoogleReviewsData } from '../lib/api';

/**
 * Home page sections. All copy is limited to facts in the owner's source site and approved
 * content notes. Do NOT add awards, ratings, journey counts or licence claims here until the
 * owner has supplied evidence.
 */

const VALUES = [
  { icon: UserCheck, label: 'Professional chauffeurs' },
  { icon: Car, label: 'Luxury vehicles' },
  { icon: Clock, label: 'Punctual service' },
  { icon: Wrench, label: 'Well-maintained vehicles' }
];

export const ValueStrip: React.FC = () => (
  <section className="value-strip tone-white" aria-label="What you can expect">
    <ul className="container value-strip-list">
      {VALUES.map(({ icon: Icon, label }) => (
        <li key={label}>
          <Icon size={20} aria-hidden="true" />
          <span>{label}</span>
        </li>
      ))}
    </ul>
  </section>
);

const WHY = [
  {
    icon: ClipboardList,
    title: 'Everything in one request',
    text: 'Tell us your addresses, passengers, luggage and flight details once. Our team reviews it and confirms availability with you.'
  },
  {
    icon: BadgePoundSterling,
    title: 'Published reference rates',
    text: 'Hourly, day and airport rates are shown for every vehicle. Rates are subject to VAT, parking and drop-off charges.'
  },
  {
    icon: Plane,
    title: 'Airport transfers',
    text: 'Heathrow, Gatwick, Stansted and Luton pickups and drop-offs, with your landing time and pickup time kept separate.'
  },
  {
    icon: Headset,
    title: 'A team you can speak to',
    text: `${BUSINESS_INFO.operatingHours} For several vehicles or a detailed itinerary, contact us directly.`
  }
];

export const WhyChooseUs: React.FC = () => (
  <section className="section tone-gray" aria-labelledby="why-title">
    <div className="container">
      <div style={{ textAlign: 'center', marginBottom: '48px' }}>
        <span className="badge-gold" style={{ marginBottom: '12px' }}>Why Comfort Chauffeurs</span>
        <h2 id="why-title" style={{ marginBottom: '12px' }}>Travel in comfort, arrive on time</h2>
      </div>
      <div className="why-grid">
        {WHY.map(({ icon: Icon, title, text }) => (
          <div key={title} className="why-card">
            <Icon size={28} aria-hidden="true" color="var(--t-accent)" />
            <h3>{title}</h3>
            <p>{text}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

export const PriceGuide: React.FC<{ vehicles: Vehicle[] }> = ({ vehicles }) => (
  <section className="section tone-white" aria-labelledby="rates-title" id="rates">
    <div className="container">
      <div style={{ textAlign: 'center', marginBottom: '40px' }}>
        <span className="badge-gold" style={{ marginBottom: '12px' }}>Reference rates</span>
        <h2 id="rates-title" style={{ marginBottom: '12px' }}>Central London price guide</h2>
        <p className="t-muted" style={{ maxWidth: '680px', margin: '0 auto' }}>
          Published reference rates per vehicle. Your confirmed price is provided by our team when we
          confirm your booking.
        </p>
      </div>

      <div className="rates-table-wrap">
        <table className="rates-table">
          <caption className="sr-only">Reference hourly, day and Heathrow to Mayfair rates by vehicle</caption>
          <thead>
            <tr>
              <th scope="col">Vehicle</th>
              <th scope="col">Hourly (min. {vehicles[0]?.publishedMinHours ?? 6} hrs)</th>
              <th scope="col">10-hour day</th>
              <th scope="col">Heathrow to Mayfair</th>
              <th scope="col"><span className="sr-only">Book</span></th>
            </tr>
          </thead>
          <tbody>
            {vehicles.map((v) => (
              <tr key={v.slug}>
                <th scope="row" data-label="Vehicle">{v.displayName}</th>
                <td data-label="Hourly">{money(v.publishedHourlyRatePence)}</td>
                <td data-label="10-hour day">{money(v.priceSchedule.tenHourDayPence)}</td>
                <td data-label="Heathrow to Mayfair">{money(v.priceSchedule.airportTransfersToMayfair.lhrPence)} + car park</td>
                <td>
                  <Link href={`/book?vehicle=${v.slug}`} className="btn btn-primary rates-book">
                    Book<span className="sr-only"> {v.displayName}</span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="rates-note">
        All prices are subject to VAT, car park and drop-off charges. The hourly minimum applies to hourly hire,
        not to fixed airport transfers.{' '}
        <Link href="/our-fleet" className="link-accent">
          Full price schedules <ArrowRight size={14} style={{ verticalAlign: 'middle' }} aria-hidden="true" />
        </Link>
      </p>
    </div>
  </section>
);

/** FAQ content is exported so the page can also emit FAQPage structured data from the same source. */
export const FAQS: Array<{ q: string; a: string }> = [
  {
    q: 'How do I book a chauffeur?',
    a: 'Choose a vehicle, enter your journey details and send your request. Your request has been received once you see your reference. Your booking is subject to availability and confirmation by Comfort Chauffeurs.'
  },
  {
    q: 'Is my booking confirmed straight away?',
    a: 'No. Online requests are reviewed by our team, who confirm availability and price with you. Until then it is a request, not a confirmed reservation.'
  },
  {
    q: 'Which airports do you serve?',
    a: 'We take requests for Heathrow (LHR), Gatwick, Stansted and Luton, and you can name another airport in your request.'
  },
  {
    q: 'What does the hourly minimum mean?',
    a: 'Hourly hire has a minimum number of hours, shown for each vehicle. The minimum applies to hourly hire, not to fixed airport transfer requests.'
  },
  {
    q: 'What is included in the prices shown?',
    a: 'The prices shown are reference rates. They are subject to VAT, car park and drop-off charges, and our team will confirm the price for your journey.'
  },
  {
    q: 'Can I book more than one vehicle, or a wedding or event?',
    a: 'Yes. For several vehicles, different pickup points or a detailed itinerary, please use the Contact Us page or call us so we can plan it properly.'
  },
  {
    q: 'When can I book?',
    a: `${BUSINESS_INFO.operatingHours} Call ${BUSINESS_INFO.phone} or email ${BUSINESS_INFO.email}.`
  },
  {
    q: 'What are your cancellation and waiting-time terms?',
    a: 'These are confirmed with your booking. Please ask our team when you request your journey.'
  }
];

export const FaqSection: React.FC = () => (
  <section className="section tone-gray" aria-labelledby="faq-title" id="faq">
    <div className="container" style={{ maxWidth: '860px' }}>
      <div style={{ textAlign: 'center', marginBottom: '40px' }}>
        <span className="badge-gold" style={{ marginBottom: '12px' }}>Good to know</span>
        <h2 id="faq-title">Frequently asked questions</h2>
      </div>
      <div className="faq-list">
        {FAQS.map((f) => (
          <details key={f.q} className="faq-item">
            <summary>{f.q}</summary>
            <p>{f.a}</p>
          </details>
        ))}
      </div>
    </div>
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: FAQS.map((f) => ({
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: { '@type': 'Answer', text: f.a }
          }))
        }).replace(/</g, '\\u003c')
      }}
    />
  </section>
);

const SOURCE_NAMES: Record<string, string> = {
  google: 'Google review',
  trustpilot: 'Trustpilot review',
  tripadvisor: 'Tripadvisor review',
  email: 'Email'
};

/** Customer reviews. Renders nothing until staff have published at least one (see Admin > Reviews & Figures). */
export const TestimonialsSection: React.FC<{ items: Testimonial[] }> = ({ items }) => {
  if (items.length === 0) return null;
  return (
    <section className="section tone-gray" aria-labelledby="reviews-title" id="reviews">
      <div className="container">
        <div className="section-head">
          <span className="badge-gold" style={{ marginBottom: '12px' }}>Customer reviews</span>
          <h2 id="reviews-title">What Our Customers Say</h2>
        </div>
        <ul className="review-grid">
          {items.slice(0, 6).map((t) => (
            <li key={t.id} className="review-card">
              <span className="review-mark" aria-hidden="true">&ldquo;</span>
              {t.rating ? (
                <div className="review-stars" role="img" aria-label={`Rated ${t.rating} out of 5`}>
                  {'★'.repeat(t.rating)}
                  <span aria-hidden="true" style={{ opacity: 0.25 }}>{'★'.repeat(5 - t.rating)}</span>
                </div>
              ) : null}
              <blockquote>{t.body}</blockquote>
              <footer>
                <strong>{t.authorName}</strong>
                {t.authorDetail && <span>{t.authorDetail}</span>}
                {SOURCE_NAMES[t.source] &&
                  (t.sourceUrl ? (
                    <a href={t.sourceUrl} target="_blank" rel="noopener noreferrer" className="link-accent">
                      {SOURCE_NAMES[t.source]}
                    </a>
                  ) : (
                    <span>{SOURCE_NAMES[t.source]}</span>
                  ))}
              </footer>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

/**
 * The business's Google rating and the reviews Google returns, shown as Google gives them (none left out). Renders nothing until
 * the Google place is set up (see docs/google-reviews-setup.md). Google asks for the attribution and the link to the listing.
 */
export const GoogleReviewsSection: React.FC<{ data: GoogleReviewsData }> = ({ data }) => {
  if (!data.available || !data.rating) return null;
  const reviews = data.reviews || [];
  const stars = (n: number) => (
    <div className="review-stars" role="img" aria-label={`Rated ${n} out of 5`}>
      {'★'.repeat(Math.round(n))}
      <span aria-hidden="true" style={{ opacity: 0.25 }}>{'★'.repeat(5 - Math.round(n))}</span>
    </div>
  );
  return (
    <section className="section tone-white" aria-labelledby="google-reviews-title" id="google-reviews">
      <div className="container">
        <div className="section-head">
          <span className="badge-gold" style={{ marginBottom: '12px' }}>Reviews on Google</span>
          <h2 id="google-reviews-title">Rated {data.rating.toFixed(1)} out of 5 on Google</h2>
          {data.total ? <p>Based on {data.total.toLocaleString('en-GB')} Google review{data.total === 1 ? '' : 's'}.</p> : null}
        </div>
        {reviews.length > 0 && (
          <ul className="review-grid">
            {reviews.map((r, i) => (
              <li key={i} className="review-card">
                <span className="review-mark" aria-hidden="true">&ldquo;</span>
                {stars(r.rating)}
                <blockquote>{r.text}</blockquote>
                <footer>
                  <strong>{r.author}</strong>
                  {r.when && <span>{r.when}</span>}
                  <span>Google review</span>
                </footer>
              </li>
            ))}
          </ul>
        )}
        <p style={{ textAlign: 'center', marginTop: 24, display: 'flex', gap: 18, justifyContent: 'center', flexWrap: 'wrap' }}>
          {data.mapsUrl && <a href={data.mapsUrl} target="_blank" rel="noopener noreferrer" className="link-accent">See all reviews on Google</a>}
          {data.writeReviewUrl && <a href={data.writeReviewUrl} target="_blank" rel="noopener noreferrer" className="link-accent">Write a review</a>}
        </p>
      </div>
    </section>
  );
};

/** Gold band of headline figures. Renders nothing until staff have published at least one. */
export const StatsBand: React.FC<{ items: SiteStat[] }> = ({ items }) => {
  if (items.length === 0) return null;
  return (
    <section className="tone-gold stats-band" aria-label="Comfort Chauffeurs in numbers">
      <ul className="container stats-list">
        {items.slice(0, 4).map((s) => (
          <li key={s.id}>
            <span className="stat-value">{s.value}</span>
            <span className="stat-label">{s.label}</span>
            {s.note && <span className="stat-note">{s.note}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
};

/**
 * "Premium Chauffeuring Service": the band that follows the CEO message on the live site. Same background, headings, six
 * icon items and fleet banner as comfortchauffeur.com (icons are the live theme's own icon font, copied to /fonts).
 */
const PREMIUM_ITEMS = [
  { glyph: '', lines: ['High Safety', 'and Purity'] },
  { glyph: '', lines: ['Reasonable Rates', 'Best Service'] },
  { glyph: '', lines: ['Professional', 'Chauffeurs'] },
  { glyph: '', lines: ['Luxury Vehicles', 'Fleet'] },
  { glyph: '', lines: ['24/7', 'Service'] },
  { glyph: '', lines: ['In Time', 'Service'] }
];

export const PremiumService: React.FC = () => (
  <section className="premium-band tone-dark" aria-labelledby="premium-heading">
    <div className="premium-overlay" aria-hidden="true" />
    <div className="container premium-inner">
      <h2 id="premium-heading" className="premium-title">Premium Chauffeuring Service</h2>
      <p className="premium-sub">For people who appreciate high quality</p>

      <ul className="premium-icons">
        {PREMIUM_ITEMS.map((it) => (
          <li key={it.lines.join(' ')}>
            <i className="premium-glyph" aria-hidden="true">{it.glyph}</i>
            <span>
              {it.lines[0]}
              <br />
              {it.lines[1]}
            </span>
          </li>
        ))}
      </ul>

    </div>
    <div className="premium-stage">
      <div className="container" style={{ position: 'relative', textAlign: 'center' }}>
        <div className="premium-floor-shadow" aria-hidden="true" />
      <img
        className="premium-banner"
        loading="lazy"
        decoding="async"
        src="/images/mercedes-benz-banner.png"
        alt="Mercedes-Benz S-Class"
        width={2912}
        height={869}
      />
      </div>
    </div>
  </section>
);
