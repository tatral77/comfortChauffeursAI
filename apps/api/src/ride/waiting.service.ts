import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { computeWaiting, WaitingRule } from './waiting-calc';
import { StartWaitingDto, EndWaitingDto, WaitingRuleDto, AdjustWaitingDto } from './dto/ride.dto';

type Db = { query: (sql: string, params?: unknown[]) => Promise<any> };

const ELIGIBLE_STAGES = ['arrived', 'passenger_onboard', 'in_progress'];
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const LATE_SYNC_MS = 10 * 60 * 1000;
const LONG_WAIT_SECONDS = 8 * 3600;

/**
 * Waiting sessions: an overlay on the ride. Starting or ending a wait never changes the ride status, never completes
 * or cancels a ride, and a job can only have one active session at a time.
 */
@Injectable()
export class WaitingService {
  constructor(private readonly db: DatabaseService) {}

  // ---------------------------------------------------------------------------------------------
  // Rules
  // ---------------------------------------------------------------------------------------------

  private async defaults(db: Db) {
    const r = await db.query(`SELECT value FROM business_settings WHERE key = 'waiting'`);
    const v = r.rows[0]?.value || {};
    return {
      free_allowance_minutes: Number(v.freeAllowanceMinutes ?? 0),
      allowance_scope: v.allowanceScope === 'per_session' ? 'per_session' : 'per_job',
      customer_rate_pence_per_hour: Number(v.customerRatePenceHour ?? 0),
      supplier_rate_pence_per_hour: Number(v.supplierRatePenceHour ?? 0),
      billing_increment_minutes: Math.max(1, Number(v.billingIncrementMinutes ?? 15)),
      rounding: ['up', 'nearest', 'down'].includes(v.rounding) ? v.rounding : 'up',
      max_customer_charge_pence: v.maxCustomerChargePence == null ? null : Number(v.maxCustomerChargePence),
      requires_approval: v.requiresApproval !== false
    };
  }

  /** The rule for a job. A job without one gets the business default (zero rates unless an administrator sets them). */
  async ruleFor(db: Db, jobId: string): Promise<WaitingRule & { id: string; version: number; configured: boolean }> {
    let r = await db.query(`SELECT * FROM waiting_charge_rules WHERE job_id = $1`, [jobId]);
    let configured = true;
    if (r.rows.length === 0) {
      const d = await this.defaults(db);
      // The vehicle's own waiting terms (admin: Pricing > vehicle rates) decide the customer's waiting charge: free minutes, the
      // hourly waiting rate and the billing step. The business default only fills in what the vehicle has not set.
      const vr = (await db.query(
        `SELECT vr.waiting_free_minutes, vr.waiting_rate_per_hour_pence, vr.waiting_increment_minutes
           FROM booking_jobs bj JOIN vehicle_rates vr ON vr.vehicle_id = bj.vehicle_id
          WHERE bj.id = $1 AND vr.effective_from <= (NOW() AT TIME ZONE 'Europe/London')::date
          ORDER BY vr.effective_from DESC, vr.created_at DESC LIMIT 1`, [jobId]
      )).rows[0];
      if (vr && vr.waiting_rate_per_hour_pence > 0) {
        d.free_allowance_minutes = vr.waiting_free_minutes;
        d.allowance_scope = 'per_job';
        d.customer_rate_pence_per_hour = vr.waiting_rate_per_hour_pence;
        d.billing_increment_minutes = vr.waiting_increment_minutes;
        d.rounding = 'up';
      }
      r = await db.query(
        `INSERT INTO waiting_charge_rules (job_id, free_allowance_minutes, allowance_scope, customer_rate_pence_per_hour, supplier_rate_pence_per_hour,
           billing_increment_minutes, rounding, max_customer_charge_pence, requires_approval)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (job_id) DO UPDATE SET job_id = EXCLUDED.job_id RETURNING *`,
        [jobId, d.free_allowance_minutes, d.allowance_scope, d.customer_rate_pence_per_hour, d.supplier_rate_pence_per_hour, d.billing_increment_minutes, d.rounding, d.max_customer_charge_pence, d.requires_approval]
      );
      configured = d.customer_rate_pence_per_hour > 0 || d.supplier_rate_pence_per_hour > 0;
    } else {
      configured = r.rows[0].customer_rate_pence_per_hour > 0 || r.rows[0].supplier_rate_pence_per_hour > 0;
    }
    return { ...r.rows[0], configured };
  }

