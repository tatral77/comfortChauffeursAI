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
import { supplierRouteFor, supplierRoute } from '../common/routes';
import { percentOfPence } from '../common/money';
import {
  CreateGroupDto,
  UpdateGroupDto,
  UpdateMemberDto,
  PreferredChauffeurDto,
  PublishOpportunityDto,
  SubmitQuotationDto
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

    const hold = await db.query(`SELECT reason FROM supplier_account_holds WHERE provider_id = $1 AND released_at IS NULL`, [providerId]);
    if (hold.rows.length) reasons.push('Supplier account is on hold until its balance is settled');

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

  /** Every group an opportunity was published to (older ones only have the primary group_id). */
  private async groupsFor(db: Db, opp: { id: string; group_id?: string | null }): Promise<GroupRow[]> {
    const r = await db.query(`SELECT g.* FROM opportunity_groups og JOIN dispatch_groups g ON g.id = og.group_id WHERE og.opportunity_id = $1 ORDER BY g.name`, [opp.id]);
    if (r.rows.length) return r.rows;
    return opp.group_id ? [await this.groupOrThrow(db, opp.group_id)] : [];
  }

  /**
   * Can this supplier take a job published to these groups? It must be an approved member of at least one of them and eligible there.
   * The vehicles returned are the ones that fit any group it qualifies in, so a chauffeur with an E-Class and an S-Class sees both
   * on a job posted to both groups, and the job is still listed once.
   */
  private async eligibleAcross(db: Db, providerId: string, groups: GroupRow[]) {
    if (groups.length === 0) return { eligible: true, member: true, reasons: [] as string[], vehicles: null as any[] | null };
    const reasons: string[] = [];
    const vehicles = new Map<string, any>();
    let ok = false;
    let member = false;
    for (const g of groups) {
      const mem = await db.query(`SELECT status FROM dispatch_group_members WHERE group_id = $1 AND provider_id = $2`, [g.id, providerId]);
      if (mem.rows[0]?.status !== 'approved') { reasons.push(`Not approved for ${g.name}`); continue; }
      member = true;
      const e = await this.providerEligibility(db, providerId, g);
      if (!e.eligible) { reasons.push(...e.reasons); continue; }
      ok = true;
      for (const v of e.vehicles) vehicles.set(v.id, v);
    }
    return { eligible: ok, member, reasons: [...new Set(reasons)], vehicles: [...vehicles.values()] };
  }

  /**
   * Keeps an independent chauffeur's model-group memberships in step with their approved, active vehicles.
   * An approved vehicle of a model puts them in that model's group; they stay while any other vehicle of that model remains.
   * Only memberships made here are ever removed here: a decision by staff (suspended, removed, manually added) is left alone.
   */
  async reconcileProvider(providerId: string) {
    return this.reconcileMemberships(providerId);
  }

  /** Runs the same check for every independent chauffeur. One set-based pass, so it stays quick however many there are. */
  async reconcileAll() {
    return this.reconcileMemberships(null);
  }

  private async reconcileMemberships(providerId: string | null) {
    const N = (x: string) => `LOWER(REGEXP_REPLACE(COALESCE(${x}, ''), '[^a-zA-Z0-9]', '', 'g'))`;
    // Who has an approved, active, in-date vehicle that fits each model group (the same fit rule providerEligibility uses).
    const fit = `
      SELECT DISTINCT g.id AS group_id, p.id AS provider_id
      FROM dispatch_groups g
      JOIN providers p ON p.type = 'independent_chauffeur' AND p.status = 'active' AND ($1::uuid IS NULL OR p.id = $1::uuid)
      JOIN provider_resource_links l ON l.provider_id = p.id AND l.status = 'approved' AND l.vehicle_id IS NOT NULL
      JOIN physical_vehicles pv ON pv.id = l.vehicle_id
      LEFT JOIN vehicles v ON v.id = pv.marketing_vehicle_id
      WHERE g.is_active AND g.auto_membership AND g.vehicle_model IS NOT NULL
        AND pv.operating_status = 'active'
        AND pv.mot_expiry_date >= CURRENT_DATE AND pv.insurance_expiry_date >= CURRENT_DATE AND pv.phv_licence_expiry_date >= CURRENT_DATE
        AND (g.vehicle_category IS NULL OR ${N('v.category')} LIKE '%' || ${N('g.vehicle_category')} || '%')
        AND (g.vehicle_make IS NULL OR ${N('pv.make')} LIKE '%' || ${N('g.vehicle_make')} || '%')
        AND ${N('pv.model')} LIKE '%' || ${N('g.vehicle_model')} || '%'`;
    const added = await this.db.query(
      `WITH fit AS (${fit})
       INSERT INTO dispatch_group_members (group_id, provider_id, status, auto_managed, approved_at)
       SELECT group_id, provider_id, 'approved', TRUE, NOW() FROM fit
       ON CONFLICT (group_id, provider_id) DO UPDATE
         SET status = 'approved', suspended_reason = NULL, approved_at = NOW(), updated_at = NOW()
         WHERE dispatch_group_members.auto_managed AND dispatch_group_members.status <> 'approved'`,
      [providerId]
    );
    // Only memberships made here are ever taken away here; a staff decision (suspended, removed, added by hand) is left alone.
    const removed = await this.db.query(
      `WITH fit AS (${fit})
       UPDATE dispatch_group_members m SET status = 'removed', is_preferred = FALSE, suspended_reason = 'No approved, active vehicle of this model', updated_at = NOW()
       FROM dispatch_groups g
       WHERE g.id = m.group_id AND g.is_active AND g.auto_membership AND g.vehicle_model IS NOT NULL
         AND m.auto_managed AND m.status = 'approved' AND ($1::uuid IS NULL OR m.provider_id = $1::uuid)
         AND NOT EXISTS (SELECT 1 FROM fit WHERE fit.group_id = m.group_id AND fit.provider_id = m.provider_id)`,
      [providerId]
    );
    return { added: added.rowCount || 0, removed: removed.rowCount || 0 };
  }

  /** Marks a chauffeur as a favourite: they see jobs first, in every group where they have an eligible vehicle. */
  async setFavourite(providerId: string, favourite: boolean, actorId: string) {
    const r = await this.db.query(`UPDATE providers SET is_favourite = $2, updated_at = NOW() WHERE id = $1 RETURNING id, business_name, is_favourite`, [providerId, favourite]);
    if (r.rows.length === 0) throw new NotFoundException('Supplier not found.');
    await this.auditEvent(actorId, 'supplier', providerId, favourite ? 'supplier.favourite_set' : 'supplier.favourite_cleared', {});
    return r.rows[0];
  }

  private async supplierFor(db: Db, userId: string) {
    const res = await db.query(
      `SELECT pm.provider_id, pm.role AS member_role, p.type AS provider_type, p.status AS provider_status, p.business_name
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
    return res.rows[0] as { provider_id: string; provider_type: string; business_name: string; member_role: string };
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

  /** There is one group per vehicle model. Make and model are compared ignoring case and punctuation. */
  private async assertOneGroupPerModel(make: string | null | undefined, model: string | null | undefined, exceptId?: string) {
    if (!model) return;
    const key = norm(`${make || ''}${model}`);
    const rows = await this.db.query(`SELECT id, name, vehicle_make, vehicle_model FROM dispatch_groups WHERE vehicle_model IS NOT NULL`);
    const clash = rows.rows.find((g: any) => g.id !== exceptId && norm(`${g.vehicle_make || ''}${g.vehicle_model}`) === key);
    if (clash) throw new ConflictException(`There is already a group for this model: "${clash.name}". Each vehicle model has one group.`);
  }

  async createGroup(dto: CreateGroupDto) {
    await this.assertOneGroupPerModel(dto.vehicle_make, dto.vehicle_model);
    let slug = slugify(dto.name) || 'group';
    const clash = await this.db.query(`SELECT 1 FROM dispatch_groups WHERE slug = $1`, [slug]);
    if (clash.rows.length) slug = `${slug}-${randomBytes(2).toString('hex')}`;
    const r = await this.db.query(
      `INSERT INTO dispatch_groups (slug, name, description, vehicle_category, vehicle_make, vehicle_model, service_area, auto_membership, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [slug, dto.name.trim(), dto.description || null, dto.vehicle_category || null, dto.vehicle_make || null, dto.vehicle_model || null,
        dto.service_area || null, dto.auto_membership ?? true, dto.is_active ?? true]
    );
    // A group created later takes in the chauffeurs who already have an approved vehicle of that model.
    if (r.rows[0].vehicle_model && r.rows[0].auto_membership && r.rows[0].is_active) await this.reconcileAll();
    return r.rows[0];
  }

  /** The vehicle models in the catalogue, for the group dropdown. Models that already have a group are marked. */
  async catalogueModels() {
    const veh = await this.db.query(`SELECT DISTINCT display_name, category FROM vehicles ORDER BY display_name`);
    const groups = await this.db.query(`SELECT id, name, vehicle_make, vehicle_model FROM dispatch_groups WHERE vehicle_model IS NOT NULL`);
    return veh.rows.map((v: any) => {
      const key = norm(v.display_name);
      const g = groups.rows.find((x: any) => norm(`${x.vehicle_make || ''}${x.vehicle_model}`) === key || norm(x.vehicle_model) === key);
      // "Mercedes-Benz E-Class" -> make "Mercedes-Benz", model "E-Class". Staff can still correct them after choosing.
      const parts = String(v.display_name).trim().split(/\s+/);
      return { name: v.display_name, category: v.category, make: parts.length > 1 ? parts[0] : null, model: parts.length > 1 ? parts.slice(1).join(' ') : parts[0], groupId: g?.id || null, groupName: g?.name || null };
    });
  }

  async updateGroup(id: string, dto: UpdateGroupDto) {
    const existing = await this.groupOrThrow(this.db, id);
    if (dto.vehicle_model !== undefined || dto.vehicle_make !== undefined) {
      await this.assertOneGroupPerModel(dto.vehicle_make ?? existing.vehicle_make, dto.vehicle_model ?? existing.vehicle_model, id);
    }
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
      `SELECT m.*, p.business_name, p.trading_name, p.type AS provider_type, p.status AS provider_status, p.is_favourite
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
    let fitting = groups.rows.filter((g: GroupRow) => this.fits(g, vehicle) && (g.vehicle_category || g.vehicle_make || g.vehicle_model));
    // Groups are made per vehicle model (Mercedes-Benz E-Class, S-Class...). A group for a whole type (Executive saloon, MPV)
    // is only a fallback when no model group fits this vehicle.
    const byModel = fitting.filter((g: GroupRow) => g.vehicle_model);
    if (byModel.length) fitting = byModel;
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

    // One or several model groups. With none chosen, the group that best fits the job's vehicle is used.
    const wanted = [...new Set([...(dto.group_ids || []), ...(dto.group_id ? [dto.group_id] : [])])];
    const groups: GroupRow[] = [];
    for (const gid of wanted) groups.push(await this.groupOrThrow(this.db, gid));
    if (groups.length === 0) {
      const best = await this.bestGroupForJob(job);
      if (best) groups.push(best);
    }
    if (groups.length === 0) throw new BadRequestException('No dispatch group fits this vehicle. Choose a group or create one first.');
    const off = groups.find((g: any) => !g.is_active);
    if (off) throw new BadRequestException(`The dispatch group "${(off as any).name}" is switched off.`);
    const group = groups[0];
    const groupNames = groups.map((g: any) => g.name).join(' / ');

    // Memberships follow approved vehicles, so bring them up to date before choosing who is told.
    await this.reconcileAll();

    // A chauffeur in several of the chosen groups is one recipient: the job is listed once.
    const byProvider = new Map<string, { providerId: string; preferred: boolean; rank: number }>();
    for (const g of groups) {
      const members = await this.db.query(
        `SELECT m.provider_id, m.is_preferred, m.preference_rank, p.is_favourite FROM dispatch_group_members m JOIN providers p ON p.id = m.provider_id
         WHERE m.group_id = $1 AND m.status = 'approved'`,
        [g.id]
      );
      for (const m of members.rows) {
        const e = await this.providerEligibility(this.db, m.provider_id, g);
        if (!e.eligible) continue;
        const prev = byProvider.get(m.provider_id);
        const preferred = !!(m.is_preferred || m.is_favourite);
        byProvider.set(m.provider_id, { providerId: m.provider_id, preferred: !!prev?.preferred || preferred, rank: Math.min(prev?.rank ?? 999, m.preference_rank ?? 999) });
      }
    }
    const recipients = [...byProvider.values()];
    if (recipients.length === 0) {
      throw new BadRequestException(`No approved, eligible supplier in "${groupNames}". Approve a supplier in the group first.`);
    }

    // Favourites and preferred suppliers get a head start of 30 minutes by default, counted from the server's publication time.
    const hasPreferred = recipients.some((r) => r.preferred);
    // The favourites head start is fixed at 30 minutes; a value sent by an older client is ignored.
    const inviteMinutes = hasPreferred ? 30 : 0;
    const openAt = new Date(Date.now() + inviteMinutes * 60000);
    if (inviteMinutes > 0 && openAt.getTime() >= effectiveDeadline.getTime()) {
      throw new BadRequestException('The preferred-supplier head start must end before the deadline.');
    }

    const summary = {
      bookingType: job.service_type,
      vehicle: { category: job.vehicle_category || null, name: job.vehicle_name || null, group: groupNames },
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
                                       preferred_invite_until, acceptance_method, customer_payment_collector, public_summary, created_by, short_code,
                                       include_congestion_charge, include_parking, include_tolls)
           VALUES ($1,$2,$3,'open',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
          [jobId, group.id, dto.mode, dto.offered_supplier_price_pence ?? null, dto.target_price_pence ?? null, effectiveDeadline.toISOString(),
            inviteMinutes > 0 ? openAt.toISOString() : null, method, dto.customer_payment_collector || 'company', JSON.stringify(summary), actorId, code,
            !!dto.include_congestion_charge, !!dto.include_parking, !!dto.include_tolls]
        );
      } catch (e: any) {
        if (e.code === '23505') throw new ConflictException('This job already has a live opportunity. Withdraw it before publishing again.');
        throw e;
      }
      opp = ins.rows[0];
      for (const g of groups) {
        await client.query(`INSERT INTO opportunity_groups (opportunity_id, group_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [opp.id, g.id]);
      }
      for (const r of recipients) {
        await client.query(
          `INSERT INTO opportunity_recipients (opportunity_id, provider_id, source, visible_from) VALUES ($1,$2,$3,$4)`,
          [opp.id, r.providerId, r.preferred ? 'preferred' : 'group', r.preferred ? new Date().toISOString() : openAt.toISOString()]
        );
      }
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'operations','opportunity',$2,'opportunity.published',$3)`,
        [actorId, opp.id, JSON.stringify({ jobId, mode: dto.mode, group: groupNames, includedCharges: { congestionCharge: !!dto.include_congestion_charge, parking: !!dto.include_parking, tolls: !!dto.include_tolls }, recipients: recipients.length, preferred: recipients.filter((r) => r.preferred).length, method })]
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

  /**
   * The vehicle on a job changed. If the job is posted to a group, move the posting to the group that fits the new vehicle:
   * suppliers outside the new group lose it (their responses are withdrawn), suppliers in it are offered it now.
   * Price, mode, deadline and how it is awarded stay as they were. With no fitting group, or nobody eligible in it,
   * the posting is withdrawn so nobody works from the old vehicle.
   */
  async moveToVehicleGroup(jobId: string, actorId: string | null) {
    const live = (await this.db.query(`SELECT * FROM opportunities WHERE job_id = $1 AND status IN ('draft','open') ORDER BY created_at DESC LIMIT 1`, [jobId])).rows[0];
    if (!live) return { moved: false as const };
    const job = (await this.db.query(
      `SELECT j.*, v.category AS vehicle_category, v.display_name AS vehicle_name FROM booking_jobs j LEFT JOIN vehicles v ON v.id = j.vehicle_id WHERE j.id = $1`, [jobId]
    )).rows[0];
    const group = await this.bestGroupForJob(job);

    const recipients: Array<{ providerId: string; preferred: boolean }> = [];
    if (group) {
      await this.reconcileAll();
      const members = await this.db.query(
        `SELECT m.provider_id, m.is_preferred, p.is_favourite FROM dispatch_group_members m JOIN providers p ON p.id = m.provider_id WHERE m.group_id = $1 AND m.status = 'approved'`, [group.id]
      );
      for (const m of members.rows) {
        const e = await this.providerEligibility(this.db, m.provider_id, group);
        if (e.eligible) recipients.push({ providerId: m.provider_id, preferred: m.is_preferred || m.is_favourite });
      }
    }
    if (!group || recipients.length === 0) {
      await this.withdraw(live.id, actorId || '', group
        ? `The vehicle changed and no eligible supplier is in "${group.name}". Publish it again when there is one.`
        : 'The vehicle changed and no dispatch group fits the new vehicle. Publish it again once one does.');
      return { moved: false as const, withdrawn: true as const, group: group?.name || null };
    }

    const keep = recipients.map((r) => r.providerId);
    const client = await this.db.getClient();
    let added = 0, removed = 0;
    try {
      await client.query('BEGIN');
      const summary = { ...(live.public_summary || {}), vehicle: { category: job.vehicle_category || null, name: job.vehicle_name || null, group: group.name } };
      await client.query(`UPDATE opportunities SET group_id = $2, public_summary = $3, updated_at = NOW() WHERE id = $1`, [live.id, group.id, JSON.stringify(summary)]);
      await client.query(`DELETE FROM opportunity_groups WHERE opportunity_id = $1`, [live.id]);
      await client.query(`INSERT INTO opportunity_groups (opportunity_id, group_id) VALUES ($1,$2)`, [live.id, group.id]);
      // Suppliers outside the new group no longer see it and their responses end.
      await client.query(
        `UPDATE supplier_quotations SET status = 'withdrawn', updated_at = NOW()
         WHERE opportunity_id = $1 AND status IN ('submitted','revised') AND provider_id <> ALL($2::uuid[])`, [live.id, keep]
      );
      removed = (await client.query(`DELETE FROM opportunity_recipients WHERE opportunity_id = $1 AND provider_id <> ALL($2::uuid[])`, [live.id, keep])).rowCount || 0;
      for (const r of recipients) {
        const ins = await client.query(
          `INSERT INTO opportunity_recipients (opportunity_id, provider_id, source, visible_from) VALUES ($1,$2,$3,NOW()) ON CONFLICT (opportunity_id, provider_id) DO NOTHING RETURNING id`,
          [live.id, r.providerId, r.preferred ? 'preferred' : 'group']
        );
        added += ins.rows.length;
      }
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'operations','opportunity',$2,'opportunity.moved_group',$3)`,
        [actorId, live.id, JSON.stringify({ jobId, fromGroupId: live.group_id, toGroup: group.name, added, removed })]
      );
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
    await this.notifyVisibleRecipients(live.id);
    return { moved: true as const, group: group.name, added, removed };
  }

  /** Sends a notification to every recipient whose window has opened and who has not been told yet. */
  async notifyVisibleRecipients(opportunityId?: string): Promise<number> {
    const rows = await this.db.query(
      `SELECT r.id, r.provider_id, pr.type AS provider_type, o.id AS opportunity_id, o.short_code, o.mode, o.offered_supplier_price_pence, o.public_summary
       FROM opportunity_recipients r JOIN opportunities o ON o.id = r.opportunity_id JOIN providers pr ON pr.id = r.provider_id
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
          route: supplierRouteFor(r.provider_type),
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
    const revisions = await this.db.query(
      `SELECT r.quotation_id, r.revision, r.total_price_pence, r.snapshot, r.created_at FROM supplier_quotation_revisions r
       JOIN supplier_quotations q ON q.id = r.quotation_id WHERE q.opportunity_id = $1 ORDER BY r.quotation_id, r.revision`,
      [id]
    );
    const groups = await this.groupsFor(this.db, o.rows[0]);
    // Each application shows the published rate beside the rate the chauffeur asks for, and the vehicle they chose.
    const applicants = [];
    for (const q of quotations.rows) {
      const veh = q.proposed_vehicle_id
        ? (await this.db.query(`SELECT registration_plate, make, model FROM physical_vehicles WHERE id = $1`, [q.proposed_vehicle_id])).rows[0]
        : null;
      applicants.push({ ...q, published_rate_pence: o.rows[0].offered_supplier_price_pence ?? null, requested_rate_pence: q.total_price_pence, vehicle: veh });
    }
    return {
      ...o.rows[0],
      groups: groups.map((g: any) => ({ id: g.id, name: g.name })),
      included_charges: { congestionCharge: !!o.rows[0].include_congestion_charge, parking: !!o.rows[0].include_parking, tolls: !!o.rows[0].include_tolls },
      recipients: recipients.rows, quotations: applicants, revisions: revisions.rows
    };
  }

  /** Administrator approves a supplier's acceptance (fixed rate) and awards the job. */
  async approve(opportunityId: string, actorId: string, dto: { quotation_id?: string; reason?: string; agreed_rate_pence?: number }) {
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
      let quote = q.rows[0];
      const reason = (dto.reason || '').trim();
      // A priced quotation or a counter offer is a judgement call between suppliers: the reason is recorded so it can be explained later.
      if ((opp.mode !== 'fixed_rate' || quote.is_counter) && reason.length < 5) {
        throw new BadRequestException('Say why this quotation was chosen (at least 5 characters).');
      }
      if (quote.expires_at && new Date(quote.expires_at) <= new Date()) {
        throw new ConflictException('That quotation has expired. Ask the supplier to revise it.');
      }
      const groups = await this.groupsFor(client, opp);
      if (groups.length) {
        const e = await this.eligibleAcross(client, quote.provider_id, groups);
        if (!e.eligible) throw new BadRequestException(`That supplier is no longer eligible: ${e.reasons.join('; ')}.`);
        if (quote.proposed_vehicle_id && !(e.vehicles || []).some((v: any) => v.id === quote.proposed_vehicle_id)) {
          throw new BadRequestException('The proposed vehicle is no longer approved or in date for this group.');
        }
      }
      // The administrator confirms the rate. A different figure from the application is recorded as a new revision of it,
      // and that confirmed rate is what the chauffeur is paid and what settlement is based on.
      if (dto.agreed_rate_pence != null && dto.agreed_rate_pence !== Number(quote.total_price_pence)) {
        if (!Number.isSafeInteger(dto.agreed_rate_pence) || dto.agreed_rate_pence <= 0) throw new BadRequestException('The agreed rate must be a whole number of pence above zero.');
        if (reason.length < 5) throw new BadRequestException('Say why the agreed rate differs from the application (at least 5 characters).');
        quote = (await client.query(
          `UPDATE supplier_quotations SET current_revision = current_revision + 1, net_price_pence = $2, vat_pence = 0, total_price_pence = $2, updated_at = NOW() WHERE id = $1 RETURNING *`,
          [quote.id, dto.agreed_rate_pence]
        )).rows[0];
        await client.query(
          `INSERT INTO supplier_quotation_revisions (quotation_id, revision, total_price_pence, snapshot, changed_by) VALUES ($1,$2,$3,$4,$5)`,
          [quote.id, quote.current_revision, dto.agreed_rate_pence, JSON.stringify({ agreedByStaff: true, reason }), actorId]
        );
      }
      await this.assertResourcesFree(client, opp.job_id, quote);
      return this.award(client, opp, quote, actorId, reason || 'Approved by administrator');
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
    // The agreed supplier price and terms are stored on the job in their own fields. The customer fare is never touched.
    const terms = {
      opportunityId: opp.id,
      mode: opp.mode,
      quotationId: quotation.id,
      revision: quotation.current_revision,
      netPricePence: quotation.net_price_pence,
      vatPence: quotation.vat_pence,
      totalPricePence: quotation.total_price_pence,
      vatStatus: quotation.vat_status,
      includedWaitingMinutes: quotation.included_waiting_minutes,
      includedDistanceOrHours: quotation.included_distance_or_hours,
      additionalChargeConditions: quotation.additional_charge_conditions,
      customerPaymentCollector: opp.customer_payment_collector,
      // Fixed with the agreement: the rate the chauffeur is paid, the rate that was published, and what the rate already covers.
      agreedRatePence: quotation.total_price_pence,
      publishedRatePence: opp.offered_supplier_price_pence ?? null,
      wasCounterOffer: !!quotation.is_counter,
      includedCharges: { congestionCharge: !!opp.include_congestion_charge, parking: !!opp.include_parking, tolls: !!opp.include_tolls },
      proposedVehicleId: quotation.proposed_vehicle_id,
      proposedChauffeurId: quotation.proposed_chauffeur_id
    };
    // Supplier awarded, driver pending: a company without a named driver must nominate one before this time.
    let nominationDue: string | null = null;
    if (commitment === 'awaiting_named_resources') {
      const st = await client.query(`SELECT value FROM business_settings WHERE key = 'dispatch'`);
      const mins = Number(st.rows[0]?.value?.nominationMinutesBeforePickup ?? 240);
      const pickup = await client.query(`SELECT pickup_at FROM booking_jobs WHERE id = $1`, [opp.job_id]);
      const byPolicy = new Date(new Date(pickup.rows[0].pickup_at).getTime() - mins * 60000).getTime();
      nominationDue = new Date(Math.max(byPolicy, Date.now() + 30 * 60000)).toISOString();
    }
    // This UPDATE fires the closing trigger: opportunity -> awarded, other responses rejected, "Assigned" cards scheduled.
    await client.query(
      `UPDATE booking_jobs SET assigned_provider_id = $1, provider_commitment_status = $2,
              agreed_supplier_price_pence = $4, agreed_terms = $5, nomination_due_at = $6, nomination_alerted_at = NULL
       WHERE id = $3`,
      [quotation.provider_id, commitment, opp.job_id, quotation.total_price_pence, JSON.stringify(terms), nominationDue]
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
    const winnerRoute = await supplierRoute(client, quotation.provider_id, '/jobs');
    const job = await client.query(`SELECT j.pickup_at, j.booking_id, b.public_reference FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id WHERE j.id = $1`, [opp.job_id]);
    // Notifications are sent after commit by the caller's microtask; they never block or fail the award.
    const losers = await client.query(
      `SELECT DISTINCT pm.user_id, pr.type AS provider_type FROM supplier_quotations q JOIN provider_memberships pm ON pm.provider_id = q.provider_id AND pm.status = 'active' JOIN providers pr ON pr.id = q.provider_id
       WHERE q.opportunity_id = $1 AND q.status = 'rejected' AND q.provider_id <> $2`,
      [opp.id, quotation.provider_id]
    );
    setImmediate(() => {
      // Unsuccessful suppliers are told, without the winner or any price.
      for (const u of losers.rows) {
        this.notifications
          .createNotification({
            userId: u.user_id,
            title: 'Quotation not selected',
            body: `${opp.short_code}: another supplier was chosen for this job. Thank you for quoting.`.slice(0, 220),
            category: 'dispatch',
            reference: opp.short_code,
            route: supplierRouteFor(u.provider_type)
          })
          .catch(() => undefined);
      }
      for (const u of winnerUsers.rows) {
        this.notifications
          .createNotification({
            userId: u.user_id,
            title: 'Job awarded to you',
            body: `${job.rows[0]?.public_reference}: you have the job.${nominationDue ? ' Please name your driver and vehicle before ' + new Date(nominationDue).toLocaleString('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) + '.' : ''} Open My jobs for the full details.`.slice(0, 220),
            category: 'dispatch',
            reference: job.rows[0]?.public_reference,
            route: winnerRoute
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
    return { opportunityId: opp.id, jobId: opp.job_id, status: 'awarded', providerId: quotation.provider_id, commitmentStatus: commitment, driverPending: commitment === 'awaiting_named_resources', nominationDueAt: nominationDue };
  }

  /** Accepting or quoting commits the whole company: only its coordinator may do that (a company driver may look). */
  private mustCommit(sup: { provider_type: string; member_role: string }) {
    if (sup.provider_type === 'company' && sup.member_role !== 'coordinator') {
      throw new ForbiddenException('Only your company coordinator can accept jobs or send quotations for the company.');
    }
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
      includedCharges: { congestionCharge: !!o.include_congestion_charge, parking: !!o.include_parking, tolls: !!o.include_tolls },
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
    // A vehicle approved or removed since the last visit changes which model groups this chauffeur is in.
    await this.reconcileProvider(sup.provider_id).catch(() => undefined);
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
    return this.redacted(o, { myResponse: o.my_response || null, myQuotation: await this.myQuotation(sup.provider_id, id) });
  }

  /** The supplier's own quotation with its revision history. Never anyone else's. */
  private async myQuotation(providerId: string, opportunityId: string) {
    const q = await this.db.query(`SELECT * FROM supplier_quotations WHERE opportunity_id = $1 AND provider_id = $2`, [opportunityId, providerId]);
    if (q.rows.length === 0) return null;
    const revs = await this.db.query(`SELECT revision, total_price_pence, snapshot, created_at FROM supplier_quotation_revisions WHERE quotation_id = $1 ORDER BY revision DESC`, [q.rows[0].id]);
    const r = q.rows[0];
    return {
      status: r.status, revision: r.current_revision, netPricePence: r.net_price_pence, vatPence: r.vat_pence, totalPricePence: r.total_price_pence,
      vatStatus: r.vat_status, proposedVehicleId: r.proposed_vehicle_id, proposedChauffeurId: r.proposed_chauffeur_id,
      availabilityConfirmed: r.availability_confirmed, includedWaitingMinutes: r.included_waiting_minutes,
      includedDistanceOrHours: r.included_distance_or_hours, additionalChargeConditions: r.additional_charge_conditions,
      notes: r.notes, expiresAt: r.expires_at, revisions: revs.rows
    };
  }

  /** Vehicles and chauffeurs a supplier may propose for one opportunity. */
  async supplierOptions(userId: string, id: string) {
    const sup = await this.supplierFor(this.db, userId);
    const o = await this.db.query(
      `SELECT o.*, r.visible_from FROM opportunities o JOIN opportunity_recipients r ON r.opportunity_id = o.id AND r.provider_id = $2 WHERE o.id = $1`,
      [id, sup.provider_id]
    );
    if (o.rows.length === 0 || new Date(o.rows[0].visible_from) > new Date()) throw new NotFoundException('Opportunity not found.');
    const groups = await this.groupsFor(this.db, o.rows[0]);
    const vehicles = groups.length
      ? ((await this.eligibleAcross(this.db, sup.provider_id, groups)).vehicles || [])
      : (await this.db.query(`SELECT pv.id, pv.registration_plate, pv.make, pv.model FROM provider_resource_links l JOIN physical_vehicles pv ON pv.id = l.vehicle_id WHERE l.provider_id = $1 AND l.status = 'approved'`, [sup.provider_id])).rows;
    const chauffeurs = await this.db.query(
      `SELECT c.id, c.callsign, c.full_name FROM provider_resource_links l JOIN chauffeurs c ON c.id = l.chauffeur_id
       WHERE l.provider_id = $1 AND l.status = 'approved' AND c.employment_status = 'active'`,
      [sup.provider_id]
    );
    return {
      vehicles: vehicles.map((v: any) => ({ id: v.id, registration: v.registration_plate, make: v.make, model: v.model })),
      chauffeurs: chauffeurs.rows.map((c: any) => ({ id: c.id, callsign: c.callsign, name: c.full_name })),
      vatRatePercent: 20
    };
  }

  /** A supplier submits or revises a priced quotation. Revisions are kept; nothing is overwritten without a record. */
  async submitQuotation(userId: string, id: string, dto: SubmitQuotationDto) {
    const sup = await this.supplierFor(this.db, userId);
    this.mustCommit(sup);
    if (!dto.availability_confirmed) throw new BadRequestException('Confirm that you are available for the job before quoting.');
    if (!Number.isSafeInteger(dto.net_price_pence) || dto.net_price_pence <= 0) throw new BadRequestException('Enter the price in whole pence.');
    // VAT is calculated here, in whole pence, so every quotation is comparable on the same VAT-inclusive total.
    const vatPence = dto.vat_status === 'registered' ? percentOfPence(dto.net_price_pence, 2000) : 0;
    const total = dto.net_price_pence + vatPence;
    let expires: Date | null = null;
    if (dto.expires_at) {
      expires = new Date(dto.expires_at);
      if (Number.isNaN(expires.getTime()) || expires.getTime() <= Date.now()) throw new BadRequestException('The quotation expiry must be in the future.');
    }
    return this.db.transaction(async (client) => {
      const o0 = await client.query(`SELECT job_id FROM opportunities WHERE id = $1`, [id]);
      if (o0.rows.length === 0) throw new NotFoundException('Opportunity not found.');
      const jobLock = await client.query(`SELECT id, assigned_status, assigned_provider_id, is_cancelled FROM booking_jobs WHERE id = $1 FOR UPDATE`, [o0.rows[0].job_id]);
      const opp = (await client.query(`SELECT * FROM opportunities WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      const rec = await client.query(`SELECT visible_from FROM opportunity_recipients WHERE opportunity_id = $1 AND provider_id = $2`, [id, sup.provider_id]);
      if (rec.rows.length === 0 || new Date(rec.rows[0].visible_from) > new Date()) throw new NotFoundException('Opportunity not found.');
      const gone = () => new ConflictException('This job is no longer available. It has been assigned, withdrawn or has closed.');
      const job = jobLock.rows[0];
      if (opp.status !== 'open' || (opp.quotation_deadline && new Date(opp.quotation_deadline) <= new Date())) throw gone();
      if (job.assigned_status === 'assigned' || job.assigned_provider_id || job.is_cancelled) throw gone();
      // On a fixed-rate job a different price is a counter offer; the administrator decides whether to agree it.
      const groups = await this.groupsFor(client, opp);
      let eligibleVehicles: any[] = [];
      if (groups.length) {
        const e = await this.eligibleAcross(client, sup.provider_id, groups);
        if (!e.eligible) throw e.member ? new BadRequestException(`You are not eligible for this job: ${e.reasons.join('; ')}.`) : new ForbiddenException('Your account is not approved for this group.');
        eligibleVehicles = e.vehicles || [];
      }
      const group = groups.length ? groups[0] : null;
      if (dto.proposed_vehicle_id) {
        const ok = group
          ? eligibleVehicles.some((v: any) => v.id === dto.proposed_vehicle_id)
          : (await client.query(`SELECT 1 FROM provider_resource_links WHERE provider_id = $1 AND vehicle_id = $2 AND status = 'approved'`, [sup.provider_id, dto.proposed_vehicle_id])).rows.length > 0;
        if (!ok) throw new BadRequestException('That vehicle is not one of your approved vehicles for this job.');
      }
      if (dto.proposed_chauffeur_id) {
        const ok = await client.query(
          `SELECT 1 FROM provider_resource_links l JOIN chauffeurs c ON c.id = l.chauffeur_id
           WHERE l.provider_id = $1 AND l.chauffeur_id = $2 AND l.status = 'approved' AND c.employment_status = 'active'`,
          [sup.provider_id, dto.proposed_chauffeur_id]
        );
        if (ok.rows.length === 0) throw new BadRequestException('That chauffeur is not one of your approved chauffeurs.');
      }
      await this.assertResourcesFree(client, opp.job_id, { proposed_vehicle_id: dto.proposed_vehicle_id, proposed_chauffeur_id: dto.proposed_chauffeur_id });

      const existing = await client.query(`SELECT * FROM supplier_quotations WHERE opportunity_id = $1 AND provider_id = $2 FOR UPDATE`, [id, sup.provider_id]);
      const cols = [dto.net_price_pence, vatPence, total, dto.vat_status, dto.proposed_vehicle_id || null, dto.proposed_chauffeur_id || null, true,
        dto.included_waiting_minutes ?? null, dto.included_distance_or_hours || null, dto.additional_charge_conditions || null, dto.notes || null, expires ? expires.toISOString() : null,
        opp.mode === 'fixed_rate' && total !== Number(opp.offered_supplier_price_pence), opp.mode === 'fixed_rate' ? opp.offered_supplier_price_pence : null];
      let quote: any;
      let created = false;
      if (existing.rows.length === 0) {
        quote = (await client.query(
          `INSERT INTO supplier_quotations (opportunity_id, provider_id, status, current_revision, net_price_pence, vat_pence, total_price_pence, vat_status,
             proposed_vehicle_id, proposed_chauffeur_id, availability_confirmed, included_waiting_minutes, included_distance_or_hours,
             additional_charge_conditions, notes, expires_at, is_counter, published_rate_pence)
           VALUES ($1,$2,'submitted',1,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
          [id, sup.provider_id, ...cols]
        )).rows[0];
        created = true;
      } else {
        const cur = existing.rows[0];
        if (cur.status === 'accepted') throw new ConflictException('This quotation has already been accepted.');
        // Revising (or re-quoting after withdrawing) keeps every earlier version.
        quote = (await client.query(
          `UPDATE supplier_quotations SET status = 'revised', current_revision = current_revision + 1, net_price_pence = $3, vat_pence = $4, total_price_pence = $5,
             vat_status = $6, proposed_vehicle_id = $7, proposed_chauffeur_id = $8, availability_confirmed = $9, included_waiting_minutes = $10,
             included_distance_or_hours = $11, additional_charge_conditions = $12, notes = $13, expires_at = $14, is_counter = $15, published_rate_pence = $16, decision_reason = NULL,
             decided_by = NULL, decided_at = NULL, updated_at = NOW()
           WHERE opportunity_id = $1 AND provider_id = $2 RETURNING *`,
          [id, sup.provider_id, ...cols]
        )).rows[0];
      }
      await client.query(
        `INSERT INTO supplier_quotation_revisions (quotation_id, revision, total_price_pence, snapshot, changed_by) VALUES ($1,$2,$3,$4,$5)`,
        [quote.id, quote.current_revision, total, JSON.stringify({ ...dto, vat_pence: vatPence, total_price_pence: total }), userId]
      );
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'supplier','opportunity',$2,$3,$4)`,
        [userId, id, created ? 'quotation.submitted' : 'quotation.revised', JSON.stringify({ providerId: sup.provider_id, revision: quote.current_revision, totalPence: total })]
      );
      setImmediate(() => {
        this.notifications
          .notifyRoles({
            title: created ? 'New supplier quotation' : 'Supplier revised a quotation',
            body: `${sup.business_name} quoted £${(total / 100).toFixed(2)} (incl. VAT) on ${opp.short_code}.`.slice(0, 220),
            category: 'dispatch',
            reference: opp.short_code,
            route: '/(admin)/dispatch'
          })
          .catch(() => undefined);
      });
      return { opportunityId: id, status: quote.status, revision: quote.current_revision, netPricePence: dto.net_price_pence, vatPence, totalPricePence: total, expiresAt: quote.expires_at };
    });
  }

  /** The proposed vehicle and chauffeur must be free for the job window (with the usual travel buffers). */
  private async assertResourcesFree(client: Db, jobId: string, quote: { proposed_vehicle_id?: string | null; proposed_chauffeur_id?: string | null }) {
    if (!quote.proposed_vehicle_id && !quote.proposed_chauffeur_id) return;
    const j = (await client.query(`SELECT pickup_at, requested_dropoff_at FROM booking_jobs WHERE id = $1`, [jobId])).rows[0];
    const st = await client.query(`SELECT value FROM business_settings WHERE key = 'dispatch'`);
    const before = Number(st.rows[0]?.value?.bufferBeforeMinutes ?? 45), after = Number(st.rows[0]?.value?.bufferAfterMinutes ?? 45);
    const start = new Date(new Date(j.pickup_at).getTime() - before * 60000).toISOString();
    const end = new Date(new Date(j.requested_dropoff_at).getTime() + after * 60000).toISOString();
    for (const [type, rid] of [['vehicle', quote.proposed_vehicle_id], ['chauffeur', quote.proposed_chauffeur_id]] as const) {
      if (!rid) continue;
      const busy = await client.query(
        `SELECT 1 FROM resource_reservations WHERE resource_type = $1 AND resource_id = $2 AND status IN ('hold','committed','overridden')
           AND (expires_at IS NULL OR expires_at > NOW()) AND job_id <> $5 AND start_time < $4 AND end_time > $3 LIMIT 1`,
        [type, rid, start, end, jobId]
      );
      if (busy.rows.length) throw new ConflictException(`The proposed ${type} is already booked at that time.`);
      const blocked = await client.query(
        `SELECT 1 FROM resource_blocks WHERE resource_type = $1 AND resource_id = $2 AND start_time < $4 AND end_time > $3 LIMIT 1`,
        [type, rid, start, end]
      );
      if (blocked.rows.length) throw new ConflictException(`The proposed ${type} is blocked (maintenance, leave or similar) at that time.`);
    }
  }

  /** Side-by-side view for staff. It never recommends or picks anything: the administrator chooses. */
  async compare(opportunityId: string) {
    const o = await this.db.query(
      `SELECT o.*, j.passengers, j.large_suitcases, j.pickup_at, j.requested_dropoff_at, g.name AS group_name
       FROM opportunities o JOIN booking_jobs j ON j.id = o.job_id LEFT JOIN dispatch_groups g ON g.id = o.group_id WHERE o.id = $1`,
      [opportunityId]
    );
    if (o.rows.length === 0) throw new NotFoundException('Opportunity not found.');
    const opp = o.rows[0];
    const group = opp.group_id ? await this.groupOrThrow(this.db, opp.group_id) : null;
    const quotes = await this.db.query(
      `SELECT q.*, p.business_name, p.type AS provider_type FROM supplier_quotations q JOIN providers p ON p.id = q.provider_id
       WHERE q.opportunity_id = $1 ORDER BY q.total_price_pence ASC, q.created_at ASC`,
      [opportunityId]
    );
    const rows = [];
    for (const q of quotes.rows) {
      const mem = group ? (await this.db.query(`SELECT is_preferred, preference_rank, status FROM dispatch_group_members WHERE group_id = $1 AND provider_id = $2`, [group.id, q.provider_id])).rows[0] : null;
      const fav = (await this.db.query(`SELECT is_favourite FROM providers WHERE id = $1`, [q.provider_id])).rows[0]?.is_favourite;
      const rating = (await this.db.query(
        `SELECT COUNT(*)::int n, ROUND(AVG(rating)::numeric, 2) avg FROM customer_reviews WHERE provider_id = $1 AND status IN ('published', 'reported')`, [q.provider_id])).rows[0];
      const stats = (await this.db.query(
        `SELECT COUNT(*) FILTER (WHERE service_status = 'completed')::int completed,
                COUNT(*) FILTER (WHERE is_cancelled)::int cancelled,
                COUNT(*)::int total
         FROM booking_jobs WHERE assigned_provider_id = $1`, [q.provider_id])).rows[0];
      const dropped = (await this.db.query(
        `SELECT COUNT(*)::int n FROM assignment_history ah JOIN booking_jobs j ON j.id = ah.job_id
         WHERE j.assigned_provider_id = $1 AND ah.action IN ('declined','timed_out')`, [q.provider_id])).rows[0];
      // A job handed back leaves no assignment on the supplier, so it is counted from the audit trail instead.
      const handedBack = (await this.db.query(
        `SELECT COUNT(*)::int n FROM audit_events WHERE action = 'supplier.handed_back' AND metadata->>'providerId' = $1::text AND created_at > NOW() - interval '12 months'`, [q.provider_id])).rows[0];
      let vehicle: any = null;
      if (q.proposed_vehicle_id) {
        const v = (await this.db.query(
          `SELECT pv.registration_plate, pv.make, pv.model, pv.seating_capacity, pv.large_luggage_capacity, vv.category
           FROM physical_vehicles pv LEFT JOIN vehicles vv ON vv.id = pv.marketing_vehicle_id WHERE pv.id = $1`, [q.proposed_vehicle_id])).rows[0];
        if (v) {
          vehicle = {
            registration: v.registration_plate, name: `${v.make} ${v.model}`, category: v.category, seats: v.seating_capacity, largeBags: v.large_luggage_capacity,
            fitsPassengers: v.seating_capacity >= opp.passengers,
            fitsLuggage: v.large_luggage_capacity == null ? null : v.large_luggage_capacity >= (opp.large_suitcases || 0),
            fitsGroup: group ? this.fits(group, { category: v.category, make: v.make, model: v.model }) : null
          };
        }
      }
      let calendarFree: boolean | null = null;
      if (q.proposed_vehicle_id || q.proposed_chauffeur_id) {
        try { await this.assertResourcesFree(this.db, opp.job_id, q); calendarFree = true; } catch { calendarFree = false; }
      }
      const expired = !!q.expires_at && new Date(q.expires_at) <= new Date();
      rows.push({
        quotationId: q.id,
        providerId: q.provider_id,
        supplier: q.business_name,
        supplierType: q.provider_type,
        status: q.status,
        revision: q.current_revision,
        netPricePence: q.net_price_pence,
        vatPence: q.vat_pence,
        totalPricePence: q.total_price_pence,
        isCounter: !!q.is_counter,
        publishedRatePence: q.published_rate_pence ?? opp.offered_supplier_price_pence ?? null,
        vatStatus: q.vat_status,
        vatNote: q.vat_status === 'unknown' ? 'VAT status not declared: the total is taken as final' : q.vat_status === 'registered' ? 'VAT added at 20%' : 'Not VAT registered, no VAT',
        differenceFromTargetPence: opp.target_price_pence != null ? q.total_price_pence - opp.target_price_pence : null,
        preferred: !!(mem?.is_preferred || fav),
        preferenceRank: mem?.preference_rank ?? null,
        availabilityConfirmed: q.availability_confirmed,
        calendarFree,
        vehicle,
        proposedChauffeur: !!q.proposed_chauffeur_id,
        rating: rating.n ? { average: Number(rating.avg), reviews: rating.n } : { average: null, reviews: 0 },
        completedJobs: stats.completed,
        cancelledJobs: stats.cancelled,
        declinedOrMissed: dropped.n,
        handedBackJobs: handedBack.n,
        conditions: {
          includedWaitingMinutes: q.included_waiting_minutes,
          includedDistanceOrHours: q.included_distance_or_hours,
          additionalChargeConditions: q.additional_charge_conditions,
          notes: q.notes
        },
        expiresAt: q.expires_at,
        expired,
        decisionReason: q.decision_reason,
        canAward: opp.status === 'open' && ['submitted', 'revised'].includes(q.status) && !expired
      });
    }
    const active = rows.filter((r) => ['submitted', 'revised'].includes(r.status));
    const lowest = active.length ? Math.min(...active.map((r) => r.totalPricePence)) : null;
    return {
      opportunity: { id: opp.id, reference: opp.short_code, mode: opp.mode, status: opp.status, group: opp.group_name, offeredPricePence: opp.offered_supplier_price_pence, targetPricePence: opp.target_price_pence, deadline: opp.quotation_deadline, passengers: opp.passengers },
      note: 'Prices are VAT-inclusive totals. The cheapest quotation is not chosen for you; pick the best overall and record why.',
      lowestTotalPence: lowest,
      quotations: rows.map((r) => ({ ...r, isLowest: lowest != null && ['submitted', 'revised'].includes(r.status) && r.totalPricePence === lowest }))
    };
  }

  /** Alerts staff once when a company that won a job has not named its driver by the deadline. */
  async flagOverdueNominations(): Promise<number> {
    const due = await this.db.query(
      `UPDATE booking_jobs SET nomination_alerted_at = NOW()
       WHERE nomination_due_at IS NOT NULL AND nomination_due_at < NOW() AND nomination_alerted_at IS NULL
         AND provider_commitment_status = 'awaiting_named_resources' AND assigned_provider_id IS NOT NULL AND NOT is_cancelled
       RETURNING id, booking_id, assigned_provider_id`
    );
    for (const j of due.rows) {
      const ref = await this.db.query(`SELECT public_reference FROM bookings WHERE id = $1`, [j.booking_id]);
      const prov = await this.db.query(`SELECT business_name FROM providers WHERE id = $1`, [j.assigned_provider_id]);
      await this.db.query(
        `INSERT INTO operational_tasks (task_type, reference_id, title, description, status)
         VALUES ('driver_nomination_overdue', $1, $2, $3, 'open')`,
        [j.id, `Driver not named: ${ref.rows[0]?.public_reference}`, `${prov.rows[0]?.business_name} won this job but has not named a driver and vehicle. Contact them or reassign.`]
      );
      this.notifications
        .notifyRoles({
          title: 'Supplier has not named a driver',
          body: `${ref.rows[0]?.public_reference}: ${prov.rows[0]?.business_name} has not nominated a driver yet.`.slice(0, 220),
          category: 'alert',
          reference: ref.rows[0]?.public_reference,
          route: `/(admin)/booking/${j.booking_id}`
        })
        .catch(() => undefined);
      const users = await this.db.query(`SELECT user_id FROM provider_memberships WHERE provider_id = $1 AND status = 'active'`, [j.assigned_provider_id]);
      for (const u of users.rows) {
        await this.notifications.createNotification({
          userId: u.user_id,
          title: 'Name your driver now',
          body: `${ref.rows[0]?.public_reference}: the deadline to name a driver and vehicle has passed.`.slice(0, 220),
          category: 'alert',
          reference: ref.rows[0]?.public_reference,
          route: supplierRouteFor('company', '/jobs')
        });
      }
    }
    return due.rows.length;
  }

  /** A supplier accepts a fixed-rate opportunity. Needs a live connection: nothing is queued for later. */
  async acceptAsSupplier(userId: string, id: string, vehicleId?: string) {
    const sup = await this.supplierFor(this.db, userId);
    this.mustCommit(sup);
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

      const groups = await this.groupsFor(client, opp);
      let eligibleVehicles: any[] = [];
      if (groups.length) {
        const e = await this.eligibleAcross(client, sup.provider_id, groups);
        if (!e.eligible) throw e.member ? new BadRequestException(`You are not eligible for this job: ${e.reasons.join('; ')}.`) : new ForbiddenException('Your account is not approved for this group.');
        eligibleVehicles = e.vehicles || [];
      }
      // Applying names the vehicle to be driven. It must be one of the chauffeur's approved vehicles that fits the job.
      if (vehicleId) {
        const ok = groups.length
          ? eligibleVehicles.some((v: any) => v.id === vehicleId)
          : (await client.query(`SELECT 1 FROM provider_resource_links WHERE provider_id = $1 AND vehicle_id = $2 AND status = 'approved'`, [sup.provider_id, vehicleId])).rows.length > 0;
        if (!ok) throw new BadRequestException('That vehicle is not one of your approved vehicles for this job.');
        await this.assertResourcesFree(client, opp.job_id, { proposed_vehicle_id: vehicleId });
      }

      const price = opp.offered_supplier_price_pence;
      const existing = await client.query(`SELECT * FROM supplier_quotations WHERE opportunity_id = $1 AND provider_id = $2 FOR UPDATE`, [id, sup.provider_id]);
      let quotation = existing.rows[0];
      if (quotation && ['submitted', 'revised'].includes(quotation.status) && opp.acceptance_method === 'admin_approval') {
        // Taking the published rate after proposing another one replaces the counter offer.
        if (Number(quotation.total_price_pence) !== Number(price) || (vehicleId && quotation.proposed_vehicle_id !== vehicleId)) {
          quotation = (await client.query(
            `UPDATE supplier_quotations SET current_revision = current_revision + 1, net_price_pence = $2, vat_pence = 0, total_price_pence = $2, is_counter = FALSE,
                    published_rate_pence = $2, proposed_vehicle_id = COALESCE($3::uuid, proposed_vehicle_id), notes = 'Accepted the offered fixed rate', status = 'revised', updated_at = NOW()
             WHERE id = $1 RETURNING *`,
            [quotation.id, price, vehicleId || null]
          )).rows[0];
          await client.query(
            `INSERT INTO supplier_quotation_revisions (quotation_id, revision, total_price_pence, snapshot, changed_by) VALUES ($1,$2,$3,$4,$5)`,
            [quotation.id, quotation.current_revision, price, JSON.stringify({ acceptedPublishedRate: true }), userId]
          );
        }
        return { opportunityId: id, status: 'pending_approval', message: 'Your acceptance is waiting for approval.' };
      }
      if (!quotation) {
        quotation = (
          await client.query(
            `INSERT INTO supplier_quotations (opportunity_id, provider_id, status, net_price_pence, vat_pence, total_price_pence, vat_status, availability_confirmed, notes, proposed_vehicle_id, published_rate_pence)
             VALUES ($1,$2,'submitted',$3,0,$3,'unknown',TRUE,'Accepted the offered fixed rate',$4,$3) RETURNING *`,
            [id, sup.provider_id, price, vehicleId || null]
          )
        ).rows[0];
      } else if (['withdrawn', 'rejected'].includes(quotation.status)) {
        quotation = (await client.query(
          `UPDATE supplier_quotations SET status = 'submitted', decision_reason = NULL, net_price_pence = $2, vat_pence = 0, total_price_pence = $2, is_counter = FALSE,
                  proposed_vehicle_id = COALESCE($3::uuid, proposed_vehicle_id), updated_at = NOW() WHERE id = $1 RETURNING *`,
          [quotation.id, price, vehicleId || null]
        )).rows[0];
      }

      if (opp.acceptance_method === 'first_accept') {
        // Taking the job outright means taking the published rate, whatever was proposed before.
        if (Number(quotation.total_price_pence) !== Number(price)) {
          quotation = (await client.query(
            `UPDATE supplier_quotations SET current_revision = current_revision + 1, net_price_pence = $2, vat_pence = 0, total_price_pence = $2, is_counter = FALSE, updated_at = NOW() WHERE id = $1 RETURNING *`,
            [quotation.id, price]
          )).rows[0];
        }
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
