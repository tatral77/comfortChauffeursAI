import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { BookingsService } from '../bookings/bookings.service';
import { DispatchService } from '../dispatch/dispatch.service';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { supplierRoute } from '../common/routes';
import { PricingService } from '../places/pricing.service';
import { PaymentLinksService } from '../finance/payment-links.service';
import { StaffCreateBookingDto, EditJobDto, AddVehicleDto } from './staff-bookings.dto';

const STARTED = ['en_route', 'arrived', 'passenger_onboard', 'in_progress', 'completed', 'no_show'];
const reasonOk = (r: string) => (r || '').trim().length >= 5;

/**
 * Bookings handled by staff: taking a booking for a customer, changing a job, adding or cancelling a vehicle.
 * Every change needs a reason and is audited. Nothing here sends a price to the customer: quotations stay separate.
 */
@Injectable()
export class StaffBookingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly bookings: BookingsService,
    private readonly dispatch: DispatchService,
    private readonly opportunities: OpportunitiesService,
    private readonly notifications: NotificationsService,
    private readonly pricing: PricingService,
    private readonly paymentLinks: PaymentLinksService
  ) {}

  /** A booking for a customer who contacted us another way. The customer confirms the terms with staff; that is recorded. */
  async createForCustomer(actor: any, dto: StaffCreateBookingDto) {
    const { enquirySource, ...rest } = dto as any;
    if (!dto.termsAccepted) throw new BadRequestException('Confirm that the customer has accepted the terms and privacy notice.');
    const res: any = await this.bookings.createBooking(rest, undefined);
    const ref = res.reference || res.publicReference;
    await this.db.query(
      `UPDATE bookings SET internal_notes = COALESCE(internal_notes || E'\n', '') || $2 WHERE public_reference = $1`,
      [ref, `Taken by ${actor.fullName || 'staff'} on behalf of the customer (${enquirySource}). The customer accepted the terms with staff.`]
    );
    await this.audit(actor.id, 'booking', ref, 'booking.created_by_staff', { enquirySource });
    return res;
  }

  async editJob(actor: any, jobId: string, dto: EditJobDto) {
    if (!reasonOk(dto.reason)) throw new BadRequestException('Give a reason for the change (at least 5 characters).');
    const fields = ['pickup_address', 'dropoff_address', 'pickup_at', 'requested_dropoff_at', 'passengers', 'large_suitcases', 'cabin_bags', 'notes', 'child_seats', 'airport_parking'] as const;
    if (!fields.some((f) => (dto as any)[f] !== undefined) && !dto.vehicle_slug) throw new BadRequestException('Nothing to change.');
    const notify: { chauffeurId?: string; providerId?: string; ref: string; bookingId: string } = { ref: '', bookingId: '' };
    let result: any;
    await this.db.transaction(async (client) => {
      const job = (await client.query(
        `SELECT bj.*, b.public_reference, b.status AS booking_status FROM booking_jobs bj JOIN bookings b ON b.id = bj.booking_id WHERE bj.id = $1 FOR UPDATE OF bj`, [jobId]
      )).rows[0];
      if (!job) throw new NotFoundException('Job not found.');
      if (job.is_cancelled || job.booking_status === 'cancelled') throw new ConflictException('This job is cancelled.');
      if (STARTED.includes(job.service_status)) throw new ConflictException('The journey has already started or finished, so it can no longer be edited.');

      const next: any = { ...job };
      for (const f of fields) if ((dto as any)[f] !== undefined) next[f] = (dto as any)[f];
      if (dto.pickup_at && new Date(dto.pickup_at).getTime() < Date.now() - 5 * 60000) throw new BadRequestException('The new pickup time is in the past.');
      // Moving the pickup without naming a new drop-off keeps the journey the same length.
      if (dto.pickup_at !== undefined && dto.requested_dropoff_at === undefined && job.requested_dropoff_at) {
        const length = new Date(job.requested_dropoff_at).getTime() - new Date(job.pickup_at).getTime();
        next.requested_dropoff_at = new Date(new Date(dto.pickup_at).getTime() + Math.max(length, 0)).toISOString();
        (dto as any).requested_dropoff_at = next.requested_dropoff_at;
      }
      // Changing the vehicle class: it must be an active listing with enough seats for the passengers.
      let newVehicle: any = null;
      if (dto.vehicle_slug) {
        newVehicle = (await client.query(`SELECT id, display_name, verified_passenger_capacity AS cap FROM vehicles WHERE slug = $1 AND active = TRUE`, [dto.vehicle_slug])).rows[0];
        if (!newVehicle) throw new BadRequestException('That vehicle is not available.');
        if (newVehicle.id === job.vehicle_id) newVehicle = null;
      }
      if (dto.passengers !== undefined || newVehicle) {
        const cap = newVehicle || (await client.query(`SELECT v.verified_passenger_capacity AS cap, v.display_name FROM vehicles v WHERE v.id = $1`, [job.vehicle_id])).rows[0];
        if (cap?.cap && next.passengers > cap.cap) throw new BadRequestException(`The ${cap.display_name} seats up to ${cap.cap} passengers. The booking has ${next.passengers}.`);
      }
      if (next.airport_parking && !String(job.service_type).startsWith('airport')) throw new BadRequestException('Airport parking is only for airport transfers.');
      if (new Date(next.requested_dropoff_at) <= new Date(next.pickup_at)) throw new BadRequestException('The drop-off must be after the pickup.');

      const timeChanged = dto.pickup_at !== undefined || dto.requested_dropoff_at !== undefined;
      const loadChanged = (dto.passengers !== undefined && dto.passengers > job.passengers) || (dto.large_suitcases !== undefined && dto.large_suitcases > (job.large_suitcases || 0));
      const placeChanged = dto.pickup_address !== undefined || dto.dropoff_address !== undefined;
      const vehicleChanged = !!newVehicle;

      await client.query(
        `UPDATE booking_jobs SET pickup_address = $2, dropoff_address = $3, pickup_at = $4, requested_dropoff_at = $5, passengers = $6, large_suitcases = $7, cabin_bags = $8, notes = $9, child_seats = $10, airport_parking = $11, vehicle_id = $12 WHERE id = $1`,
        [jobId, next.pickup_address, next.dropoff_address, next.pickup_at, next.requested_dropoff_at, next.passengers, next.large_suitcases, next.cabin_bags, next.notes, next.child_seats ?? 0, !!next.airport_parking, newVehicle ? newVehicle.id : job.vehicle_id]
      );

      // The chauffeur and vehicle must still be able to do the changed journey; if not, nothing changes.
      let rebooked: any = { rebooked: false };
      if (job.assigned_chauffeur_id && (timeChanged || loadChanged || vehicleChanged)) {
        rebooked = await this.dispatch.revalidateAndRebook(client, jobId, actor.id);
      }
      // A published opportunity describes the old journey: take it down so suppliers never act on stale details.
      let withdrawn = 0;
      if (timeChanged || placeChanged || loadChanged) {
        const w = await client.query(
          `UPDATE opportunities SET status = 'withdrawn', withdrawn_reason = 'The journey details changed. Publish it again.', updated_at = NOW() WHERE job_id = $1 AND status IN ('draft', 'open') RETURNING id`, [jobId]
        );
        withdrawn = w.rows.length;
      }
      const before: any = {}, after: any = {};
      for (const f of fields) if ((dto as any)[f] !== undefined) { before[f] = job[f]; after[f] = (dto as any)[f]; }
      if (newVehicle) {
        before.vehicle = (await client.query(`SELECT display_name FROM vehicles WHERE id = $1`, [job.vehicle_id])).rows[0]?.display_name;
        after.vehicle = newVehicle.display_name;
      }
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'operations','booking_job',$2,'job.edited_by_staff',$3)`,
        [actor.id, jobId, JSON.stringify({ reason: dto.reason.trim(), before, after, rebooked: rebooked.rebooked, opportunitiesWithdrawn: withdrawn })]
      );
      notify.chauffeurId = job.assigned_chauffeur_id || undefined;
      notify.providerId = job.assigned_provider_id || undefined;
      notify.ref = job.public_reference;
      notify.bookingId = job.booking_id;
      result = { jobId, vehicleChanged, changed: Object.keys(after), chauffeurMustReconfirm: rebooked.rebooked, opportunitiesWithdrawn: withdrawn, reminder: 'The customer quotation is not changed by this edit. Issue a revised quotation if the price changes.' };
    });
    // A job posted to a supplier group follows the new vehicle into its own group (outside the transaction: it reads the saved vehicle).
    if (result.vehicleChanged && !result.opportunitiesWithdrawn) {
      try { result.groupMove = await this.opportunities.moveToVehicleGroup(jobId, actor.id); } catch { result.groupMove = { moved: false, error: true }; }
    }
    // Tell the people doing the job. Best effort: a failed notification never undoes the change.
    if (notify.chauffeurId) {
      this.notifications.notifyChauffeur(notify.chauffeurId, { title: 'Journey changed', body: `${notify.ref}: details were changed by dispatch${result.chauffeurMustReconfirm ? '. Please confirm again.' : '.'}`, category: 'dispatch', reference: notify.ref, route: `/(chauffeur)/job/${jobId}` }).catch(() => undefined);
    }
    if (notify.providerId) await this.notifyProvider(notify.providerId, 'Journey changed', `${notify.ref}: details were changed by dispatch. Check My jobs.`, notify.ref);
    return result;
  }

  /** A customer adds a vehicle to their own booking. Same rules and fare as staff, no reason needed. */
  async addVehicleForCustomer(user: any, reference: string, dto: AddVehicleDto) {
    const b = (await this.db.query(`SELECT id, customer_user_id FROM bookings WHERE public_reference = $1 OR id::text = $1`, [reference])).rows[0];
    if (!b) throw new NotFoundException('Booking not found.');
    if (b.customer_user_id !== user.id) throw new ForbiddenException('You do not have access to this booking.');
    return this.addVehicle({ id: user.id, fullName: user.fullName || 'Customer' }, b.id, { ...dto, reason: dto.reason || 'Vehicle added by the customer', send_payment_link: dto.preview ? false : true }, true);
  }

  /**
   * Adds another vehicle to a booking, copying the journey. The extra fare is worked out from the vehicle's own rates for the same
   * route or hours, added to what the customer owes, and a payment link for everything still unpaid (earlier balance included) is emailed.
   */
  async addVehicle(actor: any, bookingId: string, dto: AddVehicleDto, byCustomer = false) {
    if (!byCustomer && !reasonOk(dto.reason || '')) throw new BadRequestException('Give a reason (at least 5 characters).');
    const pre = (await this.db.query(`SELECT b.status, b.public_reference, b.booker_name, b.booker_email FROM bookings b WHERE b.id = $1`, [bookingId])).rows[0];
    if (!pre) throw new NotFoundException('Booking not found.');
    const v0 = (await this.db.query(`SELECT id, display_name, slug, verified_passenger_capacity AS cap, max_large_suitcases AS max_large, max_cabin_bags AS max_cabin FROM vehicles WHERE slug = $1 AND active = TRUE`, [dto.vehicle_slug])).rows[0];
    if (!v0) throw new BadRequestException('That vehicle is not available.');
    const base0 = (await this.db.query(`SELECT * FROM booking_jobs WHERE booking_id = $1 AND NOT is_cancelled ORDER BY job_sequence NULLS LAST, created_at LIMIT 1`, [bookingId])).rows[0];
    if (!base0) throw new ConflictException('This booking has no active journey to copy.');
    const pax = dto.passengers ?? base0.passengers;
    if (v0.cap && pax > v0.cap) throw new BadRequestException(`The ${v0.display_name} seats up to ${v0.cap} passengers.`);
    const childSeats = dto.child_seats ?? 0;
    const large = dto.large_suitcases ?? base0.large_suitcases ?? 0;
    const cabin = dto.cabin_bags ?? base0.cabin_bags ?? 0;
    if (v0.max_large != null && large > v0.max_large) throw new BadRequestException(`The ${v0.display_name} takes up to ${v0.max_large} large suitcase${v0.max_large === 1 ? '' : 's'}.`);
    if (v0.max_cabin != null && cabin > v0.max_cabin) throw new BadRequestException(`The ${v0.display_name} takes up to ${v0.max_cabin} cabin bag${v0.max_cabin === 1 ? '' : 's'}.`);

    // The fare for the new vehicle on the same journey. If the route cannot be priced the vehicle is still added and the office prices it.
    let quote: any = null;
    let fareProblem: string | null = null;
    try {
      const q: any = await this.pricing.quote({
        vehicleSlug: dto.vehicle_slug,
        serviceType: base0.service_type,
        hours: base0.hourly_hours ? Number(base0.hourly_hours) : undefined,
        pickupDateTime: new Date(base0.pickup_at).toISOString(),
        pickup: { placeId: base0.pickup_place_id || undefined, address: base0.pickup_address },
        dropoff: { placeId: base0.dropoff_place_id || undefined, address: base0.dropoff_address },
        returnJourney: !!base0.return_journey,
        returnTo: base0.return_journey ? { placeId: (base0.return_address ? base0.return_place_id : base0.pickup_place_id) || undefined, address: base0.return_address || base0.pickup_address } : undefined,
        extras: { childSeats, passengers: pax, services: [] }
      });
      if (q?.available) quote = q; else fareProblem = 'No rate is set for this vehicle, so the office will confirm the price.';
    } catch (e: any) {
      fareProblem = 'The fare could not be worked out automatically, so the office will confirm the price.';
    }
    const fare = quote ? { netPence: quote.netPence, vatPence: quote.vatPence, totalPence: quote.totalPence, lines: quote.lines } : null;
    const owed0 = await this.paymentLinks.outstanding(this.db, bookingId);
    if (dto.preview) {
      return { preview: true, vehicle: v0.display_name, fare, fareProblem, alreadyOwedPence: owed0.outstandingPence ?? 0, totalToPayPence: (owed0.outstandingPence ?? 0) + (fare?.totalPence ?? 0) };
    }

    const result = await this.db.transaction(async (client) => {
      const b = (await client.query(`SELECT id, status, public_reference FROM bookings WHERE id = $1 FOR UPDATE`, [bookingId])).rows[0];
      if (b.status === 'cancelled') throw new ConflictException('This booking is cancelled.');
      const base = (await client.query(`SELECT * FROM booking_jobs WHERE booking_id = $1 AND NOT is_cancelled ORDER BY job_sequence NULLS LAST, created_at LIMIT 1`, [bookingId])).rows[0];
      if (STARTED.includes(base.service_status)) throw new ConflictException('The first journey has already started.');
      const seq = Number((await client.query(`SELECT COALESCE(MAX(job_sequence), 0) + 1 AS n FROM booking_jobs WHERE booking_id = $1`, [bookingId])).rows[0].n);
      const ins = (await client.query(
        `INSERT INTO booking_jobs (booking_id, vehicle_id, service_type, pickup_address, dropoff_address, local_timezone, pickup_at, requested_dropoff_at, passengers, large_suitcases, cabin_bags, hourly_hours, notes, airport_details, job_sequence, child_seats, return_journey, return_address, return_at, pickup_place_id, dropoff_place_id, return_place_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id`,
        [bookingId, v0.id, base.service_type, base.pickup_address, base.dropoff_address, base.local_timezone, base.pickup_at, base.requested_dropoff_at, pax, dto.large_suitcases ?? base.large_suitcases, dto.cabin_bags ?? base.cabin_bags, base.hourly_hours, base.notes, base.airport_details, seq, childSeats, !!base.return_journey, base.return_address, base.return_at, base.pickup_place_id, base.dropoff_place_id, base.return_place_id]
      )).rows[0];
      // The extra fare joins what the customer owes (the balance already counts approved charges), so one payment settles the lot.
      if (fare && fare.totalPence > 0) {
        await client.query(
          `INSERT INTO booking_charges (booking_id, job_id, charge_type, description, quantity, net_pence, vat_pence, total_pence, status, source, details, created_by, approved_by, approved_at)
           VALUES ($1,$2,'other',$3,1,$4,$5,$6,'approved','admin',$7,$8,$8,NOW())`,
          [bookingId, ins.id, `Extra vehicle: ${v0.display_name}`, fare.netPence, fare.vatPence, fare.totalPence, JSON.stringify({ extraVehicle: true, lines: fare.lines }), actor.id]
        );
        const o = await this.paymentLinks.outstanding(client, bookingId);
        const paid = Number(o.paidPence || 0);
        await client.query(
          `UPDATE bookings SET balance_due_pence = $2, payment_status = CASE WHEN $2 = 0 THEN 'paid' WHEN $3 > 0 THEN 'part_paid' ELSE payment_status END, updated_at = NOW() WHERE id = $1`,
          [bookingId, o.outstandingPence ?? 0, paid]
        );
      }
      await this.audit(actor.id, 'booking', b.public_reference, 'booking.vehicle_added', { jobId: ins.id, vehicle: dto.vehicle_slug, reason: (dto.reason || '').trim(), farePence: fare?.totalPence ?? null, byCustomer }, client);
      return { jobId: ins.id, jobSequence: seq };
    });

    const owed = await this.paymentLinks.outstanding(this.db, bookingId);
    let payment: any = null;
    if ((owed.outstandingPence ?? 0) > 0 && dto.send_payment_link !== false && (byCustomer || dto.send_payment_link)) {
      try { payment = await this.sendPaymentLink(actor, bookingId, undefined, `extra-vehicle-${result.jobId}`, fare ? `The ${v0.display_name} has been added for \u00a3${(fare.totalPence / 100).toFixed(2)} including VAT.` : `The ${v0.display_name} has been added. We will confirm its price.`); } catch { payment = null; }
    }
    return {
      ...result, vehicle: v0.display_name, fare, farePence: fare?.totalPence ?? null, fareProblem,
      outstandingPence: owed.outstandingPence, paymentToken: payment?.token || null, paymentUrl: payment?.url || null,
      reminder: fare ? 'The extra fare is added to what the customer owes. One payment covers the whole unpaid balance.' : 'No fare was added. Confirm the price with the customer.'
    };
  }

  /**
   * A payment link for everything still unpaid on the booking (an earlier unpaid balance and any extra vehicle together), emailed to the
   * customer. When they pay, the usual receipt is created and emailed for the full amount.
   */
  async sendPaymentLink(actor: any, bookingId: string, amountPence?: number, idempotencyKey?: string, intro?: string) {
    const b = (await this.db.query(`SELECT id, public_reference, booker_name, booker_email FROM bookings WHERE id = $1`, [bookingId])).rows[0];
    if (!b) throw new NotFoundException('Booking not found.');
    const link: any = await this.paymentLinks.createCustomerLink(actor.id, { booking_id: bookingId, amount_pence: amountPence, expires_in_hours: 72, idempotency_key: idempotencyKey });
    const o = await this.paymentLinks.outstanding(this.db, bookingId);
    const web = (process.env.WEB_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
    await this.notifications.queueEmail({
      eventKey: `extra-paylink-${link.id}`, recordType: 'booking', recordId: bookingId, template: 'payment_link', to: b.booker_email,
      subject: `Payment due for booking ${b.public_reference}`,
      payload: {
        reference: b.public_reference, type: 'payment',
        rawContent: `Dear ${b.booker_name},\n\n${intro ? intro + '\n\n' : ''}The amount to pay for booking ${b.public_reference} is \u00a3${(link.amountPence / 100).toFixed(2)} including VAT${(o.paidPence || 0) > 0 ? ` (after \u00a3${(o.paidPence / 100).toFixed(2)} already paid)` : ''}, covering anything not yet paid. You can pay securely by card here:\n${web}/pay/${link.token}\n\nA receipt is emailed to you as soon as the payment is made. The link works for 72 hours.`
      }
    });
    return link;
  }

  /** Cancels one vehicle's journey. Frees the chauffeur and vehicle, withdraws any supplier opportunity and tells everyone involved. */
  async cancelJob(actor: any, jobId: string, reason: string) {
    if (!reasonOk(reason)) throw new BadRequestException('Give a reason for the cancellation (at least 5 characters).');
    let info: any;
    await this.db.transaction(async (client) => {
      const job = (await client.query(
        `SELECT bj.*, b.public_reference FROM booking_jobs bj JOIN bookings b ON b.id = bj.booking_id WHERE bj.id = $1 FOR UPDATE OF bj`, [jobId]
      )).rows[0];
      if (!job) throw new NotFoundException('Job not found.');
      if (job.is_cancelled) throw new ConflictException('This journey is already cancelled.');
      if (STARTED.includes(job.service_status)) throw new ConflictException('The journey has already started or finished.');
      await client.query(`UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1 AND status <> 'released'`, [jobId]);
      await client.query(`UPDATE assignments SET status = 'released', released_at = NOW(), updated_at = NOW(), decline_reason = COALESCE(decline_reason, $2) WHERE job_id = $1 AND status IN ('assigned', 'acknowledged')`, [jobId, `Journey cancelled: ${reason.trim()}`]);
      await client.query(
        `INSERT INTO assignment_history (job_id, action, previous_vehicle_id, previous_chauffeur_id, reason, actor_id) SELECT $1, 'released', assigned_vehicle_id, assigned_chauffeur_id, $2, $3 FROM booking_jobs WHERE id = $1 AND assigned_chauffeur_id IS NOT NULL`,
        [jobId, `Journey cancelled: ${reason.trim()}`, actor.id]
      );
      // The closing trigger withdraws any live opportunity when is_cancelled turns true.
      await client.query(`UPDATE booking_jobs SET is_cancelled = TRUE, cancellation_reason = $2, assigned_chauffeur_id = NULL, assigned_vehicle_id = NULL, assigned_status = 'unassigned', acknowledgement_due_at = NULL WHERE id = $1`, [jobId, reason.trim()]);
      await this.audit(actor.id, 'booking_job', jobId, 'job.cancelled_by_staff', { reason: reason.trim(), booking: job.public_reference }, client);
      info = { chauffeurId: job.assigned_chauffeur_id, providerId: job.assigned_provider_id, ref: job.public_reference, bookingId: job.booking_id };
    });
    if (info.chauffeurId) this.notifications.notifyChauffeur(info.chauffeurId, { title: 'Journey cancelled', body: `${info.ref} has been cancelled.`, category: 'dispatch', reference: info.ref, route: '/(chauffeur)/jobs' }).catch(() => undefined);
    if (info.providerId) await this.notifyProvider(info.providerId, 'Journey cancelled', `${info.ref} has been cancelled.`, info.ref);
    const booking = (await this.db.query(`SELECT status, payment_status FROM bookings WHERE id = $1`, [info.bookingId])).rows[0];
    return { jobId, cancelled: true, bookingStatus: booking.status, reminder: 'Any refund or cancellation fee is handled separately in Payments and Refunds.' };
  }

  private async notifyProvider(providerId: string, title: string, body: string, ref: string) {
    const users = (await this.db.query(`SELECT user_id FROM provider_memberships WHERE provider_id = $1 AND status = 'active'`, [providerId])).rows;
    const route = await supplierRoute(this.db, providerId, '/jobs');
    for (const u of users) this.notifications.createNotification({ userId: u.user_id, title, body, category: 'dispatch', reference: ref, route }).catch(() => undefined);
  }

  /** What staff need to decide a no-show fee: the fare, what is paid, and the default fee (the full fare). */
  async noShowDetail(jobId: string) {
    const j = (await this.db.query(
      `SELECT bj.id, bj.booking_id, bj.service_status, bj.no_show_decision, bj.no_show_fee_pence, bj.no_show_reason, bj.no_show_decided_at,
              b.public_reference, b.booker_name, b.status AS booking_status,
              (SELECT COUNT(*)::int FROM booking_jobs x WHERE x.booking_id = bj.booking_id AND NOT x.is_cancelled) AS live_jobs
       FROM booking_jobs bj JOIN bookings b ON b.id = bj.booking_id WHERE bj.id = $1`, [jobId]
    )).rows[0];
    if (!j) throw new NotFoundException('Job not found.');
    const o = await this.paymentLinks.outstanding(this.db, j.booking_id);
    const fare = o.farePence != null ? Number(o.farePence) : null;
    return {
      jobId: j.id, bookingId: j.booking_id, reference: j.public_reference, customer: j.booker_name, isNoShow: j.service_status === 'no_show',
      decided: !!j.no_show_decision, decision: j.no_show_decision, feePence: j.no_show_fee_pence, reason: j.no_show_reason, decidedAt: j.no_show_decided_at,
      farePence: fare, paidPence: Number(o.paidPence || 0), outstandingPence: o.outstandingPence, defaultFeePence: fare,
      manualOnly: j.live_jobs > 1,
      note: j.live_jobs > 1 ? 'This booking has more than one vehicle, so the no-show fee has to be handled by hand.' : null
    };
  }

  /**
   * Staff decide the no-show fee. The default is the full fare. A reduction or waiver needs a reason and is written off the booking, so what
   * the customer owes (and any payment link) is the agreed fee. Anything already paid above the fee is reported as a refund due, never refunded
   * automatically. The chauffeur is still paid the agreed rate for a journey they did attend.
   */
  async decideNoShow(actor: any, jobId: string, dto: { decision: string; fee_pence?: number; reason?: string }) {
    const reason = (dto.reason || '').trim();
    if (dto.decision !== 'charge_full' && !reasonOk(reason)) throw new BadRequestException('Give a reason for reducing or waiving the fee (at least 5 characters).');
    const out = await this.db.transaction(async (client) => {
      const job = (await client.query(
        `SELECT bj.*, b.public_reference, b.booker_name, b.booker_email, b.status AS booking_status
         FROM booking_jobs bj JOIN bookings b ON b.id = bj.booking_id WHERE bj.id = $1 FOR UPDATE OF bj`, [jobId]
      )).rows[0];
      if (!job) throw new NotFoundException('Job not found.');
      if (job.service_status !== 'no_show') throw new ConflictException('This journey was not marked as a passenger no-show.');
      if (job.no_show_decision) throw new ConflictException('The no-show fee has already been decided.');
      await client.query(`SELECT id FROM bookings WHERE id = $1 FOR UPDATE`, [job.booking_id]);
      const live = Number((await client.query(`SELECT COUNT(*)::int AS n FROM booking_jobs WHERE booking_id = $1 AND NOT is_cancelled`, [job.booking_id])).rows[0].n);
      if (live > 1) throw new ConflictException('This booking has more than one vehicle, so the no-show fee has to be handled by hand.');
      const o = await this.paymentLinks.outstanding(client, job.booking_id);
      if (o.farePence == null) throw new BadRequestException('This booking has no agreed fare, so there is nothing to charge.');
      const fare = Number(o.farePence);
      let fee: number;
      if (dto.decision === 'charge_full') fee = fare;
      else if (dto.decision === 'waive') fee = 0;
      else {
        fee = Number(dto.fee_pence);
        if (!Number.isInteger(fee) || fee <= 0 || fee >= fare) throw new BadRequestException(`A reduced fee must be more than nothing and less than the fare of £${(fare / 100).toFixed(2)}.`);
      }
      const writeOff = fare - fee;
      if (writeOff > 0) await client.query(`UPDATE bookings SET fare_adjustment_pence = fare_adjustment_pence - $2 WHERE id = $1`, [job.booking_id, writeOff]);
      // Any earlier link was for the old amount, so it is cancelled; a fresh one for what is now owed is sent below.
      await client.query(`UPDATE payment_links SET status = 'cancelled', cancelled_reason = 'No-show fee decided' WHERE booking_id = $1 AND purpose = 'customer_payment' AND status = 'active'`, [job.booking_id]);
      const after = await this.paymentLinks.outstanding(client, job.booking_id);
      const paid = Number(after.paidPence || 0);
      await client.query(
        `UPDATE bookings SET balance_due_pence = $2, payment_status = CASE WHEN $2 = 0 AND $3 > 0 THEN 'paid' ELSE payment_status END, updated_at = NOW() WHERE id = $1`,
        [job.booking_id, after.outstandingPence ?? 0, paid]
      );
      await client.query(
        `UPDATE booking_jobs SET no_show_decision = $2, no_show_fee_pence = $3, no_show_reason = $4, no_show_decided_by = $5, no_show_decided_at = NOW() WHERE id = $1`,
        [jobId, dto.decision, fee, reason || null, actor.id]
      );
      await client.query(
        `UPDATE operational_tasks SET status = 'resolved', resolved_at = NOW() WHERE task_type = 'no_show_review' AND reference_id = $1 AND status <> 'resolved'`, [jobId]
      );
      await this.audit(actor.id, 'booking_job', jobId, 'job.no_show_fee_decided', { reference: job.public_reference, decision: dto.decision, farePence: fare, feePence: fee, writtenOffPence: writeOff, paidPence: paid, reason }, client);
      return { reference: job.public_reference, bookingId: job.booking_id, farePence: fare, feePence: fee, writtenOffPence: writeOff, paidPence: paid, outstandingPence: after.outstandingPence ?? 0, refundDuePence: Math.max(0, paid - fee) };
    });

    // Ask the customer to pay what is still owed. A failure to send is reported, not hidden: staff can resend from the booking.
    let payment: any = null, paymentError: string | null = null;
    if (out.outstandingPence > 0) {
      try {
        payment = await this.sendPaymentLink(actor, out.bookingId, undefined, `no-show-${jobId}`,
          `Your chauffeur arrived for booking ${out.reference} but the passenger did not meet them, so the no-show fee of \u00a3${(out.feePence / 100).toFixed(2)} applies.`);
      } catch (e: any) { paymentError = e?.message || 'The payment link could not be sent.'; }
    }
    return { ...out, paymentUrl: payment?.url || null, paymentError, message: out.refundDuePence > 0 ? `The customer has paid £${(out.refundDuePence / 100).toFixed(2)} more than the fee. Refund it from the booking's payments.` : undefined };
  }

  private async audit(actorId: string, entityType: string, entityId: string, action: string, metadata: Record<string, unknown>, db: { query: (s: string, p?: unknown[]) => Promise<any> } = this.db) {
    await db.query(`INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'operations',$2,$3,$4,$5)`, [actorId, entityType, entityId, action, JSON.stringify(metadata)]);
  }
}
