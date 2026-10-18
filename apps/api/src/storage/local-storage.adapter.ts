import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { StorageAdapter } from './storage.adapter';
import { getJwtSecret } from '../auth/jwt.util';

/**
 * Development / test driver that stores objects on local disk and issues HMAC-signed, expiring
 * URLs served by StorageController. Refuses to start in production.
 */
export class LocalStorageAdapter implements StorageAdapter {
  readonly name = 'local' as const;
  private readonly root: string;

  constructor() {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('The local storage driver must not be used in production. Set STORAGE_DRIVER=supabase.');
    }
    this.root = path.resolve(process.env.LOCAL_STORAGE_DIR || '.storage-local');
  }

  private file(key: string): string {
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error('Invalid storage key.');
    return full;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const f = this.file(key);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, data, { flag: 'wx' });
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await fs.readFile(this.file(key));
    } catch {
      return null;
    }
  }

  async remove(key: string): Promise<void> {
    await fs.rm(this.file(key), { force: true });
  }

  async createSignedDownloadUrl(key: string, ttlSeconds: number, filename: string): Promise<string> {
    const body = Buffer.from(JSON.stringify({ k: key, exp: Math.floor(Date.now() / 1000) + ttlSeconds, fn: filename })).toString('base64url');
    const sig = crypto.createHmac('sha256', getJwtSecret()).update(`storage:${body}`).digest('base64url');
    const base = (process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 4000}`).replace(/\/$/, '');
    return `${base}/api/v1/storage/local/${body}.${sig}`;
  }

  /** Validates a token minted by createSignedDownloadUrl. */
  verifyToken(token: string): { key: string; filename: string } | null {
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const expected = crypto.createHmac('sha256', getJwtSecret()).update(`storage:${body}`).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
      if (!payload.exp || payload.exp < Date.now() / 1000) return null;
      return { key: payload.k, filename: payload.fn };
    } catch {
      return null;
    }
  }
}
