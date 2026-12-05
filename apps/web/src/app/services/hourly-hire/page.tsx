import type { Metadata } from 'next';
import { ServiceExtras } from '../../../components/ServiceSections';
import { LandingPage } from '../../../components/LandingPage';
import { getVehicles } from '../../../lib/api';
import { HOURLY_FAQS } from '../../../lib/landingContent';

export const metadata: Metadata = {
  title: 'Hourly & Daily Chauffeur Hire London',
  description:
    'Hourly and 10-hour day chauffeur hire in London with published reference rates, excess-hour and outside-London mileage rates.',
  alternates: { canonical: '/services/hourly-hire' }
};

export default async function HourlyHirePage() {
  const vehicles = await getVehicles();
  const minHours = vehicles.length ? Math.min(...vehicles.map((v) => v.publishedMinHours || 6)) : 6;

  return (
    <>
    <LandingPage
      multiVehicleCta
      path="/services/hourly-hire"
      eyebrow="Hourly & daily hire"
      h1="Hourly & Daily Chauffeur Hire"
      intro="Keep a chauffeur and vehicle with you for meetings, shopping, sightseeing or a full day of appointments across London."
      image="/images/hero/slide-1.jpg"
      imageAlt="Chauffeur-driven executive car for hourly hire"
      points={[
        `Hourly hire is listed with a minimum of ${minHours} hours`,
        'A 10-hour day rate and an excess-hour rate for every vehicle',
        'Outside-London mileage listed per mile',
        'Tell us your stops and timings in one request'
      ]}
      sections={[
        {
          title: 'How hourly hire works',
          body: 'Choose Hourly hire in the booking form, give your start address, start time and the number of hours you need. Our team reviews the request and confirms availability and price with you. For several vehicles or a detailed itinerary, please contact us directly.'
        }
      ]}
      rateTitle="Hourly and daily reference rates"
      rateColumns={['Hourly', '10-hour day', 'Excess hour', 'Outside London']}
      rates={vehicles.map((v) => ({
        vehicle: v,
        cells: [
          { label: 'Hourly', pence: v.publishedHourlyRatePence },
          { label: '10-hour day', pence: v.priceSchedule.tenHourDayPence },
          { label: 'Excess hour', pence: v.priceSchedule.excessHourPence },
          { label: 'Outside London', pence: v.priceSchedule.outsideLondonPerMilePence, suffix: ' / mile' }
        ]
      }))}
      rateNoteId="TN-04"
      rateNote={`Hourly hire has a minimum of ${minHours} hours. All prices are subject to VAT, car park and drop-off charges.`}
      faqs={HOURLY_FAQS}
      related={[
        { href: '/services', label: 'All services' },
        { href: '/our-fleet', label: 'Our fleet' },
        { href: '/airports', label: 'Airport transfers' },
        { href: '/contact-us', label: 'Contact us' }
      ]}
    />
      <ServiceExtras faqs={[]} topic="Hourly hire" />
    </>
  );
}
