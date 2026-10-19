function requireDatabaseUrl() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
  return process.env.DATABASE_URL;
}
const { Client } = require('pg');
const crypto = require('crypto');

const poolerCs =
  requireDatabaseUrl();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

const TEST_USERS = [
  {
    email: 'admin@comfortchauffeur.com',
    fullName: 'Alexander Wright (Admin)',
    phone: '+44 20 3617 1118',
    roles: ['admin', 'operations']
  },
  {
    email: 'operations@comfortchauffeur.com',
    fullName: 'Marcus Sterling (Operations)',
    phone: '+44 20 3617 1119',
    roles: ['operations']
  },
  {
    email: 'finance@comfortchauffeur.com',
    fullName: 'Fiona Gallagher (Finance)',
    phone: '+44 20 3617 1120',
    roles: ['finance']
  },
  {
    email: 'support@comfortchauffeur.com',
    fullName: 'Sarah Jenkins (Support)',
    phone: '+44 20 3617 1121',
    roles: ['customer_support']
  },
  {
    email: 'editor@comfortchauffeur.com',
    fullName: 'Edward Hayes (Content Editor)',
    phone: '+44 20 3617 1122',
    roles: ['content_editor']
  },
  {
    email: 'customer1@example.com',
    fullName: 'Lord Julian Hastings',
    phone: '+44 7700 900111',
    roles: ['customer']
  },
  {
    email: 'customer2@example.com',
    fullName: 'Lady Beatrice Montgomery',
    phone: '+44 7700 900222',
    roles: ['customer']
  }
];

async function seedPhase2() {
  const client = new Client({
    connectionString: poolerCs,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
  });

  await client.connect();
  console.log('Connected to PostgreSQL for Phase 2 seeding...');

  try {
    for (const u of TEST_USERS) {
      // Test password hash (e.g. TestPassword123!)
      const pwdHash = hashPassword('ComfortChauffeur2026!');

      const pRes = await client.query(
        `INSERT INTO profiles (email, full_name, phone, password_hash, status)
         VALUES ($1, $2, $3, $4, 'active')
         ON CONFLICT (email) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           phone = EXCLUDED.phone
         RETURNING id`,
        [u.email, u.fullName, u.phone, pwdHash]
      );

      const userId = pRes.rows[0].id;

      for (const role of u.roles) {
        await client.query(
          `INSERT INTO role_memberships (user_id, role)
           VALUES ($1, $2)
           ON CONFLICT (user_id, role) DO NOTHING`,
          [userId, role]
        );
      }
    }

    // Seed default Business Settings
    await client.query(
      `INSERT INTO business_settings (key, value)
       VALUES ('general', '{"companyName": "Comfort Chauffeurs", "phone": "+44 20 3617 1118", "defaultVatRatePercent": 20, "quoteValidityHours": 72}'::jsonb)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`
    );

    // Seed a published CMS FAQ page
    await client.query(
      `INSERT INTO cms_pages (slug, title, content, status)
       VALUES ('faq', 'Frequently Asked Questions', '{"faqs": [{"q": "What vehicles are in your fleet?", "a": "We operate Mercedes-Benz S-Class, E-Class, and V-Class luxury vehicles."}]}'::jsonb, 'published')
       ON CONFLICT (slug) DO NOTHING`
    );

    console.log('Phase 2 test users and business settings seeded successfully!');
  } catch (err) {
    console.error('Phase 2 seeding error:', err);
    process.exit(1);
  } finally {
    await client.end();
  }
}

seedPhase2();
