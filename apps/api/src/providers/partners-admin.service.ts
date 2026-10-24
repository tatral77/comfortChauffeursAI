import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { documentGaps, isoDate } from './partner-requirements';

export const PARTNER_STATUSES = ['active', 'suspended', 'inactive'] as const;
type PartnerStatus = (typeof PARTNER_STATUSES)[number];

/** Fields staff may edit on a partner, mapped to their columns. */
export const EDITABLE: Record<string, { column: string; max?: number; required?: boolean; date?: boolean }> = {
  businessName: { column: 'business_name', max: 255, required: true },
  tradingName: { column: 'trading_name', max: 255 },
  companyNumber: { column: 'company_number', max: 100 },
  vatNumber: { column: 'vat_number', max: 100 },
  contactName: { column: 'contact_name', max: 255, required: true },
  contactEmail: { column: 'contact_email', max: 255, required: true },
  contactPhone: { column: 'contact_phone', max: 50, required: true },
  addressLine1: { column: 'address_line1', max: 255, required: true },
  addressLine2: { column: 'address_line2', max: 255 },
  city: { column: 'city', max: 100, required: true },
  postcode: { column: 'postcode', max: 20, required: true },
  tflOperatorLicenceNumber: { column: 'tfl_operator_licence_number', max: 100 },
  tflOperatorLicenceExpiry: { column: 'tfl_operator_licence_expiry', date: true }
};

/**
 * Checks the submitted fields against EDITABLE and returns only those that really change the stored value, as
 * SQL assignments (placeholders start at $2; $1 is the partner id), plus the before and after values by field name.
 */
