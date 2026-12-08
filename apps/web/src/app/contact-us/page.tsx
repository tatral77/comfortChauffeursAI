import React from 'react';
import type { Metadata } from 'next';
import { ContactForm } from '../../components/ContactForm';
import { Phone, Mail, MapPin, Clock, MessageCircle } from 'lucide-react';
import { MapEmbed } from '../../components/MapEmbed';
import { whatsappUrl } from '../../lib/siteConfig';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

export const metadata: Metadata = {
  title: 'Contact Us — Comfort Chauffeurs London',
  description:
    'Contact Comfort Chauffeurs London. Telephone: +44 20 3617 1118, Email: info@comfortchauffeur.com, Address: 515 Battersea Park Road, London SW11 3BN.'
};

export default function ContactUsPage() {
  const whatsapp = whatsappUrl();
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
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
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
                Tell us about your journey and our team will get back to you. For short-notice changes to a
                booking, please call us directly.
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
                    <div style={{ color: 'var(--t-muted)', fontSize: '0.85rem' }}>Office Address</div>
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

              {whatsapp && (
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="btn btn-outline-gold">
                  <MessageCircle size={18} aria-hidden="true" />
                  <span>Chat on WhatsApp</span>
                </a>
              )}
            </div>

            {/* Form Column */}
            <div>
              <ContactForm />
            </div>
          </div>
        </div>
      </section>

      <section className="section tone-gray" aria-labelledby="map-title" style={{ paddingTop: '56px', paddingBottom: '56px' }}>
        <div className="container">
          <div className="section-head" style={{ marginBottom: '28px' }}>
            <h2 id="map-title" style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)' }}>Find our office</h2>
            <p>{BUSINESS_INFO.address}</p>
          </div>
          <MapEmbed address={BUSINESS_INFO.address} />
        </div>
      </section>
    </>
  );
}
