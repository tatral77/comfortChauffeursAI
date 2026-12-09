const isDev = process.env.NODE_ENV !== 'production';

// Visit analytics (Plausible by default): its script and its event address are allowed only when a domain is configured.
const analyticsOrigin = process.env.NEXT_PUBLIC_ANALYTICS_DOMAIN
  ? (() => { try { return new URL(process.env.NEXT_PUBLIC_ANALYTICS_SRC || 'https://plausible.io/js/script.js').origin; } catch { return 'https://plausible.io'; } })()
  : '';

// Next.js needs inline bootstrap scripts, and the UI uses inline styles, so 'unsafe-inline' remains
// until those are migrated to nonces/CSS modules (tracked in the implementation plan).
const csp = [
  "default-src 'self'",
  // Stripe's card form: its script, its API and its frames. Card numbers go from the customer's browser straight to Stripe.
  `script-src 'self' 'unsafe-inline' https://js.stripe.com${analyticsOrigin ? ` ${analyticsOrigin}` : ''}${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https:",
  `connect-src 'self' https://api.stripe.com https://r.stripe.com https://m.stripe.network${analyticsOrigin ? ` ${analyticsOrigin}` : ''}${isDev ? ' ws:' : ''}`,
  "frame-src https://www.openstreetmap.org https://www.google.com https://js.stripe.com https://hooks.stripe.com https://m.stripe.network",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'"
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://js.stripe.com")' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Lets a second copy (for example a test run) use its own build folder next to the normal one.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Fonts, photos and icons in /public were re-checked on every visit (max-age=0). Keep them on the device: fonts for 30 days,
      // photos and icons for a day, then show the kept copy while a fresh one is fetched quietly (so a replaced photo appears soon).
      { source: '/fonts/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000' }] },
      { source: '/images/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }] },
      { source: '/:icon(icon-192\.png|icon-512\.png|icon-maskable-512\.png|apple-touch-icon\.png)', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }] },
      // The service worker must always be re-checked so an update reaches visitors at once.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }, { key: 'Service-Worker-Allowed', value: '/' }] }
    ];
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [360, 640, 828, 1080, 1280, 1600, 1920],
    minimumCacheTTL: 31536000
  },
  // Uploaded vehicle photos are stored privately by the API and served to the public through this path.
  async rewrites() {
    const api = (process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
    return [
      { source: '/vehicle-media/:id', destination: `${api}/api/v1/vehicles/media/:id` },
      { source: '/team-media/:id', destination: `${api}/api/v1/team/:id/photo` },
      { source: '/gallery-media/:id', destination: `${api}/api/v1/gallery/:id/image` }
    ];
  },
  async redirects() {
    return [
      {
        source: '/contactus',
        destination: '/contact-us',
        permanent: true
      },
      {
        source: '/contactus/',
        destination: '/contact-us',
        permanent: true
      },
      {
        source: '/rental/mercedes-benz-s-class-580-e',
        destination: '/our-fleet/mercedes-benz-s-class-580-e',
        permanent: true
      },
      {
        source: '/rental/mercedes-benz-e-class',
        destination: '/our-fleet/mercedes-benz-e-class',
        permanent: true
      },
      {
        source: '/rental/mercedes-benz-s-class-350',
        destination: '/our-fleet/mercedes-benz-s-class-350',
        permanent: true
      },
      {
        source: '/rental/mercedes-benz-v-class',
        destination: '/our-fleet/mercedes-benz-v-class',
        permanent: true
      }
    ];
  }
};

export default nextConfig;
