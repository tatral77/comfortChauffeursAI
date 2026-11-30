import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  ChargeKind, ChargeRule, DEFAULT_VAT, Fare, Selection, VatConfig, VehicleRate,
  distanceLines, extraLines, hourlyLines, laterServices, vatOn, withVat
} from './fare-calculator';
import { PlacesService, Waypoint } from './places.service';

const toRate = (r: any): VehicleRate => ({
  perMilePence: r.per_mile_pence,
  emptyReturnPercent: Number(r.empty_return_percent),
  hourlyRatePence: r.hourly_rate_pence,
  waitingRatePerHourPence: r.waiting_rate_per_hour_pence,
  waitingFreeMinutes: r.waiting_free_minutes,
  waitingIncrementMinutes: r.waiting_increment_minutes,
  includedMilesPerHour: r.included_miles_per_hour,
  minimumHours: Number(r.minimum_hours)
});

const toRule = (r: any): ChargeRule => ({
  code: r.code,
  name: r.name,
  chargeType: r.charge_type,
  amountPence: r.amount_pence,
  percent: Number(r.percent),
  serviceTypes: r.service_types || [],
  mandatory: r.mandatory,
  windowStart: r.window_start ? String(r.window_start).slice(0, 5) : null,
  windowEnd: r.window_end ? String(r.window_end).slice(0, 5) : null,
  chargedWhen: r.charged_when === 'after_trip' ? 'after_trip' : 'booking',
  airportCodes: r.airport_codes || []
});

const SERVICE_TYPES = ['point-to-point', 'airport-pickup', 'airport-dropoff', 'hourly-hire'];
const RATE_FIELDS = ['per_mile_pence', 'hourly_rate_pence', 'waiting_rate_per_hour_pence'] as const;
const KINDS: ChargeKind[] = ['fare', 'extras', 'service', 'extra_time', 'extra_miles', 'waiting', 'parking', 'toll', 'other'];

function whole(v: any, name: string, max = 10_000_000): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > max) throw new BadRequestException(`${name} must be a whole number of pence, zero or more.`);
  return n;
}

function londonHHMM(iso?: string): string | null {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hour12: false }).format(d).replace('24:', '00:');
}

export interface QuoteInput {
  vehicleSlug?: string;
  serviceType?: string;
  hours?: number;
  pickupDateTime?: string;
  pickup?: Waypoint;
  dropoff?: Waypoint;
  returnJourney?: boolean;
  /** Where the return leg ends; defaults to the pickup. */
  returnTo?: Waypoint;
  extras?: Selection;
}

/** What may be added after the trip, with the rates, so the customer knows before they pay. */
export interface LaterCharges {
  waitingFreeMinutes: number;
  waitingIncrementMinutes: number;
  waitingPerIncrementPence: number;
  hourlyRatePence: number;
  perMilePence: number;
  includedMilesPerHour: number;
}

@Injectable()
export class PricingService {
  constructor(private readonly db: DatabaseService, private readonly places: PlacesService) {}

  /** The rate card row in force today for a vehicle (by slug), or null when the vehicle has none. */
  async rateForVehicle(slug: string): Promise<VehicleRate | null> {
    const r = await this.db.query(
      `SELECT vr.* FROM vehicle_rates vr JOIN vehicles v ON v.id = vr.vehicle_id
        WHERE v.slug = $1 AND vr.effective_from <= (NOW() AT TIME ZONE 'Europe/London')::date
        ORDER BY vr.effective_from DESC, vr.created_at DESC LIMIT 1`,
      [slug]
    );
    return r.rows[0] && r.rows[0].per_mile_pence > 0 ? toRate(r.rows[0]) : null;
  }

