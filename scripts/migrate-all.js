// Applies every db/migrations/*.sql in order, then seed.sql, to DATABASE_URL.
// Usage: DATABASE_URL=... [DATABASE_SSL=false] node scripts/migrate-all.js [--from=<migration prefix>] [--no-seed]
//   --from=20261020000001   apply only migrations whose file name sorts at or after this prefix (upgrading an existing database)
//   --no-seed               skip db/seed.sql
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
  const connectionString = process.env.DATABASE_URL;
  const client = new Client({ connectionString, ssl });
  await client.connect();

  if (process.argv.includes('--check')) {
    const probes = [
      ['20261020000001_security_hardening', 'profiles', 'token_version'],
      ['20261020000001_security_hardening', 'email_outbox', 'locked_until'],
      ['20261021000001_document_storage', 'compliance_documents', 'storage_key'],
      ['20261022000001_idempotency_state', 'submission_idempotency', 'status'],
      ['20261023000001_fleet_management', 'vehicle_images', 'is_primary'],
      ['20261024000001_user_notifications', 'user_notifications', 'is_read'],
      ['20261025000001_testimonials_and_stats', 'testimonials', 'consent_confirmed'],
      ['20261026000001_vehicle_specs_and_feature_groups', 'vehicles', 'feature_groups'],
      ['20261027000001_team_values_and_legal_pages', 'team_members', 'photo_key'],
      ['20261028000001_notification_preferences', 'notification_preferences', 'push_enabled'],
      ['20261029000001_dispatch_foundation', 'booking_jobs', 'dispatch_state'],
      ['20261030000001_dispatch_assignment', 'chauffeurs', 'availability_status'],
      ['20261031000001_dispatch_marketplace', 'opportunity_recipients', 'notified_at'],
      ['20261101000001_supplier_quotations', 'booking_jobs', 'agreed_supplier_price_pence'],
      ['20261102000001_ride_execution', 'waiting_sessions', 'duration_seconds'],
      ['20261103000001_ride_reviews', 'customer_reviews', 'withdrawn_by_customer'],
      ['20261104000001_supplier_ledger', 'providers', 'offset_permitted'],
      ['20261105000001_payments_refunds', 'payment_transactions', 'receipt_number'],
      ['20261106000001_mobile_workspace', 'message_reads', 'scope_key']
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
  // Roles named in the row-level-security policies; create them on a plain PostgreSQL server.
  await client.query(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
  END $$;`).catch(() => {});
  const dir = path.join(__dirname, '../db/migrations');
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
    await client.query(fs.readFileSync(path.join(__dirname, '../db/seed.sql'), 'utf8'));
    console.log('ok');
  }
  await client.end();
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
