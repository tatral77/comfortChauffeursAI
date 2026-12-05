import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { WaitingService } from '../ride/waiting.service';
import { LedgerService } from '../ledger/ledger.service';
import {
  JobActionDto,
  VehicleCheckDto,
  DefectReportDto,
  ExpenseDto,
  CreateLeaveRequestDto
} from './dto/chauffeur-action.dto';

const VALID_TRANSITIONS: Record<string, string[]> = {
  planned: ['acknowledged', 'no_show'],
  acknowledged: ['en_route', 'no_show'],
  en_route: ['arrived', 'no_show'],
  arrived: ['passenger_onboard', 'no_show'],
  passenger_onboard: ['in_progress', 'completed', 'no_show'],
  in_progress: ['completed', 'no_show'],
  completed: [],
  no_show: [],
  cancelled: [],
  failed: []
};

@Injectable()
export class ChauffeursService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService,
    private readonly waiting: WaitingService,
    private readonly ledger: LedgerService
  ) {}

  private async getChauffeurByUserId(userId: string) {
    const res = await this.db.query(
      `SELECT * FROM chauffeurs WHERE user_id = $1;`,
      [userId]
    );
    if (res.rows.length === 0) {
      throw new ForbiddenException('User is not registered as an active company chauffeur.');
    }
    return res.rows[0];
  }

  async getMyJobs(userId: string) {
    const chauffeur = await this.getChauffeurByUserId(userId);

    const res = await this.db.query(
      `SELECT 
        bj.id,
        b.public_reference as booking_reference,
        bj.service_type,
        bj.pickup_address,
        bj.dropoff_address,
        bj.pickup_at,
        bj.requested_dropoff_at,
        bj.passengers,
        bj.large_suitcases,
        bj.cabin_bags,
        bj.service_status,
        bj.assigned_status,
        COALESCE(b.passenger_name, b.booker_name) as passenger_name,
        COALESCE(b.passenger_phone, b.booker_phone) as passenger_phone,
        bj.airport_details,
        bj.services,
        bj.return_journey,
        bj.return_address,
        bj.return_at,
        bj.notes,
        pv.id as vehicle_id,
        pv.registration_plate as vehicle_registration,
        pv.make || ' ' || pv.model as vehicle_model
       FROM booking_jobs bj
       JOIN bookings b ON b.id = bj.booking_id
       LEFT JOIN physical_vehicles pv ON pv.id = bj.assigned_vehicle_id
       JOIN assignments a ON a.job_id = bj.id AND a.chauffeur_id = $1 AND a.status IN ('assigned', 'acknowledged')
       WHERE bj.assigned_chauffeur_id = $1
       ORDER BY bj.pickup_at ASC;`,
      [chauffeur.id]
    );

    return res.rows;
  }

  async getJobById(userId: string, jobId: string) {
    const chauffeur = await this.getChauffeurByUserId(userId);

    const res = await this.db.query(
      `SELECT 
        bj.id,
        b.public_reference as booking_reference,
        bj.service_type,
        bj.pickup_address,
        bj.dropoff_address,
        bj.pickup_at,
        bj.requested_dropoff_at,
        bj.passengers,
        bj.large_suitcases,
        bj.cabin_bags,
        bj.service_status,
        bj.assigned_status,
        COALESCE(b.passenger_name, b.booker_name) as passenger_name,
        COALESCE(b.passenger_phone, b.booker_phone) as passenger_phone,
        bj.airport_details,
        bj.services,
        bj.return_journey,
        bj.return_address,
        bj.return_at,
        bj.notes,
        pv.id as vehicle_id,
        pv.registration_plate as vehicle_registration,
        pv.make || ' ' || pv.model as vehicle_model
       FROM booking_jobs bj
       JOIN bookings b ON b.id = bj.booking_id
       LEFT JOIN physical_vehicles pv ON pv.id = bj.assigned_vehicle_id
       JOIN assignments a ON a.job_id = bj.id AND a.chauffeur_id = $1 AND a.status IN ('assigned', 'acknowledged')
       WHERE bj.id = $2 AND bj.assigned_chauffeur_id = $1;`,
      [chauffeur.id, jobId]
    );

    if (res.rows.length === 0) {
      throw new ForbiddenException('Access denied: Job is not currently assigned to you.');
    }

    // Fetch milestones / service events for this job
    const eventsRes = await this.db.query(
      `SELECT * FROM service_events WHERE job_id = $1 ORDER BY occurred_at ASC;`,
      [jobId]
    );

    return {
      ...res.rows[0],
      events: eventsRes.rows
    };
  }

  async progressJob(userId: string, jobId: string, action: string, dto: JobActionDto) {
    const chauffeur = await this.getChauffeurByUserId(userId);

    // Verify job belongs to this chauffeur
    const jobRes = await this.db.query(
      `SELECT bj.*, b.public_reference
       FROM booking_jobs bj
       JOIN bookings b ON b.id = bj.booking_id
       JOIN assignments a ON a.job_id = bj.id AND a.chauffeur_id = $1 AND a.status IN ('assigned', 'acknowledged')
       WHERE bj.id = $2 AND bj.assigned_chauffeur_id = $1;`,
      [chauffeur.id, jobId]
    );

    if (jobRes.rows.length === 0) {
      throw new ForbiddenException('Access denied: Job is not currently assigned to you.');
    }

    const job = jobRes.rows[0];
    // The same tap or replayed offline event (same client_event_id) is recognised and changes nothing.
    if (dto.client_event_id) {
      const seen = await this.db.query(`SELECT event_type FROM service_events WHERE client_event_id = $1 AND job_id = $2`, [dto.client_event_id, jobId]);
      if (seen.rows.length) {
        return { id: job.id, service_status: job.service_status, duplicate: true, message: `Event already recorded ('${seen.rows[0].event_type}').` };
      }
    }
    const currentStatus = job.service_status;

    // Idempotent duplicate check: If same action already applied, return gracefully
    if (currentStatus === action) {
      return {
        id: job.id,
        service_status: currentStatus,
        message: `Job is already in '${currentStatus}' status (idempotent).`
      };
    }

    // Validate transition order
    const allowed = VALID_TRANSITIONS[currentStatus] || [];
    if (!allowed.includes(action)) {
      throw new BadRequestException(
        `Illegal transition: Cannot transition job from '${currentStatus}' to '${action}'. Allowed next states: ${allowed.join(', ') || 'none'}.`
      );
    }

    // The completion can carry the expenses confirmation (so it also works from the offline queue). It is recorded only when it is true.
    if (action === 'completed' && dto.expenses_confirmation && !job.expenses_confirmation) {
      const n = Number((await this.db.query(`SELECT COUNT(*)::int AS n FROM approved_expenses WHERE job_id = $1 AND chauffeur_id = $2 AND status <> 'rejected'`, [jobId, chauffeur.id])).rows[0].n);
      if (dto.expenses_confirmation === 'none' && n > 0) throw new BadRequestException(`You have logged ${n} expense${n === 1 ? '' : 's'} for this job, so you cannot say there were none.`);
      if (dto.expenses_confirmation === 'entered' && n === 0) throw new BadRequestException('You have not logged any expense for this job. Add them, or confirm there were none.');
      await this.db.query(`UPDATE booking_jobs SET expenses_confirmation = $2, expenses_confirmed_at = NOW() WHERE id = $1`, [jobId, dto.expenses_confirmation]);
      job.expenses_confirmation = dto.expenses_confirmation;
    }

    // A job given to a supplier cannot be completed until the chauffeur confirms their expenses are all entered (or that there were none).
    if (action === 'completed' && job.assigned_provider_id && !job.expenses_confirmation) {
      throw new BadRequestException('Before completing, confirm that all your expenses are entered, or that you had none.');
    }

    // The server checks the time the phone reports: not in the future, and flagged for review when it looks odd.
    const occurredAt = dto.occurred_at ? new Date(dto.occurred_at) : new Date();
    if (Number.isNaN(occurredAt.getTime())) throw new BadRequestException('occurred_at is not a valid time.');
    if (occurredAt.getTime() > Date.now() + 5 * 60 * 1000) throw new BadRequestException('occurred_at is in the future. Check the phone clock.');
    const flags: string[] = [];
    const lastEvent = await this.db.query(`SELECT MAX(occurred_at) AS last FROM service_events WHERE job_id = $1`, [jobId]);
    if (lastEvent.rows[0].last && occurredAt.getTime() < new Date(lastEvent.rows[0].last).getTime()) flags.push('earlier_than_previous_event');
    if (Date.now() - occurredAt.getTime() > 10 * 60 * 1000) flags.push('synced_late');

    // Finishing with a waiting session still open needs an explicit choice; nothing is decided automatically.
    if (action === 'completed' || action === 'no_show') {
      await this.waiting.resolveOpenForCompletion(userId, jobId, dto.waiting_resolution, occurredAt, dto.notes);
    }

    // Check and change the status together, with the job locked, so two taps cannot both apply.
    const applied = await this.db.transaction(async (client) => {
      const locked = await client.query(`SELECT service_status FROM booking_jobs WHERE id = $1 FOR UPDATE`, [jobId]);
      const now = locked.rows[0].service_status;
      if (now !== currentStatus) {
        if (now === action) return { already: true };
        throw new BadRequestException(`Illegal transition: the job is now '${now}'.`);
      }
      await client.query(
        `INSERT INTO service_events (
          job_id, chauffeur_id, event_type, occurred_at, received_at,
          location_lat, location_lng, notes, client_event_id, review_flag
        ) VALUES ($1, $2, $3, $4, NOW(), $5, $6, $7, $8, $9);`,
        [
          jobId,
          chauffeur.id,
          action,
          occurredAt.toISOString(),
          dto.location_lat || null,
          dto.location_lng || null,
          dto.notes || null,
          dto.client_event_id || null,
          flags.length ? flags.join(', ') : null
        ]
      );
      await client.query(`UPDATE booking_jobs SET service_status = $1 WHERE id = $2;`, [action, jobId]);
      return { already: false };
    });
    if (applied.already) {
      return { id: job.id, service_status: action, message: `Job is already in '${action}' status (idempotent).` };
    }

    // If acknowledged, update assignment status
    if (action === 'acknowledged') {
      await this.db.query(
        `UPDATE assignments SET status = 'acknowledged', acknowledged_at = NOW() WHERE job_id = $1 AND status = 'assigned';`,
        [jobId]
      );
      await this.db.query(`UPDATE booking_jobs SET acknowledgement_due_at = NULL WHERE id = $1;`, [jobId]);
      // The customer hears who is driving only now that the chauffeur has accepted the job.
      this.notifications.notifyCustomerChauffeurAssigned(jobId).catch(() => undefined);
    }

    // If completed, release reservations and update parent booking if applicable
    if (action === 'completed') {
      // A supplier's earnings become real when the journey is completed. Best effort: finance can also post them by hand.
      this.ledger.recogniseJob(jobId, null).catch(() => undefined);
      await this.db.query(
        `UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1;`,
        [jobId]
      );
      // Audit log
      await this.db.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, 'company_chauffeur', 'booking_job', $2, 'job.completed', $3);`,
        [chauffeur.user_id, jobId, JSON.stringify({ booking_reference: job.public_reference })]
      );
    }

    // If no_show, trigger dispatcher escalation review
    if (action === 'no_show') {
      await this.db.query(
        `INSERT INTO operational_tasks (
          task_type, reference_id, title, description, status
        ) VALUES (
          'no_show_review', $1,
          $2,
          $3,
          'open'
        );`,
        [
          jobId,
          `No-Show Review: ${job.public_reference}`,
          `Chauffeur ${chauffeur.callsign} marked passenger as no-show. Reason/notes: ${dto.notes || 'None provided'}. Dispatcher review required before any financial consequence.`
        ]
      );
      this.notifications
        .notifyRoles({
          title: 'Passenger no-show',
          body: `${job.public_reference}: ${chauffeur.callsign} marked a no-show. Review needed.`,
          category: 'alert',
          reference: job.public_reference,
          route: '/(admin)/dispatch'
        })
        .catch(() => undefined);
    }

    return {
      id: jobId,
      service_status: action,
      previous_status: currentStatus,
      occurred_at: occurredAt.toISOString()
    };
  }

  async submitVehicleCheck(userId: string, dto: VehicleCheckDto) {
    const chauffeur = await this.getChauffeurByUserId(userId);
    const passed =
      dto.exterior_clean &&
      dto.interior_clean &&
      dto.fuel_battery_ok &&
      dto.tires_condition_ok &&
      dto.fluids_ok &&
      dto.amenities_stocked &&
      dto.first_aid_kit_present;

    const res = await this.db.query(
      `INSERT INTO vehicle_checks (
        vehicle_id, chauffeur_id, exterior_clean, interior_clean,
        fuel_battery_ok, tires_condition_ok, fluids_ok, amenities_stocked,
        first_aid_kit_present, odometer_reading, passed, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING *;`,
      [
        dto.vehicle_id,
        chauffeur.id,
        dto.exterior_clean,
        dto.interior_clean,
        dto.fuel_battery_ok,
        dto.tires_condition_ok,
        dto.fluids_ok,
        dto.amenities_stocked,
        dto.first_aid_kit_present,
        dto.odometer_reading || null,
        passed,
        dto.notes || null
      ]
    );

    if (!passed) {
      // Trigger dispatch alert (one open alert per identical failure, so repeats do not flood the desk)
      await this.createEscalationOnce(
        dto.vehicle_id,
        'Failed Pre-Service Vehicle Check',
        `Vehicle failed pre-service check by ${chauffeur.callsign}. Notes: ${dto.notes || 'None'}`
      );
    }

    return res.rows[0];
  }

  /**
   * Files a dispatch escalation unless an identical one is still open for the same vehicle.
   * The defect report itself is always stored (full audit trail); only the duplicate desk alert is suppressed.
   */
  private async createEscalationOnce(vehicleId: string, title: string, description: string) {
    const existing = await this.db.query(
      `SELECT id FROM operational_tasks
       WHERE task_type = 'defect_reported' AND reference_id = $1
         AND title = $2 AND description = $3 AND status <> 'resolved'
       LIMIT 1;`,
      [vehicleId, title, description]
    );
    if (existing.rows.length > 0) return existing.rows[0].id;

    const created = await this.db.query(
      `INSERT INTO operational_tasks (task_type, reference_id, title, description, status)
       VALUES ('defect_reported', $1, $2, $3, 'open')
       RETURNING id;`,
      [vehicleId, title, description]
    );
    return created.rows[0].id;
  }

  async submitDefectReport(userId: string, dto: DefectReportDto) {
    const chauffeur = await this.getChauffeurByUserId(userId);

    const res = await this.db.query(
      `INSERT INTO defect_reports (
        vehicle_id, chauffeur_id, severity, description, status
      ) VALUES ($1, $2, $3, $4, 'reported')
      RETURNING *;`,
      [dto.vehicle_id, chauffeur.id, dto.severity, dto.description]
    );

    this.notifications
      .notifyRoles({
        title: dto.severity === 'critical' ? 'CRITICAL vehicle defect' : 'Vehicle defect reported',
        body: `${chauffeur.callsign}: ${String(dto.description).slice(0, 160)}`,
        category: 'alert',
        route: '/(admin)/fleet'
      })
      .catch(() => undefined);

    // If critical defect, immediately place vehicle in maintenance and trigger escalation task
    if (dto.severity === 'critical') {
      await this.db.query(
        `UPDATE physical_vehicles SET operating_status = 'maintenance', updated_at = NOW() WHERE id = $1;`,
        [dto.vehicle_id]
      );

      await this.createEscalationOnce(
        dto.vehicle_id,
        'CRITICAL Vehicle Defect Reported - Vehicle Placed in Maintenance',
        `Critical defect reported by ${chauffeur.callsign}: "${dto.description}". Vehicle automatically blocked from new assignments.`
      );
    }

    return res.rows[0];
  }

  async submitExpense(userId: string, dto: ExpenseDto) {
    const chauffeur = await this.getChauffeurByUserId(userId);
    const amount = Math.round(Number(dto.amount_pence));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) throw new BadRequestException('Enter an amount between 1p and £1,000.');
    // An expense can only be claimed on a job the chauffeur has been given.
    if (!/^[0-9a-f-]{36}$/i.test(String(dto.job_id))) throw new BadRequestException('Choose the job this expense belongs to.');
    const mine = await this.db.query(
      `SELECT 1 FROM booking_jobs WHERE id = $1 AND (assigned_chauffeur_id = $2 OR EXISTS (SELECT 1 FROM assignments a WHERE a.job_id = booking_jobs.id AND a.chauffeur_id = $2))`,
      [dto.job_id, chauffeur.id]
    );
    if (mine.rows.length === 0) throw new ForbiddenException('That job is not one of yours.');

    // Every cost is logged, even one the agreed rate already covers. A covered cost adds nothing to the payout and needs no review;
    // anything else goes to the office, and only an approved claim is added to what the chauffeur is paid.
    const terms = (await this.db.query(`SELECT agreed_terms FROM booking_jobs WHERE id = $1`, [dto.job_id])).rows[0]?.agreed_terms || {};
    const included = terms.includedCharges || {};
    const key = ({ congestion_charge: 'congestionCharge', parking: 'parking', toll: 'tolls' } as Record<string, string>)[dto.category];
    const covered = !!(key && included[key]);
    let spentOn = new Date().toISOString().slice(0, 10);
    if ((dto as any).expense_date) {
      const d = new Date((dto as any).expense_date);
      if (Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 86400000) throw new BadRequestException('The expense date is not valid.');
      spentOn = d.toISOString().slice(0, 10);
    }
    const res = await this.db.query(
      `INSERT INTO approved_expenses (
        job_id, chauffeur_id, category, amount_pence, receipt_reference, status, notes, covered_by_rate, expense_date
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *;`,
      [dto.job_id, chauffeur.id, dto.category, amount, dto.receipt_reference || null, covered ? 'covered' : 'submitted', (dto as any).notes || null, covered, spentOn]
    );
    // A new expense after "I had none" makes that statement untrue, so the chauffeur must confirm again before completing.
    await this.db.query(`UPDATE booking_jobs SET expenses_confirmation = NULL, expenses_confirmed_at = NULL WHERE id = $1 AND expenses_confirmation = 'none'`, [dto.job_id]);
    if (!covered) {
      this.notifications
        .notifyRoles({ title: 'Expense to review', body: `${chauffeur.callsign} claimed £${(amount / 100).toFixed(2)} (${dto.category}).`, category: 'alert', route: '/(admin)/payments' })
        .catch(() => undefined);
    }

    return { ...res.rows[0], covered_by_rate: covered, message: covered ? 'Logged. The agreed rate already covers this, so nothing is added to your pay.' : undefined };
  }

  /**
   * Before completing a job given to a supplier, the chauffeur confirms every expense is entered, or that there were none.
   * "None" is refused when expenses exist, and "entered" when there are none, so the confirmation is always true.
   */
  async confirmExpenses(userId: string, jobId: string, noExpenses: boolean) {
    const chauffeur = await this.getChauffeurByUserId(userId);
    const mine = await this.db.query(`SELECT id FROM booking_jobs WHERE id = $1 AND assigned_chauffeur_id = $2`, [jobId, chauffeur.id]);
    if (mine.rows.length === 0) throw new ForbiddenException('That job is not one of yours.');
    const n = Number((await this.db.query(`SELECT COUNT(*)::int AS n FROM approved_expenses WHERE job_id = $1 AND chauffeur_id = $2 AND status <> 'rejected'`, [jobId, chauffeur.id])).rows[0].n);
    if (noExpenses && n > 0) throw new BadRequestException(`You have logged ${n} expense${n === 1 ? '' : 's'} for this job, so you cannot say there were none.`);
    if (!noExpenses && n === 0) throw new BadRequestException('You have not logged any expense for this job. Add them, or confirm there were none.');
    await this.db.query(`UPDATE booking_jobs SET expenses_confirmation = $2, expenses_confirmed_at = NOW() WHERE id = $1`, [jobId, noExpenses ? 'none' : 'entered']);
    return { jobId, confirmation: noExpenses ? 'none' : 'entered', expenses: n };
  }

  async getMyExpenses(userId: string) {
    const chauffeur = await this.getChauffeurByUserId(userId);
    return (
      await this.db.query(
        `SELECT e.id, e.job_id, b.public_reference, e.category, e.amount_pence, e.receipt_reference, e.status, e.covered_by_rate, e.expense_date, e.decision_note, e.reimbursed_at, e.created_at
         FROM approved_expenses e JOIN booking_jobs j ON j.id = e.job_id JOIN bookings b ON b.id = j.booking_id
         WHERE e.chauffeur_id = $1 ORDER BY e.created_at DESC LIMIT 100`,
        [chauffeur.id]
      )
    ).rows;
  }

  async listExpenses(status?: string) {
    return (
      await this.db.query(
        `SELECT e.id, e.job_id, b.public_reference, c.callsign, c.full_name, c.engagement, e.category, e.amount_pence, e.receipt_reference, e.notes,
                e.status, e.covered_by_rate, e.expense_date, e.decision_note, e.decided_at, e.reimbursed_at, e.reimbursement_reference, e.created_at
         FROM approved_expenses e JOIN chauffeurs c ON c.id = e.chauffeur_id JOIN booking_jobs j ON j.id = e.job_id JOIN bookings b ON b.id = j.booking_id
         WHERE ($1::text IS NULL OR e.status = $1) ORDER BY e.created_at DESC LIMIT 300`,
        [status || null]
      )
    ).rows;
  }

  /** Staff approve or reject a claim, then mark it reimbursed once it has been paid back (with the payment reference). */
  async decideExpense(staffId: string, id: string, dto: { decision: string; note?: string; reference?: string }) {
    const e = (await this.db.query(`SELECT e.*, c.user_id, b.public_reference FROM approved_expenses e JOIN chauffeurs c ON c.id = e.chauffeur_id JOIN booking_jobs j ON j.id = e.job_id JOIN bookings b ON b.id = j.booking_id WHERE e.id = $1`, [id])).rows[0];
    if (!e) throw new NotFoundException('Expense not found.');
    const d = dto.decision;
    if (!['approved', 'rejected', 'reimbursed'].includes(d)) throw new BadRequestException('Decision must be approved, rejected or reimbursed.');
    if (d === 'rejected' && !(dto.note || '').trim()) throw new BadRequestException('Say why the expense is rejected.');
    if (d === 'approved' && e.status !== 'submitted') throw new ConflictException(`This expense is already ${e.status}.`);
    if (d === 'rejected' && e.status !== 'submitted') throw new ConflictException(`This expense is already ${e.status}.`);
    if (d === 'reimbursed' && e.status !== 'approved') throw new ConflictException('Only an approved expense can be marked reimbursed.');
    await this.db.query(
      `UPDATE approved_expenses SET status = $2::text, approved_by = $3, decided_at = COALESCE(decided_at, NOW()), decision_note = COALESCE($4, decision_note),
              reimbursed_at = CASE WHEN $2::text = 'reimbursed' THEN NOW() ELSE reimbursed_at END, reimbursement_reference = COALESCE($5, reimbursement_reference)
       WHERE id = $1`,
      [id, d, staffId, (dto.note || '').trim() || null, (dto.reference || '').trim() || null]
    );
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'staff','expense',$2,$3,$4)`,
      [staffId, id, `expense.${d}`, JSON.stringify({ amountPence: e.amount_pence, reference: e.public_reference })]
    );
    this.notifications
      .createNotification({
        userId: e.user_id,
        title: d === 'rejected' ? 'Expense rejected' : d === 'approved' ? 'Expense approved' : 'Expense paid back',
        body: `£${(e.amount_pence / 100).toFixed(2)} for ${e.public_reference}${d === 'rejected' ? `: ${dto.note}` : ''}`.slice(0, 220),
        category: 'dispatch',
        route: '/(chauffeur)/expenses'
      } as any)
      .catch(() => undefined);
    return { id, status: d };
  }

  async getMyAvailability(userId: string) {
    const chauffeur = await this.getChauffeurByUserId(userId);

    const shiftsRes = await this.db.query(
      `SELECT * FROM shifts WHERE chauffeur_id = $1 ORDER BY day_of_week ASC;`,
      [chauffeur.id]
    );

    const leaveRes = await this.db.query(
      `SELECT *, start_date::text AS start_date, end_date::text AS end_date FROM leave_requests WHERE chauffeur_id = $1 ORDER BY leave_requests.start_date DESC;`,
      [chauffeur.id]
    );

    return {
      shifts: shiftsRes.rows,
      leave_requests: leaveRes.rows,
      status: {
        availability_status: chauffeur.availability_status || 'available',
        availability_note: chauffeur.availability_note || null,
        unavailable_until: chauffeur.unavailable_until || null,
        service_areas: chauffeur.service_areas || []
      }
    };
  }

  async requestLeave(userId: string, dto: CreateLeaveRequestDto) {
    const chauffeur = await this.getChauffeurByUserId(userId);
    if (!dto.start_date || !dto.end_date || String(dto.end_date) < String(dto.start_date)) {
      throw new BadRequestException('The leave end date cannot be before the start date.');
    }

    const res = await this.db.query(
      `INSERT INTO leave_requests (
        chauffeur_id, start_date, end_date, reason, status
      ) VALUES ($1, $2, $3, $4, 'pending')
      RETURNING *;`,
      [chauffeur.id, dto.start_date, dto.end_date, dto.reason]
    );

    this.notifications
      .notifyRoles({
        title: 'Leave request',
        body: `${chauffeur.callsign}: ${dto.start_date} to ${dto.end_date}`,
        category: 'alert',
        route: '/(admin)/fleet'
      })
      .catch(() => undefined);

    return res.rows[0];
  }

  async getProfile(userId: string) {
    const chauffeur = await this.getChauffeurByUserId(userId);
    const r = await this.db.query(
      `SELECT COUNT(*)::int AS reviews, ROUND(AVG(rating)::numeric, 2) AS average FROM customer_reviews WHERE chauffeur_id = $1 AND status IN ('published', 'reported')`,
      [chauffeur.id]
    );
    return { ...chauffeur, rating: { average: r.rows[0].reviews ? Number(r.rows[0].average) : null, reviews: r.rows[0].reviews } };
  }

  /** Company vehicles (not partner-owned), plus any vehicle on one of this chauffeur's own jobs, never another company's fleet. */
  async getVehicles(userId: string) {
    const chauffeur = await this.getChauffeurByUserId(userId);
    if (chauffeur.engagement === 'supplier') {
      // A freelance chauffeur sees only their own approved vehicles.
      return (
        await this.db.query(
          `SELECT v.id, v.registration_plate, v.make, v.model, v.operating_status FROM physical_vehicles v
           JOIN provider_resource_links l ON l.vehicle_id = v.id AND l.status = 'approved'
           JOIN provider_resource_links me ON me.provider_id = l.provider_id AND me.chauffeur_id = $1
           ORDER BY v.registration_plate`,
          [chauffeur.id]
        )
      ).rows;
    }
    const res = await this.db.query(
      `SELECT id, registration_plate, make, model, operating_status
       FROM physical_vehicles pv
       WHERE pv.provider_id IS NULL
          OR pv.id IN (SELECT assigned_vehicle_id FROM booking_jobs WHERE assigned_chauffeur_id = $1 AND assigned_vehicle_id IS NOT NULL)
       ORDER BY registration_plate ASC;`,
      [chauffeur.id]
    );
    return res.rows;
  }
}

