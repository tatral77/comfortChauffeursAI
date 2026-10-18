import React from 'react';
import Link from 'next/link';
import { Phone, Mail, MapPin, Clock, Shield } from 'lucide-react';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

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
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '40px',
            marginBottom: '48px'
          }}
        >
          {/* Col 1: About & Logo */}
          <div>
            <Link href="/" style={{ display: 'inline-block', marginBottom: '20px' }}>
              <img
                src="/images/logo.png"
                alt="Comfort Chauffeurs"
                style={{ height: '44px', width: 'auto' }}
              />
            </Link>
            <p style={{ fontSize: '0.92rem', lineHeight: '1.7', color: '#94A3B8', marginBottom: '16px' }}>
              London&apos;s premier chauffeuring service. Delivering executive travel, seamless airport transfers,
              wedding elegance, and bespoke journeys with unwavering punctuality and discretion.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-gold)', fontSize: '0.85rem' }}>
              <Shield size={16} />
              <span>Fully Licensed & Insured Chauffeur Service</span>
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
                <Link href="/services/business-travel">Corporate & Business Travel</Link>
              </li>
              <li>
                <Link href="/services/weddings">Weddings & Special Celebrations</Link>
              </li>
              <li>
                <Link href="/services/events">VIP & Event Chauffeuring</Link>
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
                <Link href="/book">Book a Journey</Link>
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
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                <Clock size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} />
                <span>{BUSINESS_INFO.operatingHours}</span>
              </li>
            </ul>
          </div>
        </div>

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
            © All Rights Reserved - 2026.
          </div>
          <div style={{ display: 'flex', gap: '20px' }}>
            <Link href="/terms" style={{ color: '#94A3B8' }}>
              Terms & Conditions
            </Link>
            <Link href="/privacy" style={{ color: '#94A3B8' }}>
              Privacy Notice
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};
