import type { Metadata } from 'next';
import '@fontsource/taviraj/latin-300.css';
import '@fontsource/taviraj/latin-300-italic.css';
import '@fontsource/taviraj/latin-400.css';
import '@fontsource/taviraj/latin-400-italic.css';
import '@fontsource/taviraj/latin-500.css';
import '@fontsource/taviraj/latin-600.css';
import '@fontsource/mulish/latin-300.css';
import '@fontsource/mulish/latin-400.css';
import '@fontsource/mulish/latin-400-italic.css';
import '@fontsource/mulish/latin-500.css';
import '@fontsource/mulish/latin-600.css';
import '@fontsource/mulish/latin-700.css';
import './globals.css';
import { Header } from '../components/Header';
import { Footer } from '../components/Footer';
import { AuthKeepAlive } from '../components/AuthKeepAlive';
import { WhatsAppButton } from '../components/WhatsAppButton';
import { MobileCtaBar } from '../components/MobileCtaBar';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

export const metadata: Metadata = {
  metadataBase: new URL('https://comfortchauffeur.com'),
  title: {
    default: 'Comfort Chauffeurs — London Luxury Chauffeur Service',
    template: '%s | Comfort Chauffeurs'
  },
  description:
    'London chauffeuring service for executive business travel, airport transfers, weddings, and special events. Mercedes-Benz S-Class, E-Class, and V-Class available for advance bookings.',
  keywords: [
    'Comfort Chauffeurs',
    'London Chauffeur',
    'Airport Transfers London',
    'Heathrow Chauffeur',
    'Mercedes S-Class Chauffeur',
    'Executive Car Hire London'
  ],
  authors: [{ name: 'Comfort Chauffeurs' }],
  openGraph: {
    title: 'Comfort Chauffeurs — London Luxury Chauffeur Service',
    description:
      'London chauffeuring service for business travel, airport transfers, weddings, and special events.',
    url: 'https://comfortchauffeur.com',
    siteName: 'Comfort Chauffeurs',
    locale: 'en_GB',
    type: 'website',
    images: [
      {
        url: '/images/hero/slide-1.jpg',
        width: 1200,
        height: 630,
        alt: 'Comfort Chauffeurs Luxury Fleet London'
      }
    ]
  },
  robots: {
    index: true,
    follow: true
  }
};

export default function RootLayout({
  children
}: {
  children: React.ReactNode;
}) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'LimousineService',
    name: BUSINESS_INFO.name,
    telephone: BUSINESS_INFO.phone,
    email: BUSINESS_INFO.email,
    address: {
      '@type': 'PostalAddress',
      streetAddress: '515 Battersea Park Rd',
      addressLocality: 'London',
      postalCode: 'SW11 8BN',
      addressCountry: 'GB'
    },
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: [
          'Monday',
          'Tuesday',
          'Wednesday',
          'Thursday',
          'Friday',
          'Saturday',
          'Sunday'
        ],
        opens: '00:00',
        closes: '23:59'
      }
    ],
    priceRange: '£££',
    areaServed: 'London and surrounding airports'
  };

  return (
    <html lang="en-GB">
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <AuthKeepAlive />
        <Header />
        <main id="main-content" style={{ flexGrow: 1 }}>
          {children}
        </main>
        <Footer />
        <WhatsAppButton />
        <MobileCtaBar />
      </body>
    </html>
  );
}
