import {
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  CmsPageDto,
  UpdateCmsPageDto,
  UserProfile
} from '@comfort-chauffeurs/contracts';

@Injectable()
export class CmsService {
  constructor(private readonly db: DatabaseService) {}

  async getPublishedPage(slug: string): Promise<CmsPageDto> {
    const res = await this.db.query(
      `SELECT id, slug, title, content, status, updated_at
       FROM cms_pages
       WHERE slug = $1 AND status = 'published'`,
      [slug]
    );

    if (res.rows.length === 0) {
      throw new NotFoundException(`Page '${slug}' was not found.`);
    }

    const r = res.rows[0];
    return {
      id: r.id,
      slug: r.slug,
      title: r.title,
      content: r.content,
      status: r.status,
      updatedAt: r.updated_at
    };
  }

  async getAllPages(): Promise<CmsPageDto[]> {
    const res = await this.db.query(
      `SELECT id, slug, title, content, status, updated_at
       FROM cms_pages
       ORDER BY title ASC`
    );

    return res.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      content: r.content,
      status: r.status,
      updatedAt: r.updated_at
    }));
  }

  async upsertPage(slug: string, dto: UpdateCmsPageDto, user: UserProfile): Promise<CmsPageDto> {
    const res = await this.db.query(
      `INSERT INTO cms_pages (slug, title, content, status, updated_by_user_id, updated_at, published_at)
       VALUES ($1, $2, $3, $4::varchar, $5, NOW(), CASE WHEN $4::varchar = 'published' THEN NOW() ELSE NULL END)
       ON CONFLICT (slug) DO UPDATE
       SET title = EXCLUDED.title,
           content = EXCLUDED.content,
           status = EXCLUDED.status,
           updated_by_user_id = EXCLUDED.updated_by_user_id,
           updated_at = NOW(),
           published_at = CASE WHEN EXCLUDED.status = 'published' THEN NOW() ELSE cms_pages.published_at END
       RETURNING id, slug, title, content, status, updated_at`,
      [slug, dto.title, dto.content, dto.status, user.id]
    );

    const r = res.rows[0];

    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1, 'editor', 'cms_page', $2, 'upsert', $3)`,
      [user.id, r.id, JSON.stringify({ slug, status: dto.status })]
    );

    return {
      id: r.id,
      slug: r.slug,
      title: r.title,
      content: r.content,
      status: r.status,
      updatedAt: r.updated_at
    };
  }
}
