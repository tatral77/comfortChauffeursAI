import { Logger } from '@nestjs/common';
import { StorageAdapter, DOCUMENT_ALLOWED_MIME, DOCUMENT_MAX_BYTES } from './storage.adapter';

/**
 * Supabase Storage over its REST API using the server-only service-role key.
 * The bucket is created PRIVATE; files are only reachable through short-lived signed URLs that
 * the API issues after its own authorisation check.
 */
export class SupabaseStorageAdapter implements StorageAdapter {
  readonly name = 'supabase' as const;
  private readonly logger = new Logger(SupabaseStorageAdapter.name);
  private readonly base: string;
  private readonly key: string;
  private readonly bucket: string;

  constructor() {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for the Supabase storage driver.');
    }
    this.base = `${url.replace(/\/$/, '')}/storage/v1`;
    this.key = key;
    this.bucket = process.env.SUPABASE_DOCUMENTS_BUCKET || 'compliance-documents';
    void this.ensureBucket();
  }

  private headers(extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${this.key}`, apikey: this.key, ...extra };
  }

  private path(key: string): string {
    return key.split('/').map(encodeURIComponent).join('/');
  }

  /** Idempotent: creates the bucket as private with type and size limits (409 = already exists). */
  private async ensureBucket() {
    try {
      const res = await fetch(`${this.base}/bucket`, {
        method: 'POST',
        headers: this.headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          id: this.bucket,
          name: this.bucket,
          public: false,
          file_size_limit: DOCUMENT_MAX_BYTES,
          allowed_mime_types: [...DOCUMENT_ALLOWED_MIME]
        })
      });
      if (!res.ok && res.status !== 409 && !(await res.text()).includes('already exists')) {
        this.logger.warn(`Could not ensure private bucket "${this.bucket}" (HTTP ${res.status}).`);
      }
    } catch (err: any) {
      this.logger.warn(`Storage bucket check failed: ${err.message}`);
    }
  }

  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    const res = await fetch(`${this.base}/object/${this.bucket}/${this.path(key)}`, {
      method: 'POST',
      headers: this.headers({ 'Content-Type': contentType, 'x-upsert': 'false' }),
      body: new Uint8Array(data)
    });
    if (!res.ok) throw new Error(`Storage upload failed (HTTP ${res.status}).`);
  }

  async get(key: string): Promise<Buffer | null> {
    const res = await fetch(`${this.base}/object/${this.bucket}/${this.path(key)}`, {
      headers: this.headers()
    });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw new Error(`Storage read failed (HTTP ${res.status}).`);
    return Buffer.from(await res.arrayBuffer());
  }

  async remove(key: string): Promise<void> {
    await fetch(`${this.base}/object/${this.bucket}`, {
      method: 'DELETE',
      headers: this.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes: [key] })
    }).catch(() => undefined);
  }

  async createSignedDownloadUrl(key: string, ttlSeconds: number, filename: string): Promise<string> {
    const res = await fetch(`${this.base}/object/sign/${this.bucket}/${this.path(key)}`, {
      method: 'POST',
      headers: this.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expiresIn: ttlSeconds })
    });
    if (!res.ok) throw new Error(`Could not sign download URL (HTTP ${res.status}).`);
    const { signedURL } = (await res.json()) as { signedURL: string };
    const sep = signedURL.includes('?') ? '&' : '?';
    return `${this.base}${signedURL}${sep}download=${encodeURIComponent(filename)}`;
  }
}
