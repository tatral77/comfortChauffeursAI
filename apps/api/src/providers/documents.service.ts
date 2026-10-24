import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  Logger,
  NotFoundException
} from '@nestjs/common';
import * as crypto from 'crypto';
import { DatabaseService } from '../database/database.service';
import { EXPIRING_DOC_TYPES } from './partner-requirements';
import { NotificationsService } from '../notifications/notifications.service';
import { ProvidersService } from './providers.service';
import { InitiateDocumentUploadDto, ReviewDocumentDto } from './dto/provider.dto';
import {
  DOCUMENT_ALLOWED_MIME,
  DOCUMENT_MAX_BYTES,
  STORAGE_ADAPTER,
  StorageAdapter,
  matchesMagicBytes
} from '../storage/storage.adapter';
import { ScannerService } from '../storage/scanner.service';

const UPLOAD_WINDOW_MINUTES = 30;
const DOWNLOAD_TTL_SECONDS = 60;
const STAFF_ROLES = ['admin', 'operations'];

type Owner = { providerId: string | null; applicationId: string | null };

/**
 * Compliance document lifecycle:
 *   initiate (metadata, server-generated key) -> upload bytes (validated + scanned BEFORE storage)
 *   -> pending_review | quarantined | rejected_unsafe -> staff approve/reject.
 * Only an approved, clean document can ever satisfy eligibility.
 */
