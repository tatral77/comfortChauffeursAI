export interface Article {
  slug: string;
  title: string;
  description: string;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  readMinutes: number;
  image: string;
  /** Paragraphs; a line starting with "## " is a sub-heading. */
  body: string[];
  related: { href: string; label: string };
}

/**
 * Starter journal articles. They are general guidance written for the site and avoid claims about prices, contract terms or
 * anything the office has not confirmed. The owner should review them and add new ones over time.
 */
export const ARTICLES: Article[] = [
  {
    slug: 'how-early-should-you-book-a-wedding-chauffeur',
    title: 'How early should you book a wedding chauffeur?',
    description: 'A practical guide to when to arrange wedding cars in London, what to tell your chauffeur and how to plan the timings of the day.',
    date: '2026-10-20',
    readMinutes: 4,
    image: '/images/hero/slide-4.jpg',
    related: { href: '/services/weddings', label: 'Wedding chauffeuring' },
    body: [
      'Wedding dates are fixed long before most other plans, and the cars that suit them are often wanted on the same Saturdays. The simplest advice is to arrange transport as soon as your date and venues are settled.',
      '## Start when the date and venues are fixed',
      'Once you know the date, the ceremony venue and the reception, you have what we need to check availability. You do not need the final guest list: a rough idea of how many people travel in the bridal party is enough to choose between a saloon and an MPV.',
      '## Peak dates fill first',
      'Popular summer weekends and public holiday weekends are the busiest. If your date is one of them, ask earlier rather than later, and be ready to be flexible about the vehicle if your first choice is taken.',
      '## What to tell us',
      'List each journey: who is collected from where, at what time, and where they are going. Include the address of every stop, any photographer stops, and the time the ceremony starts. If you need more than one car, describe each car separately so the timings do not overlap.',
      '## Build in time',
      'Allow time for photographs, traffic and getting people into the cars. A chauffeur who arrives early is far better than one who is racing the clock. Tell us if the plans change and we will confirm any difference with you.',
      '## Confirming the booking',
      'Online requests are reviewed by our team, who confirm availability and price. Until you hear from us it is a request, not a confirmed reservation, so contact us if you have not had a reply.'
    ]
  },
  {
    slug: 'planning-an-airport-transfer-in-london',
    title: 'Planning an airport transfer in London: what to tell your chauffeur',
    description: 'The details that make an airport pickup run smoothly: flight number, landing time, terminal, luggage and who is meeting whom.',
    date: '2026-10-14',
    readMinutes: 4,
    image: '/images/hero/slide-2.jpg',
    related: { href: '/services/airport-transfers', label: 'Airport transfers' },
    body: [
      'A good airport pickup is mostly good information. The more precisely the chauffeur knows your plan, the less you have to think about on the day.',
      '## Give the flight number and landing time',
      'Your landing time is not your pickup time. After landing there is the walk, passport control and baggage. When you book, give us the flight number, the scheduled arrival and the time you would like to be collected. We record these separately.',
      '## Say which terminal',
      'Heathrow, Gatwick, Stansted and Luton all have more than one meeting point or terminal. If you are not sure, give the airline and flight number and our team will confirm where the chauffeur will meet you.',
      '## Count passengers and bags',
      'Tell us how many people are travelling and how many large cases and cabin bags you have. This decides whether a saloon is enough or whether you need an MPV.',
      '## Name board and contact details',
      'Give us the name that should be on the board and a mobile number that works abroad if the passenger is not the person booking. You can book for someone else and enter their details separately.',
      '## Leaving from London',
      'For a drop-off, give the time you want to arrive at the airport as well as your departure time. We plan the journey back from there.'
    ]
  },
  {
    slug: 'planning-a-multi-vehicle-event-or-roadshow',
    title: 'Planning transport for a multi-vehicle event or roadshow',
    description: 'How to describe a day with several vehicles, stops and passengers so your chauffeur team can plan it once and run it to time.',
    date: '2026-10-08',
    readMinutes: 5,
    image: '/images/hero/slide-3.jpg',
    related: { href: '/book/comprehensive', label: 'Event and multi-vehicle booking' },
    body: [
      'Moving several people between several places in one day is a scheduling problem. Solve the schedule on paper first and the transport follows.',
      '## Start with the timetable',
      'Write down every stop in order with the time you need to be there. Work backwards from the fixed points, such as a meeting start or a flight, and add a margin for traffic.',
      '## Decide who travels together',
      'Group passengers by where they start and where they need to be. One MPV may replace two saloons for a team travelling together; a senior guest may need a saloon of their own.',
      '## One vehicle, one list of legs',
      'For each vehicle, list its legs: pickup address, destination, times and passengers. This is exactly how the event booking asks for it, and it lets us check that no vehicle is asked to be in two places at once.',
      '## Name a contact for the day',
      'Give us one phone number for the person running the day. Your chauffeurs and our office can then coordinate with one person instead of many.',
      '## Expect changes',
      'Plans move. Send a change request from your account and we confirm any difference in price before it takes effect, so everyone works from the latest version.'
    ]
  },
  {
    slug: 'chauffeur-or-taxi-for-business-travel',
    title: 'Chauffeur or taxi for business travel? What to consider',
    description: 'When a pre-booked chauffeur makes sense for meetings and client visits, and how to book one for yourself or a colleague.',
    date: '2026-10-01',
    readMinutes: 3,
    image: '/images/hero/slide-1.jpg',
    related: { href: '/services/business-travel', label: 'Business travel' },
    body: [
      'For a single short trip a taxi is often fine. A pre-booked chauffeur earns its place when timing, privacy or several stops matter.',
      '## When timing matters',
      'A chauffeur is booked for your time, not the next fare. For an early flight or a meeting you cannot be late for, knowing the car will be there is worth more than the journey itself.',
      '## When you want to work or rest',
      'The back of a chauffeur-driven car is a quiet place for calls or preparation, and your chauffeur deals with the route and parking.',
      '## When you host guests',
      'A named chauffeur, a clean car and a smooth arrival make a good first impression on clients and visiting colleagues. You can book for someone else and enter their details separately.',
      '## Hourly hire for a day of meetings',
      'If you have several appointments in one day, hourly hire keeps the same car and chauffeur with you between them. Hourly hire has a published minimum, and our team confirms the price for your plan.'
    ]
  }
];

export const getArticle = (slug: string) => ARTICLES.find((a) => a.slug === slug) || null;
