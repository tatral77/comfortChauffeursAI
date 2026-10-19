'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Phone, MessageCircle, Calendar } from 'lucide-react';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { whatsappUrl } from '../lib/siteConfig';

const STAFF_AREAS = ['/admin', '/chauffeur', '/external-chauffeur', '/partner-company'];

/** Sticky Call · WhatsApp · Book bar for phones (hidden from 768px up by CSS). */
export const MobileCtaBar: React.FC = () => {
  const pathname = usePathname() || '';
  // Staff and driver workspaces are not public pages: the Call / Book bar would cover their controls.
  if (STAFF_AREAS.some((a) => pathname === a || pathname.startsWith(`${a}/`))) return null;
  const wa = whatsappUrl();
  return (
    <nav className="mobile-cta-bar" aria-label="Quick contact">
      <a href={BUSINESS_INFO.phoneTel} className="mobile-cta-item">
        <Phone size={18} aria-hidden="true" />
        <span>Call</span>
      </a>
      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" className="mobile-cta-item">
          <MessageCircle size={18} aria-hidden="true" />
          <span>WhatsApp</span>
        </a>
      )}
      <Link href="/book" className="mobile-cta-item mobile-cta-primary">
        <Calendar size={18} aria-hidden="true" />
        <span>Book now</span>
      </Link>
    </nav>
  );
};
