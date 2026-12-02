import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { EDITABLE, diffFields } from './partners-admin.service';
import { isoDate } from './partner-requirements';

const LABELS: Record<string, string> = {
  businessName: 'Business name', tradingName: 'Trading name', companyNumber: 'Company number', vatNumber: 'VAT number',
  contactName: 'Contact name', contactEmail: 'Contact email', contactPhone: 'Contact phone', addressLine1: 'Address line 1',
  addressLine2: 'Address line 2', city: 'City', postcode: 'Postcode', tflOperatorLicenceNumber: 'TfL operator licence number',
  tflOperatorLicenceExpiry: 'TfL operator licence expiry'
};

/**
 * Once approved, a partner cannot edit their own details. They ask for a change, say why and attach proof (a licence, a
 * letter, a certificate); staff look at the proof and approve or reject. Approving applies the change and is audited.
 */
@Injectable()
export class PartnerChangesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService
  ) {}

  private async provider(userId: string) {
    const r = (
      await this.db.query(
        `SELECT p.* FROM provider_memberships m JOIN providers p ON p.id = m.provider_id
         WHERE m.user_id = $1 AND m.status = 'active' ORDER BY m.created_at LIMIT 1`, [userId]
      )
    ).rows[0];
    if (!r) throw new ForbiddenException('Your partner account is not set up yet.');
    return r;
  }

  private current(p: any) {
    const out: Record<string, any> = {};
    for (const [key, rule] of Object.entries(EDITABLE)) {
      const v = p[rule.column];
      out[key] = v instanceof Date ? isoDate(v) : v ?? null;
    }
    return out;
  }

  private async withDocuments(rows: any[]) {
    if (!rows.length) return rows;
    const docs = await this.db.query(
      `SELECT id, change_request_id, document_name, status, mime_type, created_at FROM compliance_documents WHERE change_request_id = ANY($1::uuid[]) ORDER BY created_at`,
      [rows.map((r) => r.id)]
    );
    return rows.map((r) => ({ ...r, documents: docs.rows.filter((d: any) => d.change_request_id === r.id) }));
  }

  /** What the partner sees: their details as read-only text, the fields they may ask to change, and their past requests. */
  async mine(userId: string) {
    const p = await this.provider(userId);
    const requests = await this.db.query(
      `SELECT id, changes, reason, status, review_note, reviewed_at, created_at FROM partner_change_requests WHERE provider_id = $1 ORDER BY created_at DESC LIMIT 50`, [p.id]
    );
    return {
      type: p.type,
      status: p.status,
      details: this.current(p),
      fields: Object.entries(EDITABLE).map(([key, rule]) => ({ key, label: LABELS[key] || key, required: !!rule.required, date: !!rule.date, max: rule.max || null })),
      requests: await this.withDocuments(requests.rows)
    };
  }

  async submit(userId: string, input: { changes?: Record<string, any>; reason?: string; documentIds?: string[] }) {
    const p = await this.provider(userId);
    if (p.status !== 'active') throw new ForbiddenException('Your account is not active. Please contact Comfort Chauffeurs.');
    const reason = String(input.reason || '').trim();
    if (reason.length < 10) throw new BadRequestException('Tell us why the details are changing (at least 10 characters).');
    if (!input.changes || typeof input.changes !== 'object') throw new BadRequestException('Say which details you want changed.');
    const unknown = Object.keys(input.changes).filter((k) => !(k in EDITABLE));
    if (unknown.length) throw new BadRequestException(`These details cannot be changed here: ${unknown.join(', ')}.`);

    const { prev, next } = diffFields(p, input.changes);
    const fields = Object.keys(next);
    if (!fields.length) throw new BadRequestException('Nothing is different from your current details.');

    const open = await this.db.query(`SELECT 1 FROM partner_change_requests WHERE provider_id = $1 AND status = 'pending' LIMIT 1`, [p.id]);
    if (open.rows.length) throw new ConflictException('You already have a change request waiting for review. Withdraw it first if you want to send a different one.');

    const ids = Array.from(new Set((input.documentIds || []).map(String)));
    if (!ids.length) throw new BadRequestException('Attach at least one proof document (for example a licence, certificate or official letter).');
    const docs = await this.db.query(
      `SELECT id FROM compliance_documents
       WHERE id = ANY($1::uuid[]) AND provider_id = $2 AND uploaded_by = $3 AND document_type = 'change_proof'
         AND change_request_id IS NULL AND status NOT IN ('upload_pending', 'scanning', 'rejected_unsafe', 'rejected')`,
      [ids, p.id, userId]
    );
    if (docs.rows.length !== ids.length) throw new BadRequestException('One of the proof documents is not valid. Upload it again and send the request.');

    const changes: Record<string, { label: string; from: any; to: any }> = {};
    for (const f of fields) changes[f] = { label: LABELS[f] || f, from: prev[f], to: next[f] };
    const created = (
      await this.db.query(
        `INSERT INTO partner_change_requests (provider_id, requested_by, changes, reason) VALUES ($1, $2, $3, $4) RETURNING id, created_at`,
        [p.id, userId, JSON.stringify(changes), reason]
      )
    ).rows[0];
    await this.db.query(`UPDATE compliance_documents SET change_request_id = $1, updated_at = NOW() WHERE id = ANY($2::uuid[])`, [created.id, ids]);
    await this.audit(userId, p.id, 'partner.change_requested', prev, next, { requestId: created.id });

    await this.notifications.notifyRoles({
      title: 'Partner change request',
      body: `${p.business_name} asked to change: ${fields.map((f) => LABELS[f] || f).join(', ')}.`.slice(0, 200),
      category: 'alert',
      route: '/(admin)/partners',
      data: { providerId: p.id, requestId: created.id }
    });
    return { id: created.id, status: 'pending', fields };
  }

  async withdraw(userId: string, id: string) {
    const p = await this.provider(userId);
    const r = await this.db.query(
      `UPDATE partner_change_requests SET status = 'withdrawn', updated_at = NOW() WHERE id = $1 AND provider_id = $2 AND status = 'pending' RETURNING id`, [id, p.id]
    );
    if (!r.rows.length) throw new NotFoundException('There is no waiting request with that reference.');
    await this.audit(userId, p.id, 'partner.change_withdrawn', {}, {}, { requestId: id });
    return { id, status: 'withdrawn' };
  }

  // ---- staff ----

  async list(status?: string, providerId?: string) {
    const where: string[] = [];
    const params: any[] = [];
    if (status) { params.push(status); where.push(`c.status = $${params.length}`); }
    if (providerId) { params.push(providerId); where.push(`c.provider_id = $${params.length}`); }
    const rows = await this.db.query(
      `SELECT c.id, c.provider_id, c.changes, c.reason, c.status, c.review_note, c.reviewed_at, c.created_at, p.business_name, p.type,
              rq.full_name AS requested_by_name, rv.full_name AS reviewed_by_name
       FROM partner_change_requests c JOIN providers p ON p.id = c.provider_id
       LEFT JOIN profiles rq ON rq.id = c.requested_by LEFT JOIN profiles rv ON rv.id = c.reviewed_by
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY (c.status = 'pending') DESC, c.created_at DESC LIMIT 200`,
      params
    );
    return this.withDocuments(rows.rows);
  }

  async decide(actorId: string, id: string, actionIn: string, noteIn?: string) {
    const action = String(actionIn || '').toLowerCase();
    if (!['approve', 'reject'].includes(action)) throw new BadRequestException('Action must be approve or reject.');
    const note = String(noteIn || '').trim();
    if (action === 'reject' && note.length < 5) throw new BadRequestException('Give the partner a reason (at least 5 characters) when rejecting.');

    const req = (await this.db.query(`SELECT * FROM partner_change_requests WHERE id = $1`, [id])).rows[0];
    if (!req) throw new NotFoundException('Change request not found.');
    if (req.status !== 'pending') throw new ConflictException(`This request was already ${req.status}.`);
    const p = (await this.db.query(`SELECT * FROM providers WHERE id = $1`, [req.provider_id])).rows[0];

    let applied: string[] = [];
    if (action === 'approve') {
      const wanted: Record<string, any> = {};
      for (const [k, v] of Object.entries(req.changes as Record<string, any>)) wanted[k] = v.to;
      const { sets, params, prev, next } = diffFields(p, wanted);
      if (sets.length) {
        await this.db.query(`UPDATE providers SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1`, [p.id, ...params]);
        await this.audit(actorId, p.id, 'partner.updated', prev, next, { requestId: id, viaChangeRequest: true });
      }
      applied = Object.keys(next);
    }
    const status = action === 'approve' ? 'approved' : 'rejected';
    await this.db.query(
      `UPDATE partner_change_requests SET status = $2, review_note = $3, reviewed_by = $4, reviewed_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [id, status, note || null, actorId]
    );
    await this.db.query(
      `UPDATE compliance_documents SET status = $2, verified_by = $3, verified_at = NOW(), rejection_reason = $4, updated_at = NOW()
       WHERE change_request_id = $1 AND status = 'pending_review'`,
      [id, status, actorId, action === 'reject' ? note : null]
    );
    await this.audit(actorId, p.id, `partner.change_${status}`, {}, {}, { requestId: id, note });

    const first = String(p.contact_name || '').trim().split(/\s+/)[0] || 'there';
    const labels = Object.keys(req.changes).map((k) => LABELS[k] || k).join(', ');
    const title = action === 'approve' ? 'Your change request was approved' : 'Your change request was not approved';
    const text = action === 'approve'
      ? `Dear ${first},\n\nThank you for sending the proof. We have updated these details on your Comfort Chauffeurs partner account: ${labels}.${note ? `\n\nNote from our team: ${note}` : ''}\n\nWarm regards,\nComfort Chauffeurs Operations`
      : `Dear ${first},\n\nWe could not make the change you asked for (${labels}).\n\nReason: ${note}\n\nYou can send a new request with different proof from your portal, or call ${BUSINESS_INFO.phone}.\n\nWarm regards,\nComfort Chauffeurs Operations`;
    const users = await this.db.query(`SELECT DISTINCT user_id FROM provider_memberships WHERE provider_id = $1 AND status = 'active'`, [p.id]);
    for (const u of users.rows) {
      await this.notifications.createNotification({
        userId: u.user_id, title, body: (action === 'approve' ? `Updated: ${labels}.` : note).slice(0, 180), category: 'alert',
        route: p.type === 'company' ? '/(partner-company)' : '/(external-chauffeur)', data: { providerId: p.id, requestId: id, status }
      });
    }
    await this.notifications.queueEmail({
      eventKey: `partner-change-${id}-${status}`,
      recordType: 'provider',
      recordId: p.id,
      template: 'partner_decision',
      to: p.contact_email,
      subject: `Comfort Chauffeurs: ${title.toLowerCase()}`,
      payload: { type: 'partner_decision', reference: String(id).slice(0, 8), heading: title, badge: 'Details', ctaLabel: '', ctaUrl: '', rawContent: text, plainText: text }
    });
    return { id, status, applied };
  }

  private async audit(actorId: string, partnerId: string, action: string, previous: any, next: any, metadata: any = {}) {
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, previous_state, new_state, metadata)
       VALUES ($1, 'partner', 'partner', $2, $3, $4, $5, $6)`,
      [actorId, partnerId, action, JSON.stringify(previous), JSON.stringify(next), JSON.stringify(metadata)]
    );
  }
}
