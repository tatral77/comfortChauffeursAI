import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import { AdminSiteValue, AdminTeamMember, SiteValue, TeamMember } from '@comfort-chauffeurs/contracts';
import { DatabaseService } from '../database/database.service';
import { ID_PATTERN } from '../vehicles/id.pipe';
import { STORAGE_ADAPTER, StorageAdapter, matchesMagicBytes } from '../storage/storage.adapter';
import { ScannerService } from '../storage/scanner.service';
import { SiteValueDto, TeamMemberDto } from './dto/site-content.dto';

const PHOTO_MAX_BYTES = 8 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const TEAM_COLUMNS: Record<string, string> = { name: 'name', roleTitle: 'role_title', bio: 'bio', isPublished: 'is_published', sortOrder: 'sort_order' };
const VALUE_COLUMNS: Record<string, string> = { title: 'title', body: 'body', isPublished: 'is_published', sortOrder: 'sort_order' };

const photoUrl = (r: any) => (r.photo_key ? `/team-media/${r.id}` : null);
const mapMember = (r: any): TeamMember => ({ id: r.id, name: r.name, roleTitle: r.role_title, bio: r.bio, photoUrl: photoUrl(r), sortOrder: r.sort_order });
const mapAdminMember = (r: any): AdminTeamMember => ({ ...mapMember(r), isPublished: r.is_published });
const mapValue = (r: any): SiteValue => ({ id: r.id, title: r.title, body: r.body, sortOrder: r.sort_order });
const mapAdminValue = (r: any): AdminSiteValue => ({ ...mapValue(r), isPublished: r.is_published });

/** About page content: team members (with an optional photo) and company values. */
@Injectable()
export class AboutContentService {
  private readonly logger = new Logger(AboutContentService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly scanner: ScannerService,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter
  ) {}

