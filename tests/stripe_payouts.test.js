/**
 * Automatic payouts through Stripe Connect (the sandbox adapter stands in for Stripe): the chauffeur's payout setup, and finance paying an
 * approved settlement in one step, once only.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/stripe_payouts.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
const PW = 'Marketplace-Pass-99';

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
const ok = (r) => [200, 201].includes(r.status);

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };
  const stamp = crypto.randomBytes(3).toString('hex');
  const login = async (email, password = 'ComfortChauffeur2026!') => (await call('POST', '/api/v1/auth/login', null, { email, password })).body.token;
  const admin = await login('admin@comfortchauffeur.com');
  const customer = await login('customer1@example.com');

  const makeChauffeur = async (tag) => {
    const email = `po.${tag}.${stamp}@example.test`;
    const reg = await call('POST', '/api/v1/auth/register', null, { email, password: PW, fullName: `Payout ${tag}` });
    assert(ok(reg), reg.text);
    const uid = reg.body.user.id;
    const prov = (await q(
      `INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode, status)
       VALUES ('independent_chauffeur', $1, $2, $3, '07700900111', '1 Test St', 'London', 'SW1A 1AA', 'active') RETURNING id`, [`Payout ${tag} ${stamp}`, `Payout ${tag}`, email]
    ))[0].id;
    await db.query(`INSERT INTO provider_memberships (provider_id, user_id, role, status) VALUES ($1, $2, 'driver', 'active')`, [prov, uid]);
    await db.query(`INSERT INTO role_memberships (user_id, role) VALUES ($1, 'external_chauffeur') ON CONFLICT DO NOTHING`, [uid]);
    return { email, uid, prov, token: await login(email, PW) };
  };
  const owe = async (c, pence) => assert(ok(await call('POST', `/api/v1/admin/finance/suppliers/${c.prov}/adjustments`, admin, { effect: 'company_owes_more', amount_pence: pence, reason: 'Test earnings' })));
  const settle = (c, pence, key) => call('POST', `/api/v1/admin/finance/suppliers/${c.prov}/settlements`, admin, { direction: 'company_pays_supplier', amount_pence: pence, method: 'stripe', idempotency_key: key || crypto.randomBytes(4).toString('hex') });

  const A = await makeChauffeur('a');
  const B = await makeChauffeur('b');
  await owe(A, 20000);
  await owe(B, 5000);

  await check('a chauffeur starts with no payout account', async () => {
    const r = await call('GET', '/api/v1/supplier/payouts/status', A.token);
    assert(ok(r), r.text);
    assert.strictEqual(r.body.connected, false);
    assert.strictEqual(r.body.payoutsEnabled, false);
  });

  await check('a settlement cannot be paid out before the chauffeur has set up payouts', async () => {
    const s = await settle(A, 5000);
    assert(ok(s), s.text);
    const r = await call('POST', `/api/v1/admin/finance/settlements/${s.body.id}/pay`, admin);
    assert.strictEqual(r.status, 400, r.text);
    assert(/payout account/i.test(r.text));
    const row = (await q(`SELECT status FROM supplier_settlements WHERE id = $1`, [s.body.id]))[0];
    assert.strictEqual(row.status, 'pending');
    await call('POST', `/api/v1/admin/finance/settlements/${s.body.id}/cancel`, admin, { reason: 'test cleanup' });
  });

  await check('payout setup creates one account and returns a link; repeating it reuses the account', async () => {
    const one = await call('POST', '/api/v1/supplier/payouts/onboarding', A.token);
    assert(ok(one), one.text);
    assert(/^https?:\/\//.test(one.body.url));
    const id1 = (await q(`SELECT stripe_account_id FROM providers WHERE id = $1`, [A.prov]))[0].stripe_account_id;
    assert(id1, 'account id saved');
    const two = await call('POST', '/api/v1/supplier/payouts/onboarding', A.token);
    assert(ok(two), two.text);
    const id2 = (await q(`SELECT stripe_account_id FROM providers WHERE id = $1`, [A.prov]))[0].stripe_account_id;
    assert.strictEqual(id1, id2);
  });

  await check('once setup is finished the status shows payouts enabled', async () => {
    const r = await call('GET', '/api/v1/supplier/payouts/status', A.token);
    assert.strictEqual(r.body.connected, true);
    assert.strictEqual(r.body.payoutsEnabled, true);
    const adminView = await call('GET', `/api/v1/admin/finance/suppliers/${A.prov}/payout-status`, admin);
    assert(ok(adminView) && adminView.body.payoutsEnabled === true);
  });

  await check('finance pays an approved settlement in one step and the ledger moves', async () => {
    const before = (await call('GET', `/api/v1/admin/finance/suppliers/${A.prov}/balance`, admin)).body;
    const s = await settle(A, 7500);
    const r = await call('POST', `/api/v1/admin/finance/settlements/${s.body.id}/pay`, admin);
    assert(ok(r), r.text);
    assert.strictEqual(r.body.status, 'completed');
    assert.strictEqual(r.body.method, 'stripe');
    assert(/^tr_/.test(r.body.externalReference), r.body.externalReference);
    const row = (await q(`SELECT stripe_transfer_id, status, journal_entry_id FROM supplier_settlements WHERE id = $1`, [s.body.id]))[0];
    assert.strictEqual(row.stripe_transfer_id, r.body.externalReference);
    assert(row.journal_entry_id);
    const after = (await call('GET', `/api/v1/admin/finance/suppliers/${A.prov}/balance`, admin)).body;
    assert.strictEqual(JSON.stringify(after).includes('"balancePence"') ? after.balancePence : after.balance?.balancePence, (before.balancePence ?? before.balance?.balancePence) - 7500);
  });

  await check('paying the same settlement again does not pay twice', async () => {
    const s = await settle(A, 1000);
    const one = await call('POST', `/api/v1/admin/finance/settlements/${s.body.id}/pay`, admin);
    const two = await call('POST', `/api/v1/admin/finance/settlements/${s.body.id}/pay`, admin);
    assert(ok(one) && ok(two), two.text);
    assert.strictEqual(one.body.externalReference, two.body.externalReference);
    const n = (await q(`SELECT COUNT(*)::int n FROM journal_entries WHERE source_type = 'supplier_settlement' AND source_id = $1`, [s.body.id]))[0].n;
    assert.strictEqual(n, 1);
  });

  await check('a settlement for more than the company owes is refused before any money moves', async () => {
    const s = await settle(A, 5000);
    // The balance changes after the settlement was created (a correction), so the payment is now too large.
    await call('POST', `/api/v1/admin/finance/suppliers/${A.prov}/adjustments`, admin, { effect: 'company_owes_less', amount_pence: 10000, reason: 'Test correction' });
    const r = await call('POST', `/api/v1/admin/finance/settlements/${s.body.id}/pay`, admin);
    assert.strictEqual(r.status, 400, r.text);
    assert((await q(`SELECT stripe_transfer_id FROM supplier_settlements WHERE id = $1`, [s.body.id]))[0].stripe_transfer_id === null);
    await call('POST', `/api/v1/admin/finance/settlements/${s.body.id}/cancel`, admin, { reason: 'test cleanup' });
  });

  await check('a transfer the provider declines leaves the settlement pending with the reason recorded', async () => {
    await q(`UPDATE providers SET stripe_account_id = $2, stripe_payouts_enabled = true WHERE id = $1`, [B.prov, `acct_test_ready_${stamp}_fail`]);
    const s = await settle(B, 2000);
    const r = await call('POST', `/api/v1/admin/finance/settlements/${s.body.id}/pay`, admin);
    assert.strictEqual(r.status, 502, r.text);
    const row = (await q(`SELECT status, payout_error, journal_entry_id FROM supplier_settlements WHERE id = $1`, [s.body.id]))[0];
    assert.strictEqual(row.status, 'pending');
    assert(row.payout_error && /declined/i.test(row.payout_error));
    assert.strictEqual(row.journal_entry_id, null);
  });

  await check('only payments to a supplier can be paid out', async () => {
    const r = await call('POST', `/api/v1/admin/finance/suppliers/${A.prov}/settlements`, admin, { direction: 'supplier_pays_company', amount_pence: 100, method: 'bank_transfer' });
    if (ok(r)) {
      const p = await call('POST', `/api/v1/admin/finance/settlements/${r.body.id}/pay`, admin);
      assert.strictEqual(p.status, 400, p.text);
    }
  });

  await check('access control: only finance can pay; only a chauffeur can start their own setup', async () => {
    const s = await settle(A, 100);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/settlements/${s.body.id}/pay`, A.token)).status, 403);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/settlements/${s.body.id}/pay`, customer)).status, 403);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/settlements/${s.body.id}/pay`)).status, 401);
    assert.strictEqual((await call('GET', `/api/v1/admin/finance/suppliers/${A.prov}/payout-status`, A.token)).status, 403);
    assert.strictEqual((await call('POST', '/api/v1/supplier/payouts/onboarding', customer)).status, 403);
    assert.strictEqual((await call('GET', '/api/v1/supplier/payouts/status')).status, 401);
    await call('POST', `/api/v1/admin/finance/settlements/${s.body.id}/cancel`, admin, { reason: 'test cleanup' });
  });

  await check('the payout dashboard link needs finished setup and is for the chauffeur only', async () => {
    const C = await makeChauffeur('c');
    assert.strictEqual((await call('POST', '/api/v1/supplier/payouts/dashboard', C.token)).status, 400);
    const r = await call('POST', '/api/v1/supplier/payouts/dashboard', A.token);
    assert(ok(r) && /^https:\/\//.test(r.body.url), r.text);
    assert.strictEqual((await call('POST', '/api/v1/supplier/payouts/dashboard', customer)).status, 403);
    assert.strictEqual((await call('POST', '/api/v1/supplier/payouts/dashboard')).status, 401);
  });

  await check('an unknown settlement id is a clean 404', async () => {
    assert.strictEqual((await call('POST', '/api/v1/admin/finance/settlements/00000000-0000-4000-8000-000000000000/pay', admin)).status, 404);
  });

  await db.end();
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll payout checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
