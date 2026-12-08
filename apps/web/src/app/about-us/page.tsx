import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Calendar } from 'lucide-react';
import { getSiteStats, getSiteValues, getTeam } from '../../lib/api';
import { StatsBand } from '../../components/HomeSections';

export const metadata: Metadata = {
  title: 'About Us — London Executive Chauffeuring',
  description:
    'Comfort Chauffeurs London provides executive travel, airport transfers, wedding and event chauffeuring with a fleet of premium Mercedes-Benz vehicles.'
};

/**
 * About page. The story below is the owner's own text. Figures, values and team members are managed in
 * Admin > Site Content and each block stays off the page until something real has been published.
 */
export default async function AboutUsPage() {
  const [stats, values, team] = await Promise.all([getSiteStats(), getSiteValues(), getTeam()]);

  return (
    <>
      <section style={{ padding: '80px 0 60px 0', backgroundColor: '#0E1215', borderBottom: '1px solid #1E262E', textAlign: 'center' }}>
        <div className="container">
          <span className="badge-gold" style={{ marginBottom: '12px' }}>Our Story</span>
          <h1 style={{ marginBottom: '16px' }}>About Comfort Chauffeurs</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: 'var(--t-muted)', fontSize: '1.1rem' }}>
            Comfort, style and reliability for business travellers, airport transfers, events and weddings across London.
          </p>
        </div>
      </section>

      <section className="section tone-white">
        <div className="container">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '48px', alignItems: 'center' }}>
            <div>
              <span className="badge-gold" style={{ marginBottom: '12px' }}>Introduction</span>
              <h2 style={{ marginBottom: '20px' }}>Excellence and Reliability in London</h2>
              <p style={{ color: 'var(--t-text)', lineHeight: 1.8, fontSize: '1.05rem', marginBottom: '20px' }}>
                With years of experience in the luxury transportation industry, our chauffeuring service in London has established
                an enviable reputation for excellence and reliability. Catering to a discerning clientele from around the world, we
                offer premium vehicles to meet your requirements, ensuring an unparalleled travel experience.
              </p>
              <p className="t-muted" style={{ lineHeight: 1.8, marginBottom: '24px' }}>
                Whether you are attending a business meeting, arriving on an international flight, or celebrating your wedding, our
                professional chauffeurs aim to get you to your destination relaxed and on time.
              </p>
              <p className="t-muted" style={{ lineHeight: 1.8, marginBottom: '32px' }}>
                Experience the convenience and sophistication of our bespoke chauffeuring services, tailored to your journey.
              </p>
              <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                <Link href="/book" className="btn btn-primary">
                  <Calendar size={16} />
                  <span>Book a Journey</span>
                </Link>
                <Link href="/our-fleet" className="btn btn-outline">
                  <span>View Our Fleet</span>
                </Link>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <img loading="lazy" decoding="async" src="/images/about/chauffeurs-1.jpg" alt="Comfort Chauffeurs chauffeurs with a vehicle" style={{ width: '100%', height: 'auto', border: '1px solid var(--t-card-line)' }} />
              <img loading="lazy" decoding="async" src="/images/about/chauffeurs-2.jpg" alt="A Comfort Chauffeurs executive vehicle" style={{ width: '100%', height: 'auto', border: '1px solid var(--t-card-line)' }} />
            </div>
          </div>
        </div>
      </section>

      <StatsBand items={stats} />

      {values.length > 0 && (
        <section className="section tone-gray" aria-labelledby="values-title">
          <div className="container">
            <div className="section-head">
              <span className="badge-gold" style={{ marginBottom: '12px' }}>What we stand for</span>
              <h2 id="values-title">Our Values</h2>
            </div>
            <ul className="values-grid">
              {values.map((v) => (
                <li key={v.id} className="luxury-card" style={{ padding: '28px' }}>
                  <h3 style={{ fontSize: '1.25rem', marginBottom: '10px' }}>{v.title}</h3>
                  <p className="t-muted" style={{ fontSize: '0.95rem', lineHeight: 1.7, marginBottom: 0 }}>{v.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {team.length > 0 && (
        <section className="section tone-white" aria-labelledby="team-title">
          <div className="container">
            <div className="section-head">
              <span className="badge-gold" style={{ marginBottom: '12px' }}>The people behind your journey</span>
              <h2 id="team-title">Our Team</h2>
            </div>
            <ul className="team-grid">
              {team.map((m) => (
                <li key={m.id} className="team-card">
                  {m.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.photoUrl} alt={`${m.name}${m.roleTitle ? `, ${m.roleTitle}` : ''}`} loading="lazy" decoding="async" />
                  ) : (
                    <div className="team-photo-empty" aria-hidden="true">{m.name.charAt(0)}</div>
                  )}
                  <h3>{m.name}</h3>
                  {m.roleTitle && <div className="team-role">{m.roleTitle}</div>}
                  {m.bio && <p>{m.bio}</p>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="tone-dark" style={{ padding: '64px 0', textAlign: 'center', backgroundColor: '#0A0D10', borderTop: '1px solid #1E262E' }}>
        <div className="container">
          <h2 style={{ marginBottom: '16px' }}>Ready to travel with us?</h2>
          <p className="t-muted" style={{ maxWidth: '560px', margin: '0 auto 28px' }}>
            Send your journey details online, or talk to our team about a bespoke itinerary.
          </p>
          <div style={{ display: 'flex', gap: '16px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link href="/book" className="btn btn-primary"><Calendar size={18} /><span>Book Online</span></Link>
            <Link href="/contact-us" className="btn btn-outline"><span>Contact Us</span></Link>
          </div>
        </div>
      </section>
    </>
  );
}
