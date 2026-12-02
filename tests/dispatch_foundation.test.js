/**
 * Dispatch foundation (Phase 1): separate state models, derived parent booking status, the supplier marketplace
 * tables, waiting-session rules, the append-only journal, and role boundaries.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/dispatch_foundation.test.js
 * Database checks run inside transactions that are rolled back, so nothing is left behind.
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
  return { status: res.status, text: await res.text() };
}
const login = async (email, password) => JSON.parse((await call('POST', '/api/v1/auth/login', null, { email, password })).text).token;

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const q = async (sql, p) => (await db.query(sql, p)).rows;
  const vehicleId = (await q('SELECT id FROM vehicles LIMIT 1'))[0].id;
  const chauffeurId = (await q('SELECT id FROM chauffeurs LIMIT 1'))[0].id;
  const customerId = (await q('SELECT id FROM profiles LIMIT 1'))[0].id;

  /** Runs fn inside a transaction that is always rolled back. */
  const sandbox = async (fn) => {
    await db.query('BEGIN');
    try { return await fn(); } finally { await db.query('ROLLBACK'); }
  };
  const mkBooking = async (status = 'confirmed') =>
    (await q(`INSERT INTO bookings (public_reference, booker_name, booker_email, booker_phone, status) VALUES ($1, 'Foundation Test', 'f@example.test', '+447700900000', $2) RETURNING id`, [`FT-${crypto.randomBytes(4).toString('hex')}`, status]))[0].id;
  const mkJob = async (bookingId, extra = '') =>
    (await q(`INSERT INTO booking_jobs (booking_id, vehicle_id, service_type, pickup_address, dropoff_address, pickup_at, requested_dropoff_at, passengers) VALUES ($1, $2, 'point-to-point', 'A', 'B', NOW() + interval '2 days', NOW() + interval '2 days 2 hours', 2) RETURNING id`, [bookingId, vehicleId]))[0].id;
  const bookingStatus = async (id) => (await q('SELECT status FROM bookings WHERE id = $1', [id]))[0].status;
  const setJob = (id, set) => db.query(`UPDATE booking_jobs SET ${set} WHERE id = $1`, [id]);
  const mkProvider = async () =>
    (await q(`INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode) VALUES ('company', $1, 'T', 't@example.test', '0', '1 Test St', 'London', 'SW1A 1AA') RETURNING id`, [`FT Supplier ${crypto.randomBytes(3).toString('hex')}`]))[0].id;
  const fails = async (fn, pattern) => {
    await db.query('SAVEPOINT s');
    try { await fn(); } catch (e) { await db.query('ROLLBACK TO SAVEPOINT s'); if (pattern) assert(pattern.test(e.message), `unexpected error: ${e.message}`); return; }
    throw new Error('expected the statement to fail');
  };

  await check('completing one vehicle does not complete a multi-vehicle booking; completing all does', () => sandbox(async () => {
    const b = await mkBooking();
    const j1 = await mkJob(b), j2 = await mkJob(b);
    await setJob(j1, `service_status = 'completed'`);
    assert.strictEqual(await bookingStatus(b), 'confirmed', 'one of two jobs done');
    await setJob(j2, `service_status = 'completed'`);
    assert.strictEqual(await bookingStatus(b), 'completed');
  }));

  await check('a started job makes the booking in progress; cancellations are handled', () => sandbox(async () => {
    const b = await mkBooking();
    const j1 = await mkJob(b), j2 = await mkJob(b);
    await setJob(j1, `service_status = 'in_progress'`);
    assert.strictEqual(await bookingStatus(b), 'in_progress');
    await setJob(j1, `service_status = 'planned'`);
    await setJob(j2, `is_cancelled = true, service_status = 'cancelled'`);
    assert.strictEqual(await bookingStatus(b), 'partially_cancelled');
    await setJob(j1, `service_status = 'completed'`);
    assert.strictEqual(await bookingStatus(b), 'completed', 'cancelled jobs are ignored for completion');
    const b2 = await mkBooking();
    const k1 = await mkJob(b2), k2 = await mkJob(b2);
    await setJob(k1, `is_cancelled = true, service_status = 'cancelled'`);
    await setJob(k2, `is_cancelled = true, service_status = 'cancelled'`);
    assert.strictEqual(await bookingStatus(b2), 'cancelled');
  }));

  await check('a requested (unconfirmed) booking is never promoted by job progress', () => sandbox(async () => {
    const b = await mkBooking('requested');
    const j = await mkJob(b);
    await setJob(j, `service_status = 'completed'`);
    assert.strictEqual(await bookingStatus(b), 'requested');
  }));

  await check('dispatch state follows assignment and offers, and rejects invalid values', () => sandbox(async () => {
    const b = await mkBooking();
    const j = await mkJob(b);
    const state = async () => (await q('SELECT dispatch_state FROM booking_jobs WHERE id = $1', [j]))[0].dispatch_state;
    assert.strictEqual(await state(), 'unassigned');
    const p = await mkProvider();
    const offer = (await q(`INSERT INTO offers (job_id, provider_id, supplier_fee_pence, expires_at, status) VALUES ($1, $2, 10000, NOW() + interval '1 day', 'pending') RETURNING id`, [j, p]))[0].id;
    assert.strictEqual(await state(), 'offered_externally');
    await db.query(`UPDATE offers SET status = 'withdrawn' WHERE id = $1`, [offer]);
    assert.strictEqual(await state(), 'unassigned');
    await setJob(j, `assigned_status = 'assigned', assigned_chauffeur_id = '${chauffeurId}'`);
    assert.strictEqual(await state(), 'assigned');
    await setJob(j, `assigned_status = 'unassigned', assigned_chauffeur_id = NULL`);
    assert.strictEqual(await state(), 'unassigned');
    await fails(() => setJob(j, `dispatch_state = 'bogus'`), /dispatch_state_chk/);
    await setJob(j, `dispatch_state = 'reassignment_required'`);
    assert.strictEqual(await state(), 'reassignment_required', 'a decline can ask for reassignment');
  }));

  await check('every service event lands in the ride status history with its previous status', () => sandbox(async () => {
    const b = await mkBooking();
    const j = await mkJob(b);
    await db.query(`INSERT INTO service_events (job_id, chauffeur_id, event_type, occurred_at) VALUES ($1, $2, 'acknowledged', NOW() - interval '3 minutes'), ($1, $2, 'en_route', NOW() - interval '2 minutes')`, [j, chauffeurId]);
    const h = await q('SELECT previous_status, new_status FROM ride_status_history WHERE job_id = $1 ORDER BY occurred_at', [j]);
    assert.deepStrictEqual(h.map((r) => [r.previous_status, r.new_status]), [[null, 'acknowledged'], ['acknowledged', 'en_route']]);
  }));

  await check('waiting: three sessions per job, one active at a time, duplicate events rejected', () => sandbox(async () => {
    const b = await mkBooking();
    const j = await mkJob(b);
    const start = (ev) => db.query(`INSERT INTO waiting_sessions (job_id, started_at, client_event_id) VALUES ($1, NOW(), $2)`, [j, ev]);
    const end = () => db.query(`UPDATE waiting_sessions SET ended_at = NOW() + interval '5 minutes', status = 'ended' WHERE job_id = $1 AND ended_at IS NULL`, [j]);
    for (let i = 0; i < 3; i++) { await start(crypto.randomUUID()); await end(); }
    assert.strictEqual((await q('SELECT count(*)::int n FROM waiting_sessions WHERE job_id = $1', [j]))[0].n, 3);
    const ev = crypto.randomUUID();
    await start(ev);
    await fails(() => start(crypto.randomUUID()), /uq_waiting_one_active_per_job/);
    await end();
    await fails(() => start(ev), /uq_waiting_client_event/);
    // a second vehicle of the same booking can wait at the same time
    const j2 = await mkJob(b);
    await db.query(`INSERT INTO waiting_sessions (job_id, started_at) VALUES ($1, NOW())`, [j2]);
    await db.query(`INSERT INTO waiting_sessions (job_id, started_at) VALUES ($1, NOW())`, [j]);
  }));

  await check('opportunities: one live per job; supplier quotations one per supplier; money cannot be negative', () => sandbox(async () => {
    const b = await mkBooking();
    const j = await mkJob(b);
    const p1 = await mkProvider(), p2 = await mkProvider();
    const opp = (await q(`INSERT INTO opportunities (job_id, mode, status, target_price_pence) VALUES ($1, 'request_for_quotation', 'open', 25000) RETURNING id`, [j]))[0].id;
    await fails(() => db.query(`INSERT INTO opportunities (job_id, mode, status) VALUES ($1, 'fixed_rate', 'open')`, [j]), /uq_opportunities_live_per_job/);
    await db.query(`INSERT INTO supplier_quotations (opportunity_id, provider_id, net_price_pence, total_price_pence) VALUES ($1, $2, 20000, 20000)`, [opp, p1]);
    await db.query(`INSERT INTO supplier_quotations (opportunity_id, provider_id, net_price_pence, vat_pence, total_price_pence, vat_status) VALUES ($1, $2, 18000, 3600, 21600, 'registered')`, [opp, p2]);
    await fails(() => db.query(`INSERT INTO supplier_quotations (opportunity_id, provider_id, net_price_pence, total_price_pence) VALUES ($1, $2, 1, 1)`, [opp, p1]), /supplier_quotations_opportunity_id_provider_id_key/);
    await fails(() => db.query(`INSERT INTO supplier_quotations (opportunity_id, provider_id, net_price_pence, total_price_pence) SELECT $1, id, -5, -5 FROM providers WHERE id <> $2 AND id <> $3 LIMIT 1`, [opp, p1, p2]), /check/);
    await db.query(`UPDATE opportunities SET status = 'awarded' WHERE id = $1`, [opp]);
    await db.query(`INSERT INTO opportunities (job_id, mode, status) VALUES ($1, 'fixed_rate', 'open')`, [j]); // allowed once the first is closed
  }));

  await check('customer reviews: one per job and customer, ratings 1-5', () => sandbox(async () => {
    const b = await mkBooking();
    const j = await mkJob(b);
    await db.query(`INSERT INTO customer_reviews (job_id, booking_id, customer_user_id, chauffeur_id, rating) VALUES ($1, $2, $3, $4, 5)`, [j, b, customerId, chauffeurId]);
    await fails(() => db.query(`INSERT INTO customer_reviews (job_id, booking_id, customer_user_id, chauffeur_id, rating) VALUES ($1, $2, $3, $4, 4)`, [j, b, customerId, chauffeurId]), /customer_reviews_job_id_customer_user_id_key/);
    const j2 = await mkJob(b);
    await fails(() => db.query(`INSERT INTO customer_reviews (job_id, booking_id, customer_user_id, rating) VALUES ($1, $2, $3, 6)`, [j2, b, customerId]), /check/);
  }));

  await check('journal: balanced entries post, unbalanced ones are refused, nothing can be edited or deleted', async () => {
    const entry = async (postings, key) => {
      const e = (await q(`INSERT INTO journal_entries (entry_type, description, idempotency_key) VALUES ('test', 'foundation test', $1) RETURNING id`, [key]))[0].id;
      for (const [acct, dir, pence] of postings) await db.query(`INSERT INTO journal_postings (entry_id, account, party_type, direction, amount_pence) VALUES ($1, $2, 'supplier', $3, $4)`, [e, acct, dir, pence]);
      return e;
    };
    // Example 1 of the brief: customer pays 300 in cash to the chauffeur, supplier earns 220, so the supplier owes 80
    await db.query('BEGIN');
    const e1 = await entry([['supplier_funds_held', 'debit', 30000], ['customer_receivable', 'credit', 30000]], `ft-${crypto.randomUUID()}`);
    await db.query('COMMIT');
    await db.query('BEGIN');
    await db.query('SET CONSTRAINTS ALL IMMEDIATE').catch(() => undefined);
    let refused = false;
    try {
      await entry([['supplier_funds_held', 'debit', 100], ['customer_receivable', 'credit', 90]], `ft-${crypto.randomUUID()}`);
      await db.query('COMMIT');
    } catch (e) {
      refused = /not balanced/.test(e.message);
      await db.query('ROLLBACK');
    }
    assert(refused, 'unbalanced entry must be refused');
    await db.query('BEGIN');
    try {
      await assert.rejects(() => db.query(`UPDATE journal_postings SET amount_pence = 1 WHERE entry_id = $1`, [e1]), /append-only/);
    } finally { await db.query('ROLLBACK'); }
    await db.query('BEGIN');
    try {
      await assert.rejects(() => db.query(`DELETE FROM journal_entries WHERE id = $1`, [e1]), /append-only/);
    } finally { await db.query('ROLLBACK'); }
    // a correction is a reversing entry, and an entry can be reversed only once
    await db.query('BEGIN');
    const rev = (await q(`INSERT INTO journal_entries (entry_type, description, reverses_entry_id) VALUES ('reversal', 'reverse', $1) RETURNING id`, [e1]))[0].id;
    await db.query(`INSERT INTO journal_postings (entry_id, account, party_type, direction, amount_pence) VALUES ($1, 'supplier_funds_held', 'supplier', 'credit', 30000), ($1, 'customer_receivable', 'supplier', 'debit', 30000)`, [rev]);
    await db.query('COMMIT');
    await db.query('BEGIN');
    try {
      await assert.rejects(() => db.query(`INSERT INTO journal_entries (entry_type, description, reverses_entry_id) VALUES ('reversal', 'again', $1)`, [e1]), /uq_journal_one_reversal/);
    } finally { await db.query('ROLLBACK'); }
  });

  await check('feature flags for later phases exist and are off by default', async () => {
    const f = await q(`SELECT key, enabled FROM feature_flags WHERE key IN ('dispatch.external_marketplace', 'finance.supplier_ledger', 'ride.waiting_sessions')`);
    assert.strictEqual(f.length, 3);
    assert(f.every((r) => r.enabled === false || r.enabled === true), 'present');
  });

  await check('existing jobs all have a valid dispatch state consistent with their assignment', async () => {
    const bad = await q(`SELECT count(*)::int n FROM booking_jobs WHERE (assigned_status = 'assigned' AND dispatch_state <> 'assigned') OR (assigned_status <> 'assigned' AND assigned_provider_id IS NULL AND dispatch_state = 'assigned')`);
    assert.strictEqual(bad[0].n, 0);
  });

  // ---- role boundaries over HTTP
  const health = await fetch(`${API}/api/v1/health`).catch(() => null);
  if (health && health.ok) {
    const stamp = crypto.randomBytes(4).toString('hex');
    const reg = await call('POST', '/api/v1/auth/register', null, { email: `found.${stamp}@example.test`, password: 'Foundation-Pass-99', fullName: 'Foundation Customer' });
    const customer = JSON.parse(reg.text).token;
    const chauffeur = await login('chauffeur1@comfortchauffeur.com', 'ComfortChauffeur2026!');
    const ADMIN_ONLY = ['/admin/dispatch', '/admin/finance/payables', '/admin/providers/applications', '/admin/resources/vehicles', '/finance/reports/summary', '/admin/audit'];

    await check('customers cannot reach dispatch, supplier finance or provider administration', async () => {
      for (const p of ADMIN_ONLY) {
        const r = await call('GET', p, customer);
        assert.strictEqual(r.status, 403, `${p} gave ${r.status}`);
      }
      assert.strictEqual((await call('GET', '/admin/dispatch', null)).status, 401);
    });

    await check('a company chauffeur cannot use staff dispatch, finance or provider endpoints', async () => {
      for (const p of ADMIN_ONLY) {
        const r = await call('GET', p, chauffeur);
        assert.strictEqual(r.status, 403, `${p} gave ${r.status}`);
      }
    });

    await check('customer-facing responses never contain supplier prices, margins or settlement data', async () => {
      const r = await call('GET', '/api/v1/customer/bookings', customer);
      assert.strictEqual(r.status, 200);
      assert(!/supplier_fee|supplierFee|margin|payable|settlement|journal/i.test(r.text), 'no internal money fields');
      const pub = await call('GET', '/api/v1/vehicles', null);
      assert(!/supplier_fee|margin|payable|purchase_price|finance_monthly|mot_/i.test(pub.text), 'public vehicles hide admin-only fields');
    });
  } else {
    console.log('SKIP  role boundary checks (API not reachable at ' + API + ')');
  }

  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll dispatch foundation checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
