/**
 * Fare calculation. The rates come from the admin-managed rate card (vehicle_rates, charge_rules, the "vat" setting);
 * nothing here is hard-coded. Money is in pence and rates are BEFORE VAT: VAT is worked out on its own and shown separately.
 *
 * At booking the customer pays only the journey fare (and any optional extras they chose):
 *   - distance bookings: passenger miles x per-mile rate, plus the empty return at a share (half) of the rate.
 *     A return journey carries passengers both ways, so every mile is at the full rate and there is no empty return.
 *   - hourly bookings: booked hours x hourly rate (3-hour minimum). Each hour includes a mileage allowance.
 * Waiting, parking, tolls, extra time and extra miles are worked out after the trip (see postTripCharges).
 */
export interface VehicleRate {
  perMilePence: number;
  /** Share of the per-mile rate charged for the empty drive back, 0 to 100. */
  emptyReturnPercent: number;
  hourlyRatePence: number;
  waitingRatePerHourPence: number;
  waitingFreeMinutes: number;
  waitingIncrementMinutes: number;
  includedMilesPerHour: number;
  minimumHours: number;
}

export interface ChargeRule {
  code: string;
  name: string;
  chargeType: 'fixed' | 'per_unit' | 'percent' | 'per_passenger';
  amountPence: number;
  percent: number;
  serviceTypes: string[];
  mandatory: boolean;
  windowStart: string | null; // 'HH:MM'
  windowEnd: string | null;
  /** 'booking' (default): added to the fare now. 'after_trip': told to the customer now and charged after the journey. */
  chargedWhen?: 'booking' | 'after_trip';
  /** Airport codes the charge is limited to, for example ['LHR']. Empty or missing: every airport. */
  airportCodes?: string[];
  /** An airport service (Windsor Suite, meet and greet, ...) priced from its own per-airport rates, not from this row. */
  isService?: boolean;
}

export type ChargeKind = 'service' | 'fare' | 'extras' | 'extra_time' | 'extra_miles' | 'waiting' | 'parking' | 'toll' | 'other';

export interface VatConfig {
  ratePercent: number;
  taxable: Partial<Record<ChargeKind, boolean>>;
}

export const DEFAULT_VAT: VatConfig = {
  ratePercent: 20,
  taxable: { fare: true, extras: true, service: true, extra_time: true, extra_miles: true, waiting: true, parking: false, toll: false, other: true }
};

export interface FareLine { label: string; amountPence: number; kind: ChargeKind; mandatory?: boolean }
export interface Fare { netPence: number; vatPence: number; totalPence: number; vatRatePercent: number; lines: FareLine[] }

/** What the customer chose: quantities or switches by charge code. */
export interface Selection {
  childSeats?: number;
  airportParking?: boolean;
  meetAndGreet?: boolean;
  /** Codes of the optional services the customer chose, for example ['windsor_suite']. */
  services?: string[];
  /** How many of a service the customer chose, by code (for example porters). */
  serviceQuantities?: Record<string, number>;
  /** Passengers on the booking, for services priced per passenger. */
  passengers?: number;
  /** The airport of an airport transfer, for services limited to certain airports. */
  airportCode?: string;
}

const gbp = (pence: number) => `£${(pence / 100).toFixed(2)}`;
const round = (n: number) => Math.round(n + 1e-7);
const miles1 = (m: number) => Math.round(Math.max(0, m) * 10) / 10;

/** Adds VAT to a set of lines: VAT is worked out once on all the taxable lines together. */
export function withVat(lines: FareLine[], vat: VatConfig = DEFAULT_VAT): Fare {
  const net = lines.reduce((s, l) => s + l.amountPence, 0);
  const taxableNet = lines.filter((l) => vat.taxable[l.kind] !== false).reduce((s, l) => s + l.amountPence, 0);
  const vatPence = round((taxableNet * vat.ratePercent) / 100);
  return { netPence: net, vatPence, totalPence: net + vatPence, vatRatePercent: vat.ratePercent, lines };
}

/** VAT on one amount of a given kind, in pence. */
export function vatOn(amountPence: number, kind: ChargeKind, vat: VatConfig = DEFAULT_VAT): number {
  return vat.taxable[kind] === false ? 0 : round((amountPence * vat.ratePercent) / 100);
}

/**
 * One-way: passenger miles at the full rate plus the empty return at the empty-return share.
 * Return journey: all legs carry the passenger, so every mile is at the full rate and there is no empty return.
 * `legMiles` is the miles of each passenger leg (one for a one-way trip, two for a return journey).
 */
