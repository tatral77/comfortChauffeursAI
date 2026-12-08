import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Phone, Mail, MapPin, Clock, Shield, MessageCircle } from 'lucide-react';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { CookieSettingsLink } from './CookieConsent';
import { AppBadges } from './AppBadges';
import { LEGAL_DETAILS, SOCIAL_LINKS, whatsappUrl } from '../lib/siteConfig';

export const Footer: React.FC = () => {
  return (
    <footer
      style={{
        backgroundColor: '#0A0D10',
        borderTop: '1px solid #1E262E',
        color: '#94A3B8',
        paddingTop: '64px',
        paddingBottom: '32px'
      }}
    >
      <div className="container">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))',
            gap: '40px',
            marginBottom: '48px'
          }}
        >
          {/* Col 1: About & Logo */}
          <div>
            <Link href="/" style={{ display: 'inline-block', marginBottom: '20px' }}>
              <Image
                src="/images/logo.png"
                alt="Comfort Chauffeurs"
                width={192}
                height={44}
                style={{ height: '44px', width: 'auto' }}
              />
            </Link>
            <p style={{ fontSize: '0.92rem', lineHeight: '1.7', color: '#94A3B8', marginBottom: '16px' }}>
              London&apos;s premier chauffeuring service. Delivering executive travel, seamless airport transfers,
              wedding elegance, and bespoke journeys with unwavering punctuality and discretion.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-gold)', fontSize: '0.85rem' }}>
              <Shield size={16} />
              <span>Insured vehicles</span>
            </div>
          </div>

          {/* Col 2: Services */}
          <div>
            <h4 style={{ color: '#FFFFFF', fontSize: '1.15rem', marginBottom: '20px', borderBottom: '1px solid rgba(215, 182, 93, 0.3)', paddingBottom: '8px' }}>
              Our Services
            </h4>
            <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.92rem' }}>
              <li>
                <Link href="/services/airport-transfers">Airport Transfers (Heathrow, Gatwick, Luton, Stansted)</Link>
              </li>
              <li>
                <Link href="/airports">Airports: Heathrow, Gatwick, Stansted, Luton</Link>
              </li>
              <li>
                <Link href="/services/hourly-hire">Hourly & Daily Hire</Link>
              </li>
              <li>
                <Link href="/services/business-travel">Corporate & Business Travel</Link>
              </li>
              <li>
                <Link href="/services/weddings">Weddings & Special Celebrations</Link>
              </li>
              <li>
                <Link href="/services/events">VIP & Event Chauffeuring</Link>
              </li>
              <li>
                <Link href="/services/airport-meet-and-greet">Airport Meet & Greet</Link>
              </li>
              <li>
                <Link href="/services/executive-chauffeur">Executive Chauffeur</Link>
              </li>
              <li>
                <Link href="/services/corporate-accounts">Corporate Accounts</Link>
              </li>
              <li>
                <Link href="/services">All Services Overview</Link>
              </li>
            </ul>
          </div>

          {/* Col 3: Quick Links */}
          <div>
            <h4 style={{ color: '#FFFFFF', fontSize: '1.15rem', marginBottom: '20px', borderBottom: '1px solid rgba(215, 182, 93, 0.3)', paddingBottom: '8px' }}>
              Navigation
            </h4>
            <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.92rem' }}>
              <li>
                <Link href="/about-us">About Us</Link>
              </li>
              <li>
                <Link href="/our-fleet">Our Fleet</Link>
              </li>
              <li>
                <Link href="/gallery">Gallery</Link>
              </li>
              <li>
                <Link href="/blog">Journal</Link>
              </li>
              <li>
                <Link href="/book">Book a Journey</Link>
              </li>
              <li>
                <Link href="/book/comprehensive">Event &amp; Multi-Vehicle Booking</Link>
              </li>
              <li>
                <Link href="/work-with-us">Work With Us</Link>
              </li>
              <li>
                <Link href="/contact-us">Contact Us</Link>
              </li>
              <li>
                <Link href="/terms">Terms & Conditions</Link>
              </li>
              <li>
                <Link href="/privacy">Privacy Notice</Link>
              </li>
            </ul>
          </div>

          {/* Col 4: Contact Details */}
          <div>
            <h4 style={{ color: '#FFFFFF', fontSize: '1.15rem', marginBottom: '20px', borderBottom: '1px solid rgba(215, 182, 93, 0.3)', paddingBottom: '8px' }}>
              London Office
            </h4>
            <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '0.92rem' }}>
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                <MapPin size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                <span>{BUSINESS_INFO.address}</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Phone size={18} color="var(--color-gold)" style={{ flexShrink: 0 }} />
                <a href={BUSINESS_INFO.phoneTel} style={{ color: '#FFFFFF' }}>{BUSINESS_INFO.phone}</a>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Mail size={18} color="var(--color-gold)" style={{ flexShrink: 0 }} />
                <a href={BUSINESS_INFO.emailMailto} style={{ color: '#FFFFFF' }}>{BUSINESS_INFO.email}</a>
              </li>
              {whatsappUrl() && (
                <li style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <MessageCircle size={18} color="var(--color-gold)" style={{ flexShrink: 0 }} aria-hidden="true" />
                  <a href={whatsappUrl() as string} target="_blank" rel="noopener noreferrer" style={{ color: '#FFFFFF' }}>
                    Message us on WhatsApp
                  </a>
                </li>
              )}
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                <Clock size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                <span>{BUSINESS_INFO.operatingHours}</span>
              </li>
            </ul>
            <div style={{ marginTop: '22px' }}>
              <div style={{ color: '#FFFFFF', fontSize: '0.95rem', marginBottom: '10px' }}>Get the Comfort Chauffeurs app</div>
              <AppBadges />
            </div>
          </div>
        </div>

        {(LEGAL_DETAILS.companyNumber || LEGAL_DETAILS.vatNumber || LEGAL_DETAILS.tflOperatorLicence || SOCIAL_LINKS.length > 0) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '12px 24px', fontSize: '0.82rem', marginBottom: '24px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 20px' }}>
              {LEGAL_DETAILS.companyNumber && <span>Company no. {LEGAL_DETAILS.companyNumber}</span>}
              {LEGAL_DETAILS.vatNumber && <span>VAT no. {LEGAL_DETAILS.vatNumber}</span>}
              {LEGAL_DETAILS.tflOperatorLicence && <span>TfL private hire operator licence {LEGAL_DETAILS.tflOperatorLicence}</span>}
            </div>
            {SOCIAL_LINKS.length > 0 && (
              <ul style={{ listStyle: 'none', display: 'flex', gap: '16px' }} aria-label="Social media">
                {SOCIAL_LINKS.map((l) => (
                  <li key={l.label}>
                    <a href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Bottom Bar */}
        <div
          style={{
            borderTop: '1px solid #1A2229',
            paddingTop: '24px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            fontSize: '0.85rem'
          }}
        >
          <div>
            <Link href="/" style={{ color: '#FFFFFF', fontWeight: 600 }}>
              {BUSINESS_INFO.name}
            </Link>{' '}
            © All Rights Reserved - {new Date().getFullYear()}.
          </div>
          <div style={{ display: 'flex', gap: '20px' }}>
            <Link href="/terms" style={{ color: '#94A3B8' }}>
              Terms & Conditions
            </Link>
            <Link href="/privacy" style={{ color: '#94A3B8' }}>
              Privacy Notice
            </Link>
            <CookieSettingsLink />
          </div>
        </div>
      </div>
    </footer>
  );
};
