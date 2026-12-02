/**
 * Company coordinators can only REQUEST a chauffeur/vehicle link; staff approve it.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/partner_links.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');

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

  const stamp = crypto.randomBytes(3).toString('hex');
  const email = `links.${stamp}@example.test`;
  const pass = 'Links-Pass-9999';
  const reg = await call('POST', '/api/v1/auth/register', null, { email, password: pass, fullName: 'Links Coordinator' });
  assert([200, 201].includes(reg.status), reg.text);
  const uid = reg.body.user?.id || reg.body.userId || reg.body.id;
  const prov = (await q(
    `INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode, status)
     VALUES ('company', $1, 'T', $2, '0', '1 Test St', 'London', 'SW1A 1AA', 'active') RETURNING id`, [`Links Co ${stamp}`, email]
  ))[0].id;
  await db.query(`INSERT INTO provider_memberships (provider_id, user_id, role, status) VALUES ($1, $2, 'coordinator', 'active')`, [prov, uid]);
  const coord = (await call('POST', '/api/v1/auth/login', null, { email, password: pass })).body.token;
  const ops = (await call('POST', '/api/v1/auth/login', null, { email: 'operations@comfortchauffeur.com', password: 'ComfortChauffeur2026!' })).body.token;
  const ch = (await q(`SELECT id FROM chauffeurs LIMIT 1`))[0];

  let linkId;
  await check('a coordinator-requested link starts as pending, not approved', async () => {
    const r = await call('POST', `/api/v1/partner-company/chauffeurs/${ch.id}/link`, coord);
    assert([200, 201].includes(r.status), r.text);
    assert.strictEqual(r.body.status, 'pending_compliance');
    linkId = r.body.id;
  });
  await check('a pending link is not usable (not in approved resources)', async () => {
    const rows = await q(`SELECT 1 FROM provider_resource_links WHERE provider_id = $1 AND chauffeur_id = $2 AND status = 'approved'`, [prov, ch.id]);
    assert.strictEqual(rows.length, 0);
  });
  await check('the coordinator cannot approve their own link', async () => {
    const r = await call('POST', `/api/v1/admin/providers/resource-links/${linkId}/approve`, coord);
    assert([401, 403].includes(r.status), `expected refusal, got ${r.status}`);
  });
  await check('staff see the pending link and approve it', async () => {
    const list = await call('GET', '/api/v1/admin/providers/resource-links', ops);
    assert.strictEqual(list.status, 200, list.text);
    assert(list.body.some((l) => l.id === linkId), 'pending link not listed');
    const r = await call('POST', `/api/v1/admin/providers/resource-links/${linkId}/approve`, ops);
    assert([200, 201].includes(r.status), r.text);
    assert.strictEqual(r.body.status, 'approved');
  });
  await check('requesting the link again does not change an approved link', async () => {
    const r = await call('POST', `/api/v1/partner-company/chauffeurs/${ch.id}/link`, coord);
    assert.strictEqual(r.body.status, 'approved');
  });
  await check('staff can suspend a link', async () => {
    const r = await call('POST', `/api/v1/admin/providers/resource-links/${linkId}/suspend`, ops);
    assert.strictEqual(r.body.status, 'suspended');
  });

  await db.query(`DELETE FROM provider_resource_links WHERE provider_id = $1`, [prov]);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
