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
      `SELECT c.*, p.status as account_status
       FROM chauffeurs c
       JOIN profiles p ON p.id = c.user_id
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

  async assignJob(actorId: string, dto: AssignJobDto) {
    const client = await this.db.getClient();
    try {
      await client.query('BEGIN');

      // 1. Fetch & lock job
      const jobRes = await client.query(
        `SELECT bj.*, b.public_reference, b.status as booking_status
         FROM booking_jobs bj
         JOIN bookings b ON b.id = bj.booking_id
         WHERE bj.id = $1 FOR UPDATE;`,
        [dto.job_id]
      );
      if (jobRes.rows.length === 0) {
        throw new NotFoundException(`Booking job ${dto.job_id} not found.`);
      }
      const job = jobRes.rows[0];

      // 2. Fetch & lock physical vehicle
      const vehRes = await client.query(
        `SELECT * FROM physical_vehicles WHERE id = $1 FOR UPDATE;`,
        [dto.vehicle_id]
      );
      if (vehRes.rows.length === 0) {
        throw new NotFoundException(`Physical vehicle ${dto.vehicle_id} not found.`);
      }
      const vehicle = vehRes.rows[0];

      // 3. Fetch & lock chauffeur
      const chRes = await client.query(
        `SELECT c.*, p.status as profile_status
         FROM chauffeurs c
         JOIN profiles p ON p.id = c.user_id
         WHERE c.id = $1 FOR UPDATE;`,
        [dto.chauffeur_id]
      );
      if (chRes.rows.length === 0) {
        throw new NotFoundException(`Chauffeur ${dto.chauffeur_id} not found.`);
      }
      const chauffeur = chRes.rows[0];

      // --- VALIDATION RULES ---
      const dropoffDate = new Date(job.requested_dropoff_at);

      // Rule A: Vehicle status
      if (vehicle.operating_status !== 'active') {
        throw new BadRequestException(
          `Vehicle ${vehicle.registration_plate} is currently '${vehicle.operating_status}' and cannot be assigned.`
        );
      }

      // Rule B: Vehicle capacity
      if (vehicle.seating_capacity < job.passengers) {
        throw new BadRequestException(
          `Excess verified load: Vehicle has ${vehicle.seating_capacity} seats but job requires ${job.passengers} passengers.`
        );
      }

      // Rule C: Vehicle mandatory document validity through service end
      if (new Date(vehicle.mot_expiry_date) < dropoffDate) {
        throw new BadRequestException(
          `Vehicle MOT expired on ${vehicle.mot_expiry_date}, prior to service completion (${dropoffDate.toISOString()}).`
        );
      }
      if (new Date(vehicle.insurance_expiry_date) < dropoffDate) {
        throw new BadRequestException(
          `Vehicle insurance expired on ${vehicle.insurance_expiry_date}, prior to service completion.`
        );
      }
      if (new Date(vehicle.phv_licence_expiry_date) < dropoffDate) {
        throw new BadRequestException(
          `Vehicle PHV licence expired on ${vehicle.phv_licence_expiry_date}, prior to service completion.`
        );
      }

      // Rule D: Chauffeur employment status
      if (chauffeur.employment_status !== 'active' || chauffeur.profile_status !== 'active') {
        throw new BadRequestException(
          `Chauffeur ${chauffeur.callsign} is '${chauffeur.employment_status}' and cannot be assigned.`
        );
      }

      // Rule E: Chauffeur mandatory document validity through service end
      if (new Date(chauffeur.phv_driver_licence_expiry) < dropoffDate) {
        throw new BadRequestException(
          `Chauffeur PHV driver licence expired on ${chauffeur.phv_driver_licence_expiry}, prior to service completion.`
        );
      }
      if (new Date(chauffeur.dvla_driving_licence_expiry) < dropoffDate) {
        throw new BadRequestException(
          `Chauffeur DVLA licence expired on ${chauffeur.dvla_driving_licence_expiry}, prior to service completion.`
        );
      }
      if (new Date(chauffeur.dbs_check_expiry) < dropoffDate) {
        throw new BadRequestException(
          `Chauffeur DBS check expired on ${chauffeur.dbs_check_expiry}, prior to service completion.`
        );
      }
      if (new Date(chauffeur.medical_check_expiry) < dropoffDate) {
        throw new BadRequestException(
          `Chauffeur medical check expired on ${chauffeur.medical_check_expiry}, prior to service completion.`
        );
      }

      // Compute intervals with buffers
      const bufferBefore = dto.buffer_before_minutes ?? 45;
      const bufferAfter = dto.buffer_after_minutes ?? 45;
      const pickupTime = new Date(job.pickup_at);
      const dropoffTime = new Date(job.requested_dropoff_at);

      const reservationStart = new Date(pickupTime.getTime() - bufferBefore * 60 * 1000);
      const reservationEnd = new Date(dropoffTime.getTime() + bufferAfter * 60 * 1000);

      // Rule F: Chauffeur Leave / Resource Block Check
      const blockCheck = await client.query(
        `SELECT reason, block_type FROM resource_blocks
         WHERE resource_type = 'chauffeur' AND resource_id = $1
           AND start_time < $3 AND end_time > $2;`,
        [chauffeur.id, reservationStart.toISOString(), reservationEnd.toISOString()]
      );
      if (blockCheck.rows.length > 0) {
        throw new BadRequestException(
          `Chauffeur has a scheduled block (${blockCheck.rows[0].block_type}: ${blockCheck.rows[0].reason}) during this service interval.`
        );
      }

      // Also check approved leave_requests
      const leaveCheck = await client.query(
        `SELECT reason FROM leave_requests
         WHERE chauffeur_id = $1 AND status = 'approved'
           AND start_date <= $3::date AND end_date >= $2::date;`,
        [chauffeur.id, pickupTime.toISOString(), dropoffTime.toISOString()]
      );
      if (leaveCheck.rows.length > 0) {
        throw new BadRequestException(
          `Chauffeur is on approved leave (${leaveCheck.rows[0].reason}) during this service date.`
        );
      }

      // Vehicle Resource Block Check
      const vehBlockCheck = await client.query(
        `SELECT reason, block_type FROM resource_blocks
         WHERE resource_type = 'vehicle' AND resource_id = $1
           AND start_time < $3 AND end_time > $2;`,
        [vehicle.id, reservationStart.toISOString(), reservationEnd.toISOString()]
      );
      if (vehBlockCheck.rows.length > 0) {
        throw new BadRequestException(
          `Vehicle has a scheduled maintenance block (${vehBlockCheck.rows[0].reason}) during this service interval.`
        );
      }

      // Rule G: Concurrency-Safe Overlap Check for Vehicle
      const vehOverlap = await client.query(
        `SELECT id, job_id, start_time, end_time FROM resource_reservations
         WHERE resource_type = 'vehicle' AND resource_id = $1
           AND status IN ('hold', 'committed')
           AND (expires_at IS NULL OR expires_at > NOW())
           AND job_id != $4
           AND start_time < $3 AND end_time > $2;`,
        [vehicle.id, reservationStart.toISOString(), reservationEnd.toISOString(), job.id]
      );
      if (vehOverlap.rows.length > 0) {
        throw new ConflictException(
          `Vehicle ${vehicle.registration_plate} is already allocated or reserved during this window (including repositioning buffers).`
        );
      }

      // Rule H: Concurrency-Safe Overlap Check for Chauffeur
      const chOverlap = await client.query(
        `SELECT id, job_id, start_time, end_time FROM resource_reservations
         WHERE resource_type = 'chauffeur' AND resource_id = $1
           AND status IN ('hold', 'committed')
           AND (expires_at IS NULL OR expires_at > NOW())
           AND job_id != $4
           AND start_time < $3 AND end_time > $2;`,
        [chauffeur.id, reservationStart.toISOString(), reservationEnd.toISOString(), job.id]
      );
      if (chOverlap.rows.length > 0) {
        throw new ConflictException(
          `Chauffeur ${chauffeur.callsign} (${chauffeur.full_name}) is already allocated or reserved during this window (including repositioning buffers).`
        );
      }

      // --- COMMIT ASSIGNMENT ---
      // Release any existing reservations for this job
      await client.query(
        `UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1 AND status != 'released';`,
        [job.id]
      );

      // Create new reservations
      await client.query(
        `INSERT INTO resource_reservations (
          resource_type, resource_id, job_id, start_time, end_time,
          buffer_before_minutes, buffer_after_minutes, status
        ) VALUES
          ('vehicle', $1, $2, $3, $4, $5, $6, 'committed'),
          ('chauffeur', $7, $2, $3, $4, $5, $6, 'committed');`,
        [
          vehicle.id,
          job.id,
          reservationStart.toISOString(),
          reservationEnd.toISOString(),
          bufferBefore,
          bufferAfter,
          chauffeur.id
        ]
      );

      // Release any prior active assignments for this job
      await client.query(
        `UPDATE assignments SET status = 'released', released_at = NOW(), updated_at = NOW() WHERE job_id = $1 AND status IN ('assigned', 'acknowledged');`,
        [job.id]
      );

      // Create assignment record
      const assignRes = await client.query(
        `INSERT INTO assignments (
          job_id, vehicle_id, chauffeur_id, status, assigned_by, assigned_at, notes
        ) VALUES ($1, $2, $3, 'assigned', $4, NOW(), $5)
        RETURNING *;`,
        [job.id, vehicle.id, chauffeur.id, actorId, dto.notes || null]
      );

      // Update booking_jobs
      await client.query(
        `UPDATE booking_jobs SET
          assigned_chauffeur_id = $1,
          assigned_vehicle_id = $2,
          assigned_status = 'assigned'
         WHERE id = $3;`,
        [chauffeur.id, vehicle.id, job.id]
      );

      // Record in assignment history
      await client.query(
        `INSERT INTO assignment_history (
          job_id, action, new_vehicle_id, new_chauffeur_id, reason, actor_id
        ) VALUES ($1, 'assigned', $2, $3, $4, $5);`,
        [job.id, vehicle.id, chauffeur.id, dto.notes || 'Initial dispatch assignment', actorId]
      );

      // Record audit event
      await client.query(
        `INSERT INTO audit_events (
          actor_user_id, actor_role, entity_type, entity_id, action, metadata
        ) VALUES ($1, 'operations', 'booking_job', $2, 'job.assigned', $3);`,
        [
          actorId,
          job.id,
          JSON.stringify({
            booking_reference: job.public_reference,
            vehicle_plate: vehicle.registration_plate,
            chauffeur_callsign: chauffeur.callsign,
            reservation_start: reservationStart.toISOString(),
            reservation_end: reservationEnd.toISOString()
          })
        ]
      );

      await client.query('COMMIT');
      this.notifications
        .notifyChauffeur(chauffeur.id, {
          title: 'New job assigned',
          body: `${job.public_reference}: pickup ${this.when(job.pickup_at)} from ${job.pickup_address}`.slice(0, 220),
          category: 'dispatch',
          reference: job.public_reference,
          route: `/(chauffeur)/job/${job.id}`
        })
        .catch(() => undefined);
      return assignRes.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async reassignJob(jobId: string, actorId: string, dto: ReassignJobDto) {
    const client = await this.db.getClient();
    try {
      await client.query('BEGIN');

      // 1. Fetch & lock job
      const jobRes = await client.query(
        `SELECT bj.*, b.public_reference
         FROM booking_jobs bj
         JOIN bookings b ON b.id = bj.booking_id
         WHERE bj.id = $1 FOR UPDATE;`,
        [jobId]
      );
      if (jobRes.rows.length === 0) {
        throw new NotFoundException(`Job ${jobId} not found.`);
      }
      const job = jobRes.rows[0];
      const previousVehicleId = job.assigned_vehicle_id;
      const previousChauffeurId = job.assigned_chauffeur_id;

      // 2. Fetch & lock new vehicle
      const vehRes = await client.query(
        `SELECT * FROM physical_vehicles WHERE id = $1 FOR UPDATE;`,
        [dto.new_vehicle_id]
      );
      if (vehRes.rows.length === 0) {
        throw new NotFoundException(`New vehicle ${dto.new_vehicle_id} not found.`);
      }
      const vehicle = vehRes.rows[0];

      // 3. Fetch & lock new chauffeur
      const chRes = await client.query(
        `SELECT c.*, p.status as profile_status
         FROM chauffeurs c
         JOIN profiles p ON p.id = c.user_id
         WHERE c.id = $1 FOR UPDATE;`,
        [dto.new_chauffeur_id]
      );
      if (chRes.rows.length === 0) {
        throw new NotFoundException(`New chauffeur ${dto.new_chauffeur_id} not found.`);
      }
      const chauffeur = chRes.rows[0];

      // Validate new vehicle & chauffeur
      const dropoffDate = new Date(job.requested_dropoff_at);
      if (vehicle.operating_status !== 'active') {
        throw new BadRequestException(`New vehicle ${vehicle.registration_plate} is not active.`);
      }
      if (vehicle.seating_capacity < job.passengers) {
        throw new BadRequestException(`New vehicle has insufficient seats for ${job.passengers} passengers.`);
      }
      if (new Date(vehicle.mot_expiry_date) < dropoffDate) {
        throw new BadRequestException(`New vehicle MOT is expired.`);
      }
      if (chauffeur.employment_status !== 'active' || chauffeur.profile_status !== 'active') {
        throw new BadRequestException(`New chauffeur ${chauffeur.callsign} is not active.`);
      }
      if (new Date(chauffeur.phv_driver_licence_expiry) < dropoffDate) {
        throw new BadRequestException(`New chauffeur PHV licence is expired.`);
      }

      const bufferBefore = 45;
      const bufferAfter = 45;
      const pickupTime = new Date(job.pickup_at);
      const dropoffTime = new Date(job.requested_dropoff_at);
      const resStart = new Date(pickupTime.getTime() - bufferBefore * 60 * 1000);
      const resEnd = new Date(dropoffTime.getTime() + bufferAfter * 60 * 1000);

      // Check overlap for new vehicle
      const vehOverlap = await client.query(
        `SELECT id FROM resource_reservations
         WHERE resource_type = 'vehicle' AND resource_id = $1
           AND status IN ('hold', 'committed')
           AND (expires_at IS NULL OR expires_at > NOW())
           AND job_id != $4
           AND start_time < $3 AND end_time > $2;`,
        [vehicle.id, resStart.toISOString(), resEnd.toISOString(), job.id]
      );
      if (vehOverlap.rows.length > 0) {
        throw new ConflictException(`New vehicle is already reserved during this window.`);
      }

      // Check overlap for new chauffeur
      const chOverlap = await client.query(
        `SELECT id FROM resource_reservations
         WHERE resource_type = 'chauffeur' AND resource_id = $1
           AND status IN ('hold', 'committed')
           AND (expires_at IS NULL OR expires_at > NOW())
           AND job_id != $4
           AND start_time < $3 AND end_time > $2;`,
        [chauffeur.id, resStart.toISOString(), resEnd.toISOString(), job.id]
      );
      if (chOverlap.rows.length > 0) {
        throw new ConflictException(`New chauffeur is already reserved during this window.`);
      }

      // Execute atomic swap:
      // Release previous reservations
      await client.query(
        `UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1;`,
        [job.id]
      );

      // Insert new reservations
      await client.query(
        `INSERT INTO resource_reservations (
          resource_type, resource_id, job_id, start_time, end_time,
          buffer_before_minutes, buffer_after_minutes, status
        ) VALUES
          ('vehicle', $1, $2, $3, $4, $5, $6, 'committed'),
          ('chauffeur', $7, $2, $3, $4, $5, $6, 'committed');`,
        [vehicle.id, job.id, resStart.toISOString(), resEnd.toISOString(), bufferBefore, bufferAfter, chauffeur.id]
      );

      // Release old assignment
      await client.query(
        `UPDATE assignments SET status = 'released', released_at = NOW(), updated_at = NOW()
         WHERE job_id = $1 AND status IN ('assigned', 'acknowledged');`,
        [job.id]
      );

      // Create new assignment
      const newAssign = await client.query(
        `INSERT INTO assignments (
          job_id, vehicle_id, chauffeur_id, status, assigned_by, assigned_at, notes
        ) VALUES ($1, $2, $3, 'assigned', $4, NOW(), $5)
        RETURNING *;`,
        [job.id, vehicle.id, chauffeur.id, actorId, dto.reason]
      );

      // Update booking_jobs: Reassignment withdraws previous chauffeur access immediately!
      await client.query(
        `UPDATE booking_jobs SET
          assigned_chauffeur_id = $1,
          assigned_vehicle_id = $2,
          assigned_status = 'assigned'
         WHERE id = $3;`,
        [chauffeur.id, vehicle.id, job.id]
      );

      // Record in assignment history
      await client.query(
        `INSERT INTO assignment_history (
          job_id, action, previous_vehicle_id, previous_chauffeur_id,
          new_vehicle_id, new_chauffeur_id, reason, actor_id
        ) VALUES ($1, 'reassigned', $2, $3, $4, $5, $6, $7);`,
        [job.id, previousVehicleId, previousChauffeurId, vehicle.id, chauffeur.id, dto.reason, actorId]
      );

      await client.query('COMMIT');
      this.notifications
        .notifyChauffeur(chauffeur.id, {
          title: 'Job reassigned to you',
          body: `${job.public_reference}: pickup ${this.when(job.pickup_at)} from ${job.pickup_address}`.slice(0, 220),
          category: 'dispatch',
          reference: job.public_reference,
          route: `/(chauffeur)/job/${job.id}`
        })
        .catch(() => undefined);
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
