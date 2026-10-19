'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { whatsappUrl } from '../lib/siteConfig';

const STAFF_AREAS = ['/admin', '/chauffeur', '/external-chauffeur', '/partner-company'];

/** Floating click-to-chat button. Renders nothing until the owner configures a WhatsApp number. */
export const WhatsAppButton: React.FC = () => {
  const pathname = usePathname() || '';
  const href = whatsappUrl();
  if (!href || STAFF_AREAS.some((a) => pathname === a || pathname.startsWith(`${a}/`))) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="whatsapp-fab"
      aria-label="Chat with Comfort Chauffeurs on WhatsApp (opens in a new tab)"
    >
      <MessageCircle size={26} aria-hidden="true" />
    </a>
  );
};
