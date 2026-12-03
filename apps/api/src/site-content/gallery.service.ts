import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import { DatabaseService } from '../database/database.service';
import { ID_PATTERN } from '../vehicles/id.pipe';
import { STORAGE_ADAPTER, StorageAdapter, matchesMagicBytes } from '../storage/storage.adapter';
import { ScannerService } from '../storage/scanner.service';
import { GalleryItemDto } from './dto/site-content.dto';

const PHOTO_MAX_BYTES = 8 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export interface GalleryItemView {
  id: string;
  category: string;
  title: string;
  alt: string;
  /** Site-relative address of the picture: a file shipped with the site, or an upload served through /gallery-media. */
  image: string;
}
export interface AdminGalleryItemView extends GalleryItemView {
  isPublished: boolean;
  sortOrder: number;
  uploaded: boolean;
}

const imageOf = (r: any) => (r.photo_key ? `/gallery-media/${r.id}` : r.image_path);
const mapItem = (r: any): GalleryItemView => ({ id: r.id, category: r.category, title: r.title, alt: r.alt_text || r.title, image: imageOf(r) });
const mapAdminItem = (r: any): AdminGalleryItemView => ({ ...mapItem(r), isPublished: r.is_published, sortOrder: r.sort_order, uploaded: !!r.photo_key });

const FIELDS: Record<string, string> = { category: 'category', title: 'title', altText: 'alt_text', isPublished: 'is_published', sortOrder: 'sort_order' };

/** The public Gallery page: photos shipped with the site plus photos uploaded by staff in Admin > Gallery. */
@Injectable()
export class GalleryService {
  private readonly logger = new Logger(GalleryService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly scanner: ScannerService,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter
  ) {}

