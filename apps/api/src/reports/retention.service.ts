import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

/**
 * Privacy retention. A chauffeur's position is recorded only with a ride status change, to settle disputes about where a
 * pickup or drop-off happened. It is never shown to customers or suppliers, and is erased after a configurable number of
 * days (business_settings.privacy.locationRetentionDays, default 30). The status event itself is kept for the audit trail.
 * Disabled in tests with RETENTION_SWEEPER=false.
 */
@Injectable()
export class RetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RetentionService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly db: DatabaseService) {}

  onModuleInit() {
    if (process.env.RETENTION_SWEEPER === 'false') return;
    const run = () => this.run(null).catch((e) => this.logger.warn(`retention run failed: ${e.message}`));
    setTimeout(run, 180_000).unref();
    this.timer = setInterval(run, 24 * 60 * 60 * 1000);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async settings() {
    const v = (await this.db.query(`SELECT value FROM business_settings WHERE key = 'privacy'`)).rows[0]?.value || {};
    const days = Number(v.locationRetentionDays);
    return { locationRetentionDays: Number.isFinite(days) && days >= 1 && days <= 3650 ? Math.floor(days) : 30 };
  }

  async run(actorId: string | null) {
    const { locationRetentionDays } = await this.settings();
    const r = await this.db.query(
      `UPDATE service_events SET location_lat = NULL, location_lng = NULL
       WHERE (location_lat IS NOT NULL OR location_lng IS NOT NULL) AND occurred_at < NOW() - make_interval(days => $1) RETURNING id`, [locationRetentionDays]
    );
    if (r.rows.length) {
      await this.db.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'system','privacy','location','privacy.location_erased',$2)`,
        [actorId, JSON.stringify({ rows: r.rows.length, olderThanDays: locationRetentionDays })]
      );
    }
    // Live positions from journeys are removed on the same schedule.
    const pings = await this.db.query(`DELETE FROM job_location_pings WHERE recorded_at < NOW() - make_interval(days => $1) RETURNING id`, [locationRetentionDays]);
    return { locationErased: r.rows.length + pings.rows.length, retentionDays: locationRetentionDays };
  }
}
