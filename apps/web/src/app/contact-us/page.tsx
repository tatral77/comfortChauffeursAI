import React from 'react';
import type { Metadata } from 'next';
import { ContactForm } from '../../components/ContactForm';
import { Phone, Mail, MapPin, Clock, ShieldCheck } from 'lucide-react';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

export const metadata: Metadata = {
  title: 'Contact Us — Comfort Chauffeurs London',
  description:
    'Contact Comfort Chauffeurs London. Telephone: +44 20 3617 1118, Email: info@comfortchauffeur.com, Address: 515 Battersea Park Rd, London SW11 8BN.'
};

export default function ContactUsPage() {
  return (
    <>
      <section
        style={{
          padding: '80px 0 60px 0',
          backgroundColor: '#0E1215',
          borderBottom: '1px solid #1E262E',
          textAlign: 'center'
        }}
      >
        <div className="container">
          <span className="badge-gold" style={{ marginBottom: '12px' }}>
            London Headquarters
          </span>
          <h1 style={{ marginBottom: '16px' }}>Contact Us</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: 'var(--t-muted)', fontSize: '1.1rem' }}>
            Get in touch with our London operations team for multi-vehicle bookings, wedding delegations, custom tours, or general enquiries.
          </p>
        </div>
      </section>

      <section className="section tone-white">
        <div className="container">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '48px',
              alignItems: 'flex-start'
            }}
          >
            {/* Contact Details Column */}
            <div>
              <span className="badge-gold" style={{ marginBottom: '12px' }}>
                Office Details
              </span>
              <h2 style={{ marginBottom: '20px' }}>We Are Here To Assist</h2>
              <p style={{ color: 'var(--t-text)', lineHeight: 1.8, fontSize: '1.05rem', marginBottom: '32px' }}>
                Our team responds to all incoming requests promptly. For urgent journeys requiring
                immediate dispatch or short-notice changes, please call our direct telephone line.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', marginBottom: '40px' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px' }}>
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      backgroundColor: 'var(--color-gold-muted)',
                      border: '1px solid var(--color-gold-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    <Phone size={20} color="var(--t-accent)" />
                  </div>
                  <div>
                    <div style={{ color: 'var(--t-muted)', fontSize: '0.85rem' }}>Direct Telephone</div>
                    <a
                      href={BUSINESS_INFO.phoneTel}
                      style={{ color: 'var(--t-heading)', fontSize: '1.15rem', fontWeight: 600, fontFamily: 'var(--font-serif)' }}
                    >
                      {BUSINESS_INFO.phone}
                    </a>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px' }}>
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      backgroundColor: 'var(--color-gold-muted)',
                      border: '1px solid var(--color-gold-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    <Mail size={20} color="var(--t-accent)" />
                  </div>
                  <div>
                    <div style={{ color: 'var(--t-muted)', fontSize: '0.85rem' }}>Email Inquiries</div>
                    <a
                      href={BUSINESS_INFO.emailMailto}
                      style={{ color: 'var(--t-heading)', fontSize: '1.1rem', fontWeight: 500 }}
                    >
                      {BUSINESS_INFO.email}
                    </a>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px' }}>
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      backgroundColor: 'var(--color-gold-muted)',
                      border: '1px solid var(--color-gold-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    <MapPin size={20} color="var(--t-accent)" />
                  </div>
                  <div>
                    <div style={{ color: 'var(--t-muted)', fontSize: '0.85rem' }}>Registered London Address</div>
                    <div style={{ color: 'var(--t-heading)', fontSize: '1rem', lineHeight: 1.6 }}>
                      {BUSINESS_INFO.address}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px' }}>
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      backgroundColor: 'var(--color-gold-muted)',
                      border: '1px solid var(--color-gold-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    <Clock size={20} color="var(--t-accent)" />
                  </div>
                  <div>
                    <div style={{ color: 'var(--t-muted)', fontSize: '0.85rem' }}>Service Hours</div>
                    <div style={{ color: 'var(--t-heading)', fontSize: '1rem' }}>
                      {BUSINESS_INFO.operatingHours}
                    </div>
                  </div>
                </div>
              </div>

              <div
                style={{
                  backgroundColor: 'var(--t-card-bg)',
                  border: '1px solid var(--t-card-line)',
                  padding: '20px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px'
                }}
              >
                <ShieldCheck size={22} color="var(--t-accent)" style={{ flexShrink: 0 }} />
                <span style={{ fontSize: '0.88rem', color: 'var(--t-muted)' }}>
                  All journeys are operated under London private hire licensing standards.
                </span>
              </div>
            </div>

            {/* Form Column */}
            <div>
              <ContactForm />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
