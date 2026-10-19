// Applies every supabase/migrations/*.sql in order, then seed.sql, to DATABASE_URL.
// Usage: DATABASE_URL=... [DATABASE_SSL=false] node scripts/migrate-all.js [--from=<migration prefix>] [--no-seed]
//   --from=20261020000001   apply only migrations whose file name sorts at or after this prefix (upgrading an existing database)
//   --no-seed               skip supabase/seed.sql
//   --env=apps/api/.env     read DATABASE_URL (and DATABASE_SSL) from this env file instead of the shell
//   --check                 read-only: report which recent migrations are still pending, change nothing
const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

(async () => {
  const envArg = (process.argv.find((a) => a.startsWith('--env=')) || '').slice('--env='.length);
  if (envArg) require('dotenv').config({ path: path.resolve(envArg), override: true });
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const ssl = process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false };
  // Schema changes need a session-mode connection: Supabase's transaction pooler (port 6543) can reject them.
  let connectionString = process.env.DATABASE_URL;
  const parsed = new URL(connectionString);
  if (!process.argv.includes('--check') && parsed.port === '6543' && parsed.hostname.endsWith('pooler.supabase.com')) {
    parsed.port = '5432';
    connectionString = parsed.toString();
    console.log('Using the session pooler (port 5432) for schema changes.');
  }
  const client = new Client({ connectionString, ssl });
  await client.connect();

  if (process.argv.includes('--check')) {
    const probes = [
      ['20261020000001_security_hardening', 'profiles', 'token_version'],
      ['20261020000001_security_hardening', 'email_outbox', 'locked_until'],
      ['20261021000001_document_storage', 'compliance_documents', 'storage_key'],
      ['20261022000001_idempotency_state', 'submission_idempotency', 'status'],
      ['20261023000001_fleet_management', 'vehicle_images', 'is_primary']
    ];
    console.log(`Target database host: ${new URL(process.env.DATABASE_URL).host}`);
    let pending = 0;
    for (const [mig, table, col] of probes) {
      const r = await client.query(
        `SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name=$2`,
        [table, col]
      );
      const ok = r.rowCount > 0;
      if (!ok) pending++;
      console.log(`${ok ? 'applied ' : 'PENDING '} ${mig}  (${table}.${col})`);
    }
    await client.end();
    process.exit(pending ? 3 : 0);
  }
  // Supabase-managed roles referenced by policies; create them on plain Postgres.
  await client.query(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
  END $$;`).catch(() => {});
  const dir = path.join(__dirname, '../supabase/migrations');
  const fromArg = (process.argv.find((a) => a.startsWith('--from=')) || '').slice('--from='.length);
  const skipSeed = process.argv.includes('--no-seed');
  const host = new URL(process.env.DATABASE_URL).host;
  console.log(`Target database host: ${host}${fromArg ? `  (migrations from ${fromArg})` : ''}`);
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql') && (!fromArg || x >= fromArg)).sort()) {
    process.stdout.write(`Applying ${f} ... `);
    await client.query(fs.readFileSync(path.join(dir, f), 'utf8'));
    console.log('ok');
  }
  if (!skipSeed) {
    process.stdout.write('Applying seed.sql ... ');
    await client.query(fs.readFileSync(path.join(__dirname, '../supabase/seed.sql'), 'utf8'));
    console.log('ok');
  }
  await client.end();
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
