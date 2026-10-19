import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AdminSiteStat, AdminTestimonial, SiteStat, Testimonial, TestimonialSource } from '@comfort-chauffeurs/contracts';
import { DatabaseService } from '../database/database.service';
import { ID_PATTERN } from '../vehicles/id.pipe';
import { SiteStatDto, TestimonialDto } from './dto/site-content.dto';

const TESTIMONIAL_COLUMNS: Record<string, string> = {
  authorName: 'author_name',
  authorDetail: 'author_detail',
  body: 'body',
  rating: 'rating',
  source: 'source',
  sourceUrl: 'source_url',
  serviceType: 'service_type',
  consentConfirmed: 'consent_confirmed',
  isPublished: 'is_published',
  sortOrder: 'sort_order'
};
const STAT_COLUMNS: Record<string, string> = {
  label: 'label',
  value: 'value',
  note: 'note',
  isPublished: 'is_published',
  sortOrder: 'sort_order'
};

const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : v);

const mapTestimonial = (r: any): Testimonial => ({
  id: r.id,
  authorName: r.author_name,
  authorDetail: r.author_detail,
  body: r.body,
  rating: r.rating,
  source: r.source as TestimonialSource,
  sourceUrl: r.source_url,
  serviceType: r.service_type,
  sortOrder: r.sort_order
});
const mapAdminTestimonial = (r: any): AdminTestimonial => ({
  ...mapTestimonial(r),
  consentConfirmed: r.consent_confirmed,
  isPublished: r.is_published
});
const mapStat = (r: any): SiteStat => ({ id: r.id, label: r.label, value: r.value, note: r.note, sortOrder: r.sort_order });
const mapAdminStat = (r: any): AdminSiteStat => ({ ...mapStat(r), isPublished: r.is_published });

@Injectable()
export class SiteContentService {
  private readonly logger = new Logger(SiteContentService.name);

  constructor(private readonly db: DatabaseService) {}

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

  /* ---------------------------------------------------------------- public */

  async publicTestimonials(): Promise<Testimonial[]> {
    const r = await this.db.query(`SELECT * FROM testimonials WHERE is_published = true ORDER BY sort_order ASC, created_at ASC LIMIT 24`);
    return r.rows.map(mapTestimonial);
  }

  async publicStats(): Promise<SiteStat[]> {
    const r = await this.db.query(`SELECT * FROM site_stats WHERE is_published = true ORDER BY sort_order ASC, created_at ASC LIMIT 6`);
    return r.rows.map(mapStat);
  }

  /* ---------------------------------------------------------------- reviews (staff) */

  async listTestimonials(): Promise<AdminTestimonial[]> {
    const r = await this.db.query(`SELECT * FROM testimonials ORDER BY sort_order ASC, created_at ASC`);
    return r.rows.map(mapAdminTestimonial);
  }

  private async getTestimonialRow(id: string) {
    this.checkId(id);
    const r = await this.db.query(`SELECT * FROM testimonials WHERE id = $1`, [id]);
    if (r.rows.length === 0) throw new NotFoundException('Review not found.');
    return r.rows[0];
  }

