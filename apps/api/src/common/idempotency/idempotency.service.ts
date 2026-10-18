import { Injectable, ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import * as crypto from 'crypto';

const TTL_MS = 24 * 60 * 60 * 1000;
const STALE_IN_PROGRESS_MS = 2 * 60 * 1000;

/**
 * Idempotent command execution.
 *
 * The key is claimed with an atomic INSERT before the business operation runs, so concurrent
 * duplicates (double click, retry racing the original) cannot both execute:
 *   - same key, same endpoint, same payload, finished   -> the stored response is replayed
 *   - same key, still running                           -> 409 (client retries shortly)
 *   - same key, different payload or endpoint           -> 409 (key reuse is rejected)
 * If the operation fails, the claim is released so the client can retry with the same key.
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly db: DatabaseService) {}

  hash(data: any): string {
    const str = typeof data === 'string' ? data : JSON.stringify(data);
    return crypto.createHash('sha256').update(str).digest('hex');
  }

  async run<T extends { reference?: string }>(
    key: string | undefined,
    endpoint: string,
    payload: unknown,
    operation: () => Promise<T>
  ): Promise<T> {
    if (!key) return operation();
    if (key.length > 200) throw new HttpException('Idempotency-Key is too long.', HttpStatus.BAD_REQUEST);

    const keyHash = this.hash(key);
    const requestHash = this.hash(payload);

    const replay = await this.claim(keyHash, endpoint, requestHash);
    if (replay !== null) return replay as T;

    try {
      const response = await operation();
      await this.db.query(
        `UPDATE submission_idempotency
         SET status = 'completed', related_reference = $2, response_payload = $3
         WHERE key_hash = $1`,
        [keyHash, response.reference || 'n/a', JSON.stringify(response)]
      );
      return response;
    } catch (err) {
      await this.db.query(`DELETE FROM submission_idempotency WHERE key_hash = $1 AND status = 'in_progress'`, [keyHash]).catch(() => undefined);
      throw err;
    }
  }

  /** Returns null when this caller now owns the key, or the stored response to replay. */
  private async claim(keyHash: string, endpoint: string, requestHash: string): Promise<any | null> {
    const expiresAt = new Date(Date.now() + TTL_MS);

    for (let attempt = 0; attempt < 2; attempt++) {
      const inserted = await this.db.query(
        `INSERT INTO submission_idempotency
           (key_hash, endpoint, request_hash, related_reference, response_payload, expires_at, status)
         VALUES ($1, $2, $3, 'pending', '{}'::jsonb, $4, 'in_progress')
         ON CONFLICT (key_hash) DO NOTHING
         RETURNING key_hash`,
        [keyHash, endpoint, requestHash, expiresAt]
      );
      if (inserted.rowCount === 1) return null;

      const res = await this.db.query(
        `SELECT endpoint, request_hash, response_payload, expires_at, status, created_at
         FROM submission_idempotency WHERE key_hash = $1`,
        [keyHash]
      );
      const row = res.rows[0];
      if (!row) continue; // released between INSERT and SELECT: try to claim again

      const expired = new Date(row.expires_at) <= new Date();
      const staleRunning =
        row.status === 'in_progress' && Date.now() - new Date(row.created_at).getTime() > STALE_IN_PROGRESS_MS;
      if (expired || staleRunning) {
        // Re-evaluate the condition in SQL (JS Dates lose microseconds) so we only remove what is truly stale.
        await this.db.query(
          `DELETE FROM submission_idempotency
           WHERE key_hash = $1
             AND (expires_at <= NOW()
                  OR (status = 'in_progress' AND created_at < NOW() - ($2 || ' milliseconds')::interval))`,
          [keyHash, String(STALE_IN_PROGRESS_MS)]
        );
        continue;
      }

      if (row.endpoint !== endpoint || row.request_hash !== requestHash) {
        throw new ConflictException('Idempotency key was previously used with a different request.');
      }
      if (row.status !== 'completed') {
        throw new HttpException(
          'A request with this Idempotency-Key is still being processed. Retry shortly.',
          HttpStatus.CONFLICT
        );
      }
      return row.response_payload;
    }
    throw new ConflictException('Could not acquire the idempotency key. Please retry.');
  }
}
