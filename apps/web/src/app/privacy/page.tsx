import React from 'react';
import type { Metadata } from 'next';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

export const metadata: Metadata = {
  title: 'Privacy Notice — Comfort Chauffeurs London',
  description:
    'Privacy notice for Comfort Chauffeurs London. Explaining how we process journey booking requests, contact details, and customer communications.'
};

export default function PrivacyPage() {
  return (
    <>
      <section
        style={{
          padding: '60px 0 40px 0',
          backgroundColor: '#0E1215',
          borderBottom: '1px solid #1E262E',
          textAlign: 'center'
        }}
      >
        <div className="container">
          <span className="badge-gold" style={{ marginBottom: '12px' }}>
            Data Protection
          </span>
          <h1 style={{ marginBottom: '12px' }}>Privacy Notice</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: 'var(--t-muted)', fontSize: '1rem' }}>
            How Comfort Chauffeurs protects and respects your personal travel information.
          </p>
        </div>
      </section>

      <section className="section tone-white">
        <div className="container" style={{ maxWidth: '840px' }}>
          <div
            style={{
              backgroundColor: 'var(--t-card-bg)',
              border: '1px solid var(--t-card-line)',
              padding: 'clamp(24px, 5vw, 48px)',
              lineHeight: 1.8,
              color: 'var(--t-text)'
            }}
          >
            <h2 style={{ fontSize: '1.4rem', color: 'var(--t-heading)', marginTop: '16px', marginBottom: '12px' }}>
              1. Information We Collect
            </h2>
            <p>
              When you submit a booking request or send an enquiry through our website, we collect:
            </p>
            <ul style={{ paddingLeft: '24px', marginBottom: '20px' }}>
              <li>Your full name, email address, and telephone number.</li>
              <li>Pickup and drop-off addresses, dates, and requested timings.</li>
              <li>Flight numbers, airlines, and terminal details for airport transfers.</li>
              <li>Passenger counts, luggage quantities, and special notes you provide.</li>
            </ul>

            <h2 style={{ fontSize: '1.4rem', color: 'var(--t-heading)', marginTop: '32px', marginBottom: '12px' }}>
              2. How We Use Your Information
            </h2>
            <p>
              We process your personal data solely for operational purposes:
            </p>
            <ul style={{ paddingLeft: '24px', marginBottom: '20px' }}>
              <li>To evaluate vehicle availability and issue formal booking quotations.</li>
              <li>To allocate appropriate chauffeuring vehicles and assign licensed drivers.</li>
              <li>To send transactional receipts, updates, and communications regarding your journey.</li>
              <li>We do NOT use preselected marketing consent or sell your details to third parties.</li>
            </ul>

            <h2 style={{ fontSize: '1.4rem', color: 'var(--t-heading)', marginTop: '32px', marginBottom: '12px' }}>
              3. Data Retention and Security
            </h2>
            <p>
              Your journey records are stored securely in durable, encrypted database systems protected
              by strict Row Level Security (RLS) policies. Only authorized operations personnel have
              access to customer booking records.
            </p>
            <p>
              Beyond your booking details we also hold, where relevant: journey location points while a chauffeur is on
              your trip (kept for a limited period and then deleted), messages between you, your chauffeur and our
              dispatch team about a booking, and compliance documents uploaded by chauffeurs and partner companies.
              You can ask us for a copy of your data or for it to be deleted using the contact details below.
            </p>

            <h2 style={{ fontSize: '1.4rem', color: 'var(--t-heading)', marginTop: '32px', marginBottom: '12px' }}>
              4. Cookies and Analytics
            </h2>
            <p id="cookies">
              Essential cookies keep you signed in and your booking working; they cannot be switched off. Anonymous
              analytics cookies are used only if you press Accept on the cookie banner. You can change your choice at
              any time with &ldquo;Cookie settings&rdquo; in the footer.
            </p>

            <h2 style={{ fontSize: '1.4rem', color: 'var(--t-heading)', marginTop: '32px', marginBottom: '12px' }}>
              5. Contact the Data Controller
            </h2>
            <p>
              If you have any questions or wish to exercise your rights under UK GDPR (access, rectification,
              or erasure), please contact our office:
            </p>
            <p style={{ color: 'var(--t-accent)', fontWeight: 500 }}>
              {BUSINESS_INFO.name}<br />
              {BUSINESS_INFO.address}<br />
              Email: <a href={BUSINESS_INFO.emailMailto}>{BUSINESS_INFO.email}</a><br />
              Phone: <a href={BUSINESS_INFO.phoneTel}>{BUSINESS_INFO.phone}</a>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
