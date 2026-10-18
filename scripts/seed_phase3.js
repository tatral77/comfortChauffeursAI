function requireDatabaseUrl() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
  return process.env.DATABASE_URL;
}
const { Client } = require('pg');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const poolerCs =
  requireDatabaseUrl();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

async function runPhase3MigrationAndSeed() {
  const client = new Client({
    connectionString: poolerCs,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log('Connected to Supabase PostgreSQL for Phase 3...');

    // 1. Run Phase 3 Schema Migration
    const schemaSql = fs.readFileSync(
      path.join(__dirname, '../supabase/migrations/20261016000001_phase3_schema.sql'),
      'utf8'
    );
    console.log('Applying Phase 3 schema migration...');
    await client.query(schemaSql);
    console.log('Phase 3 schema migration applied successfully!');

    // 2. Fetch marketing vehicles to link physical vehicles
    const vehiclesRes = await client.query('SELECT id, slug FROM vehicles;');
    const vehicleMap = {};
    for (const row of vehiclesRes.rows) {
      vehicleMap[row.slug] = row.id;
    }

    // 3. Seed Physical Vehicles
    console.log('Seeding physical vehicles...');
    const vehiclesData = [
      {
        marketing_slug: 'mercedes-benz-s-class',
        reg: 'CC26 LUX',
        make: 'Mercedes-Benz',
        model: 'S-Class S 580e L',
        year: 2025,
        colour: 'Obsidian Black',
        seating: 3,
        large_luggage: 2,
        cabin_luggage: 2,
        status: 'active',
        mot_exp: '2027-10-15',
        ins_exp: '2027-10-15',
        phv_exp: '2027-10-15',
        phv_num: 'PHV-VEH-8801'
      },
      {
        marketing_slug: 'mercedes-benz-v-class',
        reg: 'CC26 VIP',
        make: 'Mercedes-Benz',
        model: 'V-Class V 300d Extra-Long',
        year: 2025,
        colour: 'Selenite Grey',
        seating: 7,
        large_luggage: 7,
        cabin_luggage: 7,
        status: 'active',
        mot_exp: '2027-10-15',
        ins_exp: '2027-10-15',
        phv_exp: '2027-10-15',
        phv_num: 'PHV-VEH-8802'
      },
      {
        marketing_slug: 'range-rover-autobiography',
        reg: 'CC26 EXP',
        make: 'Land Rover',
        model: 'Range Rover Autobiography LWB',
        year: 2024,
        colour: 'Santorini Black',
        seating: 4,
        large_luggage: 3,
        cabin_luggage: 3,
        status: 'maintenance',
        mot_exp: '2026-01-01', // Expired
        ins_exp: '2026-01-01', // Expired
        phv_exp: '2026-01-01', // Expired
        phv_num: 'PHV-VEH-8803'
      }
    ];

    for (const v of vehiclesData) {
      const marketingId = vehicleMap[v.marketing_slug] || null;
      await client.query(
        `INSERT INTO physical_vehicles (
          marketing_vehicle_id, registration_plate, make, model, year, colour,
          seating_capacity, large_luggage_capacity, cabin_luggage_capacity,
          operating_status, mot_expiry_date, insurance_expiry_date,
          phv_licence_expiry_date, phv_licence_number
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        ON CONFLICT (registration_plate) DO UPDATE SET
          operating_status = EXCLUDED.operating_status,
          mot_expiry_date = EXCLUDED.mot_expiry_date,
          insurance_expiry_date = EXCLUDED.insurance_expiry_date,
          phv_licence_expiry_date = EXCLUDED.phv_licence_expiry_date;`,
        [
          marketingId, v.reg, v.make, v.model, v.year, v.colour,
          v.seating, v.large_luggage, v.cabin_luggage,
          v.status, v.mot_exp, v.ins_exp, v.phv_exp, v.phv_num
        ]
      );
    }
    console.log('Seeded physical vehicles.');

    // 4. Seed Chauffeur Personas
    console.log('Seeding chauffeur profiles and records...');
    const defaultPasswordHash = hashPassword('ComfortChauffeur2026!');

    const chauffeursData = [
      {
        email: 'chauffeur1@comfortchauffeur.com',
        fullName: 'David Vance',
        phone: '+44 20 3617 1130',
        callsign: 'CH-01',
        phvLicence: 'PHV-LDN-88219',
        phvExp: '2028-10-15',
        dvlaLicence: 'VANCE908123DV99',
        dvlaExp: '2029-10-15',
        dbsExp: '2028-05-01',
        medExp: '2028-10-15',
        status: 'active'
      },
      {
        email: 'chauffeur2@comfortchauffeur.com',
        fullName: 'Robert Hughes',
        phone: '+44 20 3617 1131',
        callsign: 'CH-02',
        phvLicence: 'PHV-LDN-44102',
        phvExp: '2028-10-15',
        dvlaLicence: 'HUGHE812345RH88',
        dvlaExp: '2029-10-15',
        dbsExp: '2028-05-01',
        medExp: '2028-10-15',
        status: 'active'
      },
      {
        email: 'chauffeur3_expired@comfortchauffeur.com',
        fullName: 'James Cole (Expired)',
        phone: '+44 20 3617 1132',
        callsign: 'CH-03',
        phvLicence: 'PHV-LDN-11002',
        phvExp: '2026-01-01', // Expired
        dvlaLicence: 'COLE712345JC77',
        dvlaExp: '2026-01-01', // Expired
        dbsExp: '2026-01-01', // Expired
        medExp: '2026-01-01', // Expired
        status: 'active'
      }
    ];

    for (const c of chauffeursData) {
      // Upsert profile
      let profileRes = await client.query('SELECT id FROM profiles WHERE email = $1;', [c.email]);
      let profileId;
      if (profileRes.rows.length === 0) {
        const ins = await client.query(
          `INSERT INTO profiles (email, full_name, phone, password_hash, status)
           VALUES ($1, $2, $3, $4, 'active') RETURNING id;`,
          [c.email, c.fullName, c.phone, defaultPasswordHash]
        );
        profileId = ins.rows[0].id;
      } else {
        profileId = profileRes.rows[0].id;
      }

      // Ensure company_chauffeur role membership
      await client.query(
        `INSERT INTO role_memberships (user_id, role)
         VALUES ($1, 'company_chauffeur')
         ON CONFLICT (user_id, role) DO NOTHING;`,
        [profileId]
      );

      // Upsert chauffeur record
      const chRes = await client.query(
        `INSERT INTO chauffeurs (
          user_id, callsign, full_name, phone, email,
          phv_driver_licence_number, phv_driver_licence_expiry,
          dvla_driving_licence_number, dvla_driving_licence_expiry,
          dbs_check_expiry, medical_check_expiry, employment_status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (callsign) DO UPDATE SET
          phv_driver_licence_expiry = EXCLUDED.phv_driver_licence_expiry,
          dvla_driving_licence_expiry = EXCLUDED.dvla_driving_licence_expiry,
          dbs_check_expiry = EXCLUDED.dbs_check_expiry,
          medical_check_expiry = EXCLUDED.medical_check_expiry,
          employment_status = EXCLUDED.employment_status
        RETURNING id;`,
        [
          profileId, c.callsign, c.fullName, c.phone, c.email,
          c.phvLicence, c.phvExp, c.dvlaLicence, c.dvlaExp,
          c.dbsExp, c.medExp, c.status
        ]
      );
      const chauffeurId = chRes.rows[0].id;

      // Seed shifts for active chauffeurs (Monday to Sunday)
      if (c.status === 'active') {
        for (let day = 0; day <= 6; day++) {
          await client.query(
            `INSERT INTO shifts (chauffeur_id, day_of_week, start_time, end_time, is_active)
             VALUES ($1, $2, '07:00:00', '21:00:00', true)
             ON CONFLICT DO NOTHING;`,
            [chauffeurId, day]
          );
        }
      }
    }

    console.log('Seeded chauffeurs and shifts successfully!');
  } catch (err) {
    console.error('Phase 3 Migration and Seed Error:', err);
    process.exit(1);
  } finally {
    await client.end();
  }
}

runPhase3MigrationAndSeed();
