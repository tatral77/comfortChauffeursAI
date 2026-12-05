import { jobTimelines } from '../common/job-timeline';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AssignJobDto, ReassignJobDto, ReleaseAssignmentDto, CreateHoldDto } from './dto/dispatch.dto';

export interface CandidateIssue {
  code: string;
  message: string;
  status: 400 | 409;
  overridable: boolean;
}

@Injectable()
export class DispatchService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService
  ) {}

  private when(value: unknown): string {
    const d = value ? new Date(value as string) : null;
    return d && !Number.isNaN(d.getTime())
      ? d.toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short' })
      : 'time to be confirmed';
  }

  async getOverview() {
    // 1. Unassigned jobs
    const unassignedRes = await this.db.query(
      `SELECT bj.*, b.public_reference as booking_reference, b.booker_name, b.booker_email, b.booker_phone,
              v.display_name as requested_vehicle_name, v.category as requested_vehicle_category
       FROM booking_jobs bj
       JOIN bookings b ON b.id = bj.booking_id
       LEFT JOIN vehicles v ON v.id = bj.vehicle_id
       WHERE bj.assigned_status = 'unassigned' OR bj.assigned_chauffeur_id IS NULL
       ORDER BY bj.pickup_at ASC;`
    );

    // 2. Timeline / Assigned jobs
    const timelineRes = await this.db.query(
      `SELECT bj.*, b.public_reference as booking_reference,
              pv.registration_plate, pv.make as vehicle_make, pv.model as vehicle_model,
              c.callsign as chauffeur_callsign, c.full_name as chauffeur_name,
              a.status as assignment_status, a.id as assignment_id
       FROM booking_jobs bj
       JOIN bookings b ON b.id = bj.booking_id
       LEFT JOIN physical_vehicles pv ON pv.id = bj.assigned_vehicle_id
       LEFT JOIN chauffeurs c ON c.id = bj.assigned_chauffeur_id
       LEFT JOIN assignments a ON a.job_id = bj.id AND a.status IN ('assigned', 'acknowledged')
       WHERE bj.assigned_status IN ('assigned', 'acknowledged')
       ORDER BY bj.pickup_at ASC;`
    );

    // 3. Vehicles
    const vehiclesRes = await this.db.query(
      `SELECT pv.*, v.display_name as marketing_name
       FROM physical_vehicles pv
       LEFT JOIN vehicles v ON v.id = pv.marketing_vehicle_id
       ORDER BY pv.registration_plate ASC;`
    );

    // 4. Chauffeurs
    const chauffeursRes = await this.db.query(
      `SELECT c.*, p.status as account_status, w.active_jobs, w.upcoming_jobs, w.awaiting_ack, w.next_job_at, w.next_job_ref, w.current_ref
       FROM chauffeurs c
       JOIN profiles p ON p.id = c.user_id
       LEFT JOIN LATERAL (
         SELECT COUNT(*) FILTER (WHERE bj.service_status IN ('en_route', 'arrived', 'passenger_onboard', 'in_progress'))::int AS active_jobs,
                COUNT(*)::int AS upcoming_jobs,
                COUNT(*) FILTER (WHERE a.status = 'assigned')::int AS awaiting_ack,
                MIN(bj.pickup_at) AS next_job_at,
                (array_agg(b.public_reference ORDER BY bj.pickup_at))[1] AS next_job_ref,
                (array_agg(b.public_reference ORDER BY bj.pickup_at) FILTER (WHERE bj.service_status IN ('en_route', 'arrived', 'passenger_onboard', 'in_progress')))[1] AS current_ref
         FROM booking_jobs bj JOIN bookings b ON b.id = bj.booking_id
         LEFT JOIN assignments a ON a.job_id = bj.id AND a.chauffeur_id = c.id AND a.status IN ('assigned', 'acknowledged')
         WHERE bj.assigned_chauffeur_id = c.id AND NOT bj.is_cancelled AND bj.service_status NOT IN ('completed', 'cancelled', 'no_show')
       ) w ON TRUE
       ORDER BY c.callsign ASC;`
    );

    // 5. Active operational tasks
    const tasksRes = await this.db.query(
      `SELECT * FROM operational_tasks WHERE status != 'resolved' ORDER BY deadline_at ASC, created_at DESC;`
    );

    return {
      unassigned_jobs: unassignedRes.rows,
      timeline_jobs: timelineRes.rows,
      vehicles: vehiclesRes.rows,
      chauffeurs: chauffeursRes.rows,
      escalation_tasks: tasksRes.rows
    };
  }

  // ---------------------------------------------------------------------------------------------
  // Settings and shared checks
  // ---------------------------------------------------------------------------------------------

  /** Configurable dispatch settings (business_settings key 'dispatch'); defaults apply when missing. */
  async getSettings(client?: { query: (sql: string, params?: unknown[]) => Promise<any> }) {
    const runner = client || this.db;
    const res = await runner.query(`SELECT value FROM business_settings WHERE key = 'dispatch'`);
    const v = res.rows[0]?.value || {};
    const num = (x: unknown, d: number) => (Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : d);
    return {
      acknowledgementMinutes: num(v.acknowledgementMinutes, 30),
      bufferBeforeMinutes: num(v.bufferBeforeMinutes, 45),
      bufferAfterMinutes: num(v.bufferAfterMinutes, 45),
      awardedCardMinutes: num(v.awardedCardMinutes, 5)
    };
  }

  async updateSettings(
    dto: { acknowledgementMinutes?: number; bufferBeforeMinutes?: number; bufferAfterMinutes?: number; awardedCardMinutes?: number },
    actorId: string
  ) {
    // Merge into the stored value so settings this method does not know about (for example other phases) are kept.
    const stored = (await this.db.query(`SELECT value FROM business_settings WHERE key = 'dispatch'`)).rows[0]?.value || {};
    const next = { ...stored, ...Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) };
    await this.db.query(
      `INSERT INTO business_settings (key, value, updated_by_user_id, updated_at) VALUES ('dispatch', $1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = NOW()`,
      [JSON.stringify(next), actorId]
    );
    return this.getSettings();
  }

  /**
   * Every reason a chauffeur and vehicle cannot take a job. `overridable` issues are schedule or availability
   * conflicts that an administrator may knowingly override with a recorded reason; the rest can never be overridden.
   */
  async checkCandidate(
    client: { query: (sql: string, params?: unknown[]) => Promise<any> },
    job: any,
    vehicle: any | null,
    chauffeur: any,
    buffers: { before: number; after: number }
  ): Promise<CandidateIssue[]> {
    const issues: CandidateIssue[] = [];
    const hard = (code: string, message: string) => issues.push({ code, message, status: 400, overridable: false });
    const soft = (code: string, message: string, status: 400 | 409) =>
      issues.push({ code, message, status, overridable: true });

    const dropoffDate = new Date(job.requested_dropoff_at);
    const pickupTime = new Date(job.pickup_at);
    const start = new Date(pickupTime.getTime() - buffers.before * 60000).toISOString();
    const end = new Date(dropoffDate.getTime() + buffers.after * 60000).toISOString();

    if (vehicle) {
      if (vehicle.operating_status !== 'active') {
        hard('vehicle_status', `Vehicle ${vehicle.registration_plate} is currently '${vehicle.operating_status}' and cannot be assigned.`);
      }
      if (vehicle.seating_capacity < job.passengers) {
        hard('vehicle_capacity', `Excess verified load: Vehicle has ${vehicle.seating_capacity} seats but job requires ${job.passengers} passengers.`);
      }
      if (vehicle.large_luggage_capacity != null && vehicle.large_luggage_capacity < (job.large_suitcases || 0)) {
        hard('vehicle_luggage', `Vehicle takes ${vehicle.large_luggage_capacity} large bags but the job has ${job.large_suitcases}.`);
      }
      if (new Date(vehicle.mot_expiry_date) < dropoffDate) {
        hard('vehicle_mot', `Vehicle MOT expired on ${vehicle.mot_expiry_date}, prior to service completion (${dropoffDate.toISOString()}).`);
      }
      if (new Date(vehicle.insurance_expiry_date) < dropoffDate) {
        hard('vehicle_insurance', `Vehicle insurance expired on ${vehicle.insurance_expiry_date}, prior to service completion.`);
      }
      if (new Date(vehicle.phv_licence_expiry_date) < dropoffDate) {
        hard('vehicle_phv', `Vehicle PHV licence expired on ${vehicle.phv_licence_expiry_date}, prior to service completion.`);
      }
    }

    if (chauffeur.employment_status !== 'active' || chauffeur.profile_status !== 'active') {
      hard('chauffeur_status', `Chauffeur ${chauffeur.callsign} is '${chauffeur.employment_status}' and cannot be assigned.`);
    }
    const docs: Array<[string, string, string]> = [
      ['phv_driver_licence_expiry', 'PHV driver licence', 'chauffeur_phv'],
      ['dvla_driving_licence_expiry', 'DVLA licence', 'chauffeur_dvla'],
      ['dbs_check_expiry', 'DBS check', 'chauffeur_dbs'],
      ['medical_check_expiry', 'medical check', 'chauffeur_medical']
    ];
    for (const [field, label, code] of docs) {
      if (chauffeur[field] && new Date(chauffeur[field]) < dropoffDate) {
        hard(code, `Chauffeur ${label} expired on ${chauffeur[field]}, prior to service completion.`);
      }
    }

    // Supplier account: a chauffeur who works for a supplier needs an active supplier account.
    if (chauffeur.engagement === 'supplier' && !chauffeur.provider_id) {
      hard('supplier_missing', `${chauffeur.callsign} works for a supplier but has no approved supplier account linked.`);
    }
    if (chauffeur.provider_id && chauffeur.provider_status !== 'active') {
      hard('supplier_inactive', `The supplier account for ${chauffeur.callsign} is '${chauffeur.provider_status}'.`);
    }

    if (chauffeur.availability_status === 'unavailable') {
      const until = chauffeur.unavailable_until ? new Date(chauffeur.unavailable_until) : null;
      if (!until || until > pickupTime) {
        soft('chauffeur_unavailable', `Chauffeur ${chauffeur.callsign} has marked themselves unavailable${chauffeur.availability_note ? ` (${chauffeur.availability_note})` : ''}.`, 400);
      }
    }

    const chBlock = await client.query(
      `SELECT reason, block_type FROM resource_blocks
       WHERE resource_type = 'chauffeur' AND resource_id = $1 AND start_time < $3 AND end_time > $2;`,
      [chauffeur.id, start, end]
    );
    if (chBlock.rows.length > 0) {
      soft('chauffeur_block', `Chauffeur has a scheduled block (${chBlock.rows[0].block_type}: ${chBlock.rows[0].reason}) during this service interval.`, 400);
    }
    const leave = await client.query(
      `SELECT reason FROM leave_requests
       WHERE chauffeur_id = $1 AND status = 'approved' AND start_date <= $3::date AND end_date >= $2::date;`,
      [chauffeur.id, pickupTime.toISOString(), dropoffDate.toISOString()]
    );
    if (leave.rows.length > 0) {
      soft('chauffeur_leave', `Chauffeur is on approved leave (${leave.rows[0].reason}) during this service date.`, 400);
    }
    if (vehicle) {
      const vehBlock = await client.query(
        `SELECT reason, block_type FROM resource_blocks
         WHERE resource_type = 'vehicle' AND resource_id = $1 AND start_time < $3 AND end_time > $2;`,
        [vehicle.id, start, end]
      );
      if (vehBlock.rows.length > 0) {
        soft('vehicle_block', `Vehicle has a scheduled maintenance block (${vehBlock.rows[0].reason}) during this service interval.`, 400);
      }
      const vehOverlap = await client.query(
        `SELECT id FROM resource_reservations
         WHERE resource_type = 'vehicle' AND resource_id = $1 AND status IN ('hold', 'committed', 'overridden')
           AND (expires_at IS NULL OR expires_at > NOW()) AND job_id != $4
           AND start_time < $3 AND end_time > $2;`,
        [vehicle.id, start, end, job.id]
      );
      if (vehOverlap.rows.length > 0) {
        soft('vehicle_overlap', `Vehicle ${vehicle.registration_plate} is already allocated or reserved during this window (including repositioning buffers).`, 409);
      }
    }
    const chOverlap = await client.query(
      `SELECT id FROM resource_reservations
       WHERE resource_type = 'chauffeur' AND resource_id = $1 AND status IN ('hold', 'committed', 'overridden')
         AND (expires_at IS NULL OR expires_at > NOW()) AND job_id != $4
         AND start_time < $3 AND end_time > $2;`,
      [chauffeur.id, start, end, job.id]
    );
    if (chOverlap.rows.length > 0) {
      soft('chauffeur_overlap', `Chauffeur ${chauffeur.callsign} (${chauffeur.full_name}) is already allocated or reserved during this window (including repositioning buffers).`, 409);
    }
    return issues;
  }

  static readonly CHAUFFEUR_SELECT = `
    SELECT c.*, p.status AS profile_status,
           l.provider_id AS provider_id, pr.status AS provider_status, pr.business_name AS provider_name
    FROM chauffeurs c
    JOIN profiles p ON p.id = c.user_id
    LEFT JOIN LATERAL (
      SELECT provider_id FROM provider_resource_links
      WHERE chauffeur_id = c.id AND status = 'approved' AND c.engagement = 'supplier' ORDER BY created_at LIMIT 1
    ) l ON TRUE
    LEFT JOIN providers pr ON pr.id = l.provider_id`;

  /** Throws for blocking issues. Overridable issues need an administrator and a written reason. */
  private applyIssues(issues: CandidateIssue[], opts: { isAdmin: boolean; overrideReason?: string }) {
    if (issues.length === 0) return { overridden: [] as CandidateIssue[] };
    const blocking = issues.find((i) => !i.overridable);
    const first = blocking || issues[0];
    const fail = () => {
      if (first.status === 409) throw new ConflictException(first.message);
      throw new BadRequestException(first.message);
    };
    if (blocking) fail();
    const reason = (opts.overrideReason || '').trim();
    if (!reason) fail();
    if (!opts.isAdmin) {
      throw new ForbiddenException('Only an administrator can override a schedule or availability conflict.');
    }
    if (reason.length < 5) throw new BadRequestException('Give a clear reason (at least 5 characters) for the override.');
    return { overridden: issues };
  }

  /** Compensation rules: a salaried company chauffeur is never an external payable supplier. */
  private resolveCompensation(chauffeur: any, dto: { compensation_type?: string; compensation_pence?: number; compensation_notes?: string }) {
    const supplierLinked = chauffeur.engagement === 'supplier';
    const type = dto.compensation_type || 'none';
    const pence = dto.compensation_pence;
    if (!['none', 'salaried', 'per_job', 'supplier_fee'].includes(type)) {
      throw new BadRequestException('Unknown compensation type.');
    }
    if (pence !== undefined && (!Number.isSafeInteger(pence) || pence < 0)) {
      throw new BadRequestException('Compensation must be a whole number of pence, zero or more.');
    }
    if (type === 'supplier_fee' && !supplierLinked) {
      throw new BadRequestException('A supplier fee can only be set for a chauffeur who works for an approved supplier.');
    }
    if (supplierLinked && (type === 'salaried' || type === 'per_job')) {
      throw new BadRequestException('This chauffeur works for a supplier: use a supplier fee (or none), not salaried or per-job pay.');
    }
    if ((type === 'per_job' || type === 'supplier_fee') && pence === undefined) {
      throw new BadRequestException('Enter the compensation amount in pence.');
    }
    if ((type === 'none' || type === 'salaried') && pence !== undefined && pence !== 0) {
      throw new BadRequestException('No amount applies to this compensation type.');
    }
    return {
      type,
      pence: type === 'none' || type === 'salaried' ? null : (pence as number),
      notes: dto.compensation_notes || null
    };
  }

  // ---------------------------------------------------------------------------------------------
  // Eligible chauffeurs and the dispatch board
  // ---------------------------------------------------------------------------------------------

  /** Chauffeurs ranked for one job: preferred first, then eligible, then the rest with the reasons they are not. */
  async getEligibleChauffeurs(jobId: string) {
    const jobRes = await this.db.query(
      `SELECT bj.*, b.public_reference FROM booking_jobs bj JOIN bookings b ON b.id = bj.booking_id WHERE bj.id = $1`,
      [jobId]
    );
    if (jobRes.rows.length === 0) throw new NotFoundException(`Booking job ${jobId} not found.`);
    const job = jobRes.rows[0];
    const settings = await this.getSettings();
    const buffers = { before: settings.bufferBeforeMinutes, after: settings.bufferAfterMinutes };

    const chRes = await this.db.query(
      `${DispatchService.CHAUFFEUR_SELECT}
       ORDER BY c.callsign ASC`
    );
    const prefRes = await this.db.query(
      `SELECT chauffeur_id, MIN(preference_rank) AS rank FROM preferred_chauffeurs GROUP BY chauffeur_id`
    );
    const pref = new Map<string, number>(prefRes.rows.map((r: any) => [r.chauffeur_id, Number(r.rank)]));

    const vehRes = await this.db.query(
      `SELECT pv.*, (SELECT l.chauffeur_id FROM provider_resource_links l WHERE l.vehicle_id = pv.id AND l.status = 'approved' LIMIT 1) AS owner_chauffeur_id
       FROM physical_vehicles pv WHERE pv.operating_status = 'active' ORDER BY pv.seating_capacity ASC, pv.registration_plate ASC`
    );

    const shiftRes = await this.db.query(
      `SELECT chauffeur_id, day_of_week, start_time, end_time FROM shifts WHERE is_active = TRUE`
    );
    const shiftsBy = new Map<string, any[]>();
    for (const s of shiftRes.rows) {
      if (!shiftsBy.has(s.chauffeur_id)) shiftsBy.set(s.chauffeur_id, []);
      shiftsBy.get(s.chauffeur_id)!.push(s);
    }
    const tz = job.local_timezone || 'Europe/London';
    const local = new Date(job.pickup_at).toLocaleString('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
    const dayIdx = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(local.slice(0, 3));
    const hhmm = local.slice(-5);

    const vehicleIssues: Array<{ v: any; issues: CandidateIssue[] }> = [];
    for (const v of vehRes.rows) {
      const probe = { ...chRes.rows[0] };
      // vehicle-only checks: use a blank chauffeur view so only vehicle issues are reported
      const issues = chRes.rows.length
        ? (await this.checkCandidate(this.db, job, v, { ...probe, employment_status: 'active', profile_status: 'active', provider_id: null, availability_status: 'available', phv_driver_licence_expiry: '2999-01-01', dvla_driving_licence_expiry: '2999-01-01', dbs_check_expiry: '2999-01-01', medical_check_expiry: '2999-01-01', id: '00000000-0000-0000-0000-000000000000' }, buffers))
        : [];
      vehicleIssues.push({ v, issues });
    }
    const freeVehicles = vehicleIssues.filter((x) => x.issues.length === 0).map((x) => x.v);

    const candidates = [];
    for (const c of chRes.rows) {
      const issues = await this.checkCandidate(this.db, job, null, c, buffers);
      const shifts = shiftsBy.get(c.id) || [];
      const inShift = shifts.length === 0 ? null : shifts.some((s) => s.day_of_week === dayIdx && String(s.start_time).slice(0, 5) <= hhmm && String(s.end_time).slice(0, 5) >= hhmm);
      const suggested = freeVehicles.find((v) => v.owner_chauffeur_id === c.id) || freeVehicles[0] || null;
      const areas: string[] = Array.isArray(c.service_areas) ? c.service_areas : [];
      candidates.push({
        chauffeur_id: c.id,
        callsign: c.callsign,
        full_name: c.full_name,
        availability_status: c.availability_status,
        availability_note: c.availability_note,
        service_areas: areas,
        supplier: c.provider_id ? { id: c.provider_id, name: c.provider_name, status: c.provider_status } : null,
        employment: c.engagement,
        preferred: pref.has(c.id),
        preference_rank: pref.get(c.id) ?? null,
        outside_working_hours: inShift === null ? null : !inShift,
        eligible: issues.length === 0,
        can_override: issues.length > 0 && issues.every((i) => i.overridable),
        issues: issues.map((i) => ({ code: i.code, message: i.message, overridable: i.overridable })),
        suggested_vehicle_id: suggested?.id || null
      });
    }
    candidates.sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      if (a.preferred !== b.preferred) return a.preferred ? -1 : 1;
      if (a.preferred && b.preferred && a.preference_rank !== b.preference_rank) return (a.preference_rank ?? 0) - (b.preference_rank ?? 0);
      if (a.can_override !== b.can_override) return a.can_override ? -1 : 1;
      return a.callsign.localeCompare(b.callsign);
    });

    return {
      job: { id: job.id, booking_reference: job.public_reference, pickup_at: job.pickup_at, requested_dropoff_at: job.requested_dropoff_at, passengers: job.passengers, dispatch_state: job.dispatch_state },
      buffers,
      vehicles: vehicleIssues.map((x) => ({
        id: x.v.id, registration_plate: x.v.registration_plate, make: x.v.make, model: x.v.model,
        seating_capacity: x.v.seating_capacity, large_luggage_capacity: x.v.large_luggage_capacity,
        owner_chauffeur_id: x.v.owner_chauffeur_id, eligible: x.issues.length === 0,
        issues: x.issues.map((i) => ({ code: i.code, message: i.message, overridable: i.overridable }))
      })),
      chauffeurs: candidates
    };
  }

  /** Dispatch board with the filters the brief lists. Returns each job once with its current group. */
  async getBoard(q: Record<string, string | undefined>) {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
    if (q.date_from) add(`bj.pickup_at >= ?::timestamptz`, q.date_from);
    if (q.date_to) add(`bj.pickup_at < (?::date + 1)`, q.date_to);
    if (q.service_type) add(`bj.service_type = ?`, q.service_type);
    if (q.pickup_area) add(`bj.pickup_address ILIKE ?`, `%${q.pickup_area}%`);
    if (q.destination_area) add(`bj.dropoff_address ILIKE ?`, `%${q.destination_area}%`);
    if (q.vehicle) add(`(v.display_name ILIKE ? OR pv.make ILIKE ? OR pv.model ILIKE ? OR v.category ILIKE ?)`.replace(/\?/g, `$${params.length + 1}`), `%${q.vehicle}%`);
    if (q.chauffeur_id) add(`bj.assigned_chauffeur_id = ?`, q.chauffeur_id);
    if (q.supplier_id) add(`bj.assigned_provider_id = ?`, q.supplier_id);
    if (q.dispatch_state) add(`bj.dispatch_state = ?`, q.dispatch_state);
    if (q.ride_status) add(`bj.service_status = ?`, q.ride_status);
    if (q.preferred === 'true') where.push(`EXISTS (SELECT 1 FROM preferred_chauffeurs pc WHERE pc.chauffeur_id = bj.assigned_chauffeur_id)`);
    if (q.availability === 'available') where.push(`bj.assigned_chauffeur_id IS NULL`);
    if (q.availability === 'unavailable') where.push(`bj.assigned_chauffeur_id IS NOT NULL AND c.availability_status = 'unavailable'`);

    const res = await this.db.query(
      `SELECT bj.id, bj.booking_id, b.public_reference AS booking_reference, b.status AS booking_status,
              bj.service_type, bj.pickup_address, bj.dropoff_address, bj.pickup_at, bj.requested_dropoff_at,
              bj.passengers, bj.dispatch_state, bj.service_status, bj.assigned_status, bj.is_cancelled,
              bj.acknowledgement_due_at, bj.assigned_chauffeur_id, bj.assigned_provider_id,
              bj.provider_commitment_status, bj.nomination_due_at, bj.agreed_supplier_price_pence,
              sp.business_name AS supplier_name,
              c.callsign AS chauffeur_callsign, c.full_name AS chauffeur_name, c.availability_status,
              pv.registration_plate, pv.make AS vehicle_make, pv.model AS vehicle_model,
              v.display_name AS requested_vehicle_name, v.category AS requested_vehicle_category,
              a.status AS assignment_status,
              EXISTS (SELECT 1 FROM preferred_chauffeurs pc WHERE pc.chauffeur_id = bj.assigned_chauffeur_id) AS chauffeur_preferred,
              CASE
                WHEN bj.is_cancelled OR b.status = 'cancelled' THEN 'cancelled'
                WHEN bj.service_status IN ('completed') THEN 'completed'
                WHEN bj.service_status IN ('en_route','arrived','passenger_onboard','in_progress','on_board','started') THEN 'in_progress'
                WHEN bj.dispatch_state = 'assigned' OR bj.assigned_provider_id IS NOT NULL THEN 'assigned'
                WHEN bj.dispatch_state = 'offered_externally' THEN 'offered_externally'
                ELSE 'unassigned'
              END AS board_group
       FROM booking_jobs bj
       JOIN bookings b ON b.id = bj.booking_id
       LEFT JOIN vehicles v ON v.id = bj.vehicle_id
       LEFT JOIN chauffeurs c ON c.id = bj.assigned_chauffeur_id
       LEFT JOIN physical_vehicles pv ON pv.id = bj.assigned_vehicle_id
       LEFT JOIN assignments a ON a.job_id = bj.id AND a.status IN ('assigned', 'acknowledged')
       LEFT JOIN providers sp ON sp.id = bj.assigned_provider_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY bj.pickup_at ASC
       LIMIT 500`,
      params
    );
    // Each card shows what has happened to the job and when (assigned, acknowledged, on the way, arrived ...).
    const timelines = await jobTimelines(this.db, res.rows.map((r: any) => r.id));
    for (const r of res.rows) r.timeline = timelines.get(r.id) || [];
    const groups: Record<string, any[]> = { unassigned: [], offered_externally: [], assigned: [], in_progress: [], completed: [], cancelled: [] };
    for (const r of res.rows) groups[r.board_group].push(r);
    const counts = Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.length]));
    return { counts, ...groups };
  }

  // ---------------------------------------------------------------------------------------------
  // Assignment
  // ---------------------------------------------------------------------------------------------

  async assignJob(actorId: string, dto: AssignJobDto, isAdmin = false) {
    const client = await this.db.getClient();
    try {
      await client.query('BEGIN');

      const jobRes = await client.query(
        `SELECT bj.*, b.public_reference, b.status as booking_status
         FROM booking_jobs bj
         JOIN bookings b ON b.id = bj.booking_id
         WHERE bj.id = $1 FOR UPDATE;`,
        [dto.job_id]
      );
      if (jobRes.rows.length === 0) throw new NotFoundException(`Booking job ${dto.job_id} not found.`);
      const job = jobRes.rows[0];

      // A second administrator arriving after the job was assigned must not silently replace it.
      const live = await client.query(
        `SELECT a.id, c.callsign FROM assignments a LEFT JOIN chauffeurs c ON c.id = a.chauffeur_id
         WHERE a.job_id = $1 AND a.status IN ('assigned', 'acknowledged')`,
        [job.id]
      );
      if (live.rows.length > 0) {
        throw new ConflictException(
          `This job is already assigned${live.rows[0].callsign ? ` to ${live.rows[0].callsign}` : ''}. Use reassign to change it so the history is kept.`
        );
      }
      if (job.is_cancelled || job.booking_status === 'cancelled') {
        throw new BadRequestException('A cancelled job cannot be assigned.');
      }

      const vehRes = await client.query(`SELECT * FROM physical_vehicles WHERE id = $1 FOR UPDATE;`, [dto.vehicle_id]);
      if (vehRes.rows.length === 0) throw new NotFoundException(`Physical vehicle ${dto.vehicle_id} not found.`);
      const vehicle = vehRes.rows[0];

      await client.query(`SELECT id FROM chauffeurs WHERE id = $1 FOR UPDATE;`, [dto.chauffeur_id]);
      const chRes = await client.query(`${DispatchService.CHAUFFEUR_SELECT} WHERE c.id = $1`, [dto.chauffeur_id]);
      if (chRes.rows.length === 0) throw new NotFoundException(`Chauffeur ${dto.chauffeur_id} not found.`);
      const chauffeur = chRes.rows[0];

      const settings = await this.getSettings(client);
      const bufferBefore = dto.buffer_before_minutes ?? settings.bufferBeforeMinutes;
      const bufferAfter = dto.buffer_after_minutes ?? settings.bufferAfterMinutes;
      const issues = await this.checkCandidate(client, job, vehicle, chauffeur, { before: bufferBefore, after: bufferAfter });
      const { overridden } = this.applyIssues(issues, { isAdmin, overrideReason: dto.override_reason });
      const comp = this.resolveCompensation(chauffeur, dto);

      const reservationStart = new Date(new Date(job.pickup_at).getTime() - bufferBefore * 60000);
      const reservationEnd = new Date(new Date(job.requested_dropoff_at).getTime() + bufferAfter * 60000);
      const ackDue = this.ackDeadline(settings.acknowledgementMinutes, job.pickup_at);

      await client.query(`UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1 AND status != 'released';`, [job.id]);
      await this.insertReservations(client, job.id, vehicle.id, chauffeur.id, reservationStart, reservationEnd, bufferBefore, bufferAfter, overridden);

      const assignRes = await client.query(
        `INSERT INTO assignments (
           job_id, vehicle_id, chauffeur_id, provider_id, status, assigned_by, assigned_at, notes,
           acknowledgement_due_at, compensation_type, compensation_pence, compensation_notes, override_reason, override_by
         ) VALUES ($1, $2, $3, $4, 'assigned', $5, NOW(), $6, $7, $8, $9, $10, $11, $12)
         RETURNING *;`,
        [
          job.id, vehicle.id, chauffeur.id, chauffeur.provider_id || null, actorId, dto.notes || null, ackDue,
          comp.type, comp.pence, comp.notes,
          overridden.length ? dto.override_reason!.trim() : null, overridden.length ? actorId : null
        ]
      );

      await client.query(
        `UPDATE booking_jobs SET assigned_chauffeur_id = $1, assigned_vehicle_id = $2, assigned_status = 'assigned',
                assigned_provider_id = $4, acknowledgement_due_at = $5
         WHERE id = $3;`,
        [chauffeur.id, vehicle.id, job.id, chauffeur.provider_id || null, ackDue]
      );

      await client.query(
        `INSERT INTO assignment_history (job_id, action, new_vehicle_id, new_chauffeur_id, reason, actor_id)
         VALUES ($1, 'assigned', $2, $3, $4, $5);`,
        [job.id, vehicle.id, chauffeur.id, dto.notes || 'Initial dispatch assignment', actorId]
      );

      await this.audit(client, actorId, isAdmin, job.id, overridden.length ? 'job.assigned_with_override' : 'job.assigned', {
        booking_reference: job.public_reference,
        vehicle_plate: vehicle.registration_plate,
        chauffeur_callsign: chauffeur.callsign,
        compensation_type: comp.type,
        compensation_pence: comp.pence,
        acknowledgement_due_at: ackDue,
        override_reason: overridden.length ? dto.override_reason!.trim() : undefined,
        overridden_conflicts: overridden.map((i) => i.code)
      });

      await client.query('COMMIT');
      this.notifyAssigned(chauffeur.id, job, 'New job assigned', ackDue);
      return assignRes.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async reassignJob(jobId: string, actorId: string, dto: ReassignJobDto, isAdmin = false) {
    const client = await this.db.getClient();
    try {
      await client.query('BEGIN');

      const jobRes = await client.query(
        `SELECT bj.*, b.public_reference FROM booking_jobs bj JOIN bookings b ON b.id = bj.booking_id WHERE bj.id = $1 FOR UPDATE;`,
        [jobId]
      );
      if (jobRes.rows.length === 0) throw new NotFoundException(`Job ${jobId} not found.`);
      const job = jobRes.rows[0];
      if (job.is_cancelled) throw new BadRequestException('A cancelled job cannot be reassigned.');
      const previousVehicleId = job.assigned_vehicle_id;
      const previousChauffeurId = job.assigned_chauffeur_id;

      const vehRes = await client.query(`SELECT * FROM physical_vehicles WHERE id = $1 FOR UPDATE;`, [dto.new_vehicle_id]);
      if (vehRes.rows.length === 0) throw new NotFoundException(`New vehicle ${dto.new_vehicle_id} not found.`);
      const vehicle = vehRes.rows[0];

      await client.query(`SELECT id FROM chauffeurs WHERE id = $1 FOR UPDATE;`, [dto.new_chauffeur_id]);
      const chRes = await client.query(`${DispatchService.CHAUFFEUR_SELECT} WHERE c.id = $1`, [dto.new_chauffeur_id]);
      if (chRes.rows.length === 0) throw new NotFoundException(`New chauffeur ${dto.new_chauffeur_id} not found.`);
      const chauffeur = chRes.rows[0];

      const settings = await this.getSettings(client);
      const bufferBefore = settings.bufferBeforeMinutes;
      const bufferAfter = settings.bufferAfterMinutes;
      const issues = await this.checkCandidate(client, job, vehicle, chauffeur, { before: bufferBefore, after: bufferAfter });
      const { overridden } = this.applyIssues(issues, { isAdmin, overrideReason: dto.override_reason });
      const comp = this.resolveCompensation(chauffeur, dto);

      const resStart = new Date(new Date(job.pickup_at).getTime() - bufferBefore * 60000);
      const resEnd = new Date(new Date(job.requested_dropoff_at).getTime() + bufferAfter * 60000);
      const ackDue = this.ackDeadline(settings.acknowledgementMinutes, job.pickup_at);

      await client.query(`UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1;`, [job.id]);
      await this.insertReservations(client, job.id, vehicle.id, chauffeur.id, resStart, resEnd, bufferBefore, bufferAfter, overridden);

      // The earlier assignment row is kept (status 'released') together with the reason.
      await client.query(
        `UPDATE assignments SET status = 'released', released_at = NOW(), updated_at = NOW(),
                decline_reason = COALESCE(decline_reason, $2)
         WHERE job_id = $1 AND status IN ('assigned', 'acknowledged');`,
        [job.id, `Reassigned: ${dto.reason}`]
      );
      const newAssign = await client.query(
        `INSERT INTO assignments (
           job_id, vehicle_id, chauffeur_id, provider_id, status, assigned_by, assigned_at, notes,
           acknowledgement_due_at, compensation_type, compensation_pence, compensation_notes, override_reason, override_by
         ) VALUES ($1, $2, $3, $4, 'assigned', $5, NOW(), $6, $7, $8, $9, $10, $11, $12)
         RETURNING *;`,
        [
          job.id, vehicle.id, chauffeur.id, chauffeur.provider_id || null, actorId, dto.reason, ackDue,
          comp.type, comp.pence, comp.notes,
          overridden.length ? dto.override_reason!.trim() : null, overridden.length ? actorId : null
        ]
      );

      // Reassignment withdraws the previous chauffeur's access immediately.
      await client.query(
        `UPDATE booking_jobs SET assigned_chauffeur_id = $1, assigned_vehicle_id = $2, assigned_status = 'assigned',
                assigned_provider_id = $4, acknowledgement_due_at = $5, service_status = 'planned'
         WHERE id = $3;`,
        [chauffeur.id, vehicle.id, job.id, chauffeur.provider_id || null, ackDue]
      );

      await client.query(
        `INSERT INTO assignment_history (job_id, action, previous_vehicle_id, previous_chauffeur_id, new_vehicle_id, new_chauffeur_id, reason, actor_id)
         VALUES ($1, 'reassigned', $2, $3, $4, $5, $6, $7);`,
        [job.id, previousVehicleId, previousChauffeurId, vehicle.id, chauffeur.id, dto.reason, actorId]
      );
      await this.audit(client, actorId, isAdmin, job.id, overridden.length ? 'job.reassigned_with_override' : 'job.reassigned', {
        booking_reference: job.public_reference,
        reason: dto.reason,
        chauffeur_callsign: chauffeur.callsign,
        override_reason: overridden.length ? dto.override_reason!.trim() : undefined,
        overridden_conflicts: overridden.map((i) => i.code)
      });

      await client.query('COMMIT');
      this.notifyAssigned(chauffeur.id, job, 'Job reassigned to you', ackDue);
      if (previousChauffeurId && previousChauffeurId !== chauffeur.id) {
        this.notifications
          .notifyChauffeur(previousChauffeurId, {
            title: 'Job reassigned',
            body: `${job.public_reference} has been reassigned to another chauffeur.`,
            category: 'dispatch',
            reference: job.public_reference,
            route: '/(chauffeur)/jobs'
          })
          .catch(() => undefined);
      }
      return newAssign.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Books the vehicle and chauffeur. The database refuses two 'committed' reservations that overlap, so a resource whose
   * clash was knowingly overridden is stored as 'overridden' instead: still visible to every later overlap check.
   */
  private async insertReservations(
    client: { query: (sql: string, params?: unknown[]) => Promise<any> },
    jobId: string, vehicleId: string, chauffeurId: string, start: Date, end: Date, before: number, after: number,
    overridden: CandidateIssue[]
  ) {
    const vehStatus = overridden.some((i) => i.code === 'vehicle_overlap') ? 'overridden' : 'committed';
    const chStatus = overridden.some((i) => i.code === 'chauffeur_overlap') ? 'overridden' : 'committed';
    await client.query(
      `INSERT INTO resource_reservations (resource_type, resource_id, job_id, start_time, end_time, buffer_before_minutes, buffer_after_minutes, status)
       VALUES ('vehicle', $1, $3, $4, $5, $6, $7, $8), ('chauffeur', $2, $3, $4, $5, $6, $7, $9);`,
      [vehicleId, chauffeurId, jobId, start.toISOString(), end.toISOString(), before, after, vehStatus, chStatus]
    );
  }

  /**
   * After staff change a job's time or load: check the assigned chauffeur and vehicle can still do it, then move their
   * reservation to the new window. Throws (and changes nothing) if they cannot, so staff can reassign deliberately.
   * The chauffeur must confirm again.
   */
  async revalidateAndRebook(client: { query: (sql: string, params?: unknown[]) => Promise<any> }, jobId: string, actorId: string | null) {
    const job = (await client.query(`SELECT bj.*, b.public_reference FROM booking_jobs bj JOIN bookings b ON b.id = bj.booking_id WHERE bj.id = $1`, [jobId])).rows[0];
    if (!job?.assigned_chauffeur_id || !job.assigned_vehicle_id) return { rebooked: false };
    const vehicle = (await client.query(`SELECT * FROM physical_vehicles WHERE id = $1`, [job.assigned_vehicle_id])).rows[0];
    const chauffeur = (await client.query(`${DispatchService.CHAUFFEUR_SELECT} WHERE c.id = $1`, [job.assigned_chauffeur_id])).rows[0];
    const settings = await this.getSettings(client);
    const issues = await this.checkCandidate(client, job, vehicle, chauffeur, { before: settings.bufferBeforeMinutes, after: settings.bufferAfterMinutes });
    if (issues.length) {
      throw new ConflictException(`The assigned chauffeur or vehicle cannot do the changed journey: ${issues.map((i) => i.message).join(' ')} Release or reassign the job first.`);
    }
    const start = new Date(new Date(job.pickup_at).getTime() - settings.bufferBeforeMinutes * 60000);
    const end = new Date(new Date(job.requested_dropoff_at).getTime() + settings.bufferAfterMinutes * 60000);
    await client.query(`UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1 AND status <> 'released'`, [jobId]);
    await this.insertReservations(client, jobId, vehicle.id, chauffeur.id, start, end, settings.bufferBeforeMinutes, settings.bufferAfterMinutes, []);
    const ackDue = this.ackDeadline(settings.acknowledgementMinutes, job.pickup_at);
    await client.query(`UPDATE assignments SET status = 'assigned', acknowledged_at = NULL, acknowledgement_due_at = $2, updated_at = NOW() WHERE job_id = $1 AND status IN ('assigned', 'acknowledged')`, [jobId, ackDue]);
    await client.query(`UPDATE booking_jobs SET acknowledgement_due_at = $2, service_status = 'planned' WHERE id = $1`, [jobId, ackDue]);
    return { rebooked: true, acknowledgementDueAt: ackDue };
  }

  private ackDeadline(minutes: number, pickupAt: unknown): string {
    const byPolicy = Date.now() + minutes * 60000;
    const pickup = new Date(pickupAt as string).getTime();
    // Never later than the pickup itself.
    return new Date(Math.min(byPolicy, Number.isFinite(pickup) && pickup > Date.now() ? pickup : byPolicy)).toISOString();
  }

  private async audit(client: { query: (sql: string, params?: unknown[]) => Promise<any> }, actorId: string | null, isAdmin: boolean, jobId: string, action: string, metadata: Record<string, unknown>) {
    await client.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1, $2, 'booking_job', $3, $4, $5);`,
      [actorId, actorId ? (isAdmin ? 'admin' : 'operations') : 'system', jobId, action, JSON.stringify(metadata)]
    );
  }

  private notifyAssigned(chauffeurId: string, job: any, title: string, ackDue: string) {
    const due = new Date(ackDue).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });
    this.notifications
      .notifyChauffeur(chauffeurId, {
        title,
        body: `${job.public_reference}: pickup ${this.when(job.pickup_at)} from ${job.pickup_address}. Please accept or decline by ${due}.`.slice(0, 220),
        category: 'dispatch',
        reference: job.public_reference,
        route: `/(chauffeur)/job/${job.id}`
      })
      .catch(() => undefined);
  }

  // ---------------------------------------------------------------------------------------------
  // Acknowledgement: decline and time-out. Neither silently awards the job to someone else.
  // ---------------------------------------------------------------------------------------------

  /** A chauffeur declines their own live assignment. */
  async declineAssignment(userId: string, jobId: string, reason: string) {
    const ch = await this.db.query(`SELECT id, callsign FROM chauffeurs WHERE user_id = $1`, [userId]);
    if (ch.rows.length === 0) throw new ForbiddenException('No chauffeur profile for this account.');
    return this.returnToDispatch(jobId, { kind: 'declined', reason, chauffeurId: ch.rows[0].id, actorUserId: userId });
  }

  /** Marks every unacknowledged assignment past its deadline as timed out. Returns how many were returned to dispatch. */
  async sweepTimedOut(): Promise<number> {
    const due = await this.db.query(
      `SELECT a.job_id, a.chauffeur_id FROM assignments a
       WHERE a.status = 'assigned' AND a.acknowledgement_due_at IS NOT NULL AND a.acknowledgement_due_at < NOW()
       ORDER BY a.acknowledgement_due_at LIMIT 50`
    );
    let n = 0;
    for (const row of due.rows) {
      try {
        await this.returnToDispatch(row.job_id, { kind: 'timed_out', reason: 'No response before the acknowledgement deadline.', chauffeurId: row.chauffeur_id, actorUserId: null });
        n++;
      } catch {
        /* another worker handled it, or it was acknowledged meanwhile */
      }
    }
    return n;
  }

  private async returnToDispatch(jobId: string, o: { kind: 'declined' | 'timed_out'; reason: string; chauffeurId: string; actorUserId: string | null }) {
    const reason = (o.reason || '').trim();
    if (o.kind === 'declined' && reason.length < 3) throw new BadRequestException('Please give a reason for declining.');
    const client = await this.db.getClient();
    let job: any;
    let callsign = '';
    try {
      await client.query('BEGIN');
      const jr = await client.query(
        `SELECT bj.*, b.public_reference FROM booking_jobs bj JOIN bookings b ON b.id = bj.booking_id WHERE bj.id = $1 FOR UPDATE`,
        [jobId]
      );
      if (jr.rows.length === 0) throw new NotFoundException('Job not found.');
      job = jr.rows[0];
      const ar = await client.query(
        `SELECT a.*, c.callsign FROM assignments a JOIN chauffeurs c ON c.id = a.chauffeur_id
         WHERE a.job_id = $1 AND a.chauffeur_id = $2 AND a.status = 'assigned' FOR UPDATE OF a`,
        [jobId, o.chauffeurId]
      );
      if (ar.rows.length === 0) {
        throw new ConflictException('There is no assignment waiting for your response on this job (it may already be acknowledged or reassigned).');
      }
      const a = ar.rows[0];
      callsign = a.callsign;
      if (o.kind === 'timed_out' && a.acknowledgement_due_at && new Date(a.acknowledgement_due_at) > new Date()) {
        throw new ConflictException('The acknowledgement deadline has not passed.');
      }
      await client.query(
        `UPDATE assignments SET status = $2, declined_at = NOW(), decline_reason = $3, released_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [a.id, o.kind, reason]
      );
      await client.query(`UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1 AND status != 'released'`, [jobId]);
      await client.query(
        `UPDATE booking_jobs SET assigned_chauffeur_id = NULL, assigned_vehicle_id = NULL, assigned_provider_id = NULL,
                assigned_status = 'unassigned', dispatch_state = 'reassignment_required', acknowledgement_due_at = NULL
         WHERE id = $1`,
        [jobId]
      );
      await client.query(
        `INSERT INTO assignment_history (job_id, action, previous_vehicle_id, previous_chauffeur_id, reason, actor_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [jobId, o.kind, a.vehicle_id, a.chauffeur_id, reason, o.actorUserId]
      );
      await client.query(
        `INSERT INTO operational_tasks (task_type, reference_id, title, description, status, deadline_at)
         VALUES ('reassignment_required', $1, $2, $3, 'open', $4)`,
        [
          jobId,
          `Reassignment needed: ${job.public_reference}`,
          `${callsign} ${o.kind === 'declined' ? 'declined' : 'did not respond to'} this job. ${reason} Choose another chauffeur; it has not been offered to anyone else.`,
          job.pickup_at
        ]
      );
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, $2, 'booking_job', $3, $4, $5)`,
        [o.actorUserId, o.actorUserId ? 'chauffeur' : 'system', jobId, `assignment.${o.kind}`, JSON.stringify({ booking_reference: job.public_reference, chauffeur_callsign: callsign, reason })]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    this.notifications
      .notifyRoles({
        title: o.kind === 'declined' ? 'Job declined' : 'Job not acknowledged',
        body: `${job.public_reference}: ${callsign} ${o.kind === 'declined' ? 'declined' : 'did not respond'}. Needs reassignment.`.slice(0, 220),
        category: 'alert',
        reference: job.public_reference,
        route: `/(admin)/booking/${job.booking_id}`
      })
      .catch(() => undefined);
    return { success: true, status: o.kind, dispatch_state: 'reassignment_required' };
  }

  /** The chauffeur has accepted: stop the clock. Called from the chauffeur "acknowledged" action. */
  async clearAcknowledgementDeadline(jobId: string) {
    await this.db.query(`UPDATE booking_jobs SET acknowledgement_due_at = NULL WHERE id = $1`, [jobId]);
  }

  // ---------------------------------------------------------------------------------------------
  // Availability
  // ---------------------------------------------------------------------------------------------

  async setAvailability(chauffeurId: string, actorUserId: string, dto: { availability_status?: string; availability_note?: string; unavailable_until?: string | null; service_areas?: string[] }) {
    const sets: string[] = ['availability_updated_at = NOW()'];
    const params: unknown[] = [];
    const add = (col: string, v: unknown) => { params.push(v); sets.push(`${col} = $${params.length}`); };
    if (dto.availability_status !== undefined) {
      if (!['available', 'unavailable'].includes(dto.availability_status)) throw new BadRequestException('Status must be available or unavailable.');
      add('availability_status', dto.availability_status);
      if (dto.availability_status === 'available') { sets.push('unavailable_until = NULL'); sets.push('availability_note = NULL'); }
    }
    if (dto.availability_note !== undefined && dto.availability_status !== 'available') add('availability_note', dto.availability_note || null);
    if (dto.unavailable_until !== undefined && dto.availability_status !== 'available') {
      if (dto.unavailable_until && Number.isNaN(new Date(dto.unavailable_until).getTime())) throw new BadRequestException('Invalid date for unavailable_until.');
      add('unavailable_until', dto.unavailable_until || null);
    }
    if (dto.service_areas !== undefined) add('service_areas', JSON.stringify(dto.service_areas.map((s) => String(s).trim()).filter(Boolean).slice(0, 30)));
    params.push(chauffeurId);
    const res = await this.db.query(
      `UPDATE chauffeurs SET ${sets.join(', ')} WHERE id = $${params.length}
       RETURNING id, callsign, availability_status, availability_note, unavailable_until, service_areas, availability_updated_at`,
      params
    );
    if (res.rows.length === 0) throw new NotFoundException('Chauffeur not found.');
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1, 'operations', 'chauffeur', $2, 'chauffeur.availability_changed', $3)`,
      [actorUserId, chauffeurId, JSON.stringify(dto)]
    );
    return res.rows[0];
  }

  async chauffeurIdForUser(userId: string): Promise<string> {
    const r = await this.db.query(`SELECT id FROM chauffeurs WHERE user_id = $1`, [userId]);
    if (r.rows.length === 0) throw new ForbiddenException('No chauffeur profile for this account.');
    return r.rows[0].id;
  }

  /** Booking history of one job's assignments, newest first (previous assignments and reasons are kept). */
  async getAssignmentHistory(jobId: string) {
    const res = await this.db.query(
      `SELECT a.id, a.status, a.assigned_at, a.acknowledged_at, a.declined_at, a.released_at, a.decline_reason, a.notes,
              a.compensation_type, a.compensation_pence, a.override_reason, a.acknowledgement_due_at,
              c.callsign, c.full_name, pv.registration_plate
       FROM assignments a
       LEFT JOIN chauffeurs c ON c.id = a.chauffeur_id
       LEFT JOIN physical_vehicles pv ON pv.id = a.vehicle_id
       WHERE a.job_id = $1 ORDER BY a.assigned_at DESC`,
      [jobId]
    );
    const hist = await this.db.query(
      `SELECT action, reason, actor_id, created_at, previous_chauffeur_id, new_chauffeur_id FROM assignment_history WHERE job_id = $1 ORDER BY created_at DESC`,
      [jobId]
    );
    return { assignments: res.rows, history: hist.rows };
  }

  async releaseAssignment(jobId: string, actorId: string, dto: ReleaseAssignmentDto) {
    const client = await this.db.getClient();
    try {
      await client.query('BEGIN');

      const jobRes = await client.query(`SELECT * FROM booking_jobs WHERE id = $1 FOR UPDATE;`, [jobId]);
      if (jobRes.rows.length === 0) {
        throw new NotFoundException(`Job ${jobId} not found.`);
      }
      const job = jobRes.rows[0];

      // Release reservations
      await client.query(
        `UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1;`,
        [jobId]
      );

      // Release assignments
      await client.query(
        `UPDATE assignments SET status = 'released', released_at = NOW(), updated_at = NOW() WHERE job_id = $1;`,
        [jobId]
      );

      // Record in history
      await client.query(
        `INSERT INTO assignment_history (
          job_id, action, previous_vehicle_id, previous_chauffeur_id, reason, actor_id
        ) VALUES ($1, 'released', $2, $3, $4, $5);`,
        [jobId, job.assigned_vehicle_id, job.assigned_chauffeur_id, dto.reason, actorId]
      );

      // Reset job assignment status
      await client.query(
        `UPDATE booking_jobs SET
          assigned_chauffeur_id = NULL,
          assigned_vehicle_id = NULL,
          assigned_provider_id = NULL,
          acknowledgement_due_at = NULL,
          assigned_status = 'unassigned'
         WHERE id = $1;`,
        [jobId]
      );

      await client.query('COMMIT');
      if (job.assigned_chauffeur_id) {
        this.notifications
          .notifyChauffeur(job.assigned_chauffeur_id, {
            title: 'Job released',
            body: `A job you were assigned to has been released by dispatch. ${dto.reason || ''}`.trim().slice(0, 220),
            category: 'dispatch',
            route: '/(chauffeur)/jobs'
          })
          .catch(() => undefined);
      }
      return { success: true, message: 'Assignment released successfully.' };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async createHold(dto: CreateHoldDto) {
    const duration = dto.duration_minutes ?? 15;
    const expiresAt = new Date(Date.now() + duration * 60 * 1000);

    const res = await this.db.query(
      `INSERT INTO resource_reservations (
        resource_type, resource_id, job_id, start_time, end_time, status, expires_at
      ) VALUES ($1, $2, $3, $4, $5, 'hold', $6)
      RETURNING *;`,
      [dto.resource_type, dto.resource_id, dto.job_id, dto.start_time, dto.end_time, expiresAt.toISOString()]
    );
    return res.rows[0];
  }

  async resolveTask(taskId: string) {
    await this.db.query(
      `UPDATE operational_tasks SET status = 'resolved', resolved_at = NOW() WHERE id = $1`,
      [taskId]
    );
    return { success: true, message: `Task ${taskId} resolved.` };
  }

  async resolveAllTasks() {
    await this.db.query(
      `UPDATE operational_tasks SET status = 'resolved', resolved_at = NOW() WHERE status != 'resolved'`
    );
    return { success: true, message: 'All operational tasks marked as resolved.' };
  }
}
