import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LandingPage } from '../../../components/LandingPage';
import { getVehicles } from '../../../lib/api';
import { AIRPORTS, airportFaqs } from '../../../lib/landingContent';

// Vehicle photos and prices must be current on every visit, so these pages are built per request, not frozen at deploy time.
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ airport: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { airport } = await params;
  const a = AIRPORTS.find((x) => x.slug === airport);
  if (!a) return { title: 'Not found' };
  return {
    title: `${a.title} | Chauffeur to & from ${a.name} (${a.code})`,
    description: `Chauffeured transfers to and from London ${a.name} (${a.code}). Reference rates to Mayfair, flight details captured in one request, meet and greet on request.`,
    alternates: { canonical: `/airports/${a.slug}` }
  };
}

export default async function AirportPage({ params }: Props) {
  const { airport } = await params;
  const a = AIRPORTS.find((x) => x.slug === airport);
  if (!a) notFound();
  const vehicles = await getVehicles();

  return (
    <LandingPage
      path={`/airports/${a.slug}`}
      eyebrow={`London ${a.name} (${a.code})`}
      h1={a.title}
      intro={`Plan your journey to or from ${a.name} with your flight details, passenger numbers and luggage requirements in one request. Our team reviews it and confirms availability with you.`}
      image="/images/hero/slide-2.jpg"
      imageAlt={`Chauffeur-driven car for ${a.name} airport transfers`}
      points={[
        'Airport pickup and airport drop-off requests',
        'Landing time and pickup time recorded separately',
        'Optional meet and greet with a signboard name',
        'Published reference rates to Mayfair for every vehicle'
      ]}
      sections={[
        {
          title: `Transfers to and from ${a.name}`,
          body: `Choose Airport pickup if you are arriving at ${a.name}, or Airport drop-off if you are departing. Tell us the terminal if you know it, your flight number and the times, and we will take it from there. Your booking is subject to availability and confirmation by Comfort Chauffeurs.`
        }
      ]}
      rateTitle={`${a.name} (${a.code}) to Mayfair: reference rates`}
      rateColumns={[`${a.code} to Mayfair`]}
      rates={vehicles.map((v) => ({
        vehicle: v,
        cells: [{ label: `${a.code} to Mayfair`, pence: v.priceSchedule.airportTransfersToMayfair[a.rateKey], suffix: ' + car park' }]
      }))}
      rateNoteId="TN-03"
      rateNote="All prices are subject to VAT, car park and drop-off charges. Rates to other destinations are confirmed by our team."
      faqs={airportFaqs(a)}
      related={[
        { href: '/airports', label: 'All airports' },
        { href: '/services/airport-transfers', label: 'Airport transfers overview' },
        { href: '/our-fleet', label: 'Our fleet' },
        { href: '/contact-us', label: 'Contact us' }
      ]}
      bookQuery=""
    />
  );
}
