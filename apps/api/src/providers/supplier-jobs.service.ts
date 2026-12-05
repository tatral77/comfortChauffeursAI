import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProvidersService } from './providers.service';
import { documentGaps, isoDate } from './partner-requirements';

const BEFORE_START = ['planned', 'acknowledged'];

/**
 * What an awarded supplier does with a job after winning it:
 *  - a freelance chauffeur names the vehicle they will drive and so becomes the driver (then runs the ride in the app like any chauffeur);
 *  - a freelance chauffeur or a company coordinator can hand an awarded job back before it has started, with a reason, and it returns to staff.
 */
@Injectable()
export class SupplierJobsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly providers: ProvidersService,
    private readonly notifications: NotificationsService
  ) {}

  /** The freelance chauffeur's own chauffeur record (created on first use from their approved documents). */
  private async ensureDriverRecord(client: any, providerId: string, userId: string): Promise<string> {
    const found = (await client.query(`SELECT id FROM chauffeurs WHERE user_id = $1 ORDER BY created_at LIMIT 1`, [userId])).rows[0];
    let id: string;
    if (found) {
      id = found.id;
    } else {
      const p = (await client.query(`SELECT business_name, contact_name, contact_email, contact_phone FROM providers WHERE id = $1`, [providerId])).rows[0];
      const docs = (
        await client.query(
          `SELECT document_type, MAX(expiry_date) AS expiry FROM compliance_documents
           WHERE provider_id = $1 AND vehicle_id IS NULL AND chauffeur_id IS NULL AND status = 'approved' AND document_type IN ('phv_driver_licence', 'dvla_licence')
           GROUP BY document_type`,
          [providerId]
        )
      ).rows;
      const exp = (t: string) => docs.find((d: any) => d.document_type === t)?.expiry;
      if (!exp('phv_driver_licence') || !exp('dvla_licence')) throw new BadRequestException('Your PHV driver licence and driving licence must be approved, with expiry dates, before you can drive a job.');
      let callsign = `FL-${providerId.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
      if ((await client.query(`SELECT 1 FROM chauffeurs WHERE callsign = $1`, [callsign])).rows[0]) callsign = `${callsign}-${Math.floor(Math.random() * 900 + 100)}`;
      id = (
        await client.query(
          `INSERT INTO chauffeurs (user_id, callsign, full_name, phone, email, phv_driver_licence_number, phv_driver_licence_expiry, dvla_driving_licence_number, dvla_driving_licence_expiry, capabilities, employment_status, engagement)
           VALUES ($1,$2,$3,$4,$5,'See approved document',$6,'See approved document',$7,'["vip","airport_transfers"]'::jsonb,'active','supplier') RETURNING id`,
          [userId, callsign, p.contact_name || p.business_name, p.contact_phone || '-', p.contact_email, exp('phv_driver_licence'), exp('dvla_licence')]
        )
      ).rows[0].id;
    }
    // Keep the licence dates current with the approved documents, and link the driver to their own supplier account.
    await client.query(
      `UPDATE chauffeurs c SET
         phv_driver_licence_expiry = COALESCE((SELECT MAX(expiry_date) FROM compliance_documents WHERE provider_id = $2 AND vehicle_id IS NULL AND chauffeur_id IS NULL AND status = 'approved' AND document_type = 'phv_driver_licence'), c.phv_driver_licence_expiry),
         dvla_driving_licence_expiry = COALESCE((SELECT MAX(expiry_date) FROM compliance_documents WHERE provider_id = $2 AND vehicle_id IS NULL AND chauffeur_id IS NULL AND status = 'approved' AND document_type = 'dvla_licence'), c.dvla_driving_licence_expiry),
         updated_at = NOW()
       WHERE c.id = $1`,
      [id, providerId]
    );
    const link = (await client.query(`SELECT id FROM provider_resource_links WHERE provider_id = $1 AND chauffeur_id = $2 LIMIT 1`, [providerId, id])).rows[0];
    if (!link) await client.query(`INSERT INTO provider_resource_links (provider_id, chauffeur_id, status) VALUES ($1, $2, 'approved')`, [providerId, id]);
    return id;
  }

  /** A freelance chauffeur says which of their approved vehicles they will drive. They then run the job from the app. */
  async startDriving(userId: string, jobId: string, vehicleId: string) {
    const { providerId, providerType } = await this.providers.getProviderForUser(userId);
    if (providerType !== 'independent_chauffeur') {
      throw new ForbiddenException('Only an independent chauffeur drives their own jobs. A company coordinator names a driver and vehicle instead.');
    }
    const gaps = await documentGaps(this.db, providerId, providerType);
    if (gaps.length) throw new BadRequestException(`Your documents need attention first: ${gaps.join('; ')}.`);

    return this.db.transaction(async (client) => {
      const job = (await client.query(`SELECT * FROM booking_jobs WHERE id = $1 AND assigned_provider_id = $2 FOR UPDATE`, [jobId, providerId])).rows[0];
      if (!job || job.is_cancelled) throw new NotFoundException('That job is not awarded to you.');
      if (!BEFORE_START.includes(job.service_status)) throw new ConflictException('This job has already started.');

      const v = (
        await client.query(
          `SELECT v.* FROM physical_vehicles v JOIN provider_resource_links l ON l.vehicle_id = v.id AND l.provider_id = $2 AND l.status = 'approved' WHERE v.id = $1`,
          [vehicleId, providerId]
        )
      ).rows[0];
      if (!v) throw new BadRequestException('Choose one of your approved vehicles.');
      if (v.operating_status !== 'active') throw new BadRequestException(`That vehicle is ${v.operating_status}.`);
      const when = new Date(job.pickup_at);
      for (const [col, label] of [['mot_expiry_date', 'MOT'], ['insurance_expiry_date', 'insurance'], ['phv_licence_expiry_date', 'PHV licence']] as const) {
        if (isoDate(v[col]) <= isoDate(when)) throw new BadRequestException(`The vehicle's ${label} runs out on or before the pickup date.`);
      }

      const chauffeurId = await this.ensureDriverRecord(client, providerId, userId);
      const start = new Date(when.getTime() - 45 * 60000).toISOString();
      const end = new Date(new Date(job.requested_dropoff_at).getTime() + 45 * 60000).toISOString();
      const clash = await client.query(
        `SELECT 1 FROM resource_reservations WHERE status IN ('committed', 'hold') AND job_id <> $1 AND start_time < $4 AND end_time > $3
           AND ((resource_type = 'chauffeur' AND resource_id = $2) OR (resource_type = 'vehicle' AND resource_id = $5)) LIMIT 1`,
        [jobId, chauffeurId, start, end, vehicleId]
      );
      if (clash.rows.length) throw new ConflictException('You or that vehicle are already committed to another job at that time.');

      await client.query(`UPDATE assignments SET status = 'released', released_at = NOW(), updated_at = NOW() WHERE job_id = $1 AND status IN ('assigned', 'acknowledged')`, [jobId]);
      await client.query(`UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1 AND status <> 'released'`, [jobId]);
      await client.query(
        `INSERT INTO assignments (job_id, vehicle_id, chauffeur_id, status, assigned_by, provider_id) VALUES ($1,$2,$3,'assigned',$4,$5)`,
        [jobId, vehicleId, chauffeurId, userId, providerId]
      );
      await client.query(
        `UPDATE booking_jobs SET provider_commitment_status = 'resources_allocated', assigned_chauffeur_id = $2, assigned_vehicle_id = $3, nomination_due_at = NULL WHERE id = $1`,
        [jobId, chauffeurId, vehicleId]
      );
      for (const [type, rid] of [['chauffeur', chauffeurId], ['vehicle', vehicleId]] as const) {
        await client.query(`INSERT INTO resource_reservations (resource_type, resource_id, job_id, start_time, end_time, status) VALUES ($1,$2,$3,$4,$5,'committed')`, [type, rid, jobId, start, end]);
      }
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'external_chauffeur','booking_job',$2,'supplier.driver_named',$3)`,
        [userId, jobId, JSON.stringify({ vehicleId, chauffeurId })]
      );
      return { jobId, chauffeurId, vehicleId, plate: v.registration_plate, commitmentStatus: 'resources_allocated' };
    });
  }

  /** A supplier hands an awarded job back before it starts. It returns to staff for reassignment; the supplier's payable for it is removed. */
  async handBack(userId: string, jobId: string, reason: string) {
    const why = String(reason || '').trim();
    if (why.length < 5) throw new BadRequestException('Please say why you cannot do this job (at least a few words).');
    const p = await this.providers.getProviderForUser(userId);
    if (p.providerType === 'company' && p.role !== 'coordinator') throw new ForbiddenException('Only the company coordinator can hand a job back.');

    const out = await this.db.transaction(async (client) => {
      const job = (
        await client.query(
          `SELECT bj.*, b.public_reference, b.id AS booking_id_ref FROM booking_jobs bj JOIN bookings b ON b.id = bj.booking_id WHERE bj.id = $1 AND bj.assigned_provider_id = $2 FOR UPDATE OF bj`,
          [jobId, p.providerId]
        )
      ).rows[0];
      if (!job || job.is_cancelled) throw new NotFoundException('That job is not awarded to you.');
      if (!BEFORE_START.includes(job.service_status)) throw new ConflictException('This job has already started and can no longer be handed back. Call the office.');

      const prev = { chauffeur: job.assigned_chauffeur_id, vehicle: job.assigned_vehicle_id };
      await client.query(`UPDATE assignments SET status = 'released', released_at = NOW(), updated_at = NOW() WHERE job_id = $1 AND status IN ('assigned', 'acknowledged')`, [jobId]);
      await client.query(`UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1 AND status <> 'released'`, [jobId]);
      await client.query(
        `UPDATE booking_jobs SET assigned_chauffeur_id = NULL, assigned_vehicle_id = NULL, assigned_provider_id = NULL, provider_commitment_status = NULL,
                accepted_offer_id = NULL, agreed_supplier_price_pence = NULL, nomination_due_at = NULL, acknowledgement_due_at = NULL,
                assigned_status = 'unassigned', dispatch_state = 'reassignment_required', service_status = 'planned'
         WHERE id = $1`,
        [jobId]
      );
      // Nothing is owed for a job they did not do. Only an unapproved payable can be dropped.
      const owed = await client.query(`SELECT status FROM payable_allocations WHERE job_id = $1 AND provider_id = $2`, [jobId, p.providerId]);
      if (owed.rows.some((r: any) => !['pending_review', 'on_hold'].includes(r.status))) throw new ConflictException('Payment for this job has already been approved. Call the office.');
      await client.query(`DELETE FROM payable_allocations WHERE job_id = $1 AND provider_id = $2`, [jobId, p.providerId]);
      if (prev.chauffeur) {
        await client.query(
          `INSERT INTO assignment_history (job_id, action, previous_vehicle_id, previous_chauffeur_id, reason, actor_id) VALUES ($1,'released',$2,$3,$4,$5)`,
          [jobId, prev.vehicle, prev.chauffeur, `Handed back by the supplier: ${why}`, userId]
        );
      }
      await client.query(
        `INSERT INTO operational_tasks (task_type, reference_id, title, description, status, deadline_at) VALUES ('reassignment_required', $1, $2, $3, 'open', $4)`,
        [jobId, `Supplier handed the job back: ${job.public_reference}`, `The supplier cannot do this job. Reason: ${why}. Offer it again or assign another chauffeur.`, job.pickup_at]
      );
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,$2,'booking_job',$3,'supplier.handed_back',$4)`,
        [userId, p.providerType === 'company' ? 'partner_company_coordinator' : 'external_chauffeur', jobId, JSON.stringify({ providerId: p.providerId, reason: why, bookingReference: job.public_reference })]
      );
      return { reference: job.public_reference, bookingId: job.booking_id, pickupAt: job.pickup_at };
    });

    this.notifications
      .notifyRoles({
        title: 'Supplier handed a job back',
        body: `${out.reference}: the supplier cannot do it (${why}). It needs reassigning.`.slice(0, 220),
        category: 'alert',
        reference: out.reference,
        route: `/(admin)/booking/${out.bookingId}`
      })
      .catch(() => undefined);
    return { success: true, message: 'The job has been handed back to Comfort Chauffeurs.', reference: out.reference };
  }
}