export function distanceLines(rate: VehicleRate, legMiles: number[], returnJourney: boolean): FareLine[] {
  const legs = legMiles.map(miles1);
  const passenger = miles1(legs.reduce((s, m) => s + m, 0));
  const lines: FareLine[] = [{ label: `${passenger} miles at ${gbp(rate.perMilePence)} a mile`, amountPence: round(passenger * rate.perMilePence), kind: 'fare' }];
  if (!returnJourney) {
    const empty = legs[0] || 0;
    const emptyRate = (rate.perMilePence * rate.emptyReturnPercent) / 100;
    lines.push({ label: `Empty return, ${empty} miles at ${gbp(round(emptyRate))} a mile`, amountPence: round(empty * emptyRate), kind: 'fare' });
  }
  return lines;
}

export function hourlyLines(rate: VehicleRate, reservedHours: number): { lines: FareLine[]; billableHours: number; includedMiles: number } {
  const billable = Math.max(rate.minimumHours, reservedHours);
  return {
    lines: [{ label: `${billable} hours at ${gbp(rate.hourlyRatePence)} an hour${reservedHours < rate.minimumHours ? ` (${rate.minimumHours}-hour minimum)` : ''}`, amountPence: round(rate.hourlyRatePence * billable), kind: 'fare' }],
    billableHours: billable,
    includedMiles: billable * rate.includedMilesPerHour
  };
}

/** True when a London-time 'HH:MM' is inside a window that may cross midnight. */
export function inWindow(hhmm: string, start: string | null, end: string | null): boolean {
  if (!start || !end) return true;
  return start <= end ? hhmm >= start && hhmm < end : hhmm >= start || hhmm < end;
}

const QUANTITY_BY_CODE = (code: string, s: Selection): number => {
  if (code === 'child_seat') return Math.max(0, Math.min(2, Math.trunc(s.childSeats || 0)));
  if (code === 'airport_parking') return s.airportParking ? 1 : 0;
  if (code === 'meet_and_greet' && s.meetAndGreet) return 1;
  if (s.services?.includes(code)) return 1;
  return 0; // any other optional charge is added by staff
};

/** True unless the charge is limited to airports and the booking is for another one. */
function airportAllowed(r: ChargeRule, s: Selection): boolean {
  const codes = r.airportCodes || [];
  return codes.length === 0 || (!!s.airportCode && codes.includes(s.airportCode.toUpperCase()));
}

export interface LaterService { code: string; name: string; unitPence: number; quantity: number; netPence: number; perPassenger: boolean; description?: string }

/**
 * The optional services the customer chose that are charged after the journey (not in the fare now), with what each will cost.
 * Priced per passenger or as a single amount, before VAT.
 */
export function laterServices(rules: ChargeRule[], serviceType: string, selection: Selection = {}): LaterService[] {
  const out: LaterService[] = [];
  for (const r of rules) {
    if (r.isService || r.chargedWhen !== 'after_trip' || r.mandatory) continue;
    if (r.serviceTypes.length && !r.serviceTypes.includes(serviceType)) continue;
    if (!airportAllowed(r, selection)) continue;
    if (QUANTITY_BY_CODE(r.code, selection) <= 0) continue;
    const perPassenger = r.chargeType === 'per_passenger';
    const quantity = perPassenger ? Math.max(1, Math.trunc(selection.passengers || 1)) : 1;
    out.push({ code: r.code, name: r.name, unitPence: r.amountPence, quantity, netPence: r.amountPence * quantity, perPassenger, description: `${r.name}${perPassenger ? `: ${quantity} passenger${quantity === 1 ? '' : 's'} at £${(r.amountPence / 100).toFixed(2)} each` : ''}` });
  }
  return out;
}

/** The optional extras the customer chose, and any charge that applies to every booking of this kind (all before VAT). */
export function extraLines(journeyNetPence: number, rules: ChargeRule[], serviceType: string, pickupLondonHHMM: string | null, selection: Selection = {}): FareLine[] {
  const lines: FareLine[] = [];
  for (const r of rules) {
    if (r.isService) continue; // airport services are priced from their own rates (see PricingService.priceServices)
    if (r.chargedWhen === 'after_trip') continue; // told to the customer now, charged after the journey (see laterServices)
    if (r.serviceTypes.length && !r.serviceTypes.includes(serviceType)) continue;
    if (!airportAllowed(r, selection)) continue;
    if (r.windowStart && r.windowEnd) {
      if (!pickupLondonHHMM || !inWindow(pickupLondonHHMM, r.windowStart, r.windowEnd)) continue;
    }
    const qty = r.mandatory ? 1 : QUANTITY_BY_CODE(r.code, selection);
    if (qty <= 0) continue;
    let amount = 0;
    let label = r.name;
    if (r.chargeType === 'percent') {
      amount = round((journeyNetPence * r.percent) / 100);
      label = `${r.name} (${r.percent}%)`;
    } else if (r.chargeType === 'per_passenger') {
      const n = Math.max(1, Math.trunc(selection.passengers || 1));
      amount = r.amountPence * n;
      label = `${r.name} x ${n} passenger${n === 1 ? '' : 's'}`;
    } else if (r.chargeType === 'per_unit') {
      const n = r.mandatory ? Math.max(1, QUANTITY_BY_CODE(r.code, selection)) : qty;
      amount = r.amountPence * n;
      if (n > 1) label = `${r.name} x ${n}`;
    } else {
      amount = r.amountPence;
    }
    lines.push({ label, amountPence: amount, kind: 'extras', mandatory: r.mandatory });
  }
  return lines;
}

