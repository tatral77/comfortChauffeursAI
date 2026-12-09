import type { MetadataRoute } from 'next';

/** Lets the site be installed on a phone or computer home screen and open like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Comfort Chauffeurs',
    short_name: 'Comfort',
    description: 'London chauffeur service: airport transfers, business travel and events.',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    background_color: '#0E1215',
    theme_color: '#0E1215',
    lang: 'en-GB',
    categories: ['travel', 'business'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ],
    shortcuts: [
      { name: 'Book a chauffeur', short_name: 'Book', url: '/book?source=pwa' },
      { name: 'My bookings', short_name: 'Bookings', url: '/customer/dashboard?source=pwa' }
    ]
  };
}
