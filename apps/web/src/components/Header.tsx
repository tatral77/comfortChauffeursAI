'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Phone, Menu, X, Calendar, User, ChevronDown } from 'lucide-react';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { getStoredUser, syncSession } from '../lib/auth';

const NAV_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/about-us', label: 'About Us' },
  { href: '/services', label: 'Services' },
  { href: '/our-fleet', label: 'Our Fleet' },
  { href: '/gallery', label: 'Gallery' },
  { href: '/blog', label: 'Journal' },
  { href: '/contact-us', label: 'Contact Us' }
];

const SERVICE_LINKS = [
  { href: '/services/airport-transfers', label: 'Airport Transfers' },
  { href: '/services/hourly-hire', label: 'Hourly Hire' },
  { href: '/services/business-travel', label: 'Business Travel' },
  { href: '/services/weddings', label: 'Weddings' },
  { href: '/services/events', label: 'Events' },
  { href: '/services/airport-meet-and-greet', label: 'Airport Meet & Greet' },
  { href: '/services/executive-chauffeur', label: 'Executive Chauffeur' },
  { href: '/services/corporate-accounts', label: 'Corporate Accounts' },
  { href: '/book/comprehensive', label: 'Event & Multi-Vehicle Booking' },
  { href: '/services', label: 'All Services' }
];

const navLinkStyle = (isActive: boolean): React.CSSProperties => ({
  fontFamily: 'var(--font-serif)',
  fontSize: '0.94rem',
  letterSpacing: '0.025em',
  whiteSpace: 'nowrap',
  color: isActive ? 'var(--color-gold)' : '#FFFFFF',
  borderBottom: isActive ? '2px solid var(--color-gold)' : '2px solid transparent',
  padding: '6px 2px',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  flexShrink: 0,
  transition: 'color 0.2s, border-color 0.2s'
});