  /** The rate card row in force for the vehicle on a booking's job. */
  async rateForVehicleId(vehicleId: string): Promise<VehicleRate | null> {
    const r = await this.db.query(
      `SELECT * FROM vehicle_rates WHERE vehicle_id = $1 AND effective_from <= (NOW() AT TIME ZONE 'Europe/London')::date
        ORDER BY effective_from DESC, created_at DESC LIMIT 1`,
      [vehicleId]
    );
    return r.rows[0] ? toRate(r.rows[0]) : null;
  }

  async vatConfig(): Promise<VatConfig> {
    const v = (await this.db.query(`SELECT value FROM business_settings WHERE key = 'vat'`)).rows[0]?.value || {};
    const rate = Number(v.ratePercent);
    return {
      ratePercent: Number.isFinite(rate) && rate >= 0 && rate <= 100 ? rate : DEFAULT_VAT.ratePercent,
      taxable: { ...DEFAULT_VAT.taxable, ...(v.taxable || {}) }
    };
  }

  async setVatConfig(b: any, user: any) {
    const rate = Number(b?.ratePercent);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new BadRequestException('VAT must be between 0 and 100 percent.');
    const taxable: Record<string, boolean> = {};
    for (const k of KINDS) taxable[k] = b?.taxable?.[k] !== false;
    const before = await this.vatConfig();
    await this.db.query(
      `INSERT INTO business_settings (key, value) VALUES ('vat', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [JSON.stringify({ ratePercent: rate, taxable })]
    );
    await this.audit(user, 'business_settings', '00000000-0000-0000-0000-000000000000', 'update', before, { ratePercent: rate, taxable });
    return { success: true };
  }

  /** Active charges, in order, whose dates cover today. */
  async activeCharges(): Promise<ChargeRule[]> {
    const r = await this.db.query(
      `SELECT * FROM charge_rules
        WHERE active AND effective_from <= (NOW() AT TIME ZONE 'Europe/London')::date
          AND (effective_to IS NULL OR effective_to >= (NOW() AT TIME ZONE 'Europe/London')::date)
        ORDER BY sort_order, name`
    );
    return r.rows.map(toRule);
  }

  /** The optional services the booking forms offer: active, not automatic, not the ones with their own control. */
  async offeredServices() {
    const r = await this.db.query(
      `SELECT code, name, description, charge_type, amount_pence, service_types, charged_when, airport_codes FROM charge_rules
        WHERE active AND NOT mandatory AND code NOT IN ('child_seat', 'airport_parking')
          AND effective_from <= (NOW() AT TIME ZONE 'Europe/London')::date AND (effective_to IS NULL OR effective_to >= (NOW() AT TIME ZONE 'Europe/London')::date)
        ORDER BY sort_order, name`
    );
    return r.rows.map((x: any) => ({
      code: x.code, name: x.name, description: x.description, perPassenger: x.charge_type === 'per_passenger', amountPence: x.amount_pence,
      serviceTypes: x.service_types || [], chargedWhen: x.charged_when, airportCodes: x.airport_codes || []
    }));
  }

  laterCharges(rate: VehicleRate): LaterCharges {
    return {
      waitingFreeMinutes: rate.waitingFreeMinutes,
      waitingIncrementMinutes: rate.waitingIncrementMinutes,
      waitingPerIncrementPence: Math.round((rate.waitingRatePerHourPence * rate.waitingIncrementMinutes) / 60),
      hourlyRatePence: rate.hourlyRatePence,
      perMilePence: rate.perMilePence,
      includedMilesPerHour: rate.includedMilesPerHour
    };
  }

  /**
   * The fare shown and charged at booking: the journey (by miles or by hours) and the extras the customer chose, with VAT on its
   * own line. Waiting, parking, tolls and extra time or miles come later. Returns { available: false } when there is no rate.
   */
  async quote(b: QuoteInput) {
    const serviceType = String(b?.serviceType || 'point-to-point');
    const rate = b?.vehicleSlug ? await this.rateForVehicle(b.vehicleSlug) : null;
    const vat = await this.vatConfig();
    let lines;
    let route: { miles: number; minutes: number } | null = null;
    let legMiles: number[] = [];
    let includedMiles: number | undefined;
    let billableHours: number | undefined;
    const returnJourney = serviceType !== 'hourly-hire' && b?.returnJourney === true;

    if (serviceType === 'hourly-hire') {
      const hours = Number(b.hours);
      if (!rate || !Number.isFinite(hours) || hours <= 0 || hours > 24) return { available: false };
      const h = hourlyLines(rate, hours);
      lines = h.lines;
      includedMiles = h.includedMiles;
      billableHours = h.billableHours;
    } else {
      if (!b?.pickup || !b?.dropoff) throw new BadRequestException('Enter both a pickup and a drop-off address.');
      route = await this.places.route(b.pickup, b.dropoff);
      legMiles = [route.miles];
      let minutes = route.minutes;
      if (returnJourney) {
        const back = await this.places.route(b.dropoff, b.returnTo && (b.returnTo.placeId || b.returnTo.address) ? b.returnTo : b.pickup);
        legMiles.push(back.miles);
        minutes += back.minutes;
        route = { miles: Math.round((route.miles + back.miles) * 10) / 10, minutes };
      }
      if (!rate) return { available: false, ...route };
      lines = distanceLines(rate, legMiles, returnJourney);
    }
    const journeyNet = lines.reduce((s, l) => s + l.amountPence, 0);
    const rules = await this.activeCharges();
    const extras = extraLines(journeyNet, rules, serviceType, londonHHMM(b.pickupDateTime), b.extras || {});
    const fare: Fare = withVat([...lines, ...extras], vat);
    // Services chosen that are charged after the journey: not in the fare now, but shown so nobody is surprised.
    const later = laterServices(rules, serviceType, b.extras || {}).map((x) => {
      const vatPence = vatOn(x.netPence, 'service', vat);
      return { ...x, vatPence, totalPence: x.netPence + vatPence };
    });
    return {
      available: true,
      type: serviceType === 'hourly-hire' ? 'hourly' : 'transfer',
      ...(route || {}),
      returnJourney,
      legMiles,
      includedMiles,
      billableHours,
      ...fare,
      laterServices: later,
      laterCharges: rate ? this.laterCharges(rate) : null
    };
  }

  // ----- Admin -----

  async listVehicleRates() {
    const cols = `per_mile_pence, empty_return_percent, hourly_rate_pence, waiting_rate_per_hour_pence, waiting_free_minutes, waiting_increment_minutes, included_miles_per_hour, minimum_hours`;
    const r = await this.db.query(
      `SELECT v.id AS vehicle_id, v.slug, v.display_name, v.active,
              cur.id AS rate_id, cur.effective_from, cur.per_mile_pence, cur.empty_return_percent, cur.hourly_rate_pence,
              cur.waiting_rate_per_hour_pence, cur.waiting_free_minutes, cur.waiting_increment_minutes, cur.included_miles_per_hour, cur.minimum_hours,
              (SELECT row_to_json(n) FROM (SELECT effective_from, ${cols}
                 FROM vehicle_rates f WHERE f.vehicle_id = v.id AND f.effective_from > (NOW() AT TIME ZONE 'Europe/London')::date
                 ORDER BY f.effective_from LIMIT 1) n) AS upcoming
         FROM vehicles v
         LEFT JOIN LATERAL (SELECT * FROM vehicle_rates x WHERE x.vehicle_id = v.id AND x.effective_from <= (NOW() AT TIME ZONE 'Europe/London')::date
                             ORDER BY x.effective_from DESC, x.created_at DESC LIMIT 1) cur ON TRUE
        ORDER BY v.active DESC, v.display_name`
    );
    return r.rows;
  }

  async rateHistory(vehicleId: string) {
    const r = await this.db.query(
      `SELECT vr.id, vr.effective_from, vr.per_mile_pence, vr.empty_return_percent, vr.hourly_rate_pence, vr.waiting_rate_per_hour_pence,
              vr.waiting_free_minutes, vr.waiting_increment_minutes, vr.included_miles_per_hour, vr.minimum_hours, vr.created_at, p.full_name AS changed_by
         FROM vehicle_rates vr LEFT JOIN profiles p ON p.id = vr.created_by_user_id
        WHERE vr.vehicle_id = $1 ORDER BY vr.effective_from DESC, vr.created_at DESC LIMIT 30`,
      [vehicleId]
    );
    return r.rows;
  }

  /** Saves a new set of rates for a vehicle from a date. The earlier rows stay as history. */
  async setVehicleRate(vehicleId: string, b: any, user: any) {
    const v = await this.db.query(`SELECT id, display_name FROM vehicles WHERE id = $1`, [vehicleId]);
    if (!v.rows[0]) throw new NotFoundException('Vehicle not found.');
    const [perMile, hourly, waiting] = RATE_FIELDS.map((f) => whole(b?.[f], f));
    if (perMile <= 0) throw new BadRequestException('Enter a rate per mile.');
    const minimumHours = Number(b?.minimum_hours ?? 3);
    if (!Number.isFinite(minimumHours) || minimumHours <= 0 || minimumHours > 24) throw new BadRequestException('Minimum hours must be between 0.5 and 24.');
    const pct = Number(b?.empty_return_percent ?? 50);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new BadRequestException('The empty-return share must be between 0 and 100 percent.');
    const free = Number(b?.waiting_free_minutes ?? 45);
    const step = Number(b?.waiting_increment_minutes ?? 15);
    const incl = Number(b?.included_miles_per_hour ?? 10);
    if (!Number.isInteger(free) || free < 0 || free > 600) throw new BadRequestException('Free waiting minutes must be a whole number from 0 to 600.');
    if (!Number.isInteger(step) || step < 1 || step > 240) throw new BadRequestException('The waiting step must be a whole number of minutes from 1 to 240.');
    if (!Number.isInteger(incl) || incl < 0 || incl > 200) throw new BadRequestException('Included miles per hour must be a whole number from 0 to 200.');
    const effective = typeof b?.effective_from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.effective_from) ? b.effective_from : null;
    const before = (await this.listVehicleRates()).find((x) => x.vehicle_id === vehicleId);
    const ins = await this.db.query(
      `INSERT INTO vehicle_rates (vehicle_id, effective_from, per_mile_pence, hourly_rate_pence, waiting_rate_per_hour_pence, minimum_hours,
                                  empty_return_percent, waiting_free_minutes, waiting_increment_minutes, included_miles_per_hour, created_by_user_id)
       VALUES ($1, COALESCE($2::date, (NOW() AT TIME ZONE 'Europe/London')::date), $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id, effective_from`,
      [vehicleId, effective, perMile, hourly, waiting, minimumHours, pct, free, step, incl, user?.id || null]
    );
    await this.audit(user, 'vehicle_rates', vehicleId, 'update', before, { ...b, effective_from: ins.rows[0].effective_from });
    return { success: true, id: ins.rows[0].id };
  }

  async listCharges() {
    const r = await this.db.query(`SELECT * FROM charge_rules ORDER BY sort_order, name`);
    return r.rows;
  }

  private chargeValues(b: any) {
    const code = String(b?.code || '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]{1,38}$/.test(code)) throw new BadRequestException('Code must be lower-case letters, numbers and underscores, for example airport_parking.');
    const name = String(b?.name || '').trim();
    if (!name || name.length > 120) throw new BadRequestException('Enter a name for the charge.');
    const type = b?.charge_type;
    if (!['fixed', 'per_unit', 'percent', 'per_passenger'].includes(type)) throw new BadRequestException('Choose fixed, per unit, per passenger or percent.');
    const chargedWhen = b?.charged_when === 'after_trip' ? 'after_trip' : 'booking';
    const airport_codes = (Array.isArray(b?.airport_codes) ? b.airport_codes : []).map((c: any) => String(c).trim().toUpperCase()).filter((c: string) => /^[A-Z]{3,4}$/.test(c));
    const service_types = (Array.isArray(b?.service_types) ? b.service_types : []).filter((s: string) => SERVICE_TYPES.includes(s));
    const time = (t: any) => (typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : null);
    const ws = time(b?.window_start), we = time(b?.window_end);
    if (!!ws !== !!we) throw new BadRequestException('Enter both a start and an end time, or neither.');
    const percent = Number(b?.percent || 0);
    if (!Number.isFinite(percent) || percent < 0 || percent > 500) throw new BadRequestException('Percent must be between 0 and 500.');
    const date = (d: any) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
    return {
      code, name, description: b?.description ? String(b.description).slice(0, 500) : null, type,
      amount: type === 'percent' ? 0 : whole(b?.amount_pence, 'Amount'),
      percent: type === 'percent' ? percent : 0,
      service_types, charged_when: chargedWhen, airport_codes, mandatory: !!b?.mandatory, ws, we, active: b?.active !== false,
      from: date(b?.effective_from), to: date(b?.effective_to), sort: Number.isInteger(b?.sort_order) ? b.sort_order : 100
    };
  }

  async createCharge(b: any, user: any) {
    const c = this.chargeValues(b);
    try {
      const r = await this.db.query(
        `INSERT INTO charge_rules (code, name, description, charge_type, amount_pence, percent, service_types, mandatory, window_start, window_end, active, effective_from, effective_to, sort_order, updated_by_user_id, charged_when, airport_codes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12::date, CURRENT_DATE),$13,$14,$15,$16,$17) RETURNING id`,
        [c.code, c.name, c.description, c.type, c.amount, c.percent, c.service_types, c.mandatory, c.ws, c.we, c.active, c.from, c.to, c.sort, user?.id || null, c.charged_when, c.airport_codes]
      );
      await this.audit(user, 'charge_rules', r.rows[0].id, 'create', null, b);
      return { success: true, id: r.rows[0].id };
    } catch (e: any) {
      if (e.code === '23505') throw new BadRequestException('A charge with that code already exists.');
      throw e;
    }
  }

  async updateCharge(id: string, b: any, user: any) {
    const before = (await this.db.query(`SELECT * FROM charge_rules WHERE id = $1`, [id])).rows[0];
    if (!before) throw new NotFoundException('Charge not found.');
    // The code is how bookings find the charge, so it cannot change after creation.
    const c = this.chargeValues({ ...b, code: before.code });
    await this.db.query(
      `UPDATE charge_rules SET name=$2, description=$3, charge_type=$4, amount_pence=$5, percent=$6, service_types=$7, mandatory=$8,
              window_start=$9, window_end=$10, active=$11, effective_from=COALESCE($12::date, effective_from), effective_to=$13, sort_order=$14,
              updated_by_user_id=$15, charged_when=$16, airport_codes=$17, updated_at=NOW() WHERE id=$1`,
      [id, c.name, c.description, c.type, c.amount, c.percent, c.service_types, c.mandatory, c.ws, c.we, c.active, c.from, c.to, c.sort, user?.id || null, c.charged_when, c.airport_codes]
    );
    await this.audit(user, 'charge_rules', id, 'update', before, b);
    return { success: true };
  }

  async deleteCharge(id: string, user: any) {
    const before = (await this.db.query(`DELETE FROM charge_rules WHERE id = $1 RETURNING *`, [id])).rows[0];
    if (!before) throw new NotFoundException('Charge not found.');
    await this.audit(user, 'charge_rules', id, 'delete', before, null);
    return { success: true };
  }

  private async audit(user: any, entity: string, id: string, action: string, before: any, after: any) {
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, previous_state, new_state, metadata)
       VALUES ($1, 'admin', $2, $3, $4, $5, $6, '{}'::jsonb)`,
      [user?.id || null, entity, id, action, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null]
    );
  }
}
