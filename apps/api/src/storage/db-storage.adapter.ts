import { Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { LocalStorageAdapter } from './local-storage.adapter';

/**
 * Keeps stored files (vehicle photos, compliance documents) in PostgreSQL, so they survive redeploys. A server's own disk is wiped
 * whenever the service is rebuilt, which made uploaded photos disappear. Signed download links work exactly as for local storage.
 * Used unless LOCAL_STORAGE_DIR is set (for example to a mounted volume).
 */
export class DatabaseStorageAdapter extends LocalStorageAdapter {
  private readonly log = new Logger('DatabaseStorage');
  private ready: Promise<void> | null = null;

  constructor(private readonly db: DatabaseService) {
    super();
  }

  private ensureTable(): Promise<void> {
    if (!this.ready) {
      this.ready = this.db
        .query(`CREATE TABLE IF NOT EXISTS storage_objects (
                  key TEXT PRIMARY KEY,
                  data BYTEA NOT NULL,
                  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )`)
        .then(() => undefined)
        .catch((e) => { this.ready = null; this.log.error('Could not prepare storage_objects', e as any); throw e; });
    }
    return this.ready;
  }

  async put(key: string, data: Buffer): Promise<void> {
    await this.ensureTable();
    await this.db.query(`INSERT INTO storage_objects (key, data) VALUES ($1, $2)`, [key, data]);
  }

  async get(key: string): Promise<Buffer | null> {
    await this.ensureTable();
    const r = await this.db.query(`SELECT data FROM storage_objects WHERE key = $1`, [key]);
    return r.rows[0]?.data ?? null;
  }

  async remove(key: string): Promise<void> {
    await this.ensureTable();
    await this.db.query(`DELETE FROM storage_objects WHERE key = $1`, [key]);
  }
}
