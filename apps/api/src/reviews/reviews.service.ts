import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ReviewDto, ReviewSettingsDto } from './dto/reviews.dto';

type Db = { query: (sql: string, params?: unknown[]) => Promise<any> };

/** Reviews that count towards an average: shown, or shown but reported and awaiting a decision. */
const COUNTED = `status IN ('published', 'reported')`;

/**
 * Customer ratings and comments for completed rides.
 * Staff can hide, restore or dismiss a report. Nobody but the customer can change a rating or comment (also enforced by a
 * database trigger), and moderation history is append-only.
 */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService
  ) {}

  async getSettings(db: Db = this.db) {
    const v = (await db.query(`SELECT value FROM business_settings WHERE key = 'reviews'`)).rows[0]?.value || {};
    const n = (x: unknown, d: number) => (Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : d);
    return {
      submissionWindowDays: n(v.submissionWindowDays, 14),
      editWindowHours: n(v.editWindowHours, 24),
      lowRatingThreshold: n(v.lowRatingThreshold, 2)
    };
  }

  async updateSettings(dto: ReviewSettingsDto, actorId: string) {
    const stored = (await this.db.query(`SELECT value FROM business_settings WHERE key = 'reviews'`)).rows[0]?.value || {};
    const next = { ...stored, ...Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) };
    await this.db.query(
      `INSERT INTO business_settings (key, value, updated_by_user_id, updated_at) VALUES ('reviews', $1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = NOW()`,
      [JSON.stringify(next), actorId]
    );
    return this.getSettings();
  }

  // ===============================================================================================
  // Averages
  // ===============================================================================================

  private summarise(rows: any[]) {
    const n = rows.length;
    const avg = (k: string) => {
      const v = rows.map((r) => r[k]).filter((x) => x != null).map(Number);
      return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100 : null;
    };
    return {
      reviews: n,
      average: avg('rating'),
      punctuality: avg('punctuality_rating'),
      professionalism: avg('professionalism_rating'),
      vehicleCondition: avg('vehicle_condition_rating'),
      comfort: avg('comfort_rating')
    };
  }

  async chauffeurRating(chauffeurId: string) {
    const rows = (await this.db.query(`SELECT * FROM customer_reviews WHERE chauffeur_id = $1 AND ${COUNTED}`, [chauffeurId])).rows;
    return this.summarise(rows);
  }

  async providerRating(providerId: string) {
    const rows = (await this.db.query(`SELECT * FROM customer_reviews WHERE provider_id = $1 AND ${COUNTED}`, [providerId])).rows;
    return this.summarise(rows);
  }

  // ===============================================================================================
  // Customer
  // ===============================================================================================

  /** The job as the customer's review sees it: who completed it, when, and whether the window is open. */
  private async reviewableJob(db: Db, jobId: string, customerUserId: string) {
    const r = await db.query(
      `SELECT j.id, j.booking_id, j.service_status, j.is_cancelled, j.assigned_chauffeur_id, j.assigned_provider_id, j.vehicle_id,
              b.public_reference, b.customer_user_id, v.display_name AS vehicle_name
       FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id LEFT JOIN vehicles v ON v.id = j.vehicle_id
       WHERE j.id = $1`,
      [jobId]
    );
    // A job that is not the caller's looks exactly like one that does not exist.
    if (r.rows.length === 0 || r.rows[0].customer_user_id !== customerUserId) throw new NotFoundException('Job not found.');
    const job = r.rows[0];

    // Who completed it: the chauffeur on the completing event, fixed forever, not whoever holds the job today.
    const ev = (await db.query(
      `SELECT chauffeur_id, occurred_at FROM service_events WHERE job_id = $1 AND event_type = 'completed' ORDER BY occurred_at DESC LIMIT 1`, [jobId]
    )).rows[0];
    const hist = ev ? null : (await db.query(
      `SELECT occurred_at FROM ride_status_history WHERE job_id = $1 AND new_status = 'completed' ORDER BY occurred_at DESC LIMIT 1`, [jobId]
    )).rows[0];
    const completedAt = ev?.occurred_at || hist?.occurred_at || null;
    const chauffeurId = ev?.chauffeur_id || job.assigned_chauffeur_id || null;
    let providerId = job.assigned_provider_id || null;
    if (!providerId && chauffeurId) {
      providerId = (await db.query(
        `SELECT provider_id FROM assignments WHERE job_id = $1 AND chauffeur_id = $2 AND provider_id IS NOT NULL ORDER BY assigned_at DESC LIMIT 1`, [jobId, chauffeurId]
      )).rows[0]?.provider_id || null;
    }
    return { job, completedAt: completedAt as Date | null, chauffeurId, providerId };
  }

  private editableUntil(created: Date, hours: number) {
    return new Date(new Date(created).getTime() + hours * 3600000);
  }

  async forBooking(reference: string, customerUserId: string) {
    const b = await this.db.query(`SELECT id, customer_user_id FROM bookings WHERE public_reference = $1`, [reference]);
    if (b.rows.length === 0 || b.rows[0].customer_user_id !== customerUserId) throw new NotFoundException(`Booking '${reference}' was not found.`);
    const settings = await this.getSettings();
    const jobs = (await this.db.query(`SELECT id FROM booking_jobs WHERE booking_id = $1 ORDER BY job_sequence NULLS LAST, pickup_at`, [b.rows[0].id])).rows;
    const out = [];
    for (const j of jobs) {
      const { job, completedAt, chauffeurId } = await this.reviewableJob(this.db, j.id, customerUserId);
      const rv = (await this.db.query(`SELECT * FROM customer_reviews WHERE job_id = $1 AND customer_user_id = $2`, [j.id, customerUserId])).rows[0];
      let canReview = false;
      let why: string | null = null;
      if (job.is_cancelled || job.service_status !== 'completed') why = 'You can rate your chauffeur once the journey is completed.';
      else if (rv) why = 'You have already rated this journey.';
      else if (completedAt && Date.now() > new Date(completedAt).getTime() + settings.submissionWindowDays * 86400000) why = `Ratings can be added for ${settings.submissionWindowDays} days after the journey.`;
      else canReview = true;
      const ch = chauffeurId ? (await this.db.query(`SELECT callsign, full_name FROM chauffeurs WHERE id = $1`, [chauffeurId])).rows[0] : null;
      out.push({
        jobId: j.id,
        vehicle: job.vehicle_name,
        chauffeur: ch ? ch.full_name?.split(' ')[0] || ch.callsign : null,
        completedAt,
        canReview,
        reason: why,
        submitUntil: completedAt ? new Date(new Date(completedAt).getTime() + settings.submissionWindowDays * 86400000) : null,
        review: rv ? this.customerView(rv, settings) : null
      });
    }
    return { reference, editWindowHours: settings.editWindowHours, jobs: out };
  }

  private customerView(rv: any, settings: { editWindowHours: number }) {
    const until = rv.edit_window_ends_at ? new Date(rv.edit_window_ends_at) : this.editableUntil(rv.created_at, settings.editWindowHours);
    return {
      id: rv.id, rating: rv.rating, punctuality: rv.punctuality_rating, professionalism: rv.professionalism_rating,
      vehicleCondition: rv.vehicle_condition_rating, comfort: rv.comfort_rating, comment: rv.comment,
      status: rv.withdrawn_by_customer ? 'withdrawn' : rv.status === 'hidden' ? 'hidden by Comfort Chauffeurs' : 'published',
      createdAt: rv.created_at, editedAt: rv.edited_at, canEditUntil: until,
      canEdit: !rv.withdrawn_by_customer && rv.status !== 'hidden' && until.getTime() > Date.now()
    };
  }

  async submit(customerUserId: string, jobId: string, dto: ReviewDto) {
    const settings = await this.getSettings();
    const result = await this.db.transaction(async (client) => {
      const { job, completedAt, chauffeurId, providerId } = await this.reviewableJob(client, jobId, customerUserId);
      if (job.is_cancelled || job.service_status !== 'completed') throw new BadRequestException('This journey has not been completed, so it cannot be rated yet.');
      if (completedAt && Date.now() > new Date(completedAt).getTime() + settings.submissionWindowDays * 86400000) {
        throw new BadRequestException(`The ${settings.submissionWindowDays}-day window for rating this journey has closed.`);
      }
      if (!chauffeurId) throw new BadRequestException('No chauffeur is recorded for this journey, so it cannot be rated.');
      const exists = await client.query(`SELECT 1 FROM customer_reviews WHERE job_id = $1 AND customer_user_id = $2`, [jobId, customerUserId]);
      if (exists.rows.length) throw new ConflictException('You have already rated this journey. You can edit your rating for a short time after sending it.');

      const ends = new Date(Date.now() + settings.editWindowHours * 3600000);
      let rv;
      try {
        rv = (await client.query(
          `INSERT INTO customer_reviews (job_id, booking_id, customer_user_id, chauffeur_id, provider_id, rating, punctuality_rating, professionalism_rating,
             vehicle_condition_rating, comfort_rating, comment, status, edit_window_ends_at, completed_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'published',$12,$13) RETURNING *`,
          [jobId, job.booking_id, customerUserId, chauffeurId, providerId, dto.rating, dto.punctuality_rating ?? null, dto.professionalism_rating ?? null,
            dto.vehicle_condition_rating ?? null, dto.comfort_rating ?? null, dto.comment?.trim() || null, ends.toISOString(), completedAt]
        )).rows[0];
      } catch (e: any) {
        if (e.code === '23505') throw new ConflictException('You have already rated this journey.');
        throw e;
      }
      await client.query(
        `INSERT INTO customer_review_revisions (review_id, revision, rating, punctuality_rating, professionalism_rating, vehicle_condition_rating, comfort_rating, comment)
         VALUES ($1,1,$2,$3,$4,$5,$6,$7)`,
        [rv.id, rv.rating, rv.punctuality_rating, rv.professionalism_rating, rv.vehicle_condition_rating, rv.comfort_rating, rv.comment]
      );
      return { rv, job };
    });
    await this.maybeAlertLowRating(result.rv, result.job, settings.lowRatingThreshold, false);
    return this.customerView(result.rv, settings);
  }

  async edit(customerUserId: string, jobId: string, dto: ReviewDto) {
    const settings = await this.getSettings();
    const result = await this.db.transaction(async (client) => {
      const { job } = await this.reviewableJob(client, jobId, customerUserId);
      const cur = (await client.query(`SELECT * FROM customer_reviews WHERE job_id = $1 AND customer_user_id = $2 FOR UPDATE`, [jobId, customerUserId])).rows[0];
      if (!cur) throw new NotFoundException('You have not rated this journey yet.');
      if (cur.withdrawn_by_customer) throw new ConflictException('You withdrew this rating.');
      if (cur.status === 'hidden') throw new ConflictException('This rating has been hidden by Comfort Chauffeurs and can no longer be edited.');
      const until = cur.edit_window_ends_at ? new Date(cur.edit_window_ends_at) : this.editableUntil(cur.created_at, settings.editWindowHours);
      if (until.getTime() <= Date.now()) throw new BadRequestException('The time for changing this rating has passed.');
      await client.query(`SELECT set_config('app.review_customer_edit', 'on', true)`);
      const rv = (await client.query(
        `UPDATE customer_reviews SET rating = $2, punctuality_rating = $3, professionalism_rating = $4, vehicle_condition_rating = $5, comfort_rating = $6, comment = $7,
                edit_count = edit_count + 1, edited_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *`,
        [cur.id, dto.rating, dto.punctuality_rating ?? null, dto.professionalism_rating ?? null, dto.vehicle_condition_rating ?? null, dto.comfort_rating ?? null, dto.comment?.trim() || null]
      )).rows[0];
      await client.query(
        `INSERT INTO customer_review_revisions (review_id, revision, rating, punctuality_rating, professionalism_rating, vehicle_condition_rating, comfort_rating, comment)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [rv.id, rv.edit_count + 1, rv.rating, rv.punctuality_rating, rv.professionalism_rating, rv.vehicle_condition_rating, rv.comfort_rating, rv.comment]
      );
      return { rv, job, previous: cur.rating };
    });
    await this.maybeAlertLowRating(result.rv, result.job, settings.lowRatingThreshold, true);
    return this.customerView(result.rv, settings);
  }

  /** The customer takes their rating back. The comment is erased everywhere, including earlier versions. */
  async withdraw(customerUserId: string, jobId: string) {
    return this.db.transaction(async (client) => {
      await this.reviewableJob(client, jobId, customerUserId);
      const cur = (await client.query(`SELECT * FROM customer_reviews WHERE job_id = $1 AND customer_user_id = $2 FOR UPDATE`, [jobId, customerUserId])).rows[0];
      if (!cur) throw new NotFoundException('You have not rated this journey.');
      if (cur.withdrawn_by_customer) return { success: true, status: 'withdrawn' };
      await client.query(`SELECT set_config('app.review_customer_edit', 'on', true)`);
      await client.query(`UPDATE customer_reviews SET comment = NULL, status = 'hidden', withdrawn_by_customer = TRUE, updated_at = NOW() WHERE id = $1`, [cur.id]);
      await client.query(`UPDATE customer_review_revisions SET comment = NULL WHERE review_id = $1`, [cur.id]);
      await client.query(`INSERT INTO review_moderation_events (review_id, action, actor_id, reason) VALUES ($1, 'withdrawn', $2, 'Withdrawn by the customer')`, [cur.id, customerUserId]);
      return { success: true, status: 'withdrawn' };
    });
  }

  private async maybeAlertLowRating(rv: any, job: any, threshold: number, edited: boolean) {
    if (rv.rating > threshold) return;
    this.notifications
      .notifyRoles({
        title: edited ? 'Rating changed to a low score' : 'Low customer rating',
        body: `${job.public_reference}: ${rv.rating} out of 5${rv.comment ? ` - "${String(rv.comment).slice(0, 80)}"` : ''}`.slice(0, 220),
        category: 'alert',
        reference: job.public_reference,
        route: `/(admin)/booking/${job.booking_id}`
      })
      .catch(() => undefined);
  }

  // ===============================================================================================
  // Chauffeurs and suppliers (anonymous: no customer name, booking or job)
  // ===============================================================================================

  private anonymous(r: any) {
    return {
      id: r.id, rating: r.rating, punctuality: r.punctuality_rating, professionalism: r.professionalism_rating,
      vehicleCondition: r.vehicle_condition_rating, comfort: r.comfort_rating, comment: r.comment,
      date: r.completed_at || r.created_at, reported: r.status === 'reported'
    };
  }

  async forChauffeur(userId: string) {
    const ch = (await this.db.query(`SELECT id FROM chauffeurs WHERE user_id = $1`, [userId])).rows[0];
    if (!ch) throw new ForbiddenException('User is not registered as a chauffeur.');
    const rows = (await this.db.query(`SELECT * FROM customer_reviews WHERE chauffeur_id = $1 AND ${COUNTED} ORDER BY created_at DESC LIMIT 200`, [ch.id])).rows;
    return { summary: this.summarise(rows), reviews: rows.map((r) => this.anonymous(r)) };
  }

  private async providerOf(userId: string) {
    const m = (await this.db.query(`SELECT provider_id FROM provider_memberships WHERE user_id = $1 AND status = 'active' LIMIT 1`, [userId])).rows[0];
    if (!m) throw new ForbiddenException('No active supplier account for this user.');
    return m.provider_id as string;
  }

  async forSupplier(userId: string) {
    const pid = await this.providerOf(userId);
    const rows = (await this.db.query(`SELECT * FROM customer_reviews WHERE provider_id = $1 AND ${COUNTED} ORDER BY created_at DESC LIMIT 200`, [pid])).rows;
    return { summary: this.summarise(rows), reviews: rows.map((r) => this.anonymous(r)) };
  }

  /** A chauffeur or supplier asks staff to look at a review. It stays visible until staff decide. */
  async report(userId: string, role: 'chauffeur' | 'supplier', reviewId: string, reason: string) {
    if ((reason || '').trim().length < 5) throw new BadRequestException('Say what is wrong with the review (at least 5 characters).');
    const rv = (await this.db.query(`SELECT * FROM customer_reviews WHERE id = $1`, [reviewId])).rows[0];
    if (!rv || rv.status === 'hidden') throw new NotFoundException('Review not found.');
    if (role === 'chauffeur') {
      const ch = (await this.db.query(`SELECT id FROM chauffeurs WHERE user_id = $1`, [userId])).rows[0];
      if (!ch || ch.id !== rv.chauffeur_id) throw new NotFoundException('Review not found.');
    } else {
      const pid = await this.providerOf(userId);
      if (pid !== rv.provider_id) throw new NotFoundException('Review not found.');
    }
    return this.db.transaction(async (client) => {
      await client.query(`UPDATE customer_reviews SET status = 'reported', reported_by_role = $2, reported_reason = $3 WHERE id = $1 AND status = 'published'`, [reviewId, role, reason.trim()]);
      await client.query(`INSERT INTO review_moderation_events (review_id, action, actor_id, reason) VALUES ($1, 'reported', $2, $3)`, [reviewId, userId, `${role}: ${reason.trim()}`]);
      this.notifications.notifyRoles({ title: 'Review reported', body: `A ${role} reported a customer review. Please take a look.`, category: 'alert', route: '/(admin)/dispatch' }).catch(() => undefined);
      return { success: true };
    });
  }

  // ===============================================================================================
  // Staff: view, moderate (never edit), report
  // ===============================================================================================

  async list(filters: { status?: string; max_rating?: string; chauffeur_id?: string; provider_id?: string }) {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
    if (filters.status) add('r.status = ?', filters.status);
    if (filters.max_rating) add('r.rating <= ?', Number(filters.max_rating));
    if (filters.chauffeur_id) add('r.chauffeur_id = ?', filters.chauffeur_id);
    if (filters.provider_id) add('r.provider_id = ?', filters.provider_id);
    const rows = (await this.db.query(
      `SELECT r.*, b.public_reference, c.callsign, c.full_name AS chauffeur_name, p.business_name AS supplier_name, u.full_name AS customer_name
       FROM customer_reviews r JOIN bookings b ON b.id = r.booking_id LEFT JOIN chauffeurs c ON c.id = r.chauffeur_id
       LEFT JOIN providers p ON p.id = r.provider_id LEFT JOIN profiles u ON u.id = r.customer_user_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY r.created_at DESC LIMIT 300`,
      params
    )).rows;
    const dist = (await this.db.query(`SELECT rating, COUNT(*)::int n FROM customer_reviews WHERE ${COUNTED} GROUP BY rating ORDER BY rating`)).rows;
    const settings = await this.getSettings();
    return {
      settings,
      distribution: Object.fromEntries(dist.map((d: any) => [d.rating, d.n])),
      overall: this.summarise((await this.db.query(`SELECT * FROM customer_reviews WHERE ${COUNTED}`)).rows),
      reviews: rows.map((r) => ({
        id: r.id, bookingReference: r.public_reference, customer: r.customer_name, chauffeur: r.callsign ? `${r.callsign} (${r.chauffeur_name})` : null, chauffeurId: r.chauffeur_id,
        supplier: r.supplier_name, rating: r.rating, punctuality: r.punctuality_rating, professionalism: r.professionalism_rating, vehicleCondition: r.vehicle_condition_rating,
        comfort: r.comfort_rating, comment: r.comment, status: r.status, withdrawnByCustomer: r.withdrawn_by_customer, reportedBy: r.reported_by_role, reportedReason: r.reported_reason,
        editCount: r.edit_count, createdAt: r.created_at, low: r.rating <= settings.lowRatingThreshold
      }))
    };
  }

  async history(reviewId: string) {
    const rv = (await this.db.query(`SELECT id FROM customer_reviews WHERE id = $1`, [reviewId])).rows[0];
    if (!rv) throw new NotFoundException('Review not found.');
    const moderation = (await this.db.query(
      `SELECT m.action, m.reason, m.created_at, u.full_name AS actor FROM review_moderation_events m LEFT JOIN profiles u ON u.id = m.actor_id WHERE m.review_id = $1 ORDER BY m.created_at`, [reviewId]
    )).rows;
    const revisions = (await this.db.query(`SELECT revision, rating, comment, created_at FROM customer_review_revisions WHERE review_id = $1 ORDER BY revision`, [reviewId])).rows;
    return { moderation, customerVersions: revisions };
  }

  /** hide | restore | dismiss. Changes visibility only; the customer's words and stars are never touched. */
  async moderate(reviewId: string, action: 'hide' | 'restore' | 'dismiss', actorId: string, reason: string) {
    if ((reason || '').trim().length < 5) throw new BadRequestException('Give a reason (at least 5 characters). It is kept in the moderation history.');
    return this.db.transaction(async (client) => {
      const rv = (await client.query(`SELECT * FROM customer_reviews WHERE id = $1 FOR UPDATE`, [reviewId])).rows[0];
      if (!rv) throw new NotFoundException('Review not found.');
      if (rv.withdrawn_by_customer) throw new ConflictException('The customer withdrew this review. It cannot be restored.');
      let status: string, event: string;
      if (action === 'hide') {
        if (rv.status === 'hidden') throw new ConflictException('Already hidden.');
        status = 'hidden'; event = 'hidden';
      } else if (action === 'restore') {
        if (rv.status !== 'hidden') throw new ConflictException('Only a hidden review can be restored.');
        status = 'published'; event = 'restored';
      } else {
        if (rv.status !== 'reported') throw new ConflictException('This review has no open report.');
        status = 'published'; event = 'dismissed';
      }
      await client.query(`UPDATE customer_reviews SET status = $2, updated_at = NOW() WHERE id = $1`, [reviewId, status]);
      await client.query(`INSERT INTO review_moderation_events (review_id, action, actor_id, reason) VALUES ($1,$2,$3,$4)`, [reviewId, event, actorId, reason.trim()]);
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'operations','customer_review',$2,$3,$4)`,
        [actorId, reviewId, `review.${event}`, JSON.stringify({ reason: reason.trim(), from: rv.status, to: status })]
      );
      return { id: reviewId, status };
    });
  }
}
