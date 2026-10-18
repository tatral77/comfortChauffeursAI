import { Injectable, ConflictException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import * as crypto from 'crypto';

@Injectable()
export class IdempotencyService {
  constructor(private readonly db: DatabaseService) {}

  hash(data: any): string {
    const str = typeof data === 'string' ? data : JSON.stringify(data);
    return crypto.createHash('sha256').update(str).digest('hex');
  }

  async check(key: string, endpoint: string, payload: any): Promise<any | null> {
    if (!key) return null;
    const keyHash = this.hash(key);
    const requestHash = this.hash(payload);

    try {
      const res = await this.db.query(
        `SELECT request_hash, response_payload, expires_at FROM submission_idempotency WHERE key_hash = $1`,
        [keyHash]
      );

      if (res.rows.length > 0) {
        const row = res.rows[0];
        if (new Date(row.expires_at) > new Date()) {
          if (row.request_hash !== requestHash) {
            throw new ConflictException(
              'Idempotency key was previously used with a different request payload.'
            );
          }
          return row.response_payload;
        }
      }
    } catch (err) {
      if (err instanceof ConflictException) throw err;
      // If db check fails, proceed without caching
    }

    return null;
  }

  async store(key: string, endpoint: string, payload: any, reference: string, response: any): Promise<void> {
    if (!key) return;
    const keyHash = this.hash(key);
    const requestHash = this.hash(payload);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    try {
      await this.db.query(
        `INSERT INTO submission_idempotency (key_hash, endpoint, request_hash, related_reference, response_payload, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (key_hash) DO NOTHING`,
        [keyHash, endpoint, requestHash, reference, JSON.stringify(response), expiresAt]
      );
    } catch (err) {
      // non-fatal for idempotency storage
    }
  }
}
