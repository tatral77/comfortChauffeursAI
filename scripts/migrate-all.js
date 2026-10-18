// Applies every supabase/migrations/*.sql in order, then seed.sql, to DATABASE_URL.
// Usage: DATABASE_URL=... [DATABASE_SSL=false] node scripts/migrate-all.js
const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

(async () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const ssl = process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false };
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl });
  await client.connect();
  // Supabase-managed roles referenced by policies; create them on plain Postgres.
  await client.query(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
  END $$;`).catch(() => {});
  const dir = path.join(__dirname, '../supabase/migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    process.stdout.write(`Applying ${f} ... `);
    await client.query(fs.readFileSync(path.join(dir, f), 'utf8'));
    console.log('ok');
  }
  process.stdout.write('Applying seed.sql ... ');
  await client.query(fs.readFileSync(path.join(__dirname, '../supabase/seed.sql'), 'utf8'));
  console.log('ok');
  await client.end();
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
