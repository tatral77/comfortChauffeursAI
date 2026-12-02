/**
 * Approximate locations for the supplier marketplace. Before a job is awarded, suppliers must not see a private street
 * address or house number. Public venues (airports, stations, hotels named in the address) are kept as written.
 */
const POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*\d[A-Z]{2}\b/i;
const VENUE = /\b(airport|terminal|station|heathrow|gatwick|stansted|luton|city airport|eurostar|st pancras|waterloo|paddington|victoria|euston|kings cross)\b/i;

export function approximateLocation(address: string | null | undefined): string {
  const raw = String(address || '').trim();
  if (!raw) return 'Location to be confirmed';
  const parts = raw.split(',').map((p) => p.trim()).filter(Boolean);

  const venue = parts.find((p) => VENUE.test(p) && !/\d{1,4}\s+\w+\s+(street|road|lane|avenue|gardens|square)/i.test(p));
  if (venue) return venue.replace(POSTCODE, '').replace(/\s{2,}/g, ' ').trim();

  const pc = POSTCODE.exec(raw);
  const district = pc ? pc[1].toUpperCase() : '';
  // A town or area name: the last part without a house number, with any postcode removed.
  const place = [...parts].reverse()
    .map((p) => p.replace(POSTCODE, '').trim())
    .find((p) => p && !/\d/.test(p) && !/\b(street|road|lane|avenue|gardens|square|drive|close|way|place|mews)\b/i.test(p));
  const area = [place, district].filter(Boolean).join(' ').trim();
  return area || (district ? `Near ${district}` : 'Location to be confirmed');
}
