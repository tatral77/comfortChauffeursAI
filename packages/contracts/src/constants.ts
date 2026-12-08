export const BUSINESS_INFO = {
  name: 'Comfort Chauffeurs',
  legalName: 'Comfort Chauffeurs',
  phone: '+44 20 3617 1118',
  phoneTel: 'tel:+442036171118',
  email: 'info@comfortchauffeur.com',
  emailMailto: 'mailto:info@comfortchauffeur.com',
  address: '515 Battersea Park Road, London SW11 3BN',
  operatingHours: 'Available Monday to Sunday for advance bookings.',
  serviceArea: 'London & major UK airports',
  defaultTimeZone: 'Europe/London',
  currency: 'GBP',
  currencySymbol: '£'
} as const;

export const SUPPORTED_AIRPORTS = [
  { code: 'LHR', name: 'London Heathrow (LHR)', shortName: 'Heathrow' },
  { code: 'LGW', name: 'London Gatwick (LGW)', shortName: 'Gatwick' },
  { code: 'STN', name: 'London Stansted (STN)', shortName: 'Stansted' },
  { code: 'LTN', name: 'London Luton (LTN)', shortName: 'Luton' },
  { code: 'LCY', name: 'London City Airport (LCY)', shortName: 'London City' },
  { code: 'OTHER', name: 'Other Airport (Specify in details)', shortName: 'Other' }
] as const;

/**
 * Approximate driving distance, in miles, from Central London (Mayfair) to each airport. The airport reference rates on the
 * website are worked out from these miles and the vehicle's rate per mile in Admin > Pricing.
 */
export const AIRPORT_MILES_FROM_CENTRAL_LONDON = { LHR: 16, LGW: 28, STN: 38, LTN: 33 } as const;

export const SERVICE_TYPES = {
  POINT_TO_POINT: 'point-to-point',
  AIRPORT_PICKUP: 'airport-pickup',
  AIRPORT_DROPOFF: 'airport-dropoff',
  HOURLY_HIRE: 'hourly-hire'
} as const;

export type ServiceType = typeof SERVICE_TYPES[keyof typeof SERVICE_TYPES];

export const HOURLY_HIRE_MINIMUM_HOURS = 6;
