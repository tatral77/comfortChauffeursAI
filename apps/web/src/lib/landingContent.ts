/**
 * Content for the airport and hourly-hire landing pages.
 * Facts only: published rates come from the vehicle data; everything else is process description
 * of the booking form. No flight-monitoring, awards, ratings or coverage claims beyond the source site.
 */
export interface AirportDef {
  slug: 'heathrow' | 'gatwick' | 'stansted' | 'luton';
  name: string;
  code: string;
  rateKey: 'lhrPence' | 'gatwickPence' | 'stanstedPence' | 'lutonPence';
  title: string;
}

export const AIRPORTS: AirportDef[] = [
  { slug: 'heathrow', name: 'Heathrow', code: 'LHR', rateKey: 'lhrPence', title: 'Heathrow Chauffeur Transfers' },
  { slug: 'gatwick', name: 'Gatwick', code: 'LGW', rateKey: 'gatwickPence', title: 'Gatwick Chauffeur Transfers' },
  { slug: 'stansted', name: 'Stansted', code: 'STN', rateKey: 'stanstedPence', title: 'Stansted Chauffeur Transfers' },
  { slug: 'luton', name: 'Luton', code: 'LTN', rateKey: 'lutonPence', title: 'Luton Chauffeur Transfers' }
];

export function airportFaqs(a: AirportDef) {
  return [
    {
      q: `How do I book a ${a.name} transfer?`,
      a: `Choose Airport pickup or Airport drop-off in the booking form, add your flight details and send your request. Your booking is subject to availability and confirmation by Comfort Chauffeurs.`
    },
    {
      q: 'What flight details do you ask for?',
      a: 'For a pickup we ask for the airport and terminal if known, flight number, flight date and scheduled arrival time. For a drop-off we ask for the scheduled departure time and when you would like to arrive at the airport.'
    },
    {
      q: 'Is the pickup time the same as my landing time?',
      a: 'No. We record your scheduled landing time and the pickup time you would like separately, so you can allow time for baggage and passport control.'
    },
    {
      q: 'Can I ask for a meet and greet?',
      a: 'Yes. You can request a meet and greet and give a name for the signboard when you submit the airport pickup request.'
    },
    {
      q: `What does a ${a.name} transfer cost?`,
      a: `Reference rates to Mayfair are shown above and are subject to VAT, car park and drop-off charges. Our team confirms the price for your exact journey.`
    },
    {
      q: 'Does the hourly hire minimum apply to airport transfers?',
      a: 'No. The minimum hours apply to hourly hire, not to fixed airport transfer requests.'
    }
  ];
}

export const HOURLY_FAQS = [
  {
    q: 'What is the minimum booking for hourly hire?',
    a: 'Hourly hire has a minimum number of hours, shown for each vehicle.'
  },
  {
    q: 'What is the 10-hour day rate?',
    a: 'A daily hire of 10 hours is listed for each vehicle, with a separate rate for each excess hour. See the table above.'
  },
  {
    q: 'What if my journey goes outside London?',
    a: 'Mileage outside London is listed per mile for each vehicle. Please tell us your plans in the request so our team can confirm the price.'
  },
  {
    q: 'Are the rates final?',
    a: 'They are reference rates and are subject to VAT, car park and drop-off charges. Our team confirms the price when confirming your booking.'
  },
  {
    q: 'Can I book several vehicles for the same day?',
    a: 'For several vehicles or a detailed itinerary, please contact us directly so we can plan it properly.'
  }
];
