import type { Metadata, Viewport } from 'next';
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
import { TopContactBar } from '../components/TopContactBar';
import { AccountBar } from '../components/AccountBar';
import { DialogProvider } from '../components/DialogProvider';
import './public-light.css';
import { Footer } from '../components/Footer';
import { AuthKeepAlive } from '../components/AuthKeepAlive';
import { WhatsAppButton } from '../components/WhatsAppButton';
import { BookingChat } from '../components/BookingChat';
import { PageTransition } from '@/components/PageTransition';
import { MobileCtaBar } from '../components/MobileCtaBar';
import { CookieConsent } from '../components/CookieConsent';
import { SiteMonitor } from '../components/SiteMonitor';
import { ServiceWorkerRegister } from '../components/ServiceWorkerRegister';
import { BookNowReset } from '../components/BookNowReset';
import { ScrollRevealFallback } from '../components/ScrollRevealFallback';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';

export const viewport: Viewport = { themeColor: '#0E1215' };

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
  applicationName: 'Comfort Chauffeurs',
  icons: { apple: '/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Comfort Chauffeurs', statusBarStyle: 'black-translucent' },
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
      streetAddress: '515 Battersea Park Road',
      addressLocality: 'London',
      postalCode: 'SW11 3BN',
      addressCountry: 'GB'
    },
    // Opening hours are intentionally not declared: the owner has not confirmed them for search engines.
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
        <DialogProvider>
          <AuthKeepAlive />
          <TopContactBar />
          <BookNowReset />
          <Header />
          <AccountBar />
          <main id="main-content" style={{ flexGrow: 1 }}>
            {children}
          </main>
          <Footer />
          <WhatsAppButton />
          <BookingChat />
          <PageTransition />
          <MobileCtaBar />
          <CookieConsent />
          <SiteMonitor />
          <ServiceWorkerRegister />
          <ScrollRevealFallback />
        </DialogProvider>
      </body>
    </html>
  );
}