  async getRule(jobId: string) {
    const job = await this.db.query(`SELECT id FROM booking_jobs WHERE id = $1`, [jobId]);
    if (job.rows.length === 0) throw new NotFoundException('Job not found.');
    return this.ruleFor(this.db, jobId);
  }

  async setRule(jobId: string, dto: WaitingRuleDto, actorId: string) {
    const cur = await this.getRule(jobId);
    const sets: string[] = ['version = version + 1', 'updated_at = NOW()'];
    const params: unknown[] = [];
    const add = (col: string, v: unknown) => { params.push(v); sets.push(`${col} = $${params.length}`); };
    for (const k of ['free_allowance_minutes', 'allowance_scope', 'customer_rate_pence_per_hour', 'supplier_rate_pence_per_hour', 'billing_increment_minutes', 'rounding', 'requires_approval'] as const) {
      if ((dto as any)[k] !== undefined) add(k, (dto as any)[k]);
    }
    if (dto.remove_maximum) sets.push('max_customer_charge_pence = NULL');
    else if (dto.max_customer_charge_pence !== undefined) add('max_customer_charge_pence', dto.max_customer_charge_pence);
    params.push(jobId);
    const r = await this.db.query(`UPDATE waiting_charge_rules SET ${sets.join(', ')} WHERE job_id = $${params.length} RETURNING *`, params);
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'operations','booking_job',$2,'waiting_rule.changed',$3)`,
      [actorId, jobId, JSON.stringify({ before: cur, after: r.rows[0] })]
    );
    return { ...r.rows[0], note: 'Sessions already ended keep the rule they were calculated with. Use "recalculate" to apply this rule to them.' };
  }

  // ---------------------------------------------------------------------------------------------
  // Chauffeur actions
  // ---------------------------------------------------------------------------------------------

  private async chauffeurJob(userId: string, jobId: string) {
    const ch = await this.db.query(`SELECT id, user_id, callsign FROM chauffeurs WHERE user_id = $1`, [userId]);
    if (ch.rows.length === 0) throw new ForbiddenException('User is not registered as a chauffeur.');
    const job = await this.db.query(
      `SELECT bj.* FROM booking_jobs bj
       JOIN assignments a ON a.job_id = bj.id AND a.chauffeur_id = $1 AND a.status IN ('assigned', 'acknowledged')
       WHERE bj.id = $2 AND bj.assigned_chauffeur_id = $1`,
      [ch.rows[0].id, jobId]
    );
    if (job.rows.length === 0) throw new ForbiddenException('Access denied: Job is not currently assigned to you.');
    return { chauffeur: ch.rows[0], job: job.rows[0] };
  }

  private parseWhen(value: string | undefined, label: string): Date {
    const d = value ? new Date(value) : new Date();
    if (Number.isNaN(d.getTime())) throw new BadRequestException(`${label} is not a valid time.`);
    if (d.getTime() > Date.now() + MAX_FUTURE_SKEW_MS) throw new BadRequestException(`${label} is in the future. Check the phone clock.`);
    return d;
  }

  /** What the ride status was at a moment in time, from the history (not from "now"). */
  private async statusAt(db: Db, jobId: string, at: Date): Promise<string | null> {
    const r = await db.query(`SELECT new_status FROM ride_status_history WHERE job_id = $1 AND occurred_at <= $2 ORDER BY occurred_at DESC, created_at DESC LIMIT 1`, [jobId, at.toISOString()]);
    return r.rows[0]?.new_status ?? null;
  }

  async start(userId: string, jobId: string, dto: StartWaitingDto) {
    const { chauffeur, job } = await this.chauffeurJob(userId, jobId);
    const occurred = this.parseWhen(dto.occurred_at, 'The start time');

    return this.db.transaction(async (client) => {
      await client.query(`SELECT id FROM booking_jobs WHERE id = $1 FOR UPDATE`, [jobId]);

      // A repeated tap or a replayed offline event returns the session it already made.
      const dup = await client.query(`SELECT * FROM waiting_sessions WHERE client_event_id = $1`, [dto.client_event_id]);
      if (dup.rows.length) {
        if (dup.rows[0].job_id !== jobId) throw new ConflictException('That event id belongs to another job.');
        return { ...this.view(dup.rows[0]), duplicate: true };
      }

      const active = await client.query(`SELECT * FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NULL`, [jobId]);
      if (active.rows.length) {
        throw new ConflictException({ message: 'You are already waiting on this job. End the current wait first.', code: 'waiting_active', session: this.view(active.rows[0]) } as any);
      }

      const fresh = (await client.query(`SELECT service_status FROM booking_jobs WHERE id = $1`, [jobId])).rows[0].service_status;
      const atThen = await this.statusAt(client, jobId, occurred);
      if (!ELIGIBLE_STAGES.includes(fresh) && !(atThen && ELIGIBLE_STAGES.includes(atThen))) {
        throw new BadRequestException(`Waiting can be started once you have arrived at the pickup (the ride is '${String(fresh).replace(/_/g, ' ')}').`);
      }

      // Sessions cannot overlap in time.
      const overlap = await client.query(
        `SELECT 1 FROM waiting_sessions WHERE job_id = $1 AND started_at <= $2 AND (ended_at IS NULL OR ended_at > $2) LIMIT 1`,
        [jobId, occurred.toISOString()]
      );
      if (overlap.rows.length) throw new ConflictException('That time falls inside another waiting session on this job.');

      const rule = await this.ruleFor(client, jobId);
      const flags: string[] = [];
      if (Date.now() - occurred.getTime() > LATE_SYNC_MS) flags.push('synced_late');
      if (!ELIGIBLE_STAGES.includes(atThen || '')) flags.push(`ride_status_then_${atThen || 'unknown'}`);

      const ins = await client.query(
        `INSERT INTO waiting_sessions (job_id, assignment_id, chauffeur_id, started_at, reason, stop_reference, notes, rule_version, status, client_event_id, started_by, start_received_at, review_flag)
         VALUES ($1, (SELECT id FROM assignments WHERE job_id = $1 AND status IN ('assigned','acknowledged') ORDER BY assigned_at DESC LIMIT 1), $2, $3, $4, $5, $6, $7, 'active', $8, $9, NOW(), $10)
         RETURNING *`,
        [jobId, chauffeur.id, occurred.toISOString(), dto.reason || null, dto.stop_reference || null, dto.notes || null, rule.version, dto.client_event_id, userId, flags.length ? flags.join(', ') : null]
      );
      return this.view(ins.rows[0]);
    });
  }

  async end(userId: string, jobId: string, dto: EndWaitingDto) {
    await this.chauffeurJob(userId, jobId);
    const occurred = this.parseWhen(dto.occurred_at, 'The end time');

    return this.db.transaction(async (client) => {
      await client.query(`SELECT id FROM booking_jobs WHERE id = $1 FOR UPDATE`, [jobId]);
      const dup = await client.query(`SELECT * FROM waiting_sessions WHERE end_client_event_id = $1`, [dto.client_event_id]);
      if (dup.rows.length) {
        if (dup.rows[0].job_id !== jobId) throw new ConflictException('That event id belongs to another job.');
        return { ...this.view(dup.rows[0]), duplicate: true };
      }
      const act = await client.query(`SELECT * FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NULL FOR UPDATE`, [jobId]);
      if (act.rows.length === 0) throw new ConflictException('There is no active waiting session to end.');
      return this.finish(client, act.rows[0], occurred, dto.notes, userId, dto.client_event_id);
    });
  }

  /** Ends one active session and recalculates the job's waiting. Used by the chauffeur and by completion. */
  private async finish(client: Db, session: any, endAt: Date, notes: string | undefined, userId: string, eventId: string | null) {
    const startedAt = new Date(session.started_at);
    if (endAt.getTime() < startedAt.getTime()) throw new BadRequestException('The end time is before the start time.');
    const later = await client.query(`SELECT 1 FROM waiting_sessions WHERE job_id = $1 AND id <> $2 AND started_at > $3 AND started_at < $4 LIMIT 1`, [session.job_id, session.id, session.started_at, endAt.toISOString()]);
    if (later.rows.length) throw new ConflictException('The end time runs into another waiting session.');

    const durationSeconds = Math.floor((endAt.getTime() - startedAt.getTime()) / 1000);
    const rule = await this.ruleFor(client, session.job_id);
    const flags: string[] = session.review_flag ? [session.review_flag] : [];
    if (durationSeconds > LONG_WAIT_SECONDS) flags.push('unusually_long');
    if (Date.now() - endAt.getTime() > LATE_SYNC_MS && !flags.includes('synced_late')) flags.push('synced_late');

    await client.query(
      `UPDATE waiting_sessions SET ended_at = $2, duration_seconds = $3, ended_by = $4, end_client_event_id = $5, end_received_at = NOW(),
              notes = CASE WHEN $6::text IS NULL THEN notes ELSE COALESCE(notes || E'\n', '') || $6 END,
              review_flag = $7, rule_version = $8, rule_snapshot = $9, status = 'ended', updated_at = NOW()
       WHERE id = $1`,
      [session.id, endAt.toISOString(), durationSeconds, userId, eventId, notes || null, flags.length ? flags.join(', ') : null, rule.version, JSON.stringify(this.snapshot(rule))]
    );
    await this.recalculate(client, session.job_id, rule, false);
    return this.view((await client.query(`SELECT * FROM waiting_sessions WHERE id = $1`, [session.id])).rows[0]);
  }

  private snapshot(rule: any) {
    return {
      version: rule.version,
      free_allowance_minutes: rule.free_allowance_minutes, allowance_scope: rule.allowance_scope,
      customer_rate_pence_per_hour: rule.customer_rate_pence_per_hour, supplier_rate_pence_per_hour: rule.supplier_rate_pence_per_hour,
      billing_increment_minutes: rule.billing_increment_minutes, rounding: rule.rounding,
      max_customer_charge_pence: rule.max_customer_charge_pence, requires_approval: rule.requires_approval
    };
  }

  /**
   * Recomputes every ended session of the job in time order. Sessions staff already approved, adjusted or disputed are left
   * alone unless `force` (an explicit administrator recalculation).
   */
  async recalculate(client: Db, jobId: string, rule: WaitingRule & { version: number }, force: boolean) {
    const rows = (await client.query(`SELECT * FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NOT NULL ORDER BY started_at, created_at`, [jobId])).rows;
    const calc = computeWaiting(rule, rows.map((r: any) => ({ id: r.id, duration_seconds: r.duration_seconds ?? Math.floor((new Date(r.ended_at).getTime() - new Date(r.started_at).getTime()) / 1000), waived: r.waived })));
    for (const c of calc) {
      const row = rows.find((r: any) => r.id === c.id);
      const staffFinal = ['approved', 'adjusted', 'disputed'].includes(row.status);
      if (staffFinal && !force) continue;
      const status = force && staffFinal ? 'adjusted' : rule.requires_approval ? 'ended' : 'approved';
      await client.query(
        `UPDATE waiting_sessions SET allowance_applied_minutes = $2, billable_minutes = $3, customer_charge_pence = $4, supplier_compensation_pence = $5,
                rule_version = $6, rule_snapshot = $7, status = $8, updated_at = NOW() WHERE id = $1`,
        [c.id, c.allowance_applied_minutes, c.billable_minutes, c.customer_charge_pence, c.supplier_compensation_pence, rule.version, JSON.stringify(this.snapshot(rule)), status]
      );
    }
  }

  /**
   * Completion (or no-show) with a wait still open needs an explicit decision from the chauffeur: end it now, or discard it
   * with a note. Nothing is decided automatically.
   */
  async resolveOpenForCompletion(userId: string, jobId: string, resolution: string | undefined, occurredAt: Date, notes: string | undefined) {
    const act = await this.db.query(`SELECT * FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NULL`, [jobId]);
    if (act.rows.length === 0) return null;
    if (resolution !== 'end_now' && resolution !== 'discard') {
      throw new ConflictException({
        message: 'A waiting session is still open. Choose to end it now or discard it before finishing the journey.',
        code: 'waiting_open',
        options: ['end_now', 'discard'],
        session: this.view(act.rows[0])
      } as any);
    }
    return this.db.transaction(async (client) => {
      const s = (await client.query(`SELECT * FROM waiting_sessions WHERE id = $1 FOR UPDATE`, [act.rows[0].id])).rows[0];
      if (s.ended_at) return this.view(s);
      if (resolution === 'end_now') {
        const end = occurredAt.getTime() < new Date(s.started_at).getTime() ? new Date(s.started_at) : occurredAt;
        return this.finish(client, s, end, 'Ended when the journey was completed.', userId, null);
      }
      if ((notes || '').trim().length < 3) throw new BadRequestException('Add a note saying why the waiting session is being discarded.');
      await client.query(
        `UPDATE waiting_sessions SET ended_at = started_at, duration_seconds = 0, waived = TRUE, billable_minutes = 0, customer_charge_pence = 0, supplier_compensation_pence = 0,
                status = 'adjusted', review_flag = 'discarded_at_completion', adjustment_reason = $2, adjusted_by = $3, notes = COALESCE(notes || E'\n', '') || $2, updated_at = NOW() WHERE id = $1`,
        [s.id, `Discarded by the chauffeur at completion: ${notes!.trim()}`, userId]
      );
      return this.view((await client.query(`SELECT * FROM waiting_sessions WHERE id = $1`, [s.id])).rows[0]);
    });
  }

  // ---------------------------------------------------------------------------------------------
  // Views
  // ---------------------------------------------------------------------------------------------

  private view(r: any) {
    return {
      id: r.id, jobId: r.job_id, status: r.status, startedAt: r.started_at, endedAt: r.ended_at, durationSeconds: r.duration_seconds,
      reason: r.reason, stopReference: r.stop_reference, notes: r.notes, ruleVersion: r.rule_version,
      allowanceAppliedMinutes: r.allowance_applied_minutes, billableMinutes: r.billable_minutes,
      customerChargePence: r.customer_charge_pence, supplierCompensationPence: r.supplier_compensation_pence,
      waived: r.waived, reviewFlag: r.review_flag, disputeReason: r.dispute_reason, adjustmentReason: r.adjustment_reason
    };
  }

  /** The chauffeur sees durations and their own compensation, never the customer charge. */
  async forChauffeur(userId: string, jobId: string) {
    await this.chauffeurJob(userId, jobId);
    const rows = (await this.db.query(`SELECT * FROM waiting_sessions WHERE job_id = $1 ORDER BY started_at`, [jobId])).rows;
    const sessions = rows.map((r) => {
      const v: any = this.view(r);
      delete v.customerChargePence;
      delete v.ruleVersion;
      return v;
    });
    return {
      active: sessions.find((s) => s.status === 'active') || null,
      sessions,
      totalWaitedSeconds: rows.reduce((a, r) => a + (r.duration_seconds || 0), 0),
      totalBillableMinutes: rows.reduce((a, r) => a + (r.billable_minutes || 0), 0)
    };
  }

  private totals(rows: any[], who: 'staff' | 'customer') {
    const confirmed = rows.filter((r) => ['approved', 'adjusted'].includes(r.status));
    const pending = rows.filter((r) => r.status === 'ended');
    const disputed = rows.filter((r) => r.status === 'disputed');
    const sum = (list: any[], k: string) => list.reduce((a, r) => a + (r[k] || 0), 0);
    const base: any = {
      sessions: rows.length,
      totalWaitedSeconds: sum(rows, 'duration_seconds'),
      billableMinutes: sum(rows.filter((r) => r.status !== 'active'), 'billable_minutes'),
      customerChargeConfirmedPence: sum(confirmed, 'customer_charge_pence'),
      customerChargeAwaitingApprovalPence: sum(pending, 'customer_charge_pence'),
      customerChargeDisputedPence: sum(disputed, 'customer_charge_pence')
    };
    if (who === 'staff') {
      base.supplierCompensationConfirmedPence = sum(confirmed, 'supplier_compensation_pence');
      base.supplierCompensationAwaitingApprovalPence = sum(pending, 'supplier_compensation_pence');
    }
    return base;
  }

  /** Staff breakdown for a whole booking: every vehicle's rule and sessions, plus booking-level totals. */
  async forBooking(bookingId: string) {
    const jobs = (await this.db.query(
      `SELECT j.id, j.service_status, j.assigned_chauffeur_id, c.callsign, v.display_name AS vehicle_name, pv.registration_plate
       FROM booking_jobs j LEFT JOIN vehicles v ON v.id = j.vehicle_id LEFT JOIN chauffeurs c ON c.id = j.assigned_chauffeur_id LEFT JOIN physical_vehicles pv ON pv.id = j.assigned_vehicle_id
       WHERE j.booking_id = $1 ORDER BY j.job_sequence NULLS LAST, j.pickup_at`,
      [bookingId]
    )).rows;
    if (jobs.length === 0) throw new NotFoundException('Booking not found.');
    const out = [];
    const all: any[] = [];
    for (const j of jobs) {
      const rule = await this.ruleFor(this.db, j.id);
      const rows = (await this.db.query(`SELECT * FROM waiting_sessions WHERE job_id = $1 ORDER BY started_at`, [j.id])).rows;
      all.push(...rows);
      out.push({ jobId: j.id, vehicle: j.vehicle_name, registration: j.registration_plate, chauffeur: j.callsign, rideStatus: j.service_status, rule, sessions: rows.map((r) => this.view(r)), totals: this.totals(rows, 'staff') });
    }
    return { bookingId, jobs: out, bookingTotals: this.totals(all, 'staff'), flagged: all.filter((r) => r.review_flag).length };
  }

  /** What a customer can see: durations and the charge, how it was worked out, never supplier compensation or notes. */
  async forCustomer(reference: string, customerUserId: string) {
    const b = await this.db.query(`SELECT id, customer_user_id FROM bookings WHERE public_reference = $1`, [reference]);
    if (b.rows.length === 0 || b.rows[0].customer_user_id !== customerUserId) throw new NotFoundException(`Booking '${reference}' was not found.`);
    const jobs = (await this.db.query(
      `SELECT j.id, v.display_name AS vehicle_name FROM booking_jobs j LEFT JOIN vehicles v ON v.id = j.vehicle_id WHERE j.booking_id = $1 ORDER BY j.job_sequence NULLS LAST, j.pickup_at`,
      [b.rows[0].id]
    )).rows;
    const out = [];
    const all: any[] = [];
    for (const j of jobs) {
      const rule = (await this.db.query(`SELECT * FROM waiting_charge_rules WHERE job_id = $1`, [j.id])).rows[0];
      const rows = (await this.db.query(`SELECT * FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NOT NULL ORDER BY started_at`, [j.id])).rows;
      all.push(...rows);
      out.push({
        vehicle: j.vehicle_name,
        howItIsCalculated: rule && rule.customer_rate_pence_per_hour > 0
          ? `${rule.free_allowance_minutes} minutes free ${rule.allowance_scope === 'per_job' ? 'for the whole journey' : 'for each wait'}, then £${(rule.customer_rate_pence_per_hour / 100).toFixed(2)} per hour in ${rule.billing_increment_minutes}-minute steps (rounded ${rule.rounding === 'nearest' ? 'to the nearest step' : rule.rounding}).${rule.max_customer_charge_pence != null ? ` Capped at £${(rule.max_customer_charge_pence / 100).toFixed(2)}.` : ''}`
          : 'No waiting charge applies to this journey.',
        sessions: rows.map((r) => ({
          startedAt: r.started_at, endedAt: r.ended_at, waitedMinutes: Math.floor((r.duration_seconds || 0) / 60), freeMinutesApplied: r.allowance_applied_minutes,
          billableMinutes: r.billable_minutes, chargePence: r.customer_charge_pence, reason: r.reason, stop: r.stop_reference,
          status: r.status === 'ended' ? 'awaiting approval' : r.status === 'disputed' ? 'under review' : 'confirmed'
        })),
        totals: this.totals(rows, 'customer')
      });
    }
    return { reference, jobs: out, bookingTotals: this.totals(all, 'customer'), note: 'Charges are added to your final invoice once confirmed. Nothing is taken from a saved card automatically.' };
  }

  // ---------------------------------------------------------------------------------------------
  // Staff decisions and corrections
  // ---------------------------------------------------------------------------------------------

  private async sessionForUpdate(client: Db, id: string) {
    const r = await client.query(`SELECT * FROM waiting_sessions WHERE id = $1 FOR UPDATE`, [id]);
    if (r.rows.length === 0) throw new NotFoundException('Waiting session not found.');
    return r.rows[0];
  }

  async approve(id: string, actorId: string) {
    return this.db.transaction(async (client) => {
      const s = await this.sessionForUpdate(client, id);
      if (!s.ended_at) throw new ConflictException('This waiting session is still running.');
      if (s.status === 'approved' || s.status === 'adjusted') return this.view(s);
      await client.query(`UPDATE waiting_sessions SET status = 'approved', approved_by = $2, approved_at = NOW(), dispute_reason = NULL, updated_at = NOW() WHERE id = $1`, [id, actorId]);
      await this.auditSession(client, actorId, s, 'waiting.approved', { before: this.view(s) });
      return this.view((await client.query(`SELECT * FROM waiting_sessions WHERE id = $1`, [id])).rows[0]);
    });
  }

  async dispute(id: string, actorId: string, reason: string) {
    if ((reason || '').trim().length < 3) throw new BadRequestException('Give a reason for the dispute.');
    return this.db.transaction(async (client) => {
      const s = await this.sessionForUpdate(client, id);
      if (!s.ended_at) throw new ConflictException('This waiting session is still running.');
      await client.query(`UPDATE waiting_sessions SET status = 'disputed', dispute_reason = $2, updated_at = NOW() WHERE id = $1`, [id, reason.trim()]);
      await this.auditSession(client, actorId, s, 'waiting.disputed', { reason: reason.trim(), before: this.view(s) });
      return this.view((await client.query(`SELECT * FROM waiting_sessions WHERE id = $1`, [id])).rows[0]);
    });
  }

  /** Corrects times or waives a session. A reason is mandatory and the before/after is kept in the audit log. */
  async adjust(id: string, actorId: string, dto: AdjustWaitingDto) {
    if ((dto.reason || '').trim().length < 5) throw new BadRequestException('Give a reason for the correction (at least 5 characters).');
    if (!dto.started_at && !dto.ended_at && !dto.waive) throw new BadRequestException('Nothing to change: give a new start, a new end, or waive.');
    return this.db.transaction(async (client) => {
      const s = await this.sessionForUpdate(client, id);
      if (!s.ended_at) throw new ConflictException('End the session first, or ask the chauffeur to end it.');
      const start = new Date(dto.started_at || s.started_at);
      const end = new Date(dto.ended_at || s.ended_at);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) throw new BadRequestException('The end must be after the start.');
      const clash = await client.query(
        `SELECT 1 FROM waiting_sessions WHERE job_id = $1 AND id <> $2 AND started_at < $4 AND COALESCE(ended_at, 'infinity') > $3 LIMIT 1`,
        [s.job_id, id, start.toISOString(), end.toISOString()]
      );
      if (clash.rows.length) throw new ConflictException('The corrected times overlap another waiting session.');
      await client.query(
        `UPDATE waiting_sessions SET started_at = $2, ended_at = $3, duration_seconds = $4, waived = $5, adjusted_by = $6, adjustment_reason = $7, status = 'adjusted', updated_at = NOW() WHERE id = $1`,
        [id, start.toISOString(), end.toISOString(), Math.floor((end.getTime() - start.getTime()) / 1000), dto.waive ? true : s.waived, actorId, dto.reason.trim()]
      );
      const rule = await this.ruleFor(client, s.job_id);
      // Recalculate this job's pending sessions; staff-confirmed ones keep their figures, except the corrected one below.
      await this.recalculateOne(client, s.job_id, rule, id);
      const after = (await client.query(`SELECT * FROM waiting_sessions WHERE id = $1`, [id])).rows[0];
      await this.auditSession(client, actorId, s, 'waiting.adjusted', { reason: dto.reason.trim(), before: this.view(s), after: this.view(after) });
      return this.view(after);
    });
  }

  private async recalculateOne(client: Db, jobId: string, rule: WaitingRule & { version: number }, targetId: string) {
    const rows = (await client.query(`SELECT * FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NOT NULL ORDER BY started_at, created_at`, [jobId])).rows;
    const calc = computeWaiting(rule, rows.map((r: any) => ({ id: r.id, duration_seconds: r.duration_seconds ?? 0, waived: r.waived })));
    for (const c of calc) {
      const row = rows.find((r: any) => r.id === c.id);
      if (c.id !== targetId && ['approved', 'adjusted', 'disputed'].includes(row.status)) continue;
      await client.query(
        `UPDATE waiting_sessions SET allowance_applied_minutes = $2, billable_minutes = $3, customer_charge_pence = $4, supplier_compensation_pence = $5, rule_version = $6, rule_snapshot = $7, updated_at = NOW() WHERE id = $1`,
        [c.id, c.allowance_applied_minutes, c.billable_minutes, c.customer_charge_pence, c.supplier_compensation_pence, rule.version, JSON.stringify(this.snapshot(rule))]
      );
    }
  }

  /** Applies the CURRENT rule to every ended session of a job, including confirmed ones. Reason and audit required. */
  async recalculateJob(jobId: string, actorId: string, reason: string) {
    if ((reason || '').trim().length < 5) throw new BadRequestException('Give a reason for recalculating (at least 5 characters).');
    return this.db.transaction(async (client) => {
      const before = (await client.query(`SELECT id, status, billable_minutes, customer_charge_pence, supplier_compensation_pence FROM waiting_sessions WHERE job_id = $1 ORDER BY started_at`, [jobId])).rows;
      const rule = await this.ruleFor(client, jobId);
      await this.recalculate(client, jobId, rule, true);
      const after = (await client.query(`SELECT id, status, billable_minutes, customer_charge_pence, supplier_compensation_pence FROM waiting_sessions WHERE job_id = $1 ORDER BY started_at`, [jobId])).rows;
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'operations','booking_job',$2,'waiting.recalculated',$3)`,
        [actorId, jobId, JSON.stringify({ reason: reason.trim(), ruleVersion: rule.version, before, after })]
      );
      return { jobId, ruleVersion: rule.version, sessions: after.length };
    });
  }

  private async auditSession(client: Db, actorId: string, s: any, action: string, metadata: Record<string, unknown>) {
    await client.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'operations','waiting_session',$2,$3,$4)`,
      [actorId, s.id, action, JSON.stringify({ jobId: s.job_id, ...metadata })]
    );
  }

  /** Administrator correction of the ride status, with a reason. Recorded in the history as an admin correction. */
  async correctRideStatus(jobId: string, actorId: string, status: string, reason: string) {
    if ((reason || '').trim().length < 5) throw new BadRequestException('Give a reason for the correction (at least 5 characters).');
    return this.db.transaction(async (client) => {
      const j = await client.query(`SELECT service_status FROM booking_jobs WHERE id = $1 FOR UPDATE`, [jobId]);
      if (j.rows.length === 0) throw new NotFoundException('Job not found.');
      const prev = j.rows[0].service_status;
      if (prev === status) throw new ConflictException(`The ride is already '${status}'.`);
      const open = await client.query(`SELECT 1 FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NULL`, [jobId]);
      if (open.rows.length && ['completed', 'no_show'].includes(status)) throw new ConflictException('End or correct the open waiting session first.');
      await client.query(`UPDATE booking_jobs SET service_status = $2 WHERE id = $1`, [jobId, status]);
      await client.query(
        `INSERT INTO ride_status_history (job_id, assignment_id, previous_status, new_status, actor_user_id, source, occurred_at, reason)
         VALUES ($1, (SELECT id FROM assignments WHERE job_id = $1 AND status IN ('assigned','acknowledged') ORDER BY assigned_at DESC LIMIT 1), $2, $3, $4, 'admin_correction', NOW(), $5)`,
        [jobId, prev, status, actorId, reason.trim()]
      );
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'admin','booking_job',$2,'ride.status_corrected',$3)`,
        [actorId, jobId, JSON.stringify({ from: prev, to: status, reason: reason.trim() })]
      );
      return { jobId, previousStatus: prev, status };
    });
  }
}
