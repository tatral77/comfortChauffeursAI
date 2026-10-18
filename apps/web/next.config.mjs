/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true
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