// ---------------------------------------------------------------------------------------------------
// After the trip
// ---------------------------------------------------------------------------------------------------

export interface TripFacts {
  /** 'hourly' or 'distance'. */
  kind: 'hourly' | 'distance';
  bookedHours?: number;
  quotedMiles?: number;
  startMileage: number | null;
  endMileage: number | null;
  startedAt: Date | null;
  endedAt: Date | null;
  waitingMinutes: number;
  parkingPence: number;
  tollPence: number;
}

export interface PostTripCharge { type: 'extra_time' | 'extra_miles' | 'waiting' | 'parking' | 'toll'; description: string; quantity: number; netPence: number; details?: Record<string, unknown> }

/** Whole minutes between two instants, never negative. */
const minutesBetween = (a: Date, b: Date) => Math.max(0, Math.round((b.getTime() - a.getTime()) / 60000));

export function waitingCharge(rate: VehicleRate, waitingMinutes: number): PostTripCharge | null {
  const over = Math.max(0, waitingMinutes - rate.waitingFreeMinutes);
  const increments = Math.ceil(over / rate.waitingIncrementMinutes);
  if (increments <= 0) return null;
  const perIncrement = (rate.waitingRatePerHourPence * rate.waitingIncrementMinutes) / 60;
  return {
    type: 'waiting',
    description: `Waiting time: ${waitingMinutes} minutes, the first ${rate.waitingFreeMinutes} free, then ${increments} x ${rate.waitingIncrementMinutes} minutes at ${gbp(round(perIncrement))}`,
    quantity: increments,
    netPence: round(increments * perIncrement),
    details: { waitingMinutes, freeMinutes: rate.waitingFreeMinutes, increments }
  };
}

/**
 * The charges that follow from what the chauffeur recorded.
 * Hourly: time beyond the booked hours is charged at the hourly rate per started 15 minutes; miles beyond the allowance
 * (10 a hour for the hours actually billed) at the per-mile rate.
 * Distance: waiting beyond the free time, per started increment. Parking and tolls are passed on at cost.
 */
export function postTripCharges(rate: VehicleRate, t: TripFacts): { charges: PostTripCharge[]; actualMiles: number | null; varianceFlag: string | null } {
  const charges: PostTripCharge[] = [];
  const actualMiles = t.startMileage != null && t.endMileage != null ? miles1(t.endMileage - t.startMileage) : null;
  let varianceFlag: string | null = null;

  if (t.kind === 'hourly') {
    const booked = Math.max(rate.minimumHours, t.bookedHours || 0);
    let billed = booked;
    if (t.startedAt && t.endedAt) {
      const extraMinutes = Math.max(0, minutesBetween(t.startedAt, t.endedAt) - booked * 60);
      const quarters = Math.ceil(extraMinutes / 15);
      if (quarters > 0) {
        const extraHours = quarters * 0.25;
        billed = booked + extraHours;
        charges.push({
          type: 'extra_time',
          description: `Extra time: ${extraMinutes} minutes beyond the ${booked} booked hours (${quarters} x 15 minutes at ${gbp(round(rate.hourlyRatePence / 4))})`,
          quantity: extraHours,
          netPence: round(quarters * (rate.hourlyRatePence / 4)),
          details: { extraMinutes, quarters }
        });
      }
    }
    if (actualMiles != null) {
      const allowance = billed * rate.includedMilesPerHour;
      const extra = miles1(actualMiles - allowance);
      if (extra > 0) {
        charges.push({
          type: 'extra_miles',
          description: `Extra miles: ${actualMiles} driven, ${allowance} included in ${billed} hours, ${extra} at ${gbp(rate.perMilePence)} a mile`,
          quantity: extra,
          netPence: round(extra * rate.perMilePence),
          details: { actualMiles, allowance, billedHours: billed }
        });
      }
    }
  } else {
    const w = waitingCharge(rate, t.waitingMinutes);
    if (w) charges.push(w);
    // Charged on the quoted miles; a large difference is flagged for the office to look at.
    if (actualMiles != null && t.quotedMiles && t.quotedMiles > 0) {
      const diff = actualMiles - t.quotedMiles;
      if (diff > 5 && diff > t.quotedMiles * 0.1) varianceFlag = `Driven ${actualMiles} miles against ${t.quotedMiles} quoted.`;
    }
  }
  if (t.parkingPence > 0) charges.push({ type: 'parking', description: 'Parking, at cost', quantity: 1, netPence: t.parkingPence });
  if (t.tollPence > 0) charges.push({ type: 'toll', description: 'Tolls and charges, at cost', quantity: 1, netPence: t.tollPence });
  return { charges, actualMiles, varianceFlag };
}