  private async audit(userId: string, roles: string[], entityId: string, action: string, metadata: object = {}) {
    await this.db
      .query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1, $2, 'site_content', $3, $4, $5)`,
        [userId, roles[0] || 'admin', entityId, action, JSON.stringify(metadata)]
      )
      .catch((e) => this.logger.warn(`audit write failed: ${e.message}`));
  }

  private checkId(id: string) {
    if (!ID_PATTERN.test(id)) throw new BadRequestException('Invalid id.');
  }

  private async row(id: string) {
    this.checkId(id);
    const r = await this.db.query(`SELECT * FROM gallery_items WHERE id = $1`, [id]);
    if (r.rows.length === 0) throw new NotFoundException('Gallery photo not found.');
    return r.rows[0];
  }

  /* ---------------------------------------------------------------- public */

  async publicList(): Promise<GalleryItemView[]> {
    const r = await this.db.query(`SELECT * FROM gallery_items WHERE is_published = true ORDER BY sort_order ASC, created_at ASC LIMIT 500`);
    return r.rows.map(mapItem);
  }

  /** Bytes of an uploaded photo that is published. */
  async readPublicImage(id: string): Promise<{ data: Buffer; mime: string } | null> {
    if (!ID_PATTERN.test(id)) return null;
    const r = await this.db.query(`SELECT photo_key, photo_mime FROM gallery_items WHERE id = $1 AND is_published = true AND photo_key IS NOT NULL`, [id]);
    if (r.rows.length === 0) return null;
    const data = await this.storage.get(r.rows[0].photo_key);
    return data ? { data, mime: r.rows[0].photo_mime || 'image/jpeg' } : null;
  }

  /* ----------------------------------------------------------------- staff */

  async adminList(): Promise<AdminGalleryItemView[]> {
    const r = await this.db.query(`SELECT * FROM gallery_items ORDER BY sort_order ASC, created_at ASC`);
    return r.rows.map(mapAdminItem);
  }

  /** Adds an uploaded photo (raw image bytes) at the end of the gallery. */
  async create(
    userId: string,
    roles: string[],
    meta: { category?: string; title?: string; alt?: string },
    contentType: string | undefined,
    body: unknown
  ): Promise<AdminGalleryItemView> {
    const title = (meta.title || '').trim();
    const category = (meta.category || '').trim();
    if (!title) throw new BadRequestException('A title is required.');
    if (!category) throw new BadRequestException('A category is required.');
    if (title.length > 160 || category.length > 80) throw new BadRequestException('The title or category is too long.');
    if (!Buffer.isBuffer(body) || body.length === 0) throw new BadRequestException('Send the photo as the raw request body with its own Content-Type.');
    const mime = (contentType || '').split(';')[0].trim().toLowerCase();
    if (!PHOTO_TYPES.includes(mime)) throw new BadRequestException('Only JPEG, PNG and WebP photos are accepted.');
    if (body.length > PHOTO_MAX_BYTES) throw new BadRequestException('Photos must be 8 MB or smaller.');
    if (!matchesMagicBytes(body, mime)) throw new BadRequestException('The file content does not match its image type.');
    const verdict = await this.scanner.scan(body, mime);
    if (verdict.status === 'infected') throw new BadRequestException(verdict.detail || 'The file was rejected by the safety scan.');

    const key = `gallery/${crypto.randomUUID()}`;
    await this.storage.put(key, body, mime);
    try {
      const next = (await this.db.query(`SELECT COALESCE(MAX(sort_order), 0) + 10 AS n FROM gallery_items`)).rows[0].n;
      const r = await this.db.query(
        `INSERT INTO gallery_items (category, title, alt_text, photo_key, photo_mime, sort_order) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [category, title, (meta.alt || '').trim().slice(0, 300) || title, key, mime, next]
      );
      await this.audit(userId, roles, r.rows[0].id, 'gallery_photo_added', { title });
      return mapAdminItem(r.rows[0]);
    } catch (err) {
      await this.storage.remove(key).catch(() => undefined);
      throw err;
    }
  }

  async update(userId: string, roles: string[], id: string, dto: GalleryItemDto): Promise<AdminGalleryItemView> {
    await this.row(id);
    if (dto.title !== undefined && !dto.title.trim()) throw new BadRequestException('The title cannot be empty.');
    if (dto.category !== undefined && !dto.category.trim()) throw new BadRequestException('The category cannot be empty.');
    const cols: string[] = [];
    const vals: unknown[] = [];
    for (const [key, col] of Object.entries(FIELDS)) {
      const v = (dto as any)[key];
      if (v === undefined) continue;
      cols.push(col);
      vals.push(typeof v === 'string' ? v.trim() : v);
    }
    if (cols.length) {
      await this.db.query(`UPDATE gallery_items SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_at = NOW() WHERE id = $1`, [id, ...vals]);
      await this.audit(userId, roles, id, 'gallery_photo_updated', { fields: Object.keys(dto) });
    }
    return mapAdminItem(await this.row(id));
  }

  /** Swaps a photo with its neighbour, then numbers the whole gallery again so the order stays clean. */
  async move(userId: string, roles: string[], id: string, direction: string): Promise<AdminGalleryItemView[]> {
    if (direction !== 'up' && direction !== 'down') throw new BadRequestException('Direction must be up or down.');
    await this.row(id);
    const ids: string[] = (await this.db.query(`SELECT id FROM gallery_items ORDER BY sort_order ASC, created_at ASC`)).rows.map((r: any) => r.id);
    const i = ids.indexOf(id);
    const j = direction === 'up' ? i - 1 : i + 1;
    if (j >= 0 && j < ids.length) {
      [ids[i], ids[j]] = [ids[j], ids[i]];
      await this.db.query(
        `UPDATE gallery_items g SET sort_order = o.n * 10, updated_at = NOW() FROM (SELECT * FROM unnest($1::uuid[]) WITH ORDINALITY AS t(id, n)) o WHERE g.id = o.id`,
        [ids]
      );
      await this.audit(userId, roles, id, 'gallery_photo_moved', { direction });
    }
    return this.adminList();
  }

  async remove(userId: string, roles: string[], id: string) {
    const row = await this.row(id);
    await this.db.query(`DELETE FROM gallery_items WHERE id = $1`, [id]);
    if (row.photo_key) await this.storage.remove(row.photo_key).catch(() => undefined);
    await this.audit(userId, roles, id, 'gallery_photo_deleted', { title: row.title });
    return { deleted: true };
  }
}