export function diffFields(before: Record<string, any>, dto: Record<string, any>) {
  const sets: string[] = [];
  const params: any[] = [];
  const prev: Record<string, any> = {};
  const next: Record<string, any> = {};
  for (const [key, rule] of Object.entries(EDITABLE)) {
    if (!(key in dto)) continue;
    let v = dto[key];
    v = v === null || v === undefined ? '' : String(v).trim();
    if (rule.required && !v) throw new BadRequestException(`${key} cannot be empty.`);
    if (rule.max && v.length > rule.max) throw new BadRequestException(`${key} is too long (max ${rule.max}).`);
    if (key === 'contactEmail' && !/^\S+@\S+\.\S+$/.test(v)) throw new BadRequestException('contactEmail is not a valid email address.');
    if (rule.date && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new BadRequestException(`${key} must be a date (YYYY-MM-DD).`);
    const value = v === '' ? null : v;
    const old = before[rule.column] instanceof Date ? isoDate(before[rule.column]) : before[rule.column];
    if ((old ?? null) === value) continue;
    params.push(value);
    sets.push(`${rule.column} = $${params.length + 1}`);
    prev[key] = old ?? null;
    next[key] = value;
  }
  return { sets, params, prev, next };
}

/**
 * Staff view of the partners (suppliers) we work with: list, full detail, edit, and status. Everything staff change is
 * audited and the partner is told about status changes.
 */
@Injectable()
export class PartnersAdminService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService
  ) {}

  async list(filter: { type?: string; status?: string; q?: string }) {
    const where: string[] = [];
    const params: any[] = [];
    if (filter.type) { params.push(filter.type); where.push(`p.type = $${params.length}`); }
    if (filter.status) { params.push(filter.status); where.push(`p.status = $${params.length}`); }
    if (filter.q && filter.q.trim()) {
      params.push(`%${filter.q.trim()}%`);
      const i = params.length;
      where.push(`(p.business_name ILIKE $${i} OR p.contact_name ILIKE $${i} OR p.contact_email ILIKE $${i} OR p.contact_phone ILIKE $${i}
        OR EXISTS (SELECT 1 FROM provider_resource_links l JOIN physical_vehicles v ON v.id = l.vehicle_id WHERE l.provider_id = p.id AND v.registration_plate ILIKE $${i}))`);
    }
    const res = await this.db.query(
      `SELECT p.id, p.type, p.business_name, p.contact_name, p.contact_email, p.contact_phone, p.city, p.status, p.status_reason, p.created_at,
              (SELECT COUNT(*)::int FROM provider_resource_links l WHERE l.provider_id = p.id AND l.vehicle_id IS NOT NULL) AS vehicles_total,
              (SELECT COUNT(*)::int FROM provider_resource_links l WHERE l.provider_id = p.id AND l.vehicle_id IS NOT NULL AND l.status = 'approved') AS vehicles_approved,
              (SELECT COUNT(*)::int FROM provider_resource_links l WHERE l.provider_id = p.id AND l.vehicle_id IS NOT NULL AND l.status = 'pending_compliance') AS vehicles_pending,
              (SELECT COUNT(*)::int FROM compliance_documents d WHERE d.provider_id = p.id AND d.status IN ('pending_review', 'quarantined', 'scanning')) AS documents_pending,
              (SELECT COUNT(*)::int FROM dispatch_group_members m WHERE m.provider_id = p.id AND m.status = 'approved') AS groups_approved,
              (SELECT COUNT(*)::int FROM dispatch_group_members m WHERE m.provider_id = p.id AND m.status = 'pending') AS groups_pending
       FROM providers p
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY p.created_at DESC
       LIMIT 300`,
      params
    );
    return res.rows;
  }

  async detail(id: string) {
    const provider = (await this.db.query(`SELECT * FROM providers WHERE id = $1`, [id])).rows[0];
    if (!provider) throw new NotFoundException('Partner not found.');
    delete provider.bank_details; // staff do not need bank details here; they live in the finance screens

    const [application, members, vehicles, documents, groups, holds, jobs, audit] = await Promise.all([
      this.db.query(
        `SELECT a.id, a.status, a.applicant_type, a.submitted_at, a.reviewed_at, a.form_data, rv.full_name AS reviewed_by_name
         FROM partner_applications a LEFT JOIN profiles rv ON rv.id = a.reviewed_by
         WHERE a.provider_id = $1 ORDER BY a.created_at DESC LIMIT 1`, [id]
      ),
      this.db.query(
        `SELECT m.id, m.role, m.status, u.id AS user_id, u.full_name, u.email, u.phone
         FROM provider_memberships m JOIN profiles u ON u.id = m.user_id WHERE m.provider_id = $1 ORDER BY m.created_at`, [id]
      ),
      this.db.query(
        `SELECT l.id AS link_id, l.status AS link_status, l.review_note, l.created_at AS linked_at, v.id AS vehicle_id, v.registration_plate, v.make, v.model, v.year, v.colour,
                v.seating_capacity, v.operating_status, v.mot_expiry_date, v.insurance_expiry_date, v.phv_licence_expiry_date, mv.category
         FROM provider_resource_links l JOIN physical_vehicles v ON v.id = l.vehicle_id LEFT JOIN vehicles mv ON mv.id = v.marketing_vehicle_id
         WHERE l.provider_id = $1 ORDER BY l.created_at`, [id]
      ),
      this.db.query(
        `SELECT id, document_type, document_name, status, expiry_date, vehicle_id, created_at FROM compliance_documents WHERE provider_id = $1 ORDER BY created_at DESC LIMIT 100`, [id]
      ),
      this.db.query(
        `SELECT g.id AS group_id, g.name, g.vehicle_category, g.service_area, m.status, m.is_preferred, m.preference_rank
         FROM dispatch_group_members m JOIN dispatch_groups g ON g.id = m.group_id WHERE m.provider_id = $1 ORDER BY g.name`, [id]
      ),
      this.db.query(`SELECT reason, placed_at AS created_at FROM supplier_account_holds WHERE provider_id = $1 AND released_at IS NULL`, [id]),
      this.db.query(
        `SELECT j.id AS job_id, b.public_reference, j.pickup_at, j.service_status, j.is_cancelled
         FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id WHERE j.assigned_provider_id = $1 ORDER BY j.pickup_at DESC LIMIT 10`, [id]
      ),
      this.db.query(
        `SELECT e.action, e.created_at, e.metadata, e.previous_state, e.new_state, u.full_name AS actor
         FROM audit_events e LEFT JOIN profiles u ON u.id = e.actor_user_id
         WHERE e.entity_type = 'partner' AND e.entity_id = $1 ORDER BY e.created_at DESC LIMIT 50`, [id]
      )
    ]);

    const today = isoDate(new Date());
    const vehiclesOut = vehicles.rows.map((v: any) => ({
      ...v,
      expired: [v.mot_expiry_date, v.insurance_expiry_date, v.phv_licence_expiry_date].some((d) => d && isoDate(d) < today)
    }));
    for (const v of vehiclesOut as any[]) v.gaps = await documentGaps(this.db, id, provider.type, v.vehicle_id);
    const partnerGaps = await documentGaps(this.db, id, provider.type);
    const open = jobs.rows.filter((j: any) => !j.is_cancelled && !['completed', 'no_show'].includes(j.service_status)).length;
    return {
      provider,
      application: application.rows[0] || null,
      members: members.rows,
      vehicles: vehiclesOut,
      documents: documents.rows,
      groups: groups.rows,
      hold: holds.rows[0] || null,
      jobs: jobs.rows,
      openJobs: open,
      partnerGaps,
      coverage: (await this.db.query(`SELECT area_name, postcodes FROM provider_coverage WHERE provider_id = $1 AND is_active = true ORDER BY area_name`, [id])).rows.map((c: any) => ({ areaName: c.area_name, postcodes: Array.isArray(c.postcodes) ? c.postcodes : [] })),
      history: audit.rows
    };
  }

  async update(actorId: string, id: string, dto: Record<string, any>) {
    const before = (await this.db.query(`SELECT * FROM providers WHERE id = $1`, [id])).rows[0];
    if (!before) throw new NotFoundException('Partner not found.');
    const { sets, params, prev, next } = diffFields(before, dto);
    if (!sets.length) return { changed: false };
    await this.db.query(`UPDATE providers SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1`, [id, ...params]);
    await this.audit(actorId, id, 'partner.updated', prev, next);
    return { changed: true, fields: Object.keys(next) };
  }

  async setStatus(actorId: string, id: string, statusIn: string, reasonIn?: string) {
    const status = String(statusIn || '').toLowerCase() as PartnerStatus;
    if (!PARTNER_STATUSES.includes(status)) throw new BadRequestException('Status must be active, suspended or inactive.');
    const reason = String(reasonIn || '').trim();
    if (status !== 'active' && reason.length < 5) throw new BadRequestException('Give a reason (at least 5 characters) when suspending or deactivating a partner.');
    const p = (await this.db.query(`SELECT id, status, business_name, contact_name, contact_email, type FROM providers WHERE id = $1`, [id])).rows[0];
    if (!p) throw new NotFoundException('Partner not found.');
    if (p.status === status) return { changed: false, status, openJobs: 0 };

    await this.db.query(
      `UPDATE providers SET status = $2, status_reason = $3, status_changed_at = NOW(), status_changed_by = $4, updated_at = NOW() WHERE id = $1`,
      [id, status, status === 'active' ? null : reason, actorId]
    );
    await this.audit(actorId, id, 'partner.status_changed', { status: p.status }, { status }, reason ? { reason } : {});

    const open = (await this.db.query(
      `SELECT COUNT(*)::int AS n FROM booking_jobs WHERE assigned_provider_id = $1 AND NOT is_cancelled AND service_status NOT IN ('completed', 'no_show')`, [id]
    )).rows[0].n;

    // Tell the partner (every signed-in member, plus an email to the contact address).
    const web = process.env.WEB_BASE_URL || 'https://comfortchauffeur.com';
    const first = String(p.contact_name || '').trim().split(/\s+/)[0] || 'there';
    const copy = {
      active: { title: 'Your account is active again', body: 'You can receive work again.', subject: 'Comfort Chauffeurs: your account is active again', text: `Dear ${first},\n\nYour Comfort Chauffeurs partner account is active again, so you can receive job opportunities as before.\n\nWarm regards,\nComfort Chauffeurs Operations` },
      suspended: { title: 'Your account has been suspended', body: reason.slice(0, 180), subject: 'Comfort Chauffeurs: your partner account is suspended', text: `Dear ${first},\n\nYour Comfort Chauffeurs partner account has been suspended, so you will not receive new job opportunities for now.\n\nReason: ${reason}\n\nIf you have questions please call ${BUSINESS_INFO.phone} or reply to this email.\n\nWarm regards,\nComfort Chauffeurs Operations` },
      inactive: { title: 'Your account has been deactivated', body: reason.slice(0, 180), subject: 'Comfort Chauffeurs: your partner account is deactivated', text: `Dear ${first},\n\nYour Comfort Chauffeurs partner account has been deactivated.\n\nReason: ${reason}\n\nIf you think this is a mistake please call ${BUSINESS_INFO.phone} or reply to this email.\n\nWarm regards,\nComfort Chauffeurs Operations` }
    }[status];
    const users = await this.db.query(`SELECT DISTINCT user_id FROM provider_memberships WHERE provider_id = $1 AND status = 'active'`, [id]);
    for (const u of users.rows) {
      await this.notifications.createNotification({ userId: u.user_id, title: copy.title, body: copy.body, category: 'alert', route: p.type === 'company' ? '/(partner-company)' : '/(external-chauffeur)', data: { providerId: id, status } });
    }
    await this.notifications.queueEmail({
      eventKey: `partner-status-${id}-${status}-${Date.now().toString(36)}`,
      recordType: 'provider',
      recordId: id,
      template: 'partner_decision',
      to: p.contact_email,
      subject: copy.subject,
      payload: { type: 'partner_decision', reference: String(id).slice(0, 8), heading: copy.title, badge: 'Account', ctaLabel: status === 'active' ? 'Log in to your console' : '', ctaUrl: status === 'active' ? `${web}/auth/login` : '', rawContent: copy.text, plainText: copy.text }
    });
    return { changed: true, status, openJobs: open };
  }

  private async audit(actorId: string, partnerId: string, action: string, previous: any, next: any, metadata: any = {}) {
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, previous_state, new_state, metadata)
       VALUES ($1, 'staff', 'partner', $2, $3, $4, $5, $6)`,
      [actorId, partnerId, action, JSON.stringify(previous), JSON.stringify(next), JSON.stringify(metadata)]
    );
  }
}