  async createTestimonial(userId: string, roles: string[], dto: TestimonialDto): Promise<AdminTestimonial> {
    if (!dto.authorName?.trim() || !dto.body?.trim()) throw new BadRequestException('A reviewer name and the review text are required.');
    this.assertPublishable(dto, { consent_confirmed: false });
    const { cols, vals } = this.columns(TESTIMONIAL_COLUMNS, dto);
    const r = await this.db.query(
      `INSERT INTO testimonials (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
      vals
    );
    await this.audit(userId, roles, r.rows[0].id, 'testimonial_created', { published: !!dto.isPublished });
    return mapAdminTestimonial(r.rows[0]);
  }

  async updateTestimonial(userId: string, roles: string[], id: string, dto: TestimonialDto): Promise<AdminTestimonial> {
    const existing = await this.getTestimonialRow(id);
    if (dto.authorName !== undefined && !dto.authorName.trim()) throw new BadRequestException('The reviewer name cannot be empty.');
    if (dto.body !== undefined && !dto.body.trim()) throw new BadRequestException('The review text cannot be empty.');
    this.assertPublishable(dto, existing);
    const { cols, vals } = this.columns(TESTIMONIAL_COLUMNS, dto);
    // Withdrawing consent also takes the review off the site.
    if (dto.consentConfirmed === false && dto.isPublished === undefined) {
      cols.push('is_published');
      vals.push(false);
    }
    if (cols.length) {
      await this.db.query(
        `UPDATE testimonials SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_at = NOW() WHERE id = $1`,
        [id, ...vals]
      );
      await this.audit(userId, roles, id, 'testimonial_updated', { fields: Object.keys(dto) });
    }
    return mapAdminTestimonial(await this.getTestimonialRow(id));
  }

  async deleteTestimonial(userId: string, roles: string[], id: string) {
    await this.getTestimonialRow(id);
    await this.db.query(`DELETE FROM testimonials WHERE id = $1`, [id]);
    await this.audit(userId, roles, id, 'testimonial_deleted');
    return { deleted: true };
  }

  /** A review goes live only with confirmed consent (the database enforces the same rule). */
  private assertPublishable(dto: TestimonialDto, existing: { consent_confirmed: boolean }) {
    const consent = dto.consentConfirmed !== undefined ? dto.consentConfirmed : existing.consent_confirmed;
    if (dto.isPublished === true && !consent) {
      throw new BadRequestException('Confirm that the review is genuine and the customer agreed to it being shown before publishing it.');
    }
  }

  /* ---------------------------------------------------------------- figures (staff) */

  async listStats(): Promise<AdminSiteStat[]> {
    const r = await this.db.query(`SELECT * FROM site_stats ORDER BY sort_order ASC, created_at ASC`);
    return r.rows.map(mapAdminStat);
  }

  async createStat(userId: string, roles: string[], dto: SiteStatDto): Promise<AdminSiteStat> {
    if (!dto.label?.trim() || !dto.value?.trim()) throw new BadRequestException('A label and a value are required.');
    const { cols, vals } = this.columns(STAT_COLUMNS, dto);
    const r = await this.db.query(
      `INSERT INTO site_stats (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
      vals
    );
    await this.audit(userId, roles, r.rows[0].id, 'site_stat_created');
    return mapAdminStat(r.rows[0]);
  }

  async updateStat(userId: string, roles: string[], id: string, dto: SiteStatDto): Promise<AdminSiteStat> {
    this.checkId(id);
    if ((dto.label !== undefined && !dto.label.trim()) || (dto.value !== undefined && !dto.value.trim())) {
      throw new BadRequestException('The label and value cannot be empty.');
    }
    const { cols, vals } = this.columns(STAT_COLUMNS, dto);
    if (cols.length) {
      const r = await this.db.query(
        `UPDATE site_stats SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id, ...vals]
      );
      if (r.rows.length === 0) throw new NotFoundException('Figure not found.');
      await this.audit(userId, roles, id, 'site_stat_updated', { fields: Object.keys(dto) });
      return mapAdminStat(r.rows[0]);
    }
    const r = await this.db.query(`SELECT * FROM site_stats WHERE id = $1`, [id]);
    if (r.rows.length === 0) throw new NotFoundException('Figure not found.');
    return mapAdminStat(r.rows[0]);
  }

  async deleteStat(userId: string, roles: string[], id: string) {
    this.checkId(id);
    const r = await this.db.query(`DELETE FROM site_stats WHERE id = $1 RETURNING id`, [id]);
    if (r.rows.length === 0) throw new NotFoundException('Figure not found.');
    await this.audit(userId, roles, id, 'site_stat_deleted');
    return { deleted: true };
  }

  private columns(map: Record<string, string>, dto: object) {
    const cols: string[] = [];
    const vals: unknown[] = [];
    for (const [key, col] of Object.entries(map)) {
      const v = (dto as any)[key];
      if (v === undefined) continue;
      cols.push(col);
      vals.push(clean(v) === '' ? null : clean(v));
    }
    return { cols, vals };
  }
}
