import type { Faq } from '../components/ServiceSections';

export interface ServicePageData {
  slug: string;
  eyebrow: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  intro: string;
  image: string;
  imageAlt: string;
  highlights: string[];
  sections: Array<{ title: string; body: string[] }>;
  bookHref: string;
  bookLabel?: string;
  topic: string;
  faqs: Faq[];
}

/**
 * Pages for services that are arranged with our team rather than booked in one step. The wording sticks to what the booking
 * system and the office actually do; anything the owner has not confirmed (prices, contract terms) is left to the quote.
 */
export const SERVICE_PAGES: ServicePageData[] = [
  {
    slug: 'airport-meet-and-greet',
    eyebrow: 'Airport service',
    title: 'Airport Meet & Greet',
    metaTitle: 'Airport Meet and Greet Chauffeur London',
    metaDescription:
      'Your chauffeur meets you at arrivals at Heathrow, Gatwick, Stansted or Luton with a name board and takes you to your destination. Landing time and flight number recorded with every booking.',
    intro:
      'Step off the aircraft and be met. Your chauffeur waits for you at arrivals with a name board and takes you straight to your car, so there is nothing to arrange on the day.',
    image: '/images/hero/slide-2.jpg',
    imageAlt: 'Chauffeur waiting at airport arrivals',
    highlights: [
      'Landing time and flight number recorded with your booking, kept separate from the pickup time',
      'Heathrow, Gatwick, Stansted and Luton, and other airports on request',
      'A name board with the name you give us',
      'Help with luggage to the vehicle'
    ],
    sections: [
      {
        title: 'Arrive and be met',
        body: [
          'When you book an airport pickup we record your flight details as well as the time you want to leave, so the plan fits the real arrival rather than the timetable.',
          'Tell us how many passengers and bags you have and our team confirms the right vehicle: a saloon for a business traveller, a V-Class for a family or a group.'
        ]
      },
      {
        title: 'Leaving London',
        body: ['Airport drop-offs work the same way: give us your departure time and desired arrival time at the airport, and we plan the journey back from there.']
      }
    ],
    bookHref: '/book',
    topic: 'Airport meet and greet',
    faqs: [
      { q: 'Where will my chauffeur meet me?', a: 'At the arrivals area, holding a name board. We confirm the exact meeting point for your terminal when we confirm the booking.' },
      { q: 'What if my flight is delayed?', a: 'We record your flight number with the booking so the office can see the arrival. Please call us if you know of a significant change.' },
      { q: 'Which airports do you cover?', a: 'Heathrow, Gatwick, Stansted and Luton, and you can name another airport in your request.' }
    ]
  },
  {
    slug: 'executive-chauffeur',
    eyebrow: 'Business travel',
    title: 'Executive Chauffeur',
    metaTitle: 'Executive Chauffeur Service London',
    metaDescription:
      'A dedicated executive chauffeur for meetings, client visits and a full day in London. Mercedes-Benz S-Class and E-Class, discreet and punctual, with an account you can manage online.',
    intro:
      'A calm, private place to work between meetings. Your chauffeur handles the route and the timing while you take calls, prepare or simply rest.',
    image: '/images/hero/slide-1.jpg',
    imageAlt: 'Executive chauffeur car in London',
    highlights: [
      'Saloon vehicles suited to one or two executives, and MPVs for teams',
      'Hourly hire for a day of meetings, with published reference rates',
      'Discretion and courtesy as standard',
      'Bookings, receipts and messages in your account'
    ],
    sections: [
      {
        title: 'Built around your diary',
        body: [
          'Share your schedule and we plan pickups, waiting and onward journeys around it. If your day changes, message your chauffeur or call the office.',
          'Regular travellers can keep their details in an account so repeat bookings take moments.'
        ]
      }
    ],
    bookHref: '/book',
    topic: 'Executive chauffeur',
    faqs: [
      { q: 'Can I hire a chauffeur for a whole day?', a: 'Yes. Hourly hire is available with a published minimum, and the final price is confirmed by our team.' },
      { q: 'Can I request the same chauffeur each time?', a: 'Tell us your preference when you book. We cannot promise a particular chauffeur every time, but we note it with your booking.' }
    ]
  },
  {
    slug: 'long-term-chauffeur',
    eyebrow: 'Ongoing arrangements',
    title: 'Long-Term Chauffeur',
    metaTitle: 'Long-Term Chauffeur Hire London',
    metaDescription:
      'Regular or long-term chauffeur arrangements for individuals and companies in London: a consistent service planned with our team, with a price confirmed for your pattern of travel.',
    intro:
      'If you travel with a chauffeur week after week, a standing arrangement saves repeating yourself. Tell us the pattern and we agree it with you once.',
    image: '/images/about/chauffeurs-1.jpg',
    imageAlt: 'Comfort Chauffeurs chauffeur with a vehicle',
    highlights: [
      'Weekly or monthly patterns agreed in advance',
      'A consistent point of contact at the office',
      'Terms and pricing confirmed for your pattern of travel',
      'Invoicing arrangements for companies on request'
    ],
    sections: [
      {
        title: 'How it works',
        body: [
          'Send us your expected days, hours and pickup points. We confirm what we can offer, the vehicle and the price, and then schedule the journeys.',
          'Because every arrangement is different, pricing is quoted for you rather than published.'
        ]
      }
    ],
    bookHref: '/contact-us?topic=Long-term%20chauffeur',
    bookLabel: 'Enquire now',
    topic: 'Long-term chauffeur',
    faqs: [
      { q: 'Is there a minimum commitment?', a: 'This is agreed when we quote. Tell us what you need and we will explain the options.' },
      { q: 'Can a company be invoiced?', a: 'Please ask when you enquire; arrangements for company accounts are confirmed by our team.' }
    ]
  },
  {
    slug: 'chauffeured-tours',
    eyebrow: 'Sightseeing and days out',
    title: 'Chauffeured Tours',
    metaTitle: 'Chauffeured Tours of London and Beyond',
    metaDescription:
      'See London and the surrounding countryside in comfort with a chauffeur-driven tour. Hourly hire with a flexible itinerary, for visitors, families and groups.',
    intro:
      'A day out without parking, navigation or queues for taxis. Tell us where you would like to go and we plan the day around you.',
    image: '/images/hero/slide-3.jpg',
    imageAlt: 'Chauffeured tour vehicle in London',
    highlights: [
      'Flexible itineraries on an hourly or daily basis',
      'V-Class vehicles for families and groups',
      'Pickup from your hotel or home',
      'Multiple stops, with time agreed at each'
    ],
    sections: [
      {
        title: 'Your itinerary, your pace',
        body: [
          'Give us the places you want to see and how long you would like at each. We suggest a sensible order and confirm the time and price.',
          'Journeys beyond London are priced with mileage; the office confirms the total before you travel.'
        ]
      }
    ],
    bookHref: '/book',
    topic: 'Chauffeured tour',
    faqs: [
      { q: 'Does the chauffeur act as a guide?', a: 'Our chauffeurs know London well, but this is a chauffeur service, not a licensed guided tour. Ask us if you need a guide and we will advise.' },
      { q: 'Can we travel outside London?', a: 'Yes. Outside-London mileage is shown in the published rates and the final price is confirmed by our team.' }
    ]
  },
  {
    slug: 'roadshows',
    eyebrow: 'Corporate events',
    title: 'Roadshows and Multi-Stop Days',
    metaTitle: 'Roadshow and Multi-Stop Chauffeur Service London',
    metaDescription:
      'Plan a roadshow, investor day or multi-venue schedule with one team. Several vehicles, set timings and a named itinerary, arranged through our event and multi-vehicle booking.',
    intro:
      'When a day has many stops and many people, timing is everything. We plan the vehicles, pickups and handovers together so each leg runs to the schedule you set.',
    image: '/images/hero/slide-4.jpg',
    imageAlt: 'Chauffeur vehicles lined up for an event',
    highlights: [
      'Several vehicles on one booking, each with its own pickups and timings',
      'Detailed itineraries with venues and contacts',
      'Changes tracked in your account, with quotes to approve',
      'One team to call on the day'
    ],
    sections: [
      {
        title: 'Plan it in one place',
        body: [
          'Our event and multi-vehicle booking lets you describe the whole day: vehicles, passengers, legs and times. Our team reviews it, confirms what we can do and sends you a quote to approve.',
          'If the plan changes, send a change request from your account and we confirm any difference in price before it takes effect.'
        ]
      }
    ],
    bookHref: '/book/comprehensive',
    bookLabel: 'Plan online',
    topic: 'Roadshow or multi-stop day',
    faqs: [
      { q: 'How many vehicles can I book?', a: 'As many as the plan needs, subject to availability. Describe your requirements and our team confirms what we can provide.' },
      { q: 'Can I change the plan after sending it?', a: 'Yes. Changes are requested from your account; we confirm any change in price before it takes effect.' }
    ]
  },
  {
    slug: 'corporate-accounts',
    eyebrow: 'For companies',
    title: 'Corporate Accounts',
    metaTitle: 'Corporate Chauffeur Accounts London',
    metaDescription:
      'Set up a company account for regular chauffeur travel: a point of contact, bookings made for your staff and clients, and invoicing arrangements agreed with our team.',
    intro:
      'For companies that book chauffeurs regularly, an account makes it simple: one relationship, bookings for your people and clients, and arrangements agreed once.',
    image: '/images/hero/slide-1.jpg',
    imageAlt: 'Business travel chauffeur car',
    highlights: [
      'A single point of contact at our office',
      'Bookings made for colleagues and clients',
      'Invoicing and payment terms agreed with you',
      'Vehicles from saloons to MPVs'
    ],
    sections: [
      {
        title: 'Tell us how you travel',
        body: [
          'Send us a few details about your company and how often you book. We come back with how an account would work for you, including any payment terms.',
          'Account terms are confirmed individually, so nothing is assumed here: tell us what you need and we will say what we can do.'
        ]
      }
    ],
    bookHref: '/contact-us?topic=Corporate%20account',
    bookLabel: 'Enquire now',
    topic: 'Corporate account',
    faqs: [
      { q: 'Can I book on behalf of someone else?', a: 'Yes. Enter the passenger details when you book; you can also choose that you are not travelling yourself.' },
      { q: 'Do you offer invoicing?', a: 'Invoicing for company accounts is agreed with our team. Please ask when you enquire.' }
    ]
  }
];

export const getServicePage = (slug: string) => SERVICE_PAGES.find((p) => p.slug === slug) || null;
