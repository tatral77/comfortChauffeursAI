import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PricingService } from '../places/pricing.service';
import { PaymentLinksService } from '../finance/payment-links.service';
import { ChargeKind, VehicleRate, postTripCharges, vatOn } from '../places/fare-calculator';

const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;
const CHARGE_TYPES = ['extra_time', 'extra_miles', 'waiting', 'parking', 'toll', 'service', 'other'] as const;

function mileage(v: any, name: string): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 9_999_999) throw new BadRequestException(`${name} must be a number of miles, zero or more.`);
  return Math.round(n * 10) / 10;
}
function pence(v: any, name: string, max = 1_000_000): number {
  const n = Number(v ?? 0);
  if (!Number.isInteger(n) || n < 0 || n > max) throw new BadRequestException(`${name} must be a whole number of pence, zero or more.`);
  return n;
}

/**
 * What the chauffeur records for each job (start and end mileage and times, parking and tolls) and the charges that follow from it
 * (extra time, extra miles, waiting, parking, tolls). Charges start as drafts; the office checks and approves them, the customer
 * is told, and they are paid like any other balance on the booking (hosted payment link, card or cash).
 */
@Injectable()
export class TripsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly pricing: PricingService,
    private readonly links: PaymentLinksService,
    private readonly notifications: NotificationsService
  ) {}

  // ===============================================================================================
  // Chauffeur
  // ===============================================================================================

  private async myJob(userId: string, jobId: string) {
    const ch = (await this.db.query(`SELECT id FROM chauffeurs WHERE user_id = $1`, [userId])).rows[0];
    if (!ch) throw new ForbiddenException('User is not registered as an active company chauffeur.');
    const j = (await this.db.query(
      `SELECT bj.id, bj.booking_id, bj.service_type, bj.hourly_hours, bj.service_status
         FROM booking_jobs bj JOIN assignments a ON a.job_id = bj.id AND a.chauffeur_id = $1 AND a.status IN ('assigned', 'acknowledged')
        WHERE bj.id = $2 AND bj.assigned_chauffeur_id = $1`,
      [ch.id, jobId]
    )).rows[0];
    if (!j) throw new ForbiddenException('Access denied: Job is not currently assigned to you.');
    return j;
  }

  private logView(l: any, j: any) {
    return {
      jobId: j.id,
      kind: j.service_type === 'hourly-hire' ? 'hourly' : 'distance',
      bookedHours: j.hourly_hours ? Number(j.hourly_hours) : null,
      startMileage: l?.start_mileage != null ? Number(l.start_mileage) : null,
      endMileage: l?.end_mileage != null ? Number(l.end_mileage) : null,
      startedAt: l?.started_at || null,
      endedAt: l?.ended_at || null,
      parkingPence: l?.parking_pence || 0,
      tollPence: l?.toll_pence || 0,
      notes: l?.notes || null,
      miles: l?.start_mileage != null && l?.end_mileage != null ? Math.round((Number(l.end_mileage) - Number(l.start_mileage)) * 10) / 10 : null
    };
  }

  async chauffeurView(userId: string, jobId: string) {
    const j = await this.myJob(userId, jobId);
    const l = (await this.db.query(`SELECT * FROM job_trip_logs WHERE job_id = $1`, [jobId])).rows[0];
    return this.logView(l, j);
  }

  /** The chauffeur starts the booking: the start mileage and the start time are recorded. */
  async start(userId: string, jobId: string, dto: { start_mileage?: number; occurred_at?: string }) {
    const j = await this.myJob(userId, jobId);
    const start = mileage(dto?.start_mileage, 'Start mileage');
    const at = this.when(dto?.occurred_at);
    const existing = (await this.db.query(`SELECT * FROM job_trip_logs WHERE job_id = $1`, [jobId])).rows[0];
    if (existing?.started_at) {
      // A repeat of the same entry changes nothing; a different one is a correction the office must make.
      if (Number(existing.start_mileage) === start) return this.logView(existing, j);
      throw new BadRequestException('The start mileage is already recorded. Ask the office to correct it.');
    }
    const r = (await this.db.query(
      `INSERT INTO job_trip_logs (job_id, booking_id, start_mileage, started_at, recorded_by) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (job_id) DO UPDATE SET start_mileage = EXCLUDED.start_mileage, started_at = EXCLUDED.started_at, updated_at = NOW() RETURNING *`,
      [jobId, j.booking_id, start, at.toISOString(), userId]
    )).rows[0];
    return this.logView(r, j);
  }

  /** Parking and tolls paid on the trip. They can be entered any time before the end. */
  async costs(userId: string, jobId: string, dto: { parking_pence?: number; toll_pence?: number; notes?: string }) {
    const j = await this.myJob(userId, jobId);
    const existing = (await this.db.query(`SELECT * FROM job_trip_logs WHERE job_id = $1`, [jobId])).rows[0];
    if (!existing) throw new BadRequestException('Record the start mileage first.');
    if (existing.ended_at) throw new BadRequestException('The trip has ended. Ask the office to correct any costs.');
    const r = (await this.db.query(
      `UPDATE job_trip_logs SET parking_pence = $2, toll_pence = $3, notes = COALESCE($4, notes), updated_at = NOW() WHERE job_id = $1 RETURNING *`,
      [jobId, pence(dto?.parking_pence ?? existing.parking_pence, 'Parking'), pence(dto?.toll_pence ?? existing.toll_pence, 'Tolls'), dto?.notes ? String(dto.notes).slice(0, 500) : null]
    )).rows[0];
    return this.logView(r, j);
  }

  /** The chauffeur ends the booking: the end mileage and time are recorded and the charges are worked out as drafts. */
  async end(userId: string, jobId: string, dto: { end_mileage?: number; parking_pence?: number; toll_pence?: number; notes?: string; occurred_at?: string }) {
    const j = await this.myJob(userId, jobId);
    const existing = (await this.db.query(`SELECT * FROM job_trip_logs WHERE job_id = $1`, [jobId])).rows[0];
    if (!existing?.started_at) throw new BadRequestException('Record the start mileage before the end mileage.');
    const end = mileage(dto?.end_mileage, 'End mileage');
    if (end < Number(existing.start_mileage)) throw new BadRequestException(`The end mileage cannot be lower than the start mileage (${Number(existing.start_mileage)}).`);
    if (existing.ended_at) {
      if (Number(existing.end_mileage) === end) return this.logView(existing, j);
      throw new BadRequestException('The end mileage is already recorded. Ask the office to correct it.');
    }
    const at = this.when(dto?.occurred_at);
    if (at.getTime() < new Date(existing.started_at).getTime()) throw new BadRequestException('The end time is before the start time. Check the phone clock.');
    const r = (await this.db.query(
      `UPDATE job_trip_logs SET end_mileage = $2, ended_at = $3, parking_pence = $4, toll_pence = $5, notes = COALESCE($6, notes), updated_at = NOW() WHERE job_id = $1 RETURNING *`,
      [jobId, end, at.toISOString(), pence(dto?.parking_pence ?? existing.parking_pence, 'Parking'), pence(dto?.toll_pence ?? existing.toll_pence, 'Tolls'), dto?.notes ? String(dto.notes).slice(0, 500) : null]
    )).rows[0];
    await this.buildDraftCharges(j.booking_id).catch(() => undefined);
    this.notifications.notifyRoles({
      title: 'Trip charges to check',
      body: 'A chauffeur recorded the end of a trip. Review the extra charges before they are sent to the customer.',
      category: 'booking_update',
      reference: undefined,
      route: `/(admin)/booking/${j.booking_id}`
    } as any, ['admin', 'finance']).catch(() => undefined);
    return this.logView(r, j);
  }

  private when(iso?: string): Date {
    const d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) throw new BadRequestException('The time is not valid.');
    if (d.getTime() > Date.now() + 5 * 60 * 1000) throw new BadRequestException('The time is in the future. Check the phone clock.');
    return d;
  }

  // ===============================================================================================
  // Working out the charges
  // ===============================================================================================

  /** The vehicle's rates as they were when the booking was made, so a later rate change does not alter a booked fare. */
  private async rateAtBooking(vehicleId: string, bookedAt: Date): Promise<VehicleRate | null> {
    const r = (await this.db.query(
      `SELECT * FROM vehicle_rates WHERE vehicle_id = $1 AND effective_from <= ($2::timestamptz AT TIME ZONE 'Europe/London')::date
        ORDER BY effective_from DESC, created_at DESC LIMIT 1`,
      [vehicleId, bookedAt.toISOString()]
    )).rows[0];
    if (!r || r.per_mile_pence <= 0) return this.pricing.rateForVehicleId(vehicleId);
    return {
      perMilePence: r.per_mile_pence, emptyReturnPercent: Number(r.empty_return_percent), hourlyRatePence: r.hourly_rate_pence,
      waitingRatePerHourPence: r.waiting_rate_per_hour_pence, waitingFreeMinutes: r.waiting_free_minutes,
      waitingIncrementMinutes: r.waiting_increment_minutes, includedMilesPerHour: r.included_miles_per_hour, minimumHours: Number(r.minimum_hours)
    };
  }

  /**
   * (Re)creates the draft charges for every finished trip on a booking. Drafts are replaced; charges the office has approved
   * or paid are never touched, and the same kind of charge is not added twice for a job.
   */
  async buildDraftCharges(bookingId: string) {
    const bk = (await this.db.query(`SELECT id, created_at FROM bookings WHERE id = $1`, [bookingId])).rows[0];
    if (!bk) throw new NotFoundException('Booking not found.');
    const vat = await this.pricing.vatConfig();
    const jobs = (await this.db.query(
      `SELECT bj.id, bj.vehicle_id, bj.service_type, bj.hourly_hours, bj.pickup_at, bj.requested_dropoff_at, bj.quoted_miles, bj.is_cancelled, bj.services,
              t.start_mileage, t.end_mileage, t.started_at, t.ended_at, t.parking_pence, t.toll_pence
         FROM booking_jobs bj JOIN job_trip_logs t ON t.job_id = bj.id
        WHERE bj.booking_id = $1 AND t.ended_at IS NOT NULL`,
      [bookingId]
    )).rows;
    let created = 0;
    for (const j of jobs) {
      const rate = await this.rateAtBooking(j.vehicle_id, new Date(bk.created_at));
      if (!rate) continue;
      const hourly = j.service_type === 'hourly-hire';
      const booked = j.hourly_hours ? Number(j.hourly_hours) : Math.max(rate.minimumHours, (new Date(j.requested_dropoff_at).getTime() - new Date(j.pickup_at).getTime()) / 3600000);
      const calc = postTripCharges(rate, {
        kind: hourly ? 'hourly' : 'distance',
        bookedHours: booked,
        quotedMiles: j.quoted_miles ? Number(j.quoted_miles) : undefined,
        startMileage: j.start_mileage != null ? Number(j.start_mileage) : null,
        endMileage: j.end_mileage != null ? Number(j.end_mileage) : null,
        startedAt: j.started_at ? new Date(j.started_at) : null,
        endedAt: j.ended_at ? new Date(j.ended_at) : null,
        waitingMinutes: 0, // waiting comes from the waiting sessions below
        parkingPence: j.parking_pence || 0,
        tollPence: j.toll_pence || 0
      });
      const wanted: { type: string; description: string; quantity: number; net: number; vat?: number; source: string; details?: any }[] = calc.charges.map((c) => ({
        type: c.type, description: c.description, quantity: c.quantity, net: c.netPence, source: c.type === 'parking' || c.type === 'toll' ? 'chauffeur' : 'system', details: c.details
      }));
      if (!hourly) {
        // Waiting the chauffeur recorded and the office approved (Waiting panel). The rate and free time come from the vehicle.
        const w = (await this.db.query(
          `SELECT COALESCE(SUM(customer_charge_pence), 0)::int AS pence, COALESCE(SUM(billable_minutes), 0)::int AS minutes, COALESCE(SUM(duration_seconds), 0)::int AS seconds
             FROM waiting_sessions WHERE job_id = $1 AND status IN ('approved', 'adjusted') AND NOT COALESCE(waived, FALSE)`, [j.id]
        )).rows[0];
        if (w.pence > 0) {
          wanted.push({ type: 'waiting', description: `Waiting time: ${Math.round(w.seconds / 60)} minutes (free time and rate set for the vehicle), ${w.minutes} minutes charged`, quantity: w.minutes, net: w.pence, source: 'system', details: { waitedSeconds: w.seconds, billableMinutes: w.minutes } });
        }
      }
      // Services the customer asked for that are charged after the journey (Windsor Suite, meet and greet...), at the price kept with the booking.
      for (const sv of Array.isArray(j.services) ? j.services : []) {
        if (sv.chargedWhen !== 'after_trip') continue;
        // Airport services carry the price worked out at booking (net, VAT and description), so the total is exactly what the customer was told.
        if (typeof sv.netPence === 'number') {
          wanted.push({ type: 'service', description: String(sv.description || sv.name), quantity: Math.max(1, Number(sv.quantity) || 1), net: sv.netPence, vat: Number(sv.vatPence) || 0, source: 'system', details: { code: sv.code, model: sv.model, vatIncluded: sv.vatIncluded } });
          continue;
        }
        const qty = Math.max(1, Number(sv.quantity) || 1);
        wanted.push({
          type: 'service',
          description: `${sv.name}${sv.perPassenger ? `: ${qty} passenger${qty === 1 ? '' : 's'} at ${gbp(sv.unitPence)} each` : ''}`,
          quantity: qty, net: sv.unitPence * qty, source: 'system', details: { code: sv.code, unitPence: sv.unitPence }
        });
      }
      if (calc.varianceFlag) await this.db.query(`UPDATE job_trip_logs SET variance_flag = $2 WHERE job_id = $1`, [j.id, calc.varianceFlag]);
      await this.db.query(`DELETE FROM booking_charges WHERE job_id = $1 AND status = 'pending' AND source IN ('system', 'chauffeur')`, [j.id]);
      const have = new Set((await this.db.query(`SELECT charge_type, details->>'code' AS code FROM booking_charges WHERE job_id = $1 AND status IN ('approved', 'paid')`, [j.id])).rows.map((r: any) => `${r.charge_type}${r.code ? ':' + r.code : ''}`));
      for (const c of wanted) {
        if (have.has(`${c.type}${c.details?.code ? ':' + c.details.code : ''}`) || c.net <= 0) continue;
        const v = c.vat !== undefined ? c.vat : vatOn(c.net, c.type as ChargeKind, vat);
        await this.db.query(
          `INSERT INTO booking_charges (booking_id, job_id, charge_type, description, quantity, net_pence, vat_pence, total_pence, status, source, details)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9,$10)`,
          [bookingId, j.id, c.type, c.description.slice(0, 240), c.quantity, c.net, v, c.net + v, c.source, JSON.stringify(c.details || {})]
        );
        created++;
      }
    }
    return { created };
  }

  // ===============================================================================================
  // Office
  // ===============================================================================================

  private async balance(bookingId: string) {
    const o = await this.links.outstanding(this.db, bookingId);
    return { farePence: o.farePence, paidPence: o.paidPence, outstandingPence: o.outstandingPence };
  }

  /**
   * The fare the customer is actually charged for the booking itself: the accepted itinerary or quote when there is one, else the fare worked
   * out at booking time. It is shown above the extra charges, so the lines add up to what is to pay. (VAT is only known for the booking-time fare.)
   */
  private agreedFare(bk: any, bal: { farePence: number | null }, charges: any[]) {
    const later = charges.filter((c: any) => ['approved', 'paid'].includes(c.status)).reduce((n: number, c: any) => n + Number(c.total_pence || 0), 0);
    const base = bal.farePence == null ? null : bal.farePence - later;
    if (base == null) return bk.fare_total_pence == null ? null : { netPence: bk.fare_net_pence, vatPence: bk.fare_vat_pence, totalPence: bk.fare_total_pence };
    if (bk.fare_total_pence != null && Number(bk.fare_total_pence) === base) return { netPence: bk.fare_net_pence, vatPence: bk.fare_vat_pence, totalPence: bk.fare_total_pence };
    return { netPence: null, vatPence: null, totalPence: base };
  }

  async forBooking(bookingId: string) {
    const bk = (await this.db.query(`SELECT id, public_reference, fare_net_pence, fare_vat_pence, fare_total_pence, payment_preference FROM bookings WHERE id = $1`, [bookingId])).rows[0];
    if (!bk) throw new NotFoundException('Booking not found.');
    const jobs = (await this.db.query(
      `SELECT bj.id, bj.service_type, bj.hourly_hours, bj.quoted_miles, bj.return_journey, t.start_mileage, t.end_mileage, t.started_at, t.ended_at,
              t.parking_pence, t.toll_pence, t.notes, t.variance_flag, v.display_name AS vehicle
         FROM booking_jobs bj LEFT JOIN job_trip_logs t ON t.job_id = bj.id LEFT JOIN vehicles v ON v.id = bj.vehicle_id
        WHERE bj.booking_id = $1 ORDER BY bj.pickup_at`, [bookingId]
    )).rows;
    const charges = (await this.db.query(`SELECT * FROM booking_charges WHERE booking_id = $1 ORDER BY created_at`, [bookingId])).rows;
    const waiting = (await this.db.query(
      `SELECT COUNT(*)::int AS n FROM waiting_sessions ws JOIN booking_jobs bj ON bj.id = ws.job_id WHERE bj.booking_id = $1 AND ws.status = 'ended'`, [bookingId]
    )).rows[0].n;
    return {
      bookingId,
      reference: bk.public_reference,
      paymentPreference: bk.payment_preference || null,
      bookingFare: this.agreedFare(bk, await this.balance(bookingId), charges),
      jobs: jobs.map((j: any) => ({
        jobId: j.id, vehicle: j.vehicle, kind: j.service_type === 'hourly-hire' ? 'hourly' : 'distance', bookedHours: j.hourly_hours ? Number(j.hourly_hours) : null,
        quotedMiles: j.quoted_miles ? Number(j.quoted_miles) : null, returnJourney: j.return_journey,
        startMileage: j.start_mileage != null ? Number(j.start_mileage) : null, endMileage: j.end_mileage != null ? Number(j.end_mileage) : null,
        startedAt: j.started_at, endedAt: j.ended_at, parkingPence: j.parking_pence || 0, tollPence: j.toll_pence || 0, notes: j.notes, varianceFlag: j.variance_flag
      })),
      charges: charges.map((c: any) => this.chargeView(c)),
      waitingAwaitingApproval: waiting,
      ...(await this.balance(bookingId))
    };
  }

  private chargeView(c: any) {
    return {
      id: c.id, jobId: c.job_id, type: c.charge_type, description: c.description, quantity: Number(c.quantity), netPence: c.net_pence, vatPence: c.vat_pence,
      totalPence: c.total_pence, status: c.status, source: c.source, waivedReason: c.waived_reason, approvedAt: c.approved_at, createdAt: c.created_at
    };
  }

  async calculate(bookingId: string) {
    const r = await this.buildDraftCharges(bookingId);
    return { ...r, ...(await this.forBooking(bookingId)) };
  }

  async addCharge(bookingId: string, b: any, user: any) {
    const bk = (await this.db.query(`SELECT id FROM bookings WHERE id = $1`, [bookingId])).rows[0];
    if (!bk) throw new NotFoundException('Booking not found.');
    if (!CHARGE_TYPES.includes(b?.charge_type)) throw new BadRequestException('Choose a charge type.');
    const description = String(b?.description || '').trim();
    if (!description) throw new BadRequestException('Describe the charge.');
    const net = pence(b?.net_pence, 'Amount');
    if (net <= 0) throw new BadRequestException('Enter an amount greater than zero.');
    const vat = vatOn(net, b.charge_type as ChargeKind, await this.pricing.vatConfig());
    const jobId = (await this.db.query(`SELECT id FROM booking_jobs WHERE booking_id = $1 ORDER BY pickup_at LIMIT 1`, [bookingId])).rows[0]?.id || null;
    const r = (await this.db.query(
      `INSERT INTO booking_charges (booking_id, job_id, charge_type, description, quantity, net_pence, vat_pence, total_pence, status, source, created_by)
       VALUES ($1,$2,$3,$4,1,$5,$6,$7,'pending','admin',$8) RETURNING *`,
      [bookingId, jobId, b.charge_type, description.slice(0, 240), net, vat, net + vat, user?.id || null]
    )).rows[0];
    return this.chargeView(r);
  }

  async editCharge(id: string, b: any) {
    const c = (await this.db.query(`SELECT * FROM booking_charges WHERE id = $1`, [id])).rows[0];
    if (!c) throw new NotFoundException('Charge not found.');
    if (c.status !== 'pending') throw new BadRequestException('Only a charge that has not been approved can be edited.');
    const description = b?.description != null ? String(b.description).trim().slice(0, 240) : c.description;
    if (!description) throw new BadRequestException('Describe the charge.');
    const net = b?.net_pence != null ? pence(b.net_pence, 'Amount') : c.net_pence;
    const vat = vatOn(net, c.charge_type as ChargeKind, await this.pricing.vatConfig());
    const r = (await this.db.query(
      `UPDATE booking_charges SET description = $2, net_pence = $3, vat_pence = $4, total_pence = $5, source = 'admin', updated_at = NOW() WHERE id = $1 RETURNING *`,
      [id, description, net, vat, net + vat]
    )).rows[0];
    return this.chargeView(r);
  }

  async waive(id: string, reason: string, user: any) {
    if (String(reason || '').trim().length < 3) throw new BadRequestException('Give a reason for waiving the charge.');
    const c = (await this.db.query(`SELECT * FROM booking_charges WHERE id = $1`, [id])).rows[0];
    if (!c) throw new NotFoundException('Charge not found.');
    if (c.status === 'paid') throw new BadRequestException('This charge has been paid. Use a refund instead.');
    await this.db.query(`UPDATE booking_charges SET status = 'waived', waived_reason = $2, approved_by = $3, approved_at = NOW(), updated_at = NOW() WHERE id = $1`, [id, String(reason).trim().slice(0, 300), user?.id || null]);
    await this.refreshBalance(c.booking_id);
    return { success: true };
  }

  /** Approves the drafts (all of them, or the ones listed), brings the booking balance up to date and tells the customer. */
  async approve(bookingId: string, ids: string[] | undefined, user: any) {
    const bk = (await this.db.query(`SELECT id, public_reference, customer_user_id, booker_email, booker_name FROM bookings WHERE id = $1`, [bookingId])).rows[0];
    if (!bk) throw new NotFoundException('Booking not found.');
    const upd = (await this.db.query(
      `UPDATE booking_charges SET status = 'approved', approved_by = $2, approved_at = NOW(), updated_at = NOW()
        WHERE booking_id = $1 AND status = 'pending' AND ($3::uuid[] IS NULL OR id = ANY($3::uuid[])) RETURNING total_pence`,
      [bookingId, user?.id || null, ids && ids.length ? ids : null]
    )).rows;
    if (!upd.length) throw new BadRequestException('There are no charges waiting for approval.');
    const added = upd.reduce((s: number, r: any) => s + r.total_pence, 0);
    const bal = await this.refreshBalance(bookingId);
    const text = `Charges of ${gbp(added)} (including VAT where it applies) have been added to booking ${bk.public_reference} for time, mileage, waiting, parking or tolls during your journey. The balance to pay is ${gbp(bal.outstandingPence ?? added)}. You can pay in the app or on our website.`;
    if (bk.customer_user_id) {
      this.notifications.createNotification({
        userId: bk.customer_user_id, title: 'Extra charges on your booking', body: text.slice(0, 220), category: 'booking_update', reference: bk.public_reference,
        route: `/(customer)/trip/${bk.public_reference}`
      } as any).catch(() => undefined);
    }
    if (bk.booker_email) {
      await this.notifications.queueEmail({
        eventKey: `charges-${bookingId}-${Date.now()}`.slice(0, 100), recordType: 'booking', recordId: bookingId, template: 'booking_charges_due', to: bk.booker_email,
        subject: `Extra charges on booking ${bk.public_reference}`, payload: { reference: bk.public_reference, type: 'payment', rawContent: `Dear ${bk.booker_name || 'customer'},\n\n${text}` }
      });
    }
    return { approved: upd.length, addedPence: added, ...(await this.forBooking(bookingId)) };
  }

  /** Keeps the booking's stored balance and payment status in step with what is owed after charges change. */
  private async refreshBalance(bookingId: string) {
    const o = await this.links.outstanding(this.db, bookingId);
    if (o.outstandingPence != null) {
      const status = o.outstandingPence === 0 ? 'paid' : o.paidPence > 0 ? 'part_paid' : 'unpaid';
      await this.db.query(`UPDATE bookings SET balance_due_pence = $2, payment_status = $3, updated_at = NOW() WHERE id = $1 AND payment_status NOT IN ('refunded', 'part_refunded', 'disputed')`, [bookingId, o.outstandingPence, status]);
    }
    return o;
  }

  /** The office corrects what the chauffeur entered (a typing slip, a forgotten end), with a reason. */
  async correctLog(jobId: string, b: any, user: any) {
    if (String(b?.reason || '').trim().length < 3) throw new BadRequestException('Give a reason for the correction.');
    const j = (await this.db.query(`SELECT id, booking_id FROM booking_jobs WHERE id = $1`, [jobId])).rows[0];
    if (!j) throw new NotFoundException('Job not found.');
    const before = (await this.db.query(`SELECT * FROM job_trip_logs WHERE job_id = $1`, [jobId])).rows[0] || null;
    const start = b.start_mileage != null ? mileage(b.start_mileage, 'Start mileage') : before?.start_mileage != null ? Number(before.start_mileage) : null;
    const end = b.end_mileage != null ? mileage(b.end_mileage, 'End mileage') : before?.end_mileage != null ? Number(before.end_mileage) : null;
    if (start != null && end != null && end < start) throw new BadRequestException('The end mileage cannot be lower than the start mileage.');
    const iso = (v: any, cur: any) => (v ? new Date(v).toISOString() : cur ? new Date(cur).toISOString() : null);
    const sAt = iso(b.started_at, before?.started_at), eAt = iso(b.ended_at, before?.ended_at);
    if (sAt && eAt && new Date(eAt) < new Date(sAt)) throw new BadRequestException('The end time is before the start time.');
    const parking = b.parking_pence != null ? pence(b.parking_pence, 'Parking') : before?.parking_pence || 0;
    const toll = b.toll_pence != null ? pence(b.toll_pence, 'Tolls') : before?.toll_pence || 0;
    await this.db.query(
      `INSERT INTO job_trip_logs (job_id, booking_id, start_mileage, end_mileage, started_at, ended_at, parking_pence, toll_pence, recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (job_id) DO UPDATE SET start_mileage = EXCLUDED.start_mileage, end_mileage = EXCLUDED.end_mileage, started_at = EXCLUDED.started_at,
         ended_at = EXCLUDED.ended_at, parking_pence = EXCLUDED.parking_pence, toll_pence = EXCLUDED.toll_pence, variance_flag = NULL, updated_at = NOW()`,
      [jobId, j.booking_id, start, end, sAt, eAt, parking, toll, user?.id || null]
    );
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, previous_state, new_state, metadata) VALUES ($1,'operations','job_trip_log',$2,'trip_log.corrected',$3,$4,$5)`,
      [user?.id || null, jobId, before ? JSON.stringify(before) : null, JSON.stringify({ start, end, sAt, eAt, parking, toll }), JSON.stringify({ reason: String(b.reason).slice(0, 300) })]
    );
    if (eAt) await this.buildDraftCharges(j.booking_id);
    return this.forBooking(j.booking_id);
  }

  // ===============================================================================================
  // Customer
  // ===============================================================================================

  async forCustomer(reference: string, customerUserId: string) {
    const bk = (await this.db.query(`SELECT id, public_reference, fare_net_pence, fare_vat_pence, fare_total_pence FROM bookings WHERE public_reference = $1 AND customer_user_id = $2`, [reference, customerUserId])).rows[0];
    if (!bk) throw new NotFoundException('Booking not found.');
    const charges = (await this.db.query(`SELECT * FROM booking_charges WHERE booking_id = $1 AND status IN ('approved', 'paid') ORDER BY created_at`, [bk.id])).rows;
    const bal = await this.balance(bk.id);
    return {
      reference: bk.public_reference,
      bookingFare: this.agreedFare(bk, bal, charges),
      charges: charges.map((c: any) => ({ id: c.id, type: c.charge_type, description: c.description, netPence: c.net_pence, vatPence: c.vat_pence, totalPence: c.total_pence, status: c.status })),
      ...bal
    };
  }

  /** A payment link for what the customer still owes on their own booking. */
  async customerPay(reference: string, customerUserId: string) {
    const bk = (await this.db.query(`SELECT id FROM bookings WHERE public_reference = $1 AND customer_user_id = $2`, [reference, customerUserId])).rows[0];
    if (!bk) throw new NotFoundException('Booking not found.');
    const link: any = await this.links.createCustomerLink(customerUserId, { booking_id: bk.id, expires_in_hours: 72 });
    return { token: link.token, url: link.url, amountPence: link.amountPence };
  }
}
