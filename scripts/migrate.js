const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function run() {
  const originalCs = fs.readFileSync(path.join(__dirname, '../docs/DBConnectionString.txt'), 'utf8').trim();
  // Use pooler host for IPv4 compatibility
  const poolerCs = 'postgresql://postgres.ogkisltpniyfhpndcsfr:Jaswal%40123%40123@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres';
  console.log('Connecting to database via pooler...');
  const client = new Client({
    connectionString: poolerCs,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log('Connected to Supabase PostgreSQL successfully!');

    // Read and run migration 1
    const migrationSql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261015000000_phase1_schema.sql'), 'utf8');
    console.log('Applying Phase 1 schema migration...');
    await client.query(migrationSql);
    console.log('Phase 1 Migration applied successfully!');

    // Read and run migration 2 (Phase 2)
    const phase2Sql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261015000001_phase2_schema.sql'), 'utf8');
    console.log('Applying Phase 2 schema migration...');
    await client.query(phase2Sql);
    console.log('Phase 2 Migration applied successfully!');

    // Read and run seed
    const seedSql = fs.readFileSync(path.join(__dirname, '../supabase/seed.sql'), 'utf8');
    console.log('Applying seed data...');
    await client.query(seedSql);
    console.log('Seed applied successfully!');

    // Verify vehicles
    const res = await client.query('SELECT slug, display_name, published_hourly_rate_pence, active FROM vehicles;');
    console.log('Verified seeded vehicles in DB:');
    console.table(res.rows);

  } catch (err) {
    console.error('Database migration error:', err);
    process.exit(1);
  } finally {
    await client.end();
  }
}

run();
