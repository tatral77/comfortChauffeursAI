/**
 * Staff notification bell: each notice carries a group (bookings, partners, messages, expiry), and the work-with-us and
 * near-expiry events reach the operations staff.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/staff_notifications.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');
const { notificationGroup } = require('../apps/api/dist/notifications/notifications.service');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');

async function call(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, body: json, text };
}

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const admin = (await call('POST', '/api/v1/auth/login', null, { email: 'admin@comfortchauffeur.com', password: 'ComfortChauffeur2026!' })).body.token;
  const feed = async () => (await call('GET', '/api/v1/notifications?limit=100', admin)).body.notifications;
  const stamp = crypto.randomBytes(3).toString('hex');

  await check('grouping: messages, expiry, work with us, bookings, other', () => {
    assert.strictEqual(notificationGroup({ category: 'chat', title: 'Customer message' }), 'messages');
    assert.strictEqual(notificationGroup({ category: 'alert', title: 'MOT expiring: AB12 CDE', data: { route: '/(admin)/fleet' } }), 'expiry');
    assert.strictEqual(notificationGroup({ category: 'alert', title: 'New partner application', data: { route: '/(admin)/partners' } }), 'partners');
    assert.strictEqual(notificationGroup({ category: 'booking_update', title: 'Booking changed', data: { route: '/(admin)/booking/abc' } }), 'bookings');
    assert.strictEqual(notificationGroup({ category: 'alert', title: 'Refund issued', data: { route: '/(admin)/finance' } }), 'other');
  });

  await check('the notifications feed sends the group with every notice', async () => {
    const list = await feed();
    assert(list.length > 0, 'admin has notifications');
    assert(list.every((n) => ['messages', 'expiry', 'partners', 'bookings', 'other'].includes(n.group)), JSON.stringify(list.slice(0, 2)));
  });

  await check('an applicant sending their application back in tells the staff', async () => {
    const email = `wwu.${stamp}@example.test`;
    const reg = await call('POST', '/api/v1/auth/register', null, { email, password: 'Applicant-Pass-99', fullName: 'Notify Applicant' });
    assert([200, 201].includes(reg.status), reg.text);
    const t = reg.body.token;
    const apply = await call('POST', '/api/v1/work-with-us/apply', t, {
      applicantType: 'independent_chauffeur', businessName: 'Notify Applicant Chauffeur Services', contactName: 'Notify Applicant', contactEmail: email, contactPhone: '+44 7700 900123',
      addressLine1: '1 Test Street', city: 'London', postcode: 'W1K 7AA', experienceYears: 5, fleetSize: 1, serviceAreas: ['Greater London'], isDraft: false
    });
    assert([200, 201].includes(apply.status), apply.text);
    const appId = (await q(`SELECT id FROM partner_applications WHERE user_id = (SELECT id FROM profiles WHERE email = $1) ORDER BY created_at DESC LIMIT 1`, [email]))[0].id;
    await db.query(`UPDATE partner_applications SET status = 'information_required' WHERE id = $1`, [appId]);
    const before = (await feed()).filter((n) => n.title === 'Partner application updated').length;
    const again = await call('POST', `/api/v1/work-with-us/applications/${appId}/submit`, t);
    assert([200, 201].includes(again.status), again.text);
    const after = (await feed()).filter((n) => n.title === 'Partner application updated');
    assert.strictEqual(after.length, before + 1);
    assert.strictEqual(after[0].group, 'partners');
  });

  await check('an approved partner document that is about to expire raises an expiry notice', async () => {
    const prof = (await q(`SELECT id FROM profiles WHERE email = 'admin@comfortchauffeur.com'`))[0].id;
    const provider = (await q(
      `INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode, status)
       VALUES ('company', $1, 'T', $2, '0', '1 Test St', 'London', 'SW1A 1AA', 'active') RETURNING id`, [`Expiry Co ${stamp}`, `exp.${stamp}@example.test`]
    ))[0].id;
    await db.query(
      `INSERT INTO compliance_documents (provider_id, document_type, document_name, file_url, status, expiry_date, uploaded_by)
       VALUES ($1, 'hire_and_reward_insurance', 'insurance.pdf', 'test://insurance', 'approved', CURRENT_DATE + 5, $2)`, [provider, prof]
    );
    const run = await call('POST', '/api/v1/notifications/compliance-check', admin);
    assert([200, 201].includes(run.status), run.text);
    const hit = (await feed()).find((n) => /Partner document expiring/.test(n.title) && n.body.includes(`Expiry Co ${stamp}`));
    assert(hit, 'expiry notice for the partner document');
    assert.strictEqual(hit.group, 'expiry');
    await db.query(`DELETE FROM providers WHERE id = $1`, [provider]);
  });

  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll staff notification checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
