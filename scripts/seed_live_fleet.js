// Demo fleet for a live database: 2 plated vehicles per catalogue model and 6 chauffeurs, all clearly marked DEMO.
// Usage: node scripts/seed_live_fleet.js --env=apps/api/.env
// Chauffeur passwords are random and appended to users.txt (git-ignored); existing rows are left untouched. Remove the DEMO rows before go-live.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const envArg = (process.argv.find((a) => a.startsWith('--env=')) || '').slice(6);
if (envArg) require('dotenv').config({ path: path.resolve(envArg) });
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const { Client } = require('pg');

const hashPassword = (pw) => { const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${crypto.pbkdf2Sync(pw, salt, 1000, 64, 'sha512').toString('hex')}`; };
const newPassword = () => crypto.randomBytes(12).toString('base64url') + 'a1!';

const MODELS = [
  { slug: 'mercedes-benz-e-class', model: 'E-Class (DEMO)', colour: 'Obsidian Black', seats: 3, bags: 3 },
  { slug: 'mercedes-benz-s-class-350', model: 'S-Class 350 (DEMO)', colour: 'Obsidian Black', seats: 3, bags: 3 },
  { slug: 'mercedes-benz-s-class-580-e', model: 'S-Class 580 e (DEMO)', colour: 'Graphite Grey', seats: 3, bags: 3 },
  { slug: 'mercedes-benz-v-class', model: 'V-Class (DEMO)', colour: 'Selenite Grey', seats: 7, bags: 7 }
];

(async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await client.connect();
  console.log('Target database host:', new URL(process.env.DATABASE_URL).host);

  let n = 0;
  for (const m of MODELS) {
    const v = (await client.query('SELECT id FROM vehicles WHERE slug = $1', [m.slug])).rows[0];
    if (!v) { console.log('skip, no catalogue vehicle', m.slug); continue; }
    for (let i = 0; i < 2; i++) {
      n += 1;
      const plate = `DEMO ${String(n).padStart(3, '0')}`;
      // DEMO 001 was created earlier against an arbitrary model: point it at the right one.
      await client.query(
        `INSERT INTO physical_vehicles (marketing_vehicle_id, registration_plate, make, model, year, colour, seating_capacity, large_luggage_capacity, cabin_luggage_capacity, operating_status, mot_expiry_date, insurance_expiry_date, phv_licence_expiry_date, phv_licence_number)
         VALUES ($1,$2,'Mercedes-Benz',$3,2025,$4,$5,$6,$6,'active',CURRENT_DATE + 365,CURRENT_DATE + 365,CURRENT_DATE + 365,$7)
         ON CONFLICT (registration_plate) DO UPDATE SET marketing_vehicle_id = EXCLUDED.marketing_vehicle_id, model = EXCLUDED.model`,
        [v.id, plate, m.model, m.colour, m.seats, m.bags, `DEMO-PHV-VEH-${n}`]
      );
    }
  }
  console.log(`${n} demo vehicles ready`);

  const lines = [];
  for (let i = 1; i <= 6; i++) {
    const callsign = `DEMO-${String(i).padStart(2, '0')}`;
    const email = i === 1 ? 'demo.chauffeur@comfortchauffeur.com' : `demo.chauffeur${i}@comfortchauffeur.com`;
    const fullName = i === 1 ? 'DEMO Chauffeur (delete before go-live)' : `DEMO Chauffeur ${i} (delete before go-live)`;
    const phone = `+44 20 3617 11${30 + i}`;
    let userId = (await client.query('SELECT id FROM profiles WHERE email = $1', [email])).rows[0]?.id;
    if (!userId) {
      const pw = newPassword();
      userId = (await client.query(`INSERT INTO profiles (email, full_name, phone, password_hash, status) VALUES ($1,$2,$3,$4,'active') RETURNING id`, [email, fullName, phone, hashPassword(pw)])).rows[0].id;
      lines.push(`${email}  ${pw}  (company_chauffeur)`);
    }
    await client.query(`INSERT INTO role_memberships (user_id, role) VALUES ($1,'company_chauffeur') ON CONFLICT (user_id, role) DO NOTHING`, [userId]);
    const ch = await client.query(
      `INSERT INTO chauffeurs (user_id, callsign, full_name, phone, email, phv_driver_licence_number, phv_driver_licence_expiry, dvla_driving_licence_number, dvla_driving_licence_expiry, dbs_check_expiry, medical_check_expiry, employment_status)
       VALUES ($1,$2,$3,$4,$5,$6,CURRENT_DATE + 365,$7,CURRENT_DATE + 365,CURRENT_DATE + 365,CURRENT_DATE + 365,'active')
       ON CONFLICT (callsign) DO NOTHING RETURNING id`,
      [userId, callsign, fullName, phone, email, `DEMO-PHV-${i}`, `DEMO-DVLA-${i}`]
    );
    if (ch.rows.length) for (let d = 0; d <= 6; d++) await client.query(`INSERT INTO shifts (chauffeur_id, day_of_week, start_time, end_time, is_active) VALUES ($1,$2,'07:00','21:00',true) ON CONFLICT DO NOTHING`, [ch.rows[0].id, d]);
  }
  console.log('6 demo chauffeurs ready');

  if (lines.length) {
    const file = path.join(__dirname, '..', 'users.txt');
    fs.appendFileSync(file, `\n# demo chauffeurs created ${new Date().toISOString()}\n${lines.join('\n')}\n`, { mode: 0o600 });
    console.log(`${lines.length} new passwords written to ${file} (git-ignored).`);
  }
  console.log('physical vehicles:', (await client.query('SELECT count(*)::int c FROM physical_vehicles')).rows[0].c, '| chauffeurs:', (await client.query('SELECT count(*)::int c FROM chauffeurs')).rows[0].c);
  await client.end();
})().catch((e) => { console.error('seed failed:', e.message); process.exit(1); });
