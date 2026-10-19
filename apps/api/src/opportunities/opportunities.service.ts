import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { approximateLocation } from '../common/location';
import {
  CreateGroupDto,
  UpdateGroupDto,
  UpdateMemberDto,
  PreferredChauffeurDto,
  PublishOpportunityDto
} from './dto/opportunities.dto';

type Db = { query: (sql: string, params?: unknown[]) => Promise<any> };
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);

export interface GroupRow {
  id: string;
  vehicle_category: string | null;
  vehicle_make: string | null;
  vehicle_model: string | null;
  service_area: string | null;
  [k: string]: any;
}

/**
 * Dispatch groups, preferred suppliers and the in-app opportunity marketplace.
 * Suppliers only ever see the redacted summary stored in opportunities.public_summary until a job is awarded to them.
 */
@Injectable()
export class OpportunitiesService {
  private readonly logger = new Logger(OpportunitiesService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService
  ) {}

  // ===============================================================================================
  // Matching and eligibility
  // ===============================================================================================

  /** Does a vehicle (or a marketing vehicle) fit the group's category, make and model? Unset criteria match anything. */
  private fits(group: GroupRow, v: { category?: string | null; make?: string | null; model?: string | null }) {
    if (group.vehicle_category && !norm(v.category).includes(norm(group.vehicle_category))) return false;
    if (group.vehicle_make && !norm(v.make).includes(norm(group.vehicle_make))) return false;
    if (group.vehicle_model && !norm(v.model).includes(norm(group.vehicle_model))) return false;
    return true;
  }

  private criteriaCount(g: GroupRow) {
    return [g.vehicle_category, g.vehicle_make, g.vehicle_model, g.service_area].filter(Boolean).length;
  }

  /** Why a supplier can or cannot receive work in a group. Preference never bypasses this. */
  async providerEligibility(db: Db, providerId: string, group: GroupRow) {
    const reasons: string[] = [];
    const prov = await db.query(`SELECT id, status, type, business_name, trading_name FROM providers WHERE id = $1`, [providerId]);
    if (prov.rows.length === 0) return { eligible: false, reasons: ['Supplier not found'], vehicles: [], provider: null };
    const provider = prov.rows[0];
    if (provider.status !== 'active') reasons.push(`Supplier account is ${provider.status}`);

    const expired = await db.query(
      `SELECT document_type FROM compliance_documents WHERE provider_id = $1 AND expiry_date < CURRENT_DATE AND status = 'approved' LIMIT 3`,
      [providerId]
    );
    if (expired.rows.length) reasons.push(`Expired compliance document: ${expired.rows.map((r: any) => r.document_type).join(', ')}`);

    const veh = await db.query(
      `SELECT pv.id, pv.registration_plate, pv.make, pv.model, v.category AS category
       FROM provider_resource_links l
       JOIN physical_vehicles pv ON pv.id = l.vehicle_id
       LEFT JOIN vehicles v ON v.id = pv.marketing_vehicle_id
       WHERE l.provider_id = $1 AND l.status = 'approved' AND pv.operating_status = 'active'
         AND pv.mot_expiry_date >= CURRENT_DATE AND pv.insurance_expiry_date >= CURRENT_DATE AND pv.phv_licence_expiry_date >= CURRENT_DATE`,
      [providerId]
    );
    const matching = veh.rows.filter((r: any) => this.fits(group, r));
    if (matching.length === 0) reasons.push('No approved, in-date vehicle that fits this group');

    if (group.service_area) {
      const cov = await db.query(
        `SELECT 1 FROM provider_coverage WHERE provider_id = $1 AND is_active = TRUE
           AND (area_name ILIKE $2 OR postcodes::text ILIKE $2) LIMIT 1`,
        [providerId, `%${group.service_area}%`]
      );
      if (cov.rows.length === 0) reasons.push(`Does not cover ${group.service_area}`);
    }
    return { eligible: reasons.length === 0, reasons, vehicles: matching, provider };
  }

  private async supplierFor(db: Db, userId: string) {
    const res = await db.query(
      `SELECT pm.provider_id, p.type AS provider_type, p.status AS provider_status, p.business_name
       FROM provider_memberships pm JOIN providers p ON p.id = pm.provider_id
       WHERE pm.user_id = $1 AND pm.status = 'active' LIMIT 1`,
      [userId]
    );
    if (res.rows.length === 0) {
      throw new ForbiddenException('Access denied. No active approved provider membership found for this user.');
    }
    if (res.rows[0].provider_status !== 'active') {
      throw new ForbiddenException(`Provider account is ${res.rows[0].provider_status}. Operations access blocked.`);
    }
    return res.rows[0] as { provider_id: string; provider_type: string; business_name: string };
  }

  // ===============================================================================================
  // Dispatch groups (staff)
  // ===============================================================================================

  async listGroups() {
    const res = await this.db.query(
      `SELECT g.*,
              COUNT(m.id) FILTER (WHERE m.status = 'approved')::int AS approved_members,
              COUNT(m.id) FILTER (WHERE m.status = 'pending')::int AS pending_members,
              COUNT(m.id) FILTER (WHERE m.status = 'approved' AND m.is_preferred)::int AS preferred_members,
              (SELECT COUNT(*)::int FROM preferred_chauffeurs pc WHERE pc.group_id = g.id) AS preferred_chauffeurs
       FROM dispatch_groups g LEFT JOIN dispatch_group_members m ON m.group_id = g.id
       GROUP BY g.id ORDER BY g.name`
    );
    return res.rows;
  }

