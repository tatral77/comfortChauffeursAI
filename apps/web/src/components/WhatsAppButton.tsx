import React from 'react';
import { MessageCircle } from 'lucide-react';
import { whatsappUrl } from '../lib/siteConfig';

/** Floating click-to-chat button. Renders nothing until the owner configures a WhatsApp number. */
export const WhatsAppButton: React.FC = () => {
  const href = whatsappUrl();
  if (!href) return null;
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
