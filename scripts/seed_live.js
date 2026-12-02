// Starter data for a LIVE database: staff accounts with random passwords, plus (optionally) one clearly marked DEMO chauffeur and vehicle.
// Unlike seed_phase2/3 this never uses a shared password or invents licence data for real-looking people.
// Usage: node scripts/seed_live.js --env=apps/api/.env [--demo]
// Passwords are written to users.txt (git-ignored) at the repo root and never printed. Existing accounts are left untouched.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const envArg = (process.argv.find((a) => a.startsWith('--env=')) || '').slice(6);
if (envArg) require('dotenv').config({ path: path.resolve(envArg) });
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const { Client } = require('pg');
const withDemo = process.argv.includes('--demo');

const hashPassword = (pw) => { const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${crypto.pbkdf2Sync(pw, salt, 1000, 64, 'sha512').toString('hex')}`; };
const newPassword = () => crypto.randomBytes(12).toString('base64url') + 'a1!';

const STAFF = [
  { email: 'admin@comfortchauffeur.com', fullName: 'Bilal Akbar', phone: '+44 20 3617 1118', roles: ['admin', 'operations'] },
  { email: 'operations@comfortchauffeur.com', fullName: 'Operations', phone: '+44 20 3617 1119', roles: ['operations'] },
  { email: 'finance@comfortchauffeur.com', fullName: 'Finance', phone: '+44 20 3617 1118', roles: ['finance'] }
];
const DEMO_CHAUFFEUR = { email: 'demo.chauffeur@comfortchauffeur.com', fullName: 'DEMO Chauffeur (delete before go-live)', phone: '+44 20 3617 1130', callsign: 'DEMO-01' };

(async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await client.connect();
  console.log('Target database host:', new URL(process.env.DATABASE_URL).host);
  const lines = [];

  async function ensureUser(u, roles) {
    const existing = await client.query('SELECT id FROM profiles WHERE email = $1', [u.email]);
    let id; let created = false;
    if (existing.rows.length) id = existing.rows[0].id;
    else {
      const pw = newPassword();
      id = (await client.query(`INSERT INTO profiles (email, full_name, phone, password_hash, status) VALUES ($1,$2,$3,$4,'active') RETURNING id`, [u.email, u.fullName, u.phone, hashPassword(pw)])).rows[0].id;
      lines.push(`${u.email}  ${pw}  (${roles.join(', ')})`);
      created = true;
    }
    for (const role of roles) await client.query(`INSERT INTO role_memberships (user_id, role) VALUES ($1,$2) ON CONFLICT (user_id, role) DO NOTHING`, [id, role]);
    console.log(`${created ? 'created' : 'exists '} ${u.email}`);
    return id;
  }

  for (const u of STAFF) await ensureUser(u, u.roles);

  await client.query(
    `INSERT INTO business_settings (key, value) VALUES ('general', '{"companyName": "Comfort Chauffeurs", "phone": "+44 20 3617 1118", "defaultVatRatePercent": 20, "quoteValidityHours": 72}'::jsonb) ON CONFLICT (key) DO NOTHING`
  );

  if (withDemo) {
    const userId = await ensureUser(DEMO_CHAUFFEUR, ['company_chauffeur']);
    const mv = (await client.query(`SELECT id FROM vehicles WHERE slug = 'mercedes-benz-s-class' LIMIT 1`)).rows[0] || (await client.query('SELECT id FROM vehicles LIMIT 1')).rows[0];
    await client.query(
      `INSERT INTO physical_vehicles (marketing_vehicle_id, registration_plate, make, model, year, colour, seating_capacity, large_luggage_capacity, cabin_luggage_capacity, operating_status, mot_expiry_date, insurance_expiry_date, phv_licence_expiry_date, phv_licence_number)
       VALUES ($1,'DEMO 001','Mercedes-Benz','S-Class (DEMO)',2024,'Black',3,3,3,'active',CURRENT_DATE + 365, CURRENT_DATE + 365, CURRENT_DATE + 365,'DEMO-PHV-VEH')
       ON CONFLICT (registration_plate) DO NOTHING`, [mv ? mv.id : null]);
    const ch = await client.query(
      `INSERT INTO chauffeurs (user_id, callsign, full_name, phone, email, phv_driver_licence_number, phv_driver_licence_expiry, dvla_driving_licence_number, dvla_driving_licence_expiry, dbs_check_expiry, medical_check_expiry, employment_status)
       VALUES ($1,$2,$3,$4,$5,'DEMO-PHV', CURRENT_DATE + 365,'DEMO-DVLA', CURRENT_DATE + 365, CURRENT_DATE + 365, CURRENT_DATE + 365,'active')
       ON CONFLICT (callsign) DO NOTHING RETURNING id`, [userId, DEMO_CHAUFFEUR.callsign, DEMO_CHAUFFEUR.fullName, DEMO_CHAUFFEUR.phone, DEMO_CHAUFFEUR.email]);
    if (ch.rows.length) for (let d = 0; d <= 6; d++) await client.query(`INSERT INTO shifts (chauffeur_id, day_of_week, start_time, end_time, is_active) VALUES ($1,$2,'07:00','21:00',true) ON CONFLICT DO NOTHING`, [ch.rows[0].id, d]);
    console.log('demo chauffeur and vehicle ready');
  }

  if (lines.length) {
    const file = path.join(__dirname, '..', 'users.txt');
    fs.appendFileSync(file, `\n# live accounts created ${new Date().toISOString()}\n${lines.join('\n')}\n`, { mode: 0o600 });
    console.log(`New passwords written to ${file} (git-ignored). Change them after first login.`);
  }
  await client.end();
})().catch((e) => { console.error('seed failed:', e.message); process.exit(1); });
