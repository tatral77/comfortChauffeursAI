import React from 'react';
import { Mail, Phone } from 'lucide-react';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

/** Phone and email at the very top of every public page on phones and tablets (desktop shows them in the main menu bar). */
export const TopContactBar: React.FC = () => (
  <div className="top-contact" aria-label="Contact details">
    <a href={BUSINESS_INFO.emailMailto}><Mail size={14} aria-hidden="true" /><span>{BUSINESS_INFO.email}</span></a>
    <a href={BUSINESS_INFO.phoneTel}><Phone size={14} aria-hidden="true" /><span>{BUSINESS_INFO.phone}</span></a>
  </div>
);
