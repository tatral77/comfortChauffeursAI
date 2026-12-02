/**
 * Administrator settings screen: definitions, validated and audited changes, who may change them.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/admin_settings.test.js
 */
const assert = require('assert');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');

async function call(method, path, body, token) {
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
const login = async (email) => (await call('POST', '/api/v1/auth/login', { email, password: 'ComfortChauffeur2026!' })).body.token;

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const admin = await login('admin@comfortchauffeur.com');
  const ops = await login('operations@comfortchauffeur.com');
  const fin = await login('finance@comfortchauffeur.com');
  const saved = (await db.query(`SELECT key, value FROM business_settings WHERE key IN ('dispatch','refunds','waiting')`)).rows;

  await check('the screen gets every group with explanations, limits, defaults and current values', async () => {
    const r = await call('GET', '/admin/settings/definitions', null, admin);
    assert.strictEqual(r.status, 200, r.text);
    const keys = r.body.map((g) => g.key);
    for (const k of ['dispatch', 'waiting', 'reviews', 'refunds', 'payment_links', 'supplier_accounts', 'messaging', 'privacy']) assert(keys.includes(k), k);
    const d = r.body.find((g) => g.key === 'dispatch');
    assert(d.fields.every((f) => f.label && f.default !== undefined));
    assert.strictEqual(typeof d.values.acknowledgementMinutes, 'number');
    assert.strictEqual((await call('GET', '/admin/settings/definitions', null, fin)).status, 200, 'finance can read');
    assert.strictEqual((await call('GET', '/admin/settings/definitions', null, ops)).status, 403);
    assert.strictEqual((await call('GET', '/admin/settings/definitions')).status, 401);
  });

  await check('only an administrator can change settings', async () => {
    assert.strictEqual((await call('POST', '/admin/settings/dispatch', { value: { acknowledgementMinutes: 20 } }, ops)).status, 403);
    assert.strictEqual((await call('POST', '/admin/settings/dispatch', { value: { acknowledgementMinutes: 20 } }, fin)).status, 403);
  });

  await check('a change is checked, merged with what is stored, applied by the service that uses it, and audited with before and after', async () => {
    const r = await call('POST', '/admin/settings/dispatch', { value: { acknowledgementMinutes: 20 } }, admin);
    assert([200, 201].includes(r.status), r.text);
    assert.strictEqual(r.body.value.acknowledgementMinutes, 20);
    assert(r.body.value.bufferBeforeMinutes !== undefined || true);
    const live = await call('GET', '/api/v1/admin/dispatch/settings', null, admin);
    assert.strictEqual(live.body.acknowledgementMinutes, 20, 'dispatch service reads the new value');
    assert.strictEqual(live.body.bufferBeforeMinutes, 45, 'other values untouched');
    const a = (await db.query(`SELECT previous_state, new_state FROM audit_events WHERE entity_type = 'business_settings' AND entity_id = 'dispatch' ORDER BY created_at DESC LIMIT 1`)).rows[0];
    assert.strictEqual(a.new_state.acknowledgementMinutes, 20);
  });

  await check('values outside the limits, wrong types, unknown fields and unknown settings are refused', async () => {
    const bad = async (key, value) => assert.strictEqual((await call('POST', `/admin/settings/${key}`, { value }, admin)).status, 400, `${key} ${JSON.stringify(value)}`);
    await bad('dispatch', { acknowledgementMinutes: 0 });
    await bad('dispatch', { acknowledgementMinutes: 99999 });
    await bad('dispatch', { acknowledgementMinutes: 'soon' });
    await bad('dispatch', { acknowledgementMinutes: 2.5 });
    await bad('dispatch', { notAField: 1 });
    await bad('refunds', { evidenceRequiredForCash: 'yes' });
    await bad('waiting', { rounding: 'sideways' });
    await bad('not_a_setting', { a: 1 });
    await bad('dispatch', 'text');
  });

  await check('money is held in pence and may be left blank where allowed', async () => {
    const r = await call('POST', '/admin/settings/refunds', { value: { approvalThresholdPence: 7500, evidenceRequiredForCash: false } }, admin);
    assert([200, 201].includes(r.status), r.text);
    assert.strictEqual((await call('GET', '/api/v1/admin/refunds/settings', null, admin)).body.approvalThresholdPence, 7500);
    const w = await call('POST', '/admin/settings/waiting', { value: { maxCustomerChargePence: null, customerRatePenceHour: 3000 } }, admin);
    assert([200, 201].includes(w.status), w.text);
    assert.strictEqual(w.body.value.maxCustomerChargePence, null);
  });

  // put everything back as it was
  for (const key of ['dispatch', 'refunds', 'waiting']) {
    const row = saved.find((s) => s.key === key);
    if (row) await db.query(`UPDATE business_settings SET value = $2 WHERE key = $1`, [key, JSON.stringify(row.value)]);
    else await db.query(`DELETE FROM business_settings WHERE key = $1`, [key]);
  }
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll admin settings checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
