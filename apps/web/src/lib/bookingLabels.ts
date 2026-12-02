/** Plain-English names for the booking and service types the API stores. */
const SERVICE: Record<string, string> = {
  'point-to-point': 'Point to point transfer',
  'airport-pickup': 'Airport pickup',
  'airport-dropoff': 'Airport drop-off',
  'hourly-hire': 'Hourly hire',
};

export const isAirportService = (t?: string | null) => t === 'airport-pickup' || t === 'airport-dropoff';

export function serviceLabel(t?: string | null): string {
  if (!t) return 'Not recorded';
  return SERVICE[t] || String(t).replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

/** What kind of booking this is: an event with several vehicles, or a single journey and its service. */
export function bookingKindLabel(bookingType?: string | null, serviceType?: string | null): string {
  return bookingType === 'comprehensive' ? 'Event booking (several vehicles)' : serviceLabel(serviceType);
}
