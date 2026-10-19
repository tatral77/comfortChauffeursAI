const isDev = process.env.NODE_ENV !== 'production';

// Next.js needs inline bootstrap scripts, and the UI uses inline styles, so 'unsafe-inline' remains
// until those are migrated to nonces/CSS modules (tracked in the implementation plan).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https:",
  `connect-src 'self'${isDev ? ' ws:' : ''}`,
  "frame-src https://www.google.com",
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
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Lets a second copy (for example a test run) use its own build folder next to the normal one.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [360, 640, 828, 1080, 1280, 1600, 1920],
    minimumCacheTTL: 31536000
  },
  // Uploaded vehicle photos are stored privately by the API and served to the public through this path.
  async rewrites() {
    const api = (process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');
    return [
      { source: '/vehicle-media/:id', destination: `${api}/api/v1/vehicles/media/:id` },
      { source: '/team-media/:id', destination: `${api}/api/v1/team/:id/photo` }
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