@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly providers: ProvidersService,
    private readonly scanner: ScannerService,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
    private readonly notifications: NotificationsService
  ) {}

  /** Public projection: never expose storage keys or legacy URLs. */
  private view(row: any) {
    const { storage_key, file_url, ...rest } = row;
    return rest;
  }

  private async audit(userId: string, roles: string[], docId: string, action: string, metadata: object = {}) {
    await this.db
      .query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, $2, 'compliance_document', $3, $4, $5)`,
        [userId, roles[0] || 'user', docId, action, JSON.stringify(metadata)]
      )
      .catch((e) => this.logger.warn(`audit write failed: ${e.message}`));
  }

  private async resolveOwner(userId: string, applicationId?: string): Promise<Owner> {
    // 1. Active provider membership
    const m = await this.db.query(
      `SELECT pm.provider_id, p.status AS provider_status
       FROM provider_memberships pm JOIN providers p ON p.id = pm.provider_id
       WHERE pm.user_id = $1 AND pm.status = 'active' LIMIT 1`,
      [userId]
    );
    if (m.rows.length > 0) {
      if (m.rows[0].provider_status !== 'active') {
        throw new ForbiddenException(`Provider account is ${m.rows[0].provider_status}. Document uploads are blocked.`);
      }
      return { providerId: m.rows[0].provider_id, applicationId: null };
    }
    // 2. Pre-approval applicant: documents attach to their OWN open application
    const where = applicationId ? 'AND id = $2' : '';
    const a = await this.db.query(
      `SELECT id FROM partner_applications
       WHERE user_id = $1 ${where} AND status IN ('draft','submitted','under_review','information_required')
       ORDER BY created_at DESC LIMIT 1`,
      applicationId ? [userId, applicationId] : [userId]
    );
    if (a.rows.length === 0) {
      throw new ForbiddenException('Start an application or join a provider before uploading documents.');
    }
    return { providerId: null, applicationId: a.rows[0].id };
  }

  async initiateUpload(userId: string, roles: string[], dto: InitiateDocumentUploadDto) {
    const owner = await this.resolveOwner(userId, dto.applicationId);

    if (!(DOCUMENT_ALLOWED_MIME as readonly string[]).includes(dto.mimeType)) {
      throw new BadRequestException('Only PDF, JPEG and PNG files are accepted.');
    }
    if (dto.sizeBytes > DOCUMENT_MAX_BYTES) {
      throw new BadRequestException(`Files must be ${DOCUMENT_MAX_BYTES / 1024 / 1024} MB or smaller.`);
    }

    // Licences, insurance and MOT only mean something with their expiry date.
    if (EXPIRING_DOC_TYPES.includes(dto.documentType) && !dto.expiryDate) {
      throw new BadRequestException('Enter the expiry date shown on this document.');
    }

    // A resource a document is attached to must be linked to the SAME provider.
    if (dto.chauffeurId || dto.vehicleId) {
      if (!owner.providerId) {
        throw new BadRequestException('Vehicle and chauffeur documents can be added once your provider account is active.');
      }
      const link = await this.db.query(
        `SELECT 1 FROM provider_resource_links
         WHERE provider_id = $1 AND status <> 'suspended'
           AND ($2::uuid IS NULL OR chauffeur_id = $2::uuid)
           AND ($3::uuid IS NULL OR vehicle_id = $3::uuid) LIMIT 1`,
        [owner.providerId, dto.chauffeurId || null, dto.vehicleId || null]
      );
      if (link.rows.length === 0) {
        throw new ForbiddenException('That chauffeur or vehicle does not belong to your provider.');
      }
    }

    const id = crypto.randomUUID();
    const scope = owner.providerId ? `providers/${owner.providerId}` : `applications/${owner.applicationId}`;
    const storageKey = `${scope}/${id}/${crypto.randomBytes(16).toString('hex')}`;
    // Control characters are stripped on purpose (they could break headers and logs).
    // eslint-disable-next-line no-control-regex
    const safeName = dto.documentName.replace(/[\u0000-\u001f\u007f<>"\\|?*]/g, '').trim().slice(0, 150) || 'document';

    const res = await this.db.query(
      `INSERT INTO compliance_documents (
         id, provider_id, application_id, chauffeur_id, vehicle_id, document_type, document_name,
         original_filename, storage_key, file_size_bytes, mime_type, status, scan_status,
         expiry_date, uploaded_by, upload_expires_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10,'upload_pending','pending',$11,$12, NOW() + ($13 || ' minutes')::interval)
       RETURNING *`,
      [
        id, owner.providerId, owner.applicationId, dto.chauffeurId || null, dto.vehicleId || null,
        dto.documentType, safeName, storageKey, dto.sizeBytes, dto.mimeType, dto.expiryDate || null,
        userId, String(UPLOAD_WINDOW_MINUTES)
      ]
    );
    await this.audit(userId, roles, id, 'document_upload_initiated', { type: dto.documentType, size: dto.sizeBytes });

    return {
      document: this.view(res.rows[0]),
      upload: {
        method: 'PUT',
        path: `/api/v1/providers/documents/${id}/content`,
        contentType: dto.mimeType,
        maxBytes: dto.sizeBytes,
        expiresAt: res.rows[0].upload_expires_at
      }
    };
  }

  async receiveContent(userId: string, roles: string[], documentId: string, contentType: string | undefined, body: unknown) {
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw new BadRequestException('Send the file as the raw request body with its own Content-Type.');
    }

    // Single-use claim: a second PUT (or a PUT over an already-processed document) cannot win.
    const claim = await this.db.query(
      `UPDATE compliance_documents SET status = 'scanning', updated_at = NOW()
       WHERE id = $1 AND uploaded_by = $2 AND status = 'upload_pending' AND upload_expires_at > NOW()
       RETURNING *`,
      [documentId, userId]
    );
    if (claim.rows.length === 0) {
      const exists = await this.db.query(`SELECT uploaded_by, status FROM compliance_documents WHERE id = $1`, [documentId]);
      if (exists.rows.length === 0 || exists.rows[0].uploaded_by !== userId) throw new NotFoundException('Document not found');
      if (exists.rows[0].status === 'upload_pending') throw new GoneException('This upload window has expired. Start a new upload.');
      throw new ConflictException('Content has already been received for this document.');
    }
    const doc = claim.rows[0];

    try {
      const declaredType = (contentType || '').split(';')[0].trim().toLowerCase();
      const reject = async (detail: string, scanStatus: 'infected' | 'unavailable' = 'infected') => {
        await this.db.query(
          `UPDATE compliance_documents
           SET status = 'rejected_unsafe', scan_status = $2, scan_detail = $3, scanned_at = NOW(), updated_at = NOW()
           WHERE id = $1`,
          [documentId, scanStatus, detail.slice(0, 300)]
        );
        await this.audit(userId, roles, documentId, 'document_upload_rejected', { detail });
        throw new BadRequestException(detail);
      };

      if (declaredType !== doc.mime_type) return await reject('File type does not match the declared type.');
      if (body.length !== Number(doc.file_size_bytes)) return await reject('File size does not match the declared size.');
      if (body.length > DOCUMENT_MAX_BYTES) return await reject('File is too large.');
      if (!matchesMagicBytes(body, doc.mime_type)) return await reject('File content does not match its type.');

      const sha256 = crypto.createHash('sha256').update(body).digest('hex');
      const verdict = await this.scanner.scan(body, doc.mime_type);

      if (verdict.status === 'infected') {
        // Never persisted anywhere.
        return await reject(verdict.detail);
      }

      // Clean or held-in-quarantine files are stored; both stay out of reach of providers until cleared.
      await this.storage.put(doc.storage_key, body, doc.mime_type);
      const nextStatus = verdict.status === 'clean' ? 'pending_review' : 'quarantined';
      const updated = await this.db.query(
        `UPDATE compliance_documents
         SET status = $2, scan_status = $3, scan_engine = $4, scan_detail = $5, sha256 = $6,
             scanned_at = NOW(), updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [documentId, nextStatus, verdict.status, verdict.engine, verdict.detail, sha256]
      );
      await this.audit(userId, roles, documentId, 'document_uploaded', { scan: verdict.status, engine: verdict.engine });
      this.notifications
        .notifyRoles({ title: 'Compliance document to review', body: 'A new document was uploaded and is waiting for review.', category: 'alert', route: '/(admin)/partners' })
        .catch(() => undefined);
      return this.view(updated.rows[0]);
    } catch (err) {
      // Only roll back if we are still in the transient state (reject() already set a final one).
      await this.db.query(
        `UPDATE compliance_documents SET status = 'upload_pending', updated_at = NOW() WHERE id = $1 AND status = 'scanning'`,
        [documentId]
      );
      throw err;
    }
  }

  async listMine(userId: string) {
    const res = await this.db.query(
      `SELECT d.* FROM compliance_documents d
       WHERE d.status <> 'upload_pending'
         AND ( d.uploaded_by = $1
            OR d.provider_id IN (SELECT provider_id FROM provider_memberships WHERE user_id = $1 AND status = 'active') )
       ORDER BY d.created_at DESC`,
      [userId]
    );
    return res.rows.map((r) => this.view(r));
  }

  async listAll(status?: string) {
    const res = await this.db.query(
      `SELECT d.*, p.business_name, p.type AS provider_type, u.email AS uploader_email
       FROM compliance_documents d
       LEFT JOIN providers p ON d.provider_id = p.id
       LEFT JOIN profiles u ON d.uploaded_by = u.id
       ${status ? 'WHERE d.status = $1' : ''}
       ORDER BY d.created_at DESC`,
      status ? [status] : []
    );
    return res.rows.map((r) => this.view(r));
  }

  async getDownloadUrl(userId: string, roles: string[], documentId: string) {
    const r = await this.db.query(`SELECT * FROM compliance_documents WHERE id = $1`, [documentId]);
    if (r.rows.length === 0) throw new NotFoundException('Compliance document not found');
    const doc = r.rows[0];

    const isStaff = roles.some((x) => STAFF_ROLES.includes(x));
    if (!isStaff) {
      let allowed = doc.uploaded_by === userId;
      if (!allowed && doc.provider_id) {
        const m = await this.db.query(
          `SELECT 1 FROM provider_memberships WHERE user_id = $1 AND provider_id = $2 AND status = 'active'`,
          [userId, doc.provider_id]
        );
        allowed = m.rows.length > 0;
      }
      // Same message for "not yours" and "not found" would hide existence; the API contract here is 403.
      if (!allowed) {
        throw new ForbiddenException('Provider boundary isolation: Cannot access documents belonging to another provider.');
      }
      // Providers only get files that passed scanning.
      if (doc.scan_status !== 'clean') {
        throw new ConflictException('This document is not available until it has passed security scanning.');
      }
    }

    if (doc.legacy_unverified) throw new GoneException('This record predates secure storage. Please upload the file again.');
    if (['upload_pending', 'scanning', 'rejected_unsafe'].includes(doc.status) || !doc.storage_key) {
      throw new ConflictException('No file is available for this document.');
    }

    const url = await this.storage.createSignedDownloadUrl(doc.storage_key, DOWNLOAD_TTL_SECONDS, doc.original_filename || 'document');
    await this.audit(userId, roles, documentId, 'document_download_url_issued', { staff: isStaff });
    return {
      documentId: doc.id,
      documentName: doc.document_name,
      status: doc.status,
      scanStatus: doc.scan_status,
      downloadUrl: url,
      expiresAt: new Date(Date.now() + DOWNLOAD_TTL_SECONDS * 1000).toISOString()
    };
  }

  async review(reviewerId: string, roles: string[], documentId: string, dto: ReviewDocumentDto) {
    const r = await this.db.query(`SELECT * FROM compliance_documents WHERE id = $1`, [documentId]);
    if (r.rows.length === 0) throw new NotFoundException('Document not found');
    const doc = r.rows[0];

    if (['upload_pending', 'scanning', 'rejected_unsafe'].includes(doc.status)) {
      throw new ConflictException(`A document in status "${doc.status}" cannot be reviewed.`);
    }
    if (dto.action === 'approved') {
      if (doc.legacy_unverified) throw new BadRequestException('Legacy records without a stored file cannot be approved. Ask the provider to upload again.');
      if (doc.scan_status !== 'clean') throw new BadRequestException('A document that has not passed security scanning cannot be approved.');
      if (doc.status !== 'pending_review') throw new ConflictException(`Only documents awaiting review can be approved (current: ${doc.status}).`);
    }

    // "flagged" keeps the document in review (it must never silently count as rejected or approved).
    const newStatus = dto.action === 'approved' ? 'approved' : dto.action === 'rejected' ? 'rejected' : 'pending_review';
    const res = await this.db.query(
      `UPDATE compliance_documents
       SET status = $1, verified_by = $2, verified_at = NOW(), rejection_reason = $3, updated_at = NOW()
       WHERE id = $4 RETURNING *`,
      [newStatus, reviewerId, dto.action === 'rejected' ? dto.notes || 'Document rejected during compliance audit' : null, documentId]
    );
    await this.db.query(
      `INSERT INTO document_reviews (document_id, reviewer_id, action, notes) VALUES ($1, $2, $3, $4)`,
      [documentId, reviewerId, dto.action, dto.notes || `Document marked ${newStatus}`]
    );
    await this.audit(reviewerId, roles, documentId, `document_${dto.action}`, {});
    return this.view(res.rows[0]);
  }

  /** Re-scan a quarantined file (e.g. after the antivirus engine was configured or recovered). */
  async rescan(actorId: string, roles: string[], documentId: string) {
    const r = await this.db.query(`SELECT * FROM compliance_documents WHERE id = $1`, [documentId]);
    if (r.rows.length === 0) throw new NotFoundException('Document not found');
    const doc = r.rows[0];
    if (doc.status !== 'quarantined' || !doc.storage_key) {
      throw new ConflictException('Only quarantined documents with a stored file can be re-scanned.');
    }
    const data = await this.storage.get(doc.storage_key);
    if (!data) throw new NotFoundException('Stored file is missing.');

    const verdict = await this.scanner.scan(data, doc.mime_type);
    if (verdict.status === 'infected') {
      await this.storage.remove(doc.storage_key);
    }
    const next = verdict.status === 'clean' ? 'pending_review' : verdict.status === 'infected' ? 'rejected_unsafe' : 'quarantined';
    const res = await this.db.query(
      `UPDATE compliance_documents SET status = $2, scan_status = $3, scan_engine = $4, scan_detail = $5,
              scanned_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *`,
      [documentId, next, verdict.status, verdict.engine, verdict.detail]
    );
    await this.audit(actorId, roles, documentId, 'document_rescanned', { result: verdict.status });
    return this.view(res.rows[0]);
  }
}
