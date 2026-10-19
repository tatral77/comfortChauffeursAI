import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { Pool, PoolClient, QueryResult } from 'pg';
import { readFileSync } from 'fs';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private pool: Pool;
  private isConnected = false;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is not set. Refusing to start without an explicit database.');
    }

    this.pool = new Pool({
      connectionString,
      ssl: DatabaseService.buildSsl(),
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    });

    this.pool.on('error', (err) => {
      this.logger.error('Unexpected error on idle database client', err);
    });
  }

  /**
   * TLS to PostgreSQL.
   *  - DATABASE_SSL=false           : no TLS (local development only)
   *  - DATABASE_SSL_CA=<path|PEM>   : full certificate verification against that CA (recommended;
   *                                   download the CA from Supabase > Database > SSL configuration)
   *  - otherwise                    : encrypted but UNVERIFIED (vulnerable to man-in-the-middle)
   */
  private static buildSsl(): false | { rejectUnauthorized: boolean; ca?: string } {
    if (process.env.DATABASE_SSL === 'false') return false;
    const ca = process.env.DATABASE_SSL_CA;
    if (ca) {
      const pem = ca.includes('BEGIN CERTIFICATE') ? ca : readFileSync(ca, 'utf8');
      return { rejectUnauthorized: true, ca: pem };
    }
    if (process.env.NODE_ENV === 'production') {
      new Logger(DatabaseService.name).warn(
        'DATABASE_SSL_CA is not set: database TLS is encrypted but the server certificate is NOT verified.'
      );
    }
    return { rejectUnauthorized: false };
  }

  async onModuleInit() {
    try {
      const client = await this.pool.connect();
      const res = await client.query('SELECT NOW()');
      this.isConnected = true;
      client.release();
      let target = '';
      try {
        const u = new URL(process.env.DATABASE_URL as string);
        target = ` to ${u.host}${u.pathname}`;
      } catch {
        /* keep the plain message */
      }
      this.logger.log(`Database connected successfully${target} at ${res.rows[0].now}`);
    } catch (err: any) {
      this.logger.warn(`Could not connect to external database: ${err.message}. Running in resilient mode.`);
    }
  }

  async onModuleDestroy() {
    await this.pool.end();
  }

  getPool(): Pool {
    return this.pool;
  }

  async query<T = any>(text: string, params?: any[]): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params);
  }

  async getClient(): Promise<PoolClient> {
    return this.pool.connect();
  }

  async transaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
