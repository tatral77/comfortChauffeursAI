import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

/**
 * Which routes belong to which rollout flag. Matching is on the path with any /api/v1 prefix removed.
 * A route that matches no entry is never affected by flags.
 */
export const FLAG_ROUTES: Array<{ flag: string; pattern: RegExp }> = [
  { flag: 'dispatch.supplier_quotations', pattern: /^\/supplier\/opportunities\/[^/]+\/quotation(\/|$)/ },
  { flag: 'dispatch.external_marketplace', pattern: /^\/(admin\/(dispatch-groups|opportunities)|admin\/jobs\/[^/]+\/opportunities|supplier\/opportunities)(\/|$)/ },
  { flag: 'ride.waiting_sessions', pattern: /^\/(chauffeur\/jobs\/[^/]+\/waiting|admin\/waiting-sessions|admin\/jobs\/[^/]+\/waiting|admin\/bookings\/[^/]+\/waiting|customer\/bookings\/[^/]+\/waiting)/ },
  { flag: 'reviews.customer_ratings', pattern: /^\/(customer\/jobs\/[^/]+\/review|customer\/bookings\/[^/]+\/reviews)/ },
  { flag: 'finance.supplier_ledger', pattern: /^\/(admin\/finance\/(suppliers|collections|journal)|collections\/|supplier\/account)/ },
  { flag: 'finance.payment_links', pattern: /^\/(admin\/payments\/links|pay\/links)/ },
  { flag: 'finance.refund_workflow', pattern: /^\/admin\/refunds/ },
  { flag: 'mobile.manager_workspace', pattern: /^\/(admin\/staff-bookings|conversations\/)/ }
];

/**
 * Rollout switches. They only take effect when FEATURE_FLAGS_ENFORCED=true, so a database that is already in use is never
 * locked out by upgrading; production turns enforcement on at go-live and switches features on one by one.
 */
@Injectable()
export class FeatureFlagsService {
  private cache = new Map<string, { at: number; enabled: boolean }>();
  constructor(private readonly db: DatabaseService) {}

  get enforced() { return process.env.FEATURE_FLAGS_ENFORCED === 'true'; }

  flagFor(path: string): string | null {
    const p = path.replace(/^\/api\/v1/, '').split('?')[0];
    return FLAG_ROUTES.find((r) => r.pattern.test(p))?.flag || null;
  }

  async isEnabled(flag: string): Promise<boolean> {
    const hit = this.cache.get(flag);
    if (hit && Date.now() - hit.at < 10_000) return hit.enabled;
    const row = (await this.db.query(`SELECT enabled FROM feature_flags WHERE key = $1`, [flag])).rows[0];
    const enabled = !!row?.enabled;
    this.cache.set(flag, { at: Date.now(), enabled });
    return enabled;
  }

  async list() {
    return (await this.db.query(`SELECT key, enabled, description, updated_at FROM feature_flags ORDER BY key`)).rows
      .map((r: any) => ({ key: r.key, enabled: r.enabled, description: r.description, updatedAt: r.updated_at }));
  }

  async set(actorId: string, key: string, enabled: boolean, reason: string) {
    const prev = (await this.db.query(`SELECT enabled FROM feature_flags WHERE key = $1`, [key])).rows[0];
    if (!prev) return null;
    await this.db.query(`UPDATE feature_flags SET enabled = $2, updated_by = $3, updated_at = NOW() WHERE key = $1`, [key, enabled, actorId]);
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, previous_state, new_state, metadata) VALUES ($1,'admin','feature_flag',$2,'feature_flag.changed',$3,$4,$5)`,
      [actorId, key, JSON.stringify({ enabled: prev.enabled }), JSON.stringify({ enabled }), JSON.stringify({ reason })]
    );
    this.cache.delete(key);
    return { key, enabled };
  }
}