  private async audit(userId: string, roles: string[], entityId: string, action: string, metadata: object = {}) {
    await this.db
      .query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, $2, 'site_content', $3, $4, $5)`,
        [userId, roles[0] || 'admin', entityId, action, JSON.stringify(metadata)]
      )
      .catch((e) => this.logger.warn(`audit write failed: ${e.message}`));
  }

  private checkId(id: string) {
    if (!ID_PATTERN.test(id)) throw new BadRequestException('Invalid id.');
  }

  private columns(map: Record<string, string>, dto: object) {
    const cols: string[] = [];
    const vals: unknown[] = [];
    for (const [key, col] of Object.entries(map)) {
      const v = (dto as any)[key];
      if (v === undefined) continue;
      const t = typeof v === 'string' ? v.trim() : v;
      cols.push(col);
      vals.push(t === '' ? null : t);
    }
    return { cols, vals };
  }

  /* ------------------------------------------------------------ public */

  async publicTeam(): Promise<TeamMember[]> {
    const r = await this.db.query(`SELECT * FROM team_members WHERE is_published = true ORDER BY sort_order ASC, created_at ASC LIMIT 24`);
    return r.rows.map(mapMember);
  }

  async publicValues(): Promise<SiteValue[]> {
    const r = await this.db.query(`SELECT * FROM site_values WHERE is_published = true ORDER BY sort_order ASC, created_at ASC LIMIT 12`);
    return r.rows.map(mapValue);
  }

  /** Photo bytes of a PUBLISHED team member only. */
  async readPublicPhoto(id: string): Promise<{ data: Buffer; mime: string } | null> {
    if (!ID_PATTERN.test(id)) return null;
    const r = await this.db.query(`SELECT photo_key, photo_mime FROM team_members WHERE id = $1 AND is_published = true AND photo_key IS NOT NULL`, [id]);
    if (r.rows.length === 0) return null;
    const data = await this.storage.get(r.rows[0].photo_key);
    return data ? { data, mime: r.rows[0].photo_mime || 'image/jpeg' } : null;
  }

  /* ------------------------------------------------------------ team (staff) */

  async listTeam(): Promise<AdminTeamMember[]> {
    const r = await this.db.query(`SELECT * FROM team_members ORDER BY sort_order ASC, created_at ASC`);
    return r.rows.map(mapAdminMember);
  }

  private async memberRow(id: string) {
    this.checkId(id);
    const r = await this.db.query(`SELECT * FROM team_members WHERE id = $1`, [id]);
    if (r.rows.length === 0) throw new NotFoundException('Team member not found.');
    return r.rows[0];
  }

  async createMember(userId: string, roles: string[], dto: TeamMemberDto): Promise<AdminTeamMember> {
    if (!dto.name?.trim()) throw new BadRequestException('A name is required.');
    const { cols, vals } = this.columns(TEAM_COLUMNS, dto);
    const r = await this.db.query(`INSERT INTO team_members (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`, vals);
    await this.audit(userId, roles, r.rows[0].id, 'team_member_created');
    return mapAdminMember(r.rows[0]);
  }

  async updateMember(userId: string, roles: string[], id: string, dto: TeamMemberDto): Promise<AdminTeamMember> {
    await this.memberRow(id);
    if (dto.name !== undefined && !dto.name.trim()) throw new BadRequestException('The name cannot be empty.');
    const { cols, vals } = this.columns(TEAM_COLUMNS, dto);
    if (cols.length) {
      await this.db.query(`UPDATE team_members SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_at = NOW() WHERE id = $1`, [id, ...vals]);
      await this.audit(userId, roles, id, 'team_member_updated', { fields: Object.keys(dto) });
    }
    return mapAdminMember(await this.memberRow(id));
  }

  async deleteMember(userId: string, roles: string[], id: string) {
    const row = await this.memberRow(id);
    await this.db.query(`DELETE FROM team_members WHERE id = $1`, [id]);
    if (row.photo_key) await this.storage.remove(row.photo_key).catch(() => undefined);
    await this.audit(userId, roles, id, 'team_member_deleted');
    return { deleted: true };
  }

  async setPhoto(userId: string, roles: string[], id: string, contentType: string | undefined, body: unknown): Promise<AdminTeamMember> {
    const row = await this.memberRow(id);
    if (!Buffer.isBuffer(body) || body.length === 0) throw new BadRequestException('Send the photo as the raw request body with its own Content-Type.');
    const mime = (contentType || '').split(';')[0].trim().toLowerCase();
    if (!PHOTO_TYPES.includes(mime)) throw new BadRequestException('Only JPEG, PNG and WebP photos are accepted.');
    if (body.length > PHOTO_MAX_BYTES) throw new BadRequestException('Photos must be 8 MB or smaller.');
    if (!matchesMagicBytes(body, mime)) throw new BadRequestException('The file content does not match its image type.');
    const verdict = await this.scanner.scan(body, mime);
    if (verdict.status === 'infected') throw new BadRequestException(verdict.detail || 'The file was rejected by the safety scan.');

    const key = `team-photos/${id}/${crypto.randomUUID()}`;
    await this.storage.put(key, body, mime);
    try {
      await this.db.query(`UPDATE team_members SET photo_key = $2, photo_mime = $3, updated_at = NOW() WHERE id = $1`, [id, key, mime]);
    } catch (err) {
      await this.storage.remove(key).catch(() => undefined);
      throw err;
    }
    if (row.photo_key) await this.storage.remove(row.photo_key).catch(() => undefined);
    await this.audit(userId, roles, id, 'team_photo_set');
    return mapAdminMember(await this.memberRow(id));
  }

  async removePhoto(userId: string, roles: string[], id: string): Promise<AdminTeamMember> {
    const row = await this.memberRow(id);
    if (row.photo_key) {
      await this.db.query(`UPDATE team_members SET photo_key = NULL, photo_mime = NULL, updated_at = NOW() WHERE id = $1`, [id]);
      await this.storage.remove(row.photo_key).catch(() => undefined);
      await this.audit(userId, roles, id, 'team_photo_removed');
    }
    return mapAdminMember(await this.memberRow(id));
  }

  /* ------------------------------------------------------------ values (staff) */

  async listValues(): Promise<AdminSiteValue[]> {
    const r = await this.db.query(`SELECT * FROM site_values ORDER BY sort_order ASC, created_at ASC`);
    return r.rows.map(mapAdminValue);
  }

  async createValue(userId: string, roles: string[], dto: SiteValueDto): Promise<AdminSiteValue> {
    if (!dto.title?.trim() || !dto.body?.trim()) throw new BadRequestException('A title and a description are required.');
    const { cols, vals } = this.columns(VALUE_COLUMNS, dto);
    const r = await this.db.query(`INSERT INTO site_values (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`, vals);
    await this.audit(userId, roles, r.rows[0].id, 'site_value_created');
    return mapAdminValue(r.rows[0]);
  }

  async updateValue(userId: string, roles: string[], id: string, dto: SiteValueDto): Promise<AdminSiteValue> {
    this.checkId(id);
    if ((dto.title !== undefined && !dto.title.trim()) || (dto.body !== undefined && !dto.body.trim())) {
      throw new BadRequestException('The title and description cannot be empty.');
    }
    const { cols, vals } = this.columns(VALUE_COLUMNS, dto);
    if (cols.length) {
      const r = await this.db.query(`UPDATE site_values SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_at = NOW() WHERE id = $1 RETURNING *`, [id, ...vals]);
      if (r.rows.length === 0) throw new NotFoundException('Value not found.');
      await this.audit(userId, roles, id, 'site_value_updated', { fields: Object.keys(dto) });
      return mapAdminValue(r.rows[0]);
    }
    const r = await this.db.query(`SELECT * FROM site_values WHERE id = $1`, [id]);
    if (r.rows.length === 0) throw new NotFoundException('Value not found.');
    return mapAdminValue(r.rows[0]);
  }

  async deleteValue(userId: string, roles: string[], id: string) {
    this.checkId(id);
    const r = await this.db.query(`DELETE FROM site_values WHERE id = $1 RETURNING id`, [id]);
    if (r.rows.length === 0) throw new NotFoundException('Value not found.');
    await this.audit(userId, roles, id, 'site_value_deleted');
    return { deleted: true };
  }
}