export const Header: React.FC = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  // The Services menu opens when it is clicked and closes on a choice, a click elsewhere, Escape or a page change.
  const [servicesOpen, setServicesOpen] = useState(false);
  const servicesRef = useRef<HTMLDivElement>(null);
  const closeServices = () => setServicesOpen(false);
  useEffect(() => { setServicesOpen(false); }, [pathname]);
  useEffect(() => {
    if (!servicesOpen) return;
    const onDown = (e: MouseEvent) => { if (servicesRef.current && !servicesRef.current.contains(e.target as Node)) setServicesOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setServicesOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [servicesOpen]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  // Signed in? Then the portal bar under this header carries the account details, so no sign-in button here.
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    const refresh = () => setSignedIn(!!getStoredUser());
    refresh();
    syncSession().then((u) => setSignedIn(!!u));
    window.addEventListener('cc-auth-change', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('cc-auth-change', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  return (
    <header
      className={`site-header${scrolled ? ' is-scrolled' : ''}`}
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 100,
        backgroundColor: 'rgba(14, 18, 21, 0.96)',
        backdropFilter: 'blur(8px)',
        borderBottom: '1px dashed rgba(215, 182, 93, 0.35)'
      }}
    >
      <div className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 'var(--header-height)' }}>
        {/* Brand Logo */}
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }} aria-label="Comfort Chauffeurs Home">
          <Image
            src="/images/logo.png"
            alt="Comfort Chauffeurs"
            width={201}
            height={46}
            priority
            className="header-logo-img"
            style={{ height: '46px', width: 'auto', objectFit: 'contain' }}
          />
        </Link>

        {/* Desktop Navigation */}
        <nav
          aria-label="Main Navigation"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 'clamp(12px, 1.6vw, 24px)',
            flexShrink: 0
          }}
          className="desktop-nav"
        >
          {NAV_LINKS.map((link) => {
            const isActive = pathname === link.href || (link.href !== '/' && pathname?.startsWith(link.href));
            if (link.href === '/services') {
              return (
                <div className="nav-dropdown" key={link.href} ref={servicesRef} data-open={servicesOpen ? 'true' : undefined}>
                  <button
                    type="button"
                    className="main-nav-link"
                    style={{ ...navLinkStyle(isActive), background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none', cursor: 'pointer' }}
                    aria-haspopup="true"
                    aria-expanded={servicesOpen}
                    onClick={() => setServicesOpen((o) => !o)}
                  >
                    {link.label}
                    <ChevronDown size={14} aria-hidden="true" style={{ transition: 'transform 0.2s', transform: servicesOpen ? 'rotate(180deg)' : 'none' }} />
                  </button>
                  <ul className="nav-dropdown-menu" aria-label="Services">
                    {SERVICE_LINKS.map((sl) => (
                      <li key={sl.href}>
                        <Link href={sl.href} onClick={closeServices}>{sl.label}</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            }
            return (
              <Link
                key={link.href}
                href={link.href}
                className="main-nav-link"
                style={{
                  fontFamily: 'var(--font-serif)',
                  fontSize: '0.94rem',
                  letterSpacing: '0.025em',
                  whiteSpace: 'nowrap',
                  color: isActive ? 'var(--color-gold)' : '#FFFFFF',
                  borderBottom: isActive ? '2px solid var(--color-gold)' : '2px solid transparent',
                  padding: '6px 2px',
                  display: 'inline-block',
                  flexShrink: 0,
                  transition: 'color 0.2s, border-color 0.2s'
                }}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Right CTA / Phone */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexShrink: 0 }} className="header-actions">
          <a
            href={BUSINESS_INFO.phoneTel}
            title={`Call Comfort Chauffeurs: ${BUSINESS_INFO.phone}`}
            aria-label={`Call ${BUSINESS_INFO.phone}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontFamily: 'var(--font-serif)',
              fontSize: '0.92rem',
              color: '#FFFFFF',
              whiteSpace: 'nowrap',
              textDecoration: 'none'
            }}
            className="phone-link"
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                backgroundColor: 'rgba(215, 182, 93, 0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid rgba(215, 182, 93, 0.3)'
              }}
            >
              <Phone size={14} color="var(--color-gold)" />
            </div>
            <span className="phone-number-text" style={{ whiteSpace: 'nowrap' }}>{BUSINESS_INFO.phone}</span>
          </a>

          {!signedIn && (
            <Link
              href="/auth/login"
              className="client-portal-link"
              aria-label="Sign in to the client portal"
              title="Client portal sign in"
              style={{
                width: '40px',
                height: '40px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--color-gold)',
                border: '1px solid var(--color-gold-border)',
                flexShrink: 0
              }}
            >
              <User size={18} aria-hidden="true" />
            </Link>
          )}

          <Link
            href="/book"
            className="btn btn-primary header-book-btn"
            style={{
              padding: '8px 18px',
              fontSize: '0.84rem',
              whiteSpace: 'nowrap',
              flexShrink: 0
            }}
          >
            <Calendar size={14} />
            <span>Book Now</span>
          </Link>

          {/* Mobile Hamburger Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label={mobileMenuOpen ? 'Close Navigation Menu' : 'Open Navigation Menu'}
            aria-expanded={mobileMenuOpen}
            className="mobile-menu-btn"
            style={{
              background: 'transparent',
              border: '1px solid var(--color-gold-border)',
              color: 'var(--color-gold)',
              padding: '8px',
              cursor: 'pointer',
              display: 'none'
            }}
          >
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'var(--header-height)',
            left: 0,
            right: 0,
            backgroundColor: 'rgba(14, 18, 21, 0.98)',
            backdropFilter: 'blur(16px)',
            borderBottom: '2px solid var(--color-gold)',
            padding: '24px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            boxShadow: '0 20px 30px rgba(0,0,0,0.85)'
          }}
        >
          {/* Quick Primary Booking Button on Mobile */}
          <Link
            href="/book"
            className="btn btn-primary"
            onClick={() => setMobileMenuOpen(false)}
            style={{
              textAlign: 'center',
              padding: '12px 18px',
              fontSize: '0.95rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              whiteSpace: 'nowrap',
              marginBottom: '4px'
            }}
          >
            <Calendar size={16} />
            <span>Book a Luxury Journey</span>
          </Link>
          <Link
            href="/book/comprehensive"
            onClick={() => setMobileMenuOpen(false)}
            style={{ textAlign: 'center', padding: '11px 18px', fontSize: '0.9rem', border: '1px solid var(--color-gold)', color: 'var(--color-gold)', fontFamily: 'var(--font-serif)', marginBottom: '4px' }}
          >
            Event &amp; Multi-Vehicle Booking
          </Link>

          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileMenuOpen(false)}
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '1.15rem',
                color: pathname === link.href ? 'var(--color-gold)' : '#FFFFFF',
                padding: '10px 0',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                whiteSpace: 'nowrap'
              }}
            >
              {link.label}
            </Link>
          ))}
          <div style={{ paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <a
              href={BUSINESS_INFO.phoneTel}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: 'var(--color-gold)',
                fontSize: '1.05rem',
                fontFamily: 'var(--font-serif)',
                whiteSpace: 'nowrap'
              }}
            >
              <Phone size={18} />
              <span>{BUSINESS_INFO.phone}</span>
            </a>
            {!signedIn && (
              <Link
                href="/auth/login"
                onClick={() => setMobileMenuOpen(false)}
                style={{
                  textAlign: 'center',
                  padding: '10px',
                  border: '1px solid var(--color-gold)',
                  color: 'var(--color-gold)',
                  fontFamily: 'var(--font-serif)',
                  textDecoration: 'none',
                  whiteSpace: 'nowrap'
                }}
              >
                Client & Staff Portal
              </Link>
            )}
            <Link
              href="/book"
              className="btn btn-primary"
              onClick={() => setMobileMenuOpen(false)}
              style={{ textAlign: 'center', marginTop: '4px', whiteSpace: 'nowrap' }}
            >
              Book a Journey
            </Link>
          </div>
        </div>
      )}

      <style jsx>{`
        @media (max-width: 1220px) {
          :global(.phone-number-text) {
            display: none !important;
          }
        }
        @media (max-width: 1040px) {
          :global(.desktop-nav) {
            display: none !important;
          }
          :global(.phone-link) {
            display: none !important;
          }
          :global(.client-portal-link) {
            display: none !important;
          }
          :global(.mobile-menu-btn) {
            display: block !important;
          }
        }
        @media (max-width: 640px) {
          :global(.header-book-btn) {
            display: none !important;
          }
          :global(.header-logo-img) {
            height: 36px !important;
            max-width: 180px !important;
          }
        }
      `}</style>
    </header>
  );
};
