import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

/**
 * Optional business details that must come from the owner, never be invented.
 * Anything left empty is simply not rendered on the site.
 */
function digits(v?: string) {
  return (v || '').replace(/[^\d]/g, '');
}

/** WhatsApp Business number in international format, digits only, e.g. 447700900123. */
export function whatsappUrl(message = 'Hello Comfort Chauffeurs, I would like to enquire about a journey.'): string | null {
  const n = digits(process.env.NEXT_PUBLIC_WHATSAPP_NUMBER);
  if (n.length < 8) return null;
  return `https://wa.me/${n}?text=${encodeURIComponent(message)}`;
}

export const LEGAL_DETAILS = {
  companyNumber: process.env.NEXT_PUBLIC_COMPANY_NUMBER || '',
  vatNumber: process.env.NEXT_PUBLIC_VAT_NUMBER || '',
  tflOperatorLicence: process.env.NEXT_PUBLIC_TFL_OPERATOR_LICENCE || ''
};

export const SOCIAL_LINKS: Array<{ label: string; href: string }> = [
  { label: 'Instagram', href: process.env.NEXT_PUBLIC_INSTAGRAM_URL || '' },
  { label: 'Facebook', href: process.env.NEXT_PUBLIC_FACEBOOK_URL || '' },
  { label: 'LinkedIn', href: process.env.NEXT_PUBLIC_LINKEDIN_URL || '' }
].filter((s) => /^https:\/\//.test(s.href));

export const SITE = BUSINESS_INFO;

export const money = (pence: number) =>
  `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** Client names for the Trusted by row. Supplied by the owner (comma separated); nothing is shown until they are. */
export const TRUSTED_BY: string[] = (process.env.NEXT_PUBLIC_TRUSTED_BY || '')
  .split(',')
  .map((n) => n.trim())
  .filter(Boolean)
  .slice(0, 12);

/** Store listings of the Comfort Chauffeurs mobile app. Until a link is set the footer shows the badge as "Coming soon". */
export const APP_LINKS = {
  ios: /^https:\/\//.test(process.env.NEXT_PUBLIC_IOS_APP_URL || '') ? (process.env.NEXT_PUBLIC_IOS_APP_URL as string) : '',
  android: /^https:\/\//.test(process.env.NEXT_PUBLIC_ANDROID_APP_URL || '') ? (process.env.NEXT_PUBLIC_ANDROID_APP_URL as string) : ''
};