  private async groupOrThrow(db: Db, id: string): Promise<GroupRow> {
    const r = await db.query(`SELECT * FROM dispatch_groups WHERE id = $1`, [id]);
    if (r.rows.length === 0) throw new NotFoundException('Dispatch group not found.');
    return r.rows[0];
  }

  async createGroup(dto: CreateGroupDto) {
    let slug = slugify(dto.name) || 'group';
    const clash = await this.db.query(`SELECT 1 FROM dispatch_groups WHERE slug = $1`, [slug]);
    if (clash.rows.length) slug = `${slug}-${randomBytes(2).toString('hex')}`;
    const r = await this.db.query(
      `INSERT INTO dispatch_groups (slug, name, description, vehicle_category, vehicle_make, vehicle_model, service_area, auto_membership, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [slug, dto.name.trim(), dto.description || null, dto.vehicle_category || null, dto.vehicle_make || null, dto.vehicle_model || null,
        dto.service_area || null, dto.auto_membership ?? true, dto.is_active ?? true]
    );
    return r.rows[0];
  }

  async updateGroup(id: string, dto: UpdateGroupDto) {
    await this.groupOrThrow(this.db, id);
    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];
    for (const [k, v] of Object.entries(dto)) {
      if (v === undefined) continue;
      params.push(typeof v === 'string' && k !== 'name' ? v || null : v);
      sets.push(`${k} = $${params.length}`);
    }
    params.push(id);
    const r = await this.db.query(`UPDATE dispatch_groups SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *`, params);
    return r.rows[0];
  }

  async listMembers(groupId: string) {
    const group = await this.groupOrThrow(this.db, groupId);
    const res = await this.db.query(
      `SELECT m.*, p.business_name, p.trading_name, p.type AS provider_type, p.status AS provider_status
       FROM dispatch_group_members m JOIN providers p ON p.id = m.provider_id
       WHERE m.group_id = $1
       ORDER BY (m.status = 'approved') DESC, m.is_preferred DESC, m.preference_rank NULLS LAST, p.business_name`,
      [groupId]
    );
    const members = [];
    for (const m of res.rows) {
      const e = await this.providerEligibility(this.db, m.provider_id, group);
      members.push({ ...m, eligible: e.eligible, eligibility_reasons: e.reasons, matching_vehicles: e.vehicles.length });
    }
    const chauffeurs = await this.db.query(
      `SELECT pc.*, c.callsign, c.full_name FROM preferred_chauffeurs pc JOIN chauffeurs c ON c.id = pc.chauffeur_id
       WHERE pc.group_id = $1 ORDER BY pc.preference_rank, c.callsign`,
      [groupId]
    );
    return { group, members, preferred_chauffeurs: chauffeurs.rows };
  }

  /** Finds suppliers with an approved, in-date vehicle that fits the group and lists them as PENDING. Admin approval is still required. */
  async syncEligibility(groupId: string, actorId: string) {
    const group = await this.groupOrThrow(this.db, groupId);
    if (!group.auto_membership) throw new BadRequestException('Automatic eligibility is switched off for this group.');
    const providers = await this.db.query(`SELECT id FROM providers WHERE status = 'active'`);
    let added = 0;
    for (const p of providers.rows) {
      const e = await this.providerEligibility(this.db, p.id, group);
      if (!e.eligible) continue;
      const ins = await this.db.query(
        `INSERT INTO dispatch_group_members (group_id, provider_id, status) VALUES ($1, $2, 'pending') ON CONFLICT DO NOTHING RETURNING id`,
        [groupId, p.id]
      );
      if (ins.rows.length) added++;
    }
    await this.auditEvent(actorId, 'dispatch_group', groupId, 'dispatch_group.eligibility_synced', { added });
    return { added };
  }

  async addMember(groupId: string, providerId: string, actorId: string) {
    const group = await this.groupOrThrow(this.db, groupId);
    const e = await this.providerEligibility(this.db, providerId, group);
    if (!e.provider) throw new NotFoundException('Supplier not found.');
    if (!e.eligible) throw new BadRequestException(`This supplier is not eligible: ${e.reasons.join('; ')}.`);
    const r = await this.db.query(
      `INSERT INTO dispatch_group_members (group_id, provider_id, status, approved_by, approved_at)
       VALUES ($1, $2, 'approved', $3, NOW())
       ON CONFLICT (group_id, provider_id) DO UPDATE
         SET status = 'approved', approved_by = $3, approved_at = NOW(), suspended_reason = NULL, updated_at = NOW()
       RETURNING *`,
      [groupId, providerId, actorId]
    );
    await this.auditEvent(actorId, 'dispatch_group', groupId, 'dispatch_group.member_approved', { providerId });
    return r.rows[0];
  }

  async updateMember(groupId: string, providerId: string, dto: UpdateMemberDto, actorId: string) {
    const group = await this.groupOrThrow(this.db, groupId);
    const cur = await this.db.query(`SELECT * FROM dispatch_group_members WHERE group_id = $1 AND provider_id = $2`, [groupId, providerId]);
    if (cur.rows.length === 0) throw new NotFoundException('That supplier is not in this group.');
    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];
    const add = (col: string, v: unknown) => { params.push(v); sets.push(`${col} = $${params.length}`); };

    if (dto.status) {
      if (dto.status === 'approved') {
        const e = await this.providerEligibility(this.db, providerId, group);
        if (!e.eligible) throw new BadRequestException(`Cannot approve: ${e.reasons.join('; ')}.`);
        add('approved_by', actorId);
        sets.push('approved_at = NOW()', 'suspended_reason = NULL');
      }
      if ((dto.status === 'suspended' || dto.status === 'removed') && !(dto.reason || '').trim()) {
        throw new BadRequestException('Give a reason for suspending or removing a supplier.');
      }
      if (dto.status === 'suspended' || dto.status === 'removed') {
        add('suspended_reason', dto.reason!.trim());
        sets.push('is_preferred = FALSE');
      }
      add('status', dto.status);
    }
    if (dto.is_preferred !== undefined && dto.status !== 'suspended' && dto.status !== 'removed') {
      if (dto.is_preferred && cur.rows[0].status !== 'approved' && dto.status !== 'approved') {
        throw new BadRequestException('Only an approved supplier can be preferred.');
      }
      add('is_preferred', dto.is_preferred);
      if (!dto.is_preferred) sets.push('preference_rank = NULL');
    }
    if (dto.preference_rank !== undefined) add('preference_rank', dto.preference_rank);
    if (dto.private_notes !== undefined) add('private_notes', dto.private_notes || null);
    params.push(groupId, providerId);
    const r = await this.db.query(
      `UPDATE dispatch_group_members SET ${sets.join(', ')} WHERE group_id = $${params.length - 1} AND provider_id = $${params.length} RETURNING *`,
      params
    );
    await this.auditEvent(actorId, 'dispatch_group', groupId, 'dispatch_group.member_updated', { providerId, ...dto, private_notes: dto.private_notes !== undefined ? '(changed)' : undefined });
    return r.rows[0];
  }

  async setPreferredChauffeur(groupId: string, dto: PreferredChauffeurDto, actorId: string) {
    await this.groupOrThrow(this.db, groupId);
    const ch = await this.db.query(`SELECT id FROM chauffeurs WHERE id = $1`, [dto.chauffeur_id]);
    if (ch.rows.length === 0) throw new NotFoundException('Chauffeur not found.');
    const r = await this.db.query(
      `INSERT INTO preferred_chauffeurs (group_id, chauffeur_id, preference_rank, private_notes) VALUES ($1,$2,$3,$4)
       ON CONFLICT (group_id, chauffeur_id) DO UPDATE SET preference_rank = EXCLUDED.preference_rank, private_notes = EXCLUDED.private_notes
       RETURNING *`,
      [groupId, dto.chauffeur_id, dto.preference_rank ?? 100, dto.private_notes || null]
    );
    await this.auditEvent(actorId, 'dispatch_group', groupId, 'dispatch_group.preferred_chauffeur_set', { chauffeurId: dto.chauffeur_id });
    return r.rows[0];
  }

  async removePreferredChauffeur(groupId: string, chauffeurId: string, actorId: string) {
    await this.db.query(`DELETE FROM preferred_chauffeurs WHERE group_id = $1 AND chauffeur_id = $2`, [groupId, chauffeurId]);
    await this.auditEvent(actorId, 'dispatch_group', groupId, 'dispatch_group.preferred_chauffeur_removed', { chauffeurId });
    return { success: true };
  }

  // ===============================================================================================
  // Publishing (staff)
  // ===============================================================================================

  /** The group that best fits a job's vehicle (most specific active group), or null. */
  private async bestGroupForJob(job: any): Promise<GroupRow | null> {
    const groups = await this.db.query(`SELECT * FROM dispatch_groups WHERE is_active = TRUE`);
    const vehicle = { category: job.vehicle_category, make: job.vehicle_name, model: job.vehicle_name };
    const fitting = groups.rows.filter((g: GroupRow) => this.fits(g, vehicle) && (g.vehicle_category || g.vehicle_make || g.vehicle_model));
    fitting.sort((a: GroupRow, b: GroupRow) => this.criteriaCount(b) - this.criteriaCount(a) || String(a.name).localeCompare(String(b.name)));
    return fitting[0] || null;
  }

  async publish(jobId: string, actorId: string, dto: PublishOpportunityDto) {
    const jobRes = await this.db.query(
      `SELECT j.*, b.status AS booking_status, v.category AS vehicle_category, v.display_name AS vehicle_name
       FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id LEFT JOIN vehicles v ON v.id = j.vehicle_id
       WHERE j.id = $1`,
      [jobId]
    );
    if (jobRes.rows.length === 0) throw new NotFoundException('Booking job not found.');
    const job = jobRes.rows[0];
    if (job.is_cancelled || job.booking_status === 'cancelled') throw new BadRequestException('A cancelled job cannot be published.');
    if (job.assigned_status === 'assigned' || job.assigned_provider_id) {
      throw new ConflictException('This job already has a chauffeur or supplier. Release it first if you want to publish it.');
    }
    if (new Date(job.pickup_at).getTime() <= Date.now()) throw new BadRequestException('The pickup time has already passed.');

    if (dto.mode === 'fixed_rate' && !dto.offered_supplier_price_pence) {
      throw new BadRequestException('A fixed-rate offer needs the supplier price (in pence).');
    }
    if (dto.mode === 'target_price' && !dto.target_price_pence) {
      throw new BadRequestException('A target-price request needs the target price (in pence).');
    }
    if (dto.mode !== 'fixed_rate' && dto.offered_supplier_price_pence) {
      throw new BadRequestException('Only a fixed-rate offer has an offered supplier price.');
    }
    if (dto.mode !== 'target_price' && dto.target_price_pence) {
      throw new BadRequestException('Only a target-price request has a target price.');
    }
    const method = dto.acceptance_method || 'admin_approval';
    if (method === 'first_accept' && dto.mode !== 'fixed_rate') {
      throw new BadRequestException('First-accept is only available for fixed-rate offers. Quotations are compared and awarded by an administrator.');
    }
    let deadline: Date | null = null;
    if (dto.quotation_deadline) {
      deadline = new Date(dto.quotation_deadline);
      if (Number.isNaN(deadline.getTime()) || deadline.getTime() <= Date.now()) throw new BadRequestException('The deadline must be in the future.');
      if (deadline.getTime() > new Date(job.pickup_at).getTime()) throw new BadRequestException('The deadline cannot be after the pickup time.');
    }
    if (dto.mode !== 'fixed_rate' && !deadline) {
      throw new BadRequestException('Set a quotation deadline.');
    }
    // A fixed-rate offer with no deadline stays open until the pickup, or until it is assigned.
    const effectiveDeadline = deadline || new Date(job.pickup_at);

    const group = dto.group_id ? await this.groupOrThrow(this.db, dto.group_id) : await this.bestGroupForJob(job);
    if (!group) throw new BadRequestException('No dispatch group fits this vehicle. Choose a group or create one first.');
    if (!(group as any).is_active) throw new BadRequestException('That dispatch group is switched off.');

    const members = await this.db.query(
      `SELECT m.provider_id, m.is_preferred, m.preference_rank FROM dispatch_group_members m
       WHERE m.group_id = $1 AND m.status = 'approved'`,
      [group.id]
    );
    const recipients: Array<{ providerId: string; preferred: boolean; rank: number }> = [];
    for (const m of members.rows) {
      const e = await this.providerEligibility(this.db, m.provider_id, group);
      if (e.eligible) recipients.push({ providerId: m.provider_id, preferred: m.is_preferred, rank: m.preference_rank ?? 999 });
    }
    if (recipients.length === 0) {
      throw new BadRequestException(`No approved, eligible supplier in "${group.name}". Approve a supplier in the group first.`);
    }

    const hasPreferred = recipients.some((r) => r.preferred);
    const inviteMinutes = hasPreferred ? dto.preferred_invite_minutes ?? 0 : 0;
    const openAt = new Date(Date.now() + inviteMinutes * 60000);
    if (inviteMinutes > 0 && openAt.getTime() >= effectiveDeadline.getTime()) {
      throw new BadRequestException('The preferred-supplier head start must end before the deadline.');
    }

    const summary = {
      bookingType: job.service_type,
      vehicle: { category: job.vehicle_category || null, name: job.vehicle_name || null, group: group.name },
      pickupArea: approximateLocation(job.pickup_address),
      destinationArea: approximateLocation(job.dropoff_address),
      pickupAt: job.pickup_at,
      requestedDropoffAt: job.requested_dropoff_at,
      estimatedDurationMinutes:
        dto.estimated_duration_minutes ?? Math.max(1, Math.round((new Date(job.requested_dropoff_at).getTime() - new Date(job.pickup_at).getTime()) / 60000)),
      hourlyHours: job.hourly_hours ?? null,
      passengers: job.passengers,
      largeSuitcases: job.large_suitcases ?? 0,
      cabinBags: job.cabin_bags ?? 0,
      instructions: dto.instructions?.trim() || null
    };

    const client = await this.db.getClient();
    let opp: any;
    try {
      await client.query('BEGIN');
      const locked = await client.query(`SELECT assigned_status, assigned_provider_id, is_cancelled FROM booking_jobs WHERE id = $1 FOR UPDATE`, [jobId]);
      if (locked.rows[0].assigned_status === 'assigned' || locked.rows[0].assigned_provider_id || locked.rows[0].is_cancelled) {
        throw new ConflictException('This job was assigned while you were publishing it.');
      }
      const code = `OPP-${randomBytes(3).toString('hex').toUpperCase()}`;
      let ins;
      try {
        ins = await client.query(
          `INSERT INTO opportunities (job_id, group_id, mode, status, offered_supplier_price_pence, target_price_pence, quotation_deadline,
                                       preferred_invite_until, acceptance_method, customer_payment_collector, public_summary, created_by, short_code)
           VALUES ($1,$2,$3,'open',$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
          [jobId, group.id, dto.mode, dto.offered_supplier_price_pence ?? null, dto.target_price_pence ?? null, effectiveDeadline.toISOString(),
            inviteMinutes > 0 ? openAt.toISOString() : null, method, dto.customer_payment_collector || 'company', JSON.stringify(summary), actorId, code]
        );
      } catch (e: any) {
        if (e.code === '23505') throw new ConflictException('This job already has a live opportunity. Withdraw it before publishing again.');
        throw e;
      }
      opp = ins.rows[0];
      for (const r of recipients) {
        await client.query(
          `INSERT INTO opportunity_recipients (opportunity_id, provider_id, source, visible_from) VALUES ($1,$2,$3,$4)`,
          [opp.id, r.providerId, r.preferred ? 'preferred' : 'group', r.preferred ? new Date().toISOString() : openAt.toISOString()]
        );
      }
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'operations','opportunity',$2,'opportunity.published',$3)`,
        [actorId, opp.id, JSON.stringify({ jobId, mode: dto.mode, group: group.name, recipients: recipients.length, preferred: recipients.filter((r) => r.preferred).length, method })]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await this.notifyVisibleRecipients(opp.id);
    return { ...opp, recipients: recipients.length, preferred_recipients: recipients.filter((r) => r.preferred).length, opens_to_everyone_at: openAt.toISOString() };
  }

  /** Sends a notification to every recipient whose window has opened and who has not been told yet. */
  async notifyVisibleRecipients(opportunityId?: string): Promise<number> {
    const rows = await this.db.query(
      `SELECT r.id, r.provider_id, o.id AS opportunity_id, o.short_code, o.mode, o.offered_supplier_price_pence, o.public_summary
       FROM opportunity_recipients r JOIN opportunities o ON o.id = r.opportunity_id
       WHERE o.status = 'open' AND r.notified_at IS NULL AND r.visible_from <= NOW()
         AND ($1::uuid IS NULL OR o.id = $1::uuid)
       LIMIT 200`,
      [opportunityId ?? null]
    );
    let n = 0;
    for (const r of rows.rows) {
      const claimed = await this.db.query(`UPDATE opportunity_recipients SET notified_at = NOW() WHERE id = $1 AND notified_at IS NULL RETURNING id`, [r.id]);
      if (!claimed.rows.length) continue;
      const s = r.public_summary || {};
      const price = r.mode === 'fixed_rate' && r.offered_supplier_price_pence ? ` £${(r.offered_supplier_price_pence / 100).toFixed(2)} offered.` : r.mode === 'fixed_rate' ? '' : ' Quote needed.';
      const users = await this.db.query(`SELECT user_id FROM provider_memberships WHERE provider_id = $1 AND status = 'active'`, [r.provider_id]);
      for (const u of users.rows) {
        await this.notifications.createNotification({
          userId: u.user_id,
          title: 'New job available',
          body: `${s.vehicle?.name || s.vehicle?.category || 'Chauffeur job'}: ${s.pickupArea} to ${s.destinationArea}.${price}`.slice(0, 220),
          category: 'dispatch',
          reference: r.short_code,
          route: `/(external-chauffeur)/opportunities`,
          data: { opportunityId: r.opportunity_id }
        });
      }
      n++;
    }
    return n;
  }

  /** Expires opportunities past their deadline and tells staff when nobody took them. Returns the number expired. */
  async expireDue(): Promise<number> {
    const due = await this.db.query(
      `UPDATE opportunities SET status = 'expired', updated_at = NOW()
       WHERE status = 'open' AND quotation_deadline IS NOT NULL AND quotation_deadline < NOW()
       RETURNING id, job_id, short_code`
    );
    for (const o of due.rows) {
      const ref = await this.db.query(`SELECT b.public_reference, b.id AS booking_id FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id WHERE j.id = $1`, [o.job_id]);
      this.notifications
        .notifyRoles({
          title: 'Opportunity closed with no award',
          body: `${o.short_code} for ${ref.rows[0]?.public_reference || 'a job'} expired. Choose a chauffeur or publish it again.`.slice(0, 220),
          category: 'alert',
          reference: ref.rows[0]?.public_reference,
          route: ref.rows[0] ? `/(admin)/booking/${ref.rows[0].booking_id}` : '/(admin)/dispatch'
        })
        .catch(() => undefined);
    }
    return due.rows.length;
  }

  async withdraw(opportunityId: string, actorId: string, reason: string) {
    const r = (reason || '').trim();
    if (r.length < 3) throw new BadRequestException('Give a reason for withdrawing the opportunity.');
    const res = await this.db.query(
      `UPDATE opportunities SET status = 'withdrawn', withdrawn_reason = $2, updated_at = NOW() WHERE id = $1 AND status IN ('draft','open') RETURNING *`,
      [opportunityId, r]
    );
    if (res.rows.length === 0) throw new ConflictException('This opportunity is no longer open.');
    await this.db.query(
      `UPDATE supplier_quotations SET status = 'rejected', decision_reason = 'Opportunity withdrawn', decided_at = NOW(), updated_at = NOW()
       WHERE opportunity_id = $1 AND status IN ('submitted','revised')`,
      [opportunityId]
    );
    await this.auditEvent(actorId, 'opportunity', opportunityId, 'opportunity.withdrawn', { reason: r });
    return res.rows[0];
  }

  // ===============================================================================================
  // Staff views and approval
  // ===============================================================================================

  async listForStaff(status?: string) {
    const params: unknown[] = [];
    let where = '';
    if (status) { params.push(status); where = `WHERE o.status = $1`; }
    const res = await this.db.query(
      `SELECT o.*, b.public_reference AS booking_reference, b.id AS booking_id, g.name AS group_name, p.business_name AS awarded_provider_name,
              (SELECT COUNT(*)::int FROM opportunity_recipients r WHERE r.opportunity_id = o.id) AS recipients,
              (SELECT COUNT(*)::int FROM opportunity_recipients r WHERE r.opportunity_id = o.id AND r.viewed_at IS NOT NULL) AS viewed,
              (SELECT COUNT(*)::int FROM supplier_quotations q WHERE q.opportunity_id = o.id AND q.status IN ('submitted','revised')) AS pending_responses
       FROM opportunities o
       JOIN booking_jobs j ON j.id = o.job_id JOIN bookings b ON b.id = j.booking_id
       LEFT JOIN dispatch_groups g ON g.id = o.group_id
       LEFT JOIN providers p ON p.id = o.awarded_provider_id
       ${where}
       ORDER BY o.created_at DESC LIMIT 200`,
      params
    );
    return res.rows;
  }

  async detailForStaff(id: string) {
    const o = await this.db.query(
      `SELECT o.*, b.public_reference AS booking_reference, g.name AS group_name
       FROM opportunities o JOIN booking_jobs j ON j.id = o.job_id JOIN bookings b ON b.id = j.booking_id LEFT JOIN dispatch_groups g ON g.id = o.group_id
       WHERE o.id = $1`,
      [id]
    );
    if (o.rows.length === 0) throw new NotFoundException('Opportunity not found.');
    const recipients = await this.db.query(
      `SELECT r.*, p.business_name, p.type AS provider_type FROM opportunity_recipients r JOIN providers p ON p.id = r.provider_id
       WHERE r.opportunity_id = $1 ORDER BY (r.source = 'preferred') DESC, p.business_name`,
      [id]
    );
    const quotations = await this.db.query(
      `SELECT q.*, p.business_name FROM supplier_quotations q JOIN providers p ON p.id = q.provider_id
       WHERE q.opportunity_id = $1 ORDER BY q.total_price_pence, q.created_at`,
      [id]
    );
    return { ...o.rows[0], recipients: recipients.rows, quotations: quotations.rows };
  }

  /** Administrator approves a supplier's acceptance (fixed rate) and awards the job. */
  async approve(opportunityId: string, actorId: string, dto: { quotation_id?: string; reason?: string }) {
    if (!dto.quotation_id) throw new BadRequestException('Choose which supplier response to approve.');
    return this.db.transaction(async (client) => {
      const opp0 = await client.query(`SELECT job_id FROM opportunities WHERE id = $1`, [opportunityId]);
      if (opp0.rows.length === 0) throw new NotFoundException('Opportunity not found.');
      await client.query(`SELECT id FROM booking_jobs WHERE id = $1 FOR UPDATE`, [opp0.rows[0].job_id]);
      const opp = (await client.query(`SELECT * FROM opportunities WHERE id = $1 FOR UPDATE`, [opportunityId])).rows[0];
      if (opp.status !== 'open') throw new ConflictException(`This opportunity is ${opp.status} and can no longer be awarded.`);
      const q = await client.query(`SELECT * FROM supplier_quotations WHERE id = $1 AND opportunity_id = $2 FOR UPDATE`, [dto.quotation_id, opportunityId]);
      if (q.rows.length === 0) throw new NotFoundException('That response does not belong to this opportunity.');
      if (!['submitted', 'revised'].includes(q.rows[0].status)) throw new ConflictException('That response is no longer active.');
      const group = opp.group_id ? await this.groupOrThrow(client, opp.group_id) : null;
      if (group) {
        const e = await this.providerEligibility(client, q.rows[0].provider_id, group);
        if (!e.eligible) throw new BadRequestException(`That supplier is no longer eligible: ${e.reasons.join('; ')}.`);
      }
      return this.award(client, opp, q.rows[0], actorId, (dto.reason || '').trim() || 'Approved by administrator');
    });
  }

  async rejectResponse(opportunityId: string, quotationId: string, actorId: string, reason: string) {
    if ((reason || '').trim().length < 3) throw new BadRequestException('Give a reason.');
    const r = await this.db.query(
      `UPDATE supplier_quotations SET status = 'rejected', decision_reason = $3, decided_by = $4, decided_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND opportunity_id = $2 AND status IN ('submitted','revised') RETURNING *`,
      [quotationId, opportunityId, reason.trim(), actorId]
    );
    if (r.rows.length === 0) throw new ConflictException('That response is not active.');
    await this.auditEvent(actorId, 'opportunity', opportunityId, 'opportunity.response_rejected', { quotationId, reason });
    return r.rows[0];
  }

  /**
   * Gives the job to a supplier. Runs inside a transaction that already holds the job and opportunity row locks.
   * The winning response is marked accepted BEFORE the job is updated, so the closing trigger rejects only the others.
   */
  private async award(client: Db, opp: any, quotation: any, actorId: string | null, reason: string) {
    await client.query(
      `UPDATE supplier_quotations SET status = 'accepted', decision_reason = $2, decided_by = $3, decided_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [quotation.id, reason, actorId]
    );
    const prov = await client.query(`SELECT id, type FROM providers WHERE id = $1`, [quotation.provider_id]);
    const commitment = prov.rows[0].type === 'company' ? 'awaiting_named_resources' : 'resources_allocated';
    await client.query(
      `UPDATE opportunities SET awarded_quotation_id = $2, awarded_provider_id = $3, updated_at = NOW() WHERE id = $1`,
      [opp.id, quotation.id, quotation.provider_id]
    );
    // This UPDATE fires the closing trigger: opportunity -> awarded, other responses rejected, "Assigned" cards scheduled.
    await client.query(
      `UPDATE booking_jobs SET assigned_provider_id = $1, provider_commitment_status = $2 WHERE id = $3`,
      [quotation.provider_id, commitment, opp.job_id]
    );
    await client.query(
      `INSERT INTO payable_allocations (provider_id, job_id, amount_pence, status) VALUES ($1,$2,$3,'pending_review') ON CONFLICT DO NOTHING`,
      [quotation.provider_id, opp.job_id, quotation.total_price_pence]
    );
    await client.query(`UPDATE offers SET status = 'withdrawn', updated_at = NOW() WHERE job_id = $1 AND status = 'pending'`, [opp.job_id]);
    await client.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,$2,'opportunity',$3,'opportunity.awarded',$4)`,
      [actorId, actorId ? 'operations' : 'supplier', opp.id, JSON.stringify({ jobId: opp.job_id, providerId: quotation.provider_id, pricePence: quotation.total_price_pence, reason })]
    );
    const winnerUsers = await client.query(`SELECT user_id FROM provider_memberships WHERE provider_id = $1 AND status = 'active'`, [quotation.provider_id]);
    const job = await client.query(`SELECT j.pickup_at, j.booking_id, b.public_reference FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id WHERE j.id = $1`, [opp.job_id]);
    // Notifications are sent after commit by the caller's microtask; they never block or fail the award.
    setImmediate(() => {
      for (const u of winnerUsers.rows) {
        this.notifications
          .createNotification({
            userId: u.user_id,
            title: 'Job awarded to you',
            body: `${job.rows[0]?.public_reference}: you have the job. Open My jobs for the full details.`.slice(0, 220),
            category: 'dispatch',
            reference: job.rows[0]?.public_reference,
            route: '/(external-chauffeur)/jobs'
          })
          .catch(() => undefined);
      }
      this.notifications
        .notifyRoles({
          title: 'Job awarded to a supplier',
          body: `${job.rows[0]?.public_reference} was awarded. Named resources may still be needed.`.slice(0, 220),
          category: 'dispatch',
          reference: job.rows[0]?.public_reference,
          route: `/(admin)/booking/${job.rows[0]?.booking_id}`
        })
        .catch(() => undefined);
    });
    return { opportunityId: opp.id, jobId: opp.job_id, status: 'awarded', providerId: quotation.provider_id, commitmentStatus: commitment };
  }

  // ===============================================================================================
  // Supplier views (redacted)
  // ===============================================================================================

  private redacted(o: any, extra: Record<string, unknown> = {}) {
    const s = o.public_summary || {};
    return {
      id: o.id,
      reference: o.short_code,
      mode: o.mode,
      status: o.status,
      acceptanceMethod: o.acceptance_method,
      customerPaymentCollector: o.customer_payment_collector,
      offeredSupplierPricePence: o.mode === 'fixed_rate' ? o.offered_supplier_price_pence : null,
      targetPricePence: o.mode === 'target_price' ? o.target_price_pence : null,
      deadline: o.quotation_deadline,
      bookingType: s.bookingType,
      vehicle: s.vehicle,
      pickupArea: s.pickupArea,
      destinationArea: s.destinationArea,
      pickupAt: s.pickupAt,
      estimatedDurationMinutes: s.estimatedDurationMinutes,
      hourlyHours: s.hourlyHours,
      passengers: s.passengers,
      largeSuitcases: s.largeSuitcases,
      cabinBags: s.cabinBags,
      instructions: s.instructions,
      ...extra
    };
  }

  async listForSupplier(userId: string) {
    const sup = await this.supplierFor(this.db, userId);
    const avail = await this.db.query(
      `SELECT o.*, r.visible_from,
              (SELECT q.status FROM supplier_quotations q WHERE q.opportunity_id = o.id AND q.provider_id = $1) AS my_response
       FROM opportunity_recipients r JOIN opportunities o ON o.id = r.opportunity_id
       WHERE r.provider_id = $1 AND o.status = 'open' AND r.visible_from <= NOW()
         AND (o.quotation_deadline IS NULL OR o.quotation_deadline > NOW())
       ORDER BY (o.public_summary->>'pickupAt')::timestamptz ASC`,
      [sup.provider_id]
    );
    const awarded = await this.db.query(
      `SELECT o.id, o.short_code, o.public_summary, o.awarded_provider_id, r.awarded_card_until
       FROM opportunity_recipients r JOIN opportunities o ON o.id = r.opportunity_id
       WHERE r.provider_id = $1 AND o.status = 'awarded' AND r.awarded_card_until > NOW()
       ORDER BY r.awarded_card_until DESC`,
      [sup.provider_id]
    );
    return {
      available: avail.rows.map((o: any) => this.redacted(o, { myResponse: o.my_response || null })),
      recentlyAssigned: awarded.rows.map((o: any) => ({
        id: o.id,
        reference: o.short_code,
        status: 'assigned',
        message: o.awarded_provider_id === sup.provider_id ? 'Awarded to you. Open My jobs.' : 'This job has been assigned.',
        awardedToYou: o.awarded_provider_id === sup.provider_id,
        pickupArea: o.public_summary?.pickupArea,
        destinationArea: o.public_summary?.destinationArea,
        pickupAt: o.public_summary?.pickupAt,
        vehicle: o.public_summary?.vehicle,
        visibleUntil: o.awarded_card_until
      }))
    };
  }

  async detailForSupplier(userId: string, id: string) {
    const sup = await this.supplierFor(this.db, userId);
    const r = await this.db.query(
      `SELECT o.*, r.visible_from, r.awarded_card_until,
              (SELECT q.status FROM supplier_quotations q WHERE q.opportunity_id = o.id AND q.provider_id = $2) AS my_response
       FROM opportunities o JOIN opportunity_recipients r ON r.opportunity_id = o.id AND r.provider_id = $2
       WHERE o.id = $1 AND r.visible_from <= NOW()`,
      [id, sup.provider_id]
    );
    // Not a recipient, or not yet visible: the same answer as "does not exist".
    if (r.rows.length === 0) throw new NotFoundException('Opportunity not found.');
    const o = r.rows[0];
    if (o.status === 'awarded' && !(o.awarded_card_until && new Date(o.awarded_card_until) > new Date())) throw new NotFoundException('Opportunity not found.');
    if (['withdrawn', 'expired', 'draft'].includes(o.status)) throw new NotFoundException('Opportunity not found.');
    await this.db.query(`UPDATE opportunity_recipients SET viewed_at = COALESCE(viewed_at, NOW()) WHERE opportunity_id = $1 AND provider_id = $2`, [id, sup.provider_id]);
    if (o.status === 'awarded') {
      return { id: o.id, reference: o.short_code, status: 'assigned', message: 'This job has been assigned.', awardedToYou: o.awarded_provider_id === sup.provider_id };
    }
    return this.redacted(o, { myResponse: o.my_response || null });
  }

  /** A supplier accepts a fixed-rate opportunity. Needs a live connection: nothing is queued for later. */
  async acceptAsSupplier(userId: string, id: string) {
    const sup = await this.supplierFor(this.db, userId);
    return this.db.transaction(async (client) => {
      const o0 = await client.query(`SELECT job_id FROM opportunities WHERE id = $1`, [id]);
      if (o0.rows.length === 0) throw new NotFoundException('Opportunity not found.');
      const jobLock = await client.query(`SELECT id, assigned_status, assigned_provider_id, is_cancelled FROM booking_jobs WHERE id = $1 FOR UPDATE`, [o0.rows[0].job_id]);
      const opp = (await client.query(`SELECT * FROM opportunities WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      const rec = await client.query(`SELECT * FROM opportunity_recipients WHERE opportunity_id = $1 AND provider_id = $2`, [id, sup.provider_id]);
      if (rec.rows.length === 0 || new Date(rec.rows[0].visible_from) > new Date()) throw new NotFoundException('Opportunity not found.');

      const gone = () => new ConflictException('This job is no longer available. It has been assigned, withdrawn or has closed.');
      if (opp.status !== 'open') throw gone();
      if (opp.quotation_deadline && new Date(opp.quotation_deadline) <= new Date()) throw gone();
      const job = jobLock.rows[0];
      if (job.assigned_status === 'assigned' || job.assigned_provider_id || job.is_cancelled) throw gone();
      if (opp.mode !== 'fixed_rate') throw new BadRequestException('This opportunity needs a price quotation, not an acceptance.');

      const group = opp.group_id ? await this.groupOrThrow(client, opp.group_id) : null;
      if (group) {
        const mem = await client.query(`SELECT status FROM dispatch_group_members WHERE group_id = $1 AND provider_id = $2`, [group.id, sup.provider_id]);
        if (mem.rows[0]?.status !== 'approved') throw new ForbiddenException('Your account is not approved for this group.');
        const e = await this.providerEligibility(client, sup.provider_id, group);
        if (!e.eligible) throw new BadRequestException(`You are not eligible for this job: ${e.reasons.join('; ')}.`);
      }

      const price = opp.offered_supplier_price_pence;
      const existing = await client.query(`SELECT * FROM supplier_quotations WHERE opportunity_id = $1 AND provider_id = $2 FOR UPDATE`, [id, sup.provider_id]);
      let quotation = existing.rows[0];
      if (quotation && ['submitted', 'revised'].includes(quotation.status) && opp.acceptance_method === 'admin_approval') {
        return { opportunityId: id, status: 'pending_approval', message: 'Your acceptance is waiting for approval.' };
      }
      if (!quotation) {
        quotation = (
          await client.query(
            `INSERT INTO supplier_quotations (opportunity_id, provider_id, status, net_price_pence, vat_pence, total_price_pence, vat_status, availability_confirmed, notes)
             VALUES ($1,$2,'submitted',$3,0,$3,'unknown',TRUE,'Accepted the offered fixed rate') RETURNING *`,
            [id, sup.provider_id, price]
          )
        ).rows[0];
      } else if (['withdrawn', 'rejected'].includes(quotation.status)) {
        quotation = (await client.query(`UPDATE supplier_quotations SET status = 'submitted', decision_reason = NULL, updated_at = NOW() WHERE id = $1 RETURNING *`, [quotation.id])).rows[0];
      }

      if (opp.acceptance_method === 'first_accept') {
        const res = await this.award(client, opp, quotation, null, 'First eligible acceptance');
        return { ...res, status: 'awarded', message: 'The job is yours. Open My jobs for the full details.' };
      }

      setImmediate(() => {
        this.notifications
          .notifyRoles({
            title: 'Supplier accepted an offer',
            body: `${sup.business_name} accepted ${opp.short_code}. Approval needed.`.slice(0, 220),
            category: 'dispatch',
            reference: opp.short_code,
            route: '/(admin)/dispatch'
          })
          .catch(() => undefined);
      });
      return { opportunityId: id, status: 'pending_approval', message: 'Accepted. An administrator must approve before the job is yours.' };
    });
  }

  async withdrawResponse(userId: string, id: string) {
    const sup = await this.supplierFor(this.db, userId);
    const r = await this.db.query(
      `UPDATE supplier_quotations SET status = 'withdrawn', updated_at = NOW()
       WHERE opportunity_id = $1 AND provider_id = $2 AND status IN ('submitted','revised') RETURNING id`,
      [id, sup.provider_id]
    );
    if (r.rows.length === 0) throw new ConflictException('You have no open response on this opportunity.');
    return { success: true };
  }

  // ===============================================================================================

  private async auditEvent(actorId: string | null, entityType: string, entityId: string, action: string, metadata: Record<string, unknown>) {
    await this.db
      .query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'operations',$2,$3,$4,$5)`,
        [actorId, entityType, entityId, action, JSON.stringify(metadata)]
      )
      .catch((e: any) => this.logger.warn(`audit failed: ${e.message}`));
  }
}
