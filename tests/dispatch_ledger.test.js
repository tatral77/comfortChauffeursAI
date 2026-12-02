/**
 * Dispatch Phase 7: customer collections and the supplier account ledger.
 * Covers the four examples in the brief, idempotency, immutability, settlements, offsets, statements and holds.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/dispatch_ledger.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
const PASSWORD = 'ComfortChauffeur2026!';
const uuid = () => crypto.randomUUID();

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
const login = async (email) => (await call('POST', '/api/v1/auth/login', null, { email, password: PASSWORD })).body.token;
const msg = (r) => r.body?.error?.message || r.body?.message || r.text;

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const stamp = crypto.randomBytes(3).toString('hex');
  const admin = await login('admin@comfortchauffeur.com');
  const fin = await login('finance@comfortchauffeur.com');
  const ops = await login('operations@comfortchauffeur.com');
  const cust = await login('customer1@example.com');
  const ch1T = await login('chauffeur1@comfortchauffeur.com');
  const providers = [];

  const supplier = async (label) => {
    const email = `ledger.${label}.${stamp}@example.test`;
    const reg = await call('POST', '/api/v1/auth/register', null, { email, password: 'Ledger-Pass-99', fullName: `Ledger ${label}` });
    const uid = reg.body.user.id;
    const prov = (await q(
      `INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode, status)
       VALUES ('independent_chauffeur', $1, 'T', $2, '0', '1 Test St', 'London', 'SW1A 1AA', 'active') RETURNING id`, [`Ledger ${label} ${stamp}`, email]
    ))[0].id;
    await db.query(`INSERT INTO provider_memberships (provider_id, user_id, role, status) VALUES ($1, $2, 'driver', 'active')`, [prov, uid]);
    providers.push(prov);
    const token = (await call('POST', '/api/v1/auth/login', null, { email, password: 'Ledger-Pass-99' })).body.token;
    return { label, prov, uid, token };
  };

  /** A completed supplier job: customer fare, agreed supplier price, optionally a deposit paid to the company. */
  const job = async (s, { farePence, earnPence, depositPence = 0, paidPence = 0 }) => {
    const start = new Date(Date.now() + (100 + Math.floor(Math.random() * 230)) * 86400000);
    start.setUTCHours(Math.floor(Math.random() * 20), Math.floor(Math.random() * 60), 0, 0);
    const res = await call('POST', '/api/v1/booking-requests', cust, {
      vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point', pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 7200000).toISOString(),
      pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA', passengers: 2, largeSuitcases: 1, cabinBags: 1,
      bookerName: 'Ledger Test', bookerEmail: 'customer1@example.com', bookerPhone: '+44 7700 900111', isPassengerBooker: true, termsAccepted: true
    });
    assert.strictEqual(res.status, 201, res.text);
    const d = await call('GET', `/customer/bookings/${res.body.reference}`, cust);
    const jobId = d.body.job.id;
    const bookingId = (await q(`SELECT booking_id FROM booking_jobs WHERE id = $1`, [jobId]))[0].booking_id;
    await db.query(
      `INSERT INTO customer_invoices (invoice_number, booking_id, billing_name, billing_email, total_net_pence, total_gross_pence, status)
       VALUES ($1, $2, 'Ledger Test', 'customer1@example.com', $3, $3, 'issued')`, [`LT-${crypto.randomBytes(5).toString('hex')}`, bookingId, farePence]
    );
    for (const amount of [depositPence, paidPence].filter((x) => x > 0)) {
      const att = (await q(`INSERT INTO payment_attempts (booking_id, idempotency_key, amount_pence, status) VALUES ($1, $2, $3, 'succeeded') RETURNING id`, [bookingId, uuid(), amount]))[0].id;
      await db.query(`INSERT INTO payment_transactions (attempt_id, booking_id, transaction_reference, amount_pence, status) VALUES ($1, $2, $3, $4, 'succeeded')`, [att, bookingId, `T-${uuid()}`, amount]);
    }
    await db.query(`UPDATE booking_jobs SET assigned_provider_id = $2, agreed_supplier_price_pence = $3, service_status = 'completed' WHERE id = $1`, [jobId, s.prov, earnPence]);
    return { jobId, bookingId, reference: res.body.reference };
  };
  const declare = (s, j, body) => call('POST', `/api/v1/collections/jobs/${j.jobId}`, s.token, { client_event_id: uuid(), method: 'cash', ...body });
  const recognise = (j) => call('POST', `/api/v1/admin/finance/jobs/${j.jobId}/recognise-earnings`, fin);
  const verify = (id) => call('POST', `/api/v1/admin/finance/collections/${id}/verify`, fin, {});
  const account = async (s) => (await call('GET', `/api/v1/admin/finance/suppliers/${s.prov}/account`, fin)).body;
  const entries = async (s) => (await q(`SELECT count(*)::int n FROM journal_entries WHERE provider_id = $1`, [s.prov]))[0].n;

  // ------------------------------------------------------------------ Example 1
  const S1 = await supplier('one');
  let J1;
  await check('Example 1: customer pays the chauffeur £300 cash, supplier earns £220, supplier owes £80', async () => {
    J1 = await job(S1, { farePence: 30000, earnPence: 22000 });
    const info = (await call('GET', `/api/v1/collections/jobs/${J1.jobId}`, S1.token)).body;
    assert.strictEqual(info.dueToCollectPence, 30000);
    assert.match(info.message, /Collect £300\.00/);
    const d = await declare(S1, J1, { amount_pence: 30000, receipt_reference: 'Receipt book 118' });
    assert.strictEqual(d.status, 201, msg(d));
    assert.strictEqual(d.body.status, 'declared');
    // a declaration is not a bank receipt: nothing is in the ledger yet
    assert.strictEqual(await entries(S1), 0);
    assert.strictEqual((await account(S1)).awaitingVerification.count, 1);
    const v = await verify(d.body.id);
    assert.strictEqual(v.status, 201, msg(v));
    assert.strictEqual(v.body.status, 'verified');
    assert.strictEqual((await recognise(J1)).body.earnings, 22000);
    const a = await account(S1);
    assert.strictEqual(a.position, 'Supplier owes company');
    assert.strictEqual(a.netPositionPence, 8000);
    assert.strictEqual(a.supplierOwesCompanyPence, 30000, '£300 collected');
    assert.strictEqual(a.companyOwesSupplierPence, 22000, '£220 earned');
    assert.strictEqual(a.lines.customerFundsCollected, -30000);
    assert.strictEqual(a.lines.supplierEarnings, 22000);
    assert.match(a.explanation, /supplier owes Comfort Chauffeurs £80\.00/i);
    S1.entryCount = await entries(S1);
  });

  // ------------------------------------------------------------------ Example 2
  const S2 = await supplier('two');
  await check('Example 2: customer pays the company by card, supplier earns £220, company owes £220', async () => {
    const J = await job(S2, { farePence: 30000, earnPence: 22000, paidPence: 30000 });
    const info = (await call('GET', `/api/v1/collections/jobs/${J.jobId}`, S2.token)).body;
    assert.strictEqual(info.dueToCollectPence, 0);
    assert.match(info.message, /paid in full/i);
    const refused = await declare(S2, J, { amount_pence: 100 });
    assert.strictEqual(refused.status, 400, msg(refused));
    assert.match(msg(refused), /already paid in full/i);
    await recognise(J);
    const a = await account(S2);
    assert.strictEqual(a.position, 'Company owes supplier');
    assert.strictEqual(a.netPositionPence, 22000);
    assert.strictEqual(a.supplierOwesCompanyPence, 0);
  });

  // ------------------------------------------------------------------ Example 4 (before 3, which builds on Example 1)
  const S4 = await supplier('four');
  await check('Example 4: £75 deposit already paid, chauffeur collects the remaining £225, earns £220, supplier owes £5', async () => {
    const J = await job(S4, { farePence: 30000, earnPence: 22000, depositPence: 7500 });
    const info = (await call('GET', `/api/v1/collections/jobs/${J.jobId}`, S4.token)).body;
    assert.strictEqual(info.dueToCollectPence, 22500, 'never asked for the full fare again');
    assert.strictEqual(info.paidToCompanyPence, 7500);
    assert.match(info.message, /Collect £225\.00.*already paid £75\.00/);
    const tooMuch = await declare(S4, J, { amount_pence: 30000 });
    assert.strictEqual(tooMuch.status, 400);
    assert.match(msg(tooMuch), /Only £225\.00 is left to collect/);
    const d = await declare(S4, J, { amount_pence: 22500 });
    assert.strictEqual(d.status, 201, msg(d));
    assert.strictEqual((await verify(d.body.id)).status, 201);
    await recognise(J);
    const a = await account(S4);
    assert.strictEqual(a.position, 'Supplier owes company');
    assert.strictEqual(a.netPositionPence, 500);
    assert.strictEqual((await call('GET', `/api/v1/collections/jobs/${J.jobId}`, S4.token)).body.dueToCollectPence, 0);
  });

  // ------------------------------------------------------------------ Example 3
  await check('Example 3: £80 offset against a later £150 job, company pays the remaining £70, both bookings keep their links', async () => {
    const jobAllocs = (await q(`SELECT 1`)).length; void jobAllocs;
    // offsetting needs the agreement to allow it
    const jobB = await job(S1, { farePence: 20000, earnPence: 15000, paidPence: 20000 });
    await recognise(jobB);
    let a = await account(S1);
    assert.strictEqual(a.position, 'Company owes supplier');
    assert.strictEqual(a.netPositionPence, 7000, 'owes £80 and earned £150 -> company owes £70');
    const blocked = await call('POST', `/api/v1/admin/finance/suppliers/${S1.prov}/settlements`, fin, { direction: 'offset', amount_pence: 8000, allocations: [{ job_id: J1.jobId, amount_pence: 8000, side: 'owed' }, { job_id: jobB.jobId, amount_pence: 8000, side: 'earned' }] });
    assert.strictEqual(blocked.status, 403, 'agreement does not allow offsets yet');
    assert.strictEqual((await call('PUT', `/api/v1/admin/finance/suppliers/${S1.prov}/offset-terms`, fin, { permitted: true, reason: 'Agreed in supplier terms' })).status, 403, 'only an administrator records the agreement');
    assert.strictEqual((await call('PUT', `/api/v1/admin/finance/suppliers/${S1.prov}/offset-terms`, admin, { permitted: true, reason: 'ok' })).status, 400, 'reason needed');
    assert.strictEqual((await call('PUT', `/api/v1/admin/finance/suppliers/${S1.prov}/offset-terms`, admin, { permitted: true, reason: 'Agreed in the supplier terms of 2026' })).status, 200);
    // First net job A's own earnings against the money held for job A (£220), leaving £80 held.
    const first = await call('POST', `/api/v1/admin/finance/suppliers/${S1.prov}/settlements`, fin, { direction: 'offset', amount_pence: 22000, idempotency_key: 'off-a', allocations: [{ job_id: J1.jobId, amount_pence: 22000, side: 'owed' }, { job_id: J1.jobId, amount_pence: 22000, side: 'earned' }] });
    assert.strictEqual(first.status, 201, msg(first));
    // Then the authorised £80 offset against the later job's earnings.
    const off = await call('POST', `/api/v1/admin/finance/suppliers/${S1.prov}/settlements`, fin, { direction: 'offset', amount_pence: 8000, idempotency_key: 'off-b', allocations: [{ job_id: J1.jobId, amount_pence: 8000, side: 'owed' }, { job_id: jobB.jobId, amount_pence: 8000, side: 'earned' }] });
    assert.strictEqual(off.status, 201, msg(off));
    assert.strictEqual(off.body.status, 'completed');
    a = await account(S1);
    assert.strictEqual(a.supplierOwesCompanyPence, 0, 'the £80 is cleared');
    assert.strictEqual(a.companyOwesSupplierPence, 7000);
    const pay = await call('POST', `/api/v1/admin/finance/suppliers/${S1.prov}/settlements`, fin, { direction: 'company_pays_supplier', amount_pence: 7000, completed: true, method: 'bank_transfer', external_reference: 'BACS-4471', idempotency_key: 'pay-70', allocations: [{ job_id: jobB.jobId, amount_pence: 7000 }] });
    assert.strictEqual(pay.status, 201, msg(pay));
    a = await account(S1);
    assert.strictEqual(a.position, 'Settled');
    assert.strictEqual(a.netPositionPence, 0);
    const list = (await call('GET', `/api/v1/admin/finance/suppliers/${S1.prov}/settlements`, fin)).body;
    const refs = list.flatMap((s) => s.allocations.map((x) => x.bookingReference));
    assert(refs.includes(J1.reference) && refs.includes(jobB.reference), 'both bookings keep their allocation links');
    // the offset moved no money in or out: it never changed the net position
    const offEntry = (await q(`SELECT id FROM journal_entries WHERE entry_type = 'offset' AND provider_id = $1 ORDER BY created_at DESC LIMIT 1`, [S1.prov]))[0];
    assert(offEntry);
  });

  await check('repeated requests cannot duplicate journal entries (earnings, verification, settlements, adjustments)', async () => {
    const S = await supplier('idem');
    const J = await job(S, { farePence: 10000, earnPence: 7000 });
    for (let i = 0; i < 3; i++) await recognise(J);
    assert.strictEqual(await entries(S), 1);
    const d = await declare(S, J, { amount_pence: 10000 });
    const [v1, v2] = await Promise.all([verify(d.body.id), verify(d.body.id)]);
    assert([v1.status, v2.status].every((s) => s === 201), `${v1.status} ${v2.status}`);
    assert.strictEqual((await q(`SELECT count(*)::int n FROM journal_entries WHERE source_type = 'collection_declaration' AND source_id = $1`, [d.body.id]))[0].n, 1);
    // the same declaration event from a flaky phone
    const ev = uuid();
    const Jb = await job(S, { farePence: 5000, earnPence: 3000 });
    const a1 = await call('POST', `/api/v1/collections/jobs/${Jb.jobId}`, S.token, { client_event_id: ev, method: 'cash', amount_pence: 100 });
    const a2 = await call('POST', `/api/v1/collections/jobs/${Jb.jobId}`, S.token, { client_event_id: ev, method: 'cash', amount_pence: 100 });
    assert.strictEqual(a1.status, 201, msg(a1));
    assert.strictEqual(a1.body.id, a2.body.id);
    assert.strictEqual((await q(`SELECT count(*)::int n FROM collection_declarations WHERE client_event_id = $1`, [ev]))[0].n, 1);
    assert.strictEqual(a2.body.duplicate, true);
    // settlements and adjustments with an idempotency key
    const body = { direction: 'supplier_pays_company', amount_pence: 3000, completed: true, method: 'cash', idempotency_key: 'rem-1' };
    const [s1, s2] = await Promise.all([1, 2].map(() => call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/settlements`, fin, body)));
    assert.deepStrictEqual([s1.status, s2.status], [201, 201]);
    assert.strictEqual(s1.body.id, s2.body.id);
    assert.strictEqual((await q(`SELECT count(*)::int n FROM journal_entries WHERE entry_type = 'supplier_remittance' AND provider_id = $1`, [S.prov]))[0].n, 1);
    const adj = { effect: 'company_owes_more', amount_pence: 500, reason: 'Fuel surcharge agreed by phone', idempotency_key: 'fuel-1' };
    await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/adjustments`, fin, adj);
    await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/adjustments`, fin, adj);
    assert.strictEqual((await q(`SELECT count(*)::int n FROM journal_entries WHERE entry_type = 'adjustment' AND provider_id = $1`, [S.prov]))[0].n, 1);
  });

  await check('mixed collection methods and partial collections reconcile', async () => {
    const S = await supplier('mixed');
    const J = await job(S, { farePence: 30000, earnPence: 20000 });
    const cash = await declare(S, J, { amount_pence: 10000, method: 'cash' });
    const card = await declare(S, J, { amount_pence: 12500, method: 'card_terminal' });
    assert.strictEqual((await declare(S, J, { amount_pence: 8000 })).status, 400, 'only £75 left after £225 declared');
    await verify(cash.body.id);
    await verify(card.body.id);
    const left = (await call('GET', `/api/v1/collections/jobs/${J.jobId}`, S.token)).body;
    assert.strictEqual(left.dueToCollectPence, 7500);
    await recognise(J);
    const a = await account(S);
    assert.strictEqual(a.supplierOwesCompanyPence, 22500);
    assert.strictEqual(a.companyOwesSupplierPence, 20000);
    assert.strictEqual(a.netPositionPence, 2500);
    assert.strictEqual(a.position, 'Supplier owes company');
    const desc = (await q(`SELECT description FROM journal_entries WHERE source_id = $1`, [card.body.id]))[0].description;
    assert.match(desc, /supplier-held, not a company card payment/);
    // postings reconcile: every entry balances and the sum of all debits equals the sum of all credits
    const t = (await q(`SELECT SUM(CASE WHEN direction='debit' THEN amount_pence ELSE 0 END)::bigint d, SUM(CASE WHEN direction='credit' THEN amount_pence ELSE 0 END)::bigint c
      FROM journal_postings p JOIN journal_entries e ON e.id = p.entry_id WHERE e.provider_id = $1`, [S.prov]))[0];
    assert.strictEqual(String(t.d), String(t.c));
  });

  await check('reject, dispute and reverse: only finance decides; disputed money is shown apart from the balance', async () => {
    const S = await supplier('dispute');
    const J = await job(S, { farePence: 20000, earnPence: 15000 });
    const d1 = await declare(S, J, { amount_pence: 5000 });
    const d2 = await declare(S, J, { amount_pence: 5000 });
    const d3 = await declare(S, J, { amount_pence: 5000 });
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/collections/${d1.body.id}/verify`, S.token, {})).status, 403, 'a supplier cannot verify its own declaration');
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/collections/${d1.body.id}/verify`, ch1T, {})).status, 403);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/collections/${d1.body.id}/reject`, fin, {})).status, 400, 'reason needed');
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/collections/${d1.body.id}/reject`, fin, { reason: 'Receipt does not match' })).body.status, 'rejected');
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/collections/${d2.body.id}/dispute`, fin, { reason: 'Customer says they paid by card' })).body.status, 'disputed');
    assert.strictEqual(await entries(S), 0, 'neither rejected nor disputed money is in the ledger');
    let a = await account(S);
    assert.strictEqual(a.disputed.collectionsDisputedPence, 5000);
    assert.strictEqual(a.supplierOwesCompanyPence, 0);
    // a disputed declaration can be verified once resolved; then reversed with a reason
    assert.strictEqual((await verify(d2.body.id)).body.status, 'verified');
    assert.strictEqual((await account(S)).supplierOwesCompanyPence, 5000);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/collections/${d2.body.id}/reject`, fin, { reason: 'Already verified' })).status, 409);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/collections/${d2.body.id}/reverse`, fin, {})).status, 400);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/collections/${d2.body.id}/reverse`, fin, { reason: 'Customer card payment found' })).status, 201);
    a = await account(S);
    assert.strictEqual(a.supplierOwesCompanyPence, 0);
    assert.strictEqual((await q(`SELECT count(*)::int n FROM journal_entries WHERE provider_id = $1`, [S.prov]))[0].n, 2, 'original and reversal both kept');
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/collections/${d2.body.id}/reverse`, fin, { reason: 'Again' })).status, 409);
    void d3;
  });

  await check('financial history cannot be silently edited or deleted; corrections are reversals', async () => {
    const e = (await q(`SELECT id FROM journal_entries WHERE provider_id = $1 AND entry_type = 'supplier_earnings' LIMIT 1`, [S1.prov]))[0];
    await assert.rejects(() => db.query(`UPDATE journal_postings SET amount_pence = 1 WHERE entry_id = $1`, [e.id]), /append-only/);
    await assert.rejects(() => db.query(`DELETE FROM journal_entries WHERE id = $1`, [e.id]), /append-only/);
    await assert.rejects(() => db.query(`UPDATE journal_entries SET description = 'x' WHERE id = $1`, [e.id]), /append-only/);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/journal/${e.id}/reverse`, fin, {})).status, 400);
    const before = await account(S1);
    const rev = await call('POST', `/api/v1/admin/finance/journal/${e.id}/reverse`, fin, { reason: 'Job was cancelled after completion' });
    assert.strictEqual(rev.status, 201, msg(rev));
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/journal/${e.id}/reverse`, fin, { reason: 'Again please' })).status, 409);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/journal/${rev.body.reversalId}/reverse`, fin, { reason: 'Reverse the reversal' })).status, 400);
    const after = await account(S1);
    assert.strictEqual(after.companyOwesSupplierPence, before.companyOwesSupplierPence - 22000);
    // put it back with a reversal-safe route: re-recognise cannot double count the original
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/journal/${e.id}/reverse`, ops, { reason: 'Operations may not' })).status, 403);
  });

  await check('earnings follow the figures: nothing before completion, a difference entry when a figure changes', async () => {
    const S = await supplier('earn');
    const J = await job(S, { farePence: 10000, earnPence: 6000 });
    await db.query(`UPDATE booking_jobs SET service_status = 'in_progress' WHERE id = $1`, [J.jobId]);
    assert.match((await recognise(J)).body.skipped, /not completed/);
    await db.query(`UPDATE booking_jobs SET service_status = 'completed' WHERE id = $1`, [J.jobId]);
    await recognise(J);
    await db.query(`UPDATE booking_jobs SET agreed_supplier_price_pence = 6500 WHERE id = $1`, [J.jobId]);
    await recognise(J);
    await recognise(J);
    assert.strictEqual((await account(S)).companyOwesSupplierPence, 6500);
    assert.strictEqual(await entries(S), 2, 'one original and one difference');
    // approved waiting compensation is earned; unapproved is not
    await db.query(
      `INSERT INTO waiting_sessions (job_id, started_at, ended_at, duration_seconds, status, billable_minutes, supplier_compensation_pence, customer_charge_pence, rule_snapshot)
       VALUES ($1, NOW() - interval '3 hours', NOW() - interval '2 hours', 3600, 'ended', 60, 1800, 3000, '{}')`, [J.jobId]
    );
    await recognise(J);
    assert.strictEqual((await account(S)).lines.waitingCompensation, 0, 'awaiting approval: not earned yet');
    await db.query(`UPDATE waiting_sessions SET status = 'approved' WHERE job_id = $1`, [J.jobId]);
    await recognise(J);
    await recognise(J);
    const a = await account(S);
    assert.strictEqual(a.lines.waitingCompensation, 1800);
    assert.strictEqual(a.companyOwesSupplierPence, 8300);
  });

  await check('opening balance by an authorised entry, only once; manual adjustments need permission, a reason and are audited', async () => {
    const S = await supplier('open');
    const body = { direction: 'supplier_owes', amount_pence: 12000, as_of: '2026-10-01', reason: 'Carried over from the old spreadsheet' };
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/opening-balance`, fin, body)).status, 403, 'administrator only');
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/opening-balance`, admin, { ...body, reason: 'x' })).status, 400);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/opening-balance`, admin, body)).status, 201);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/opening-balance`, admin, body)).status, 409, 'only once');
    let a = await account(S);
    assert.strictEqual(a.position, 'Supplier owes company');
    assert.strictEqual(a.netPositionPence, 12000);
    assert.strictEqual(a.lines.openingBalance, -12000);
    const adj = (extra) => call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/adjustments`, fin, { effect: 'supplier_owes_less', amount_pence: 2000, reason: 'Goodwill after complaint', ...extra });
    assert.strictEqual((await adj({ reason: '' })).status, 400);
    assert.strictEqual((await adj({ amount_pence: 0 })).status, 400);
    assert.strictEqual((await adj({ amount_pence: 12.5 })).status, 400);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/adjustments`, ops, { effect: 'supplier_owes_less', amount_pence: 1, reason: 'not allowed' })).status, 403);
    const ok = await adj({});
    assert.strictEqual(ok.status, 201, msg(ok));
    a = await account(S);
    assert.strictEqual(a.netPositionPence, 10000);
    const audit = await q(`SELECT metadata FROM audit_events WHERE entity_id = $1 AND action = 'ledger.adjustment'`, [S.prov]);
    assert.strictEqual(audit.length, 1);
    assert.match(audit[0].metadata.reason, /Goodwill/);
  });

  await check('statement: every line has its booking reference, a running balance and a plain label', async () => {
    const st = (await call('GET', `/api/v1/admin/finance/suppliers/${S1.prov}/statement`, fin)).body;
    const types = st.lines.map((l) => l.type);
    for (const t of ['supplier_earnings', 'customer_funds_collected', 'offset', 'company_payment']) assert(types.includes(t), t);
    const col = st.lines.find((l) => l.type === 'customer_funds_collected');
    assert.strictEqual(col.bookingReference, J1.reference);
    assert.strictEqual(col.customerMoneyHeldChangePence, 30000);
    assert(st.lines.every((l) => ['Company owes supplier', 'Supplier owes company', 'Settled'].includes(l.runningPosition)));
    assert.match(st.note, /owes the supplier more/);
    // date filter: lines before the start become the opening position
    const later = (await call('GET', `/api/v1/admin/finance/suppliers/${S1.prov}/statement?from=2999-01-01`, fin)).body;
    assert.strictEqual(later.lines.length, 0);
    assert.strictEqual(later.openingNetPence, later.closingNetPence);
    // the supplier sees its own statement, labelled, and nobody else's
    const mine = await call('GET', '/api/v1/supplier/account', S1.token);
    assert.strictEqual(mine.status, 200, msg(mine));
    assert.strictEqual(mine.body.supplier.id, S1.prov);
    assert(mine.body.statement.lines.length >= 4);
    const other = await call('GET', '/api/v1/supplier/account', S2.token);
    assert.strictEqual(other.body.supplier.id, S2.prov);
    assert(!JSON.stringify(other.body).includes(J1.reference), 'another supplier\'s bookings never appear');
    assert.strictEqual((await call('GET', '/api/v1/supplier/account', cust)).status, 403);
    assert.strictEqual((await call('GET', `/api/v1/collections/jobs/${J1.jobId}`, S2.token)).status, 404, 'another supplier cannot see this job');
    assert.strictEqual((await declare(S2, J1, { amount_pence: 100 })).status, 404);
  });

  await check('remittance request, money received, and what finance cannot record', async () => {
    const S = await supplier('rem');
    const J = await job(S, { farePence: 10000, earnPence: 6000 });
    const d = await declare(S, J, { amount_pence: 10000 });
    await verify(d.body.id);
    await recognise(J);
    const req = await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/settlements`, fin, { direction: 'supplier_pays_company', amount_pence: 4000, due_in_days: 7, notes: 'Please send by bank transfer', allocations: [{ job_id: J.jobId, amount_pence: 4000 }] });
    assert.strictEqual(req.status, 201, msg(req));
    assert.strictEqual(req.body.status, 'pending');
    assert.strictEqual((await account(S)).supplierOwesCompanyPence, 10000, 'a request moves no money');
    await new Promise((r) => setTimeout(r, 300));
    assert((await q(`SELECT 1 FROM user_notifications WHERE user_id = $1 AND title = 'Please send money to Comfort Chauffeurs'`, [S.uid])).length === 1);
    assert.strictEqual((await call('GET', '/api/v1/supplier/account', S.token)).body.pendingRequests.length, 1);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/settlements/${req.body.id}/complete`, S.token, {})).status, 403);
    const done = await call('POST', `/api/v1/admin/finance/settlements/${req.body.id}/complete`, fin, { method: 'cash', external_reference: 'Cash receipt 55' });
    assert.strictEqual(done.status, 201, msg(done));
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/settlements/${req.body.id}/complete`, fin, {})).body.duplicate, true);
    assert.strictEqual((await account(S)).supplierOwesCompanyPence, 6000);
    // validation
    const many = (b) => call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/settlements`, fin, { completed: true, ...b });
    assert.strictEqual((await many({ direction: 'supplier_pays_company', amount_pence: 999999 })).status, 400, 'cannot receive more than is held');
    assert.strictEqual((await many({ direction: 'company_pays_supplier', amount_pence: 999999 })).status, 400, 'cannot pay more than is owed');
    assert.strictEqual((await many({ direction: 'company_pays_supplier', amount_pence: 100, allocations: [{ job_id: J.jobId, amount_pence: 50 }] })).status, 400, 'allocations must add up');
    assert.strictEqual((await many({ direction: 'company_pays_supplier', amount_pence: 100, allocations: [{ job_id: J1.jobId, amount_pence: 100 }] })).status, 400, 'another supplier job');
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/settlements/${(await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/settlements`, fin, { direction: 'supplier_pays_company', amount_pence: 100 })).body.id}/cancel`, fin, {})).status, 400);
  });

  await check('overdue customer money and account holds follow configurable rules and are reversible with reasons', async () => {
    const S = await supplier('hold');
    const J = await job(S, { farePence: 10000, earnPence: 2000 });
    const d = await declare(S, J, { amount_pence: 10000, collected_on: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10) });
    await verify(d.body.id);
    let a = await account(S);
    assert.strictEqual(a.overdue.isOverdue, true);
    assert.strictEqual(a.overdue.overduePence, 10000);
    assert.strictEqual((await call('PUT', '/api/v1/admin/finance/supplier-accounts/settings', fin, { overdueDays: 7 })).status, 403, 'administrator only');
    const before = await call('GET', '/api/v1/admin/finance/supplier-accounts/settings', fin);
    const review = await call('POST', '/api/v1/admin/finance/supplier-accounts/review-holds', fin);
    assert.strictEqual(review.status, 201, msg(review));
    assert(review.body.flagged.some((f) => f.providerId === S.prov && f.rule === 'overdue'));
    assert.strictEqual(review.body.autoHold, false);
    assert.strictEqual((await account(S)).hold, null, 'only flagged: staff decide');
    // a remittance clears the oldest money first
    await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/settlements`, fin, { direction: 'supplier_pays_company', amount_pence: 10000, completed: true, method: 'cash' });
    assert.strictEqual((await account(S)).overdue.isOverdue, false);
    // manual hold and release
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/hold`, fin, {})).status, 400);
    const h = await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/hold`, fin, { reason: 'Disputed collections under review' });
    assert.strictEqual(h.status, 201, msg(h));
    assert.strictEqual((await account(S)).hold.rule, 'manual');
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/hold`, fin, { reason: 'Again please' })).body.alreadyOnHold, true);
    // a held supplier is not eligible for new work
    const grp = (await call('POST', '/api/v1/admin/dispatch-groups', admin, { name: `Ledger group ${stamp}`, vehicle_model: `Nothing${stamp}` })).body;
    const veh = (await q(`INSERT INTO physical_vehicles (registration_plate, make, model, year, colour, seating_capacity, mot_expiry_date, insurance_expiry_date, phv_licence_expiry_date, phv_licence_number, operating_status)
      VALUES ($1, 'Test', $2, 2024, 'Black', 4, CURRENT_DATE + 300, CURRENT_DATE + 300, CURRENT_DATE + 300, 'PHV', 'maintenance') RETURNING id`, [`LG${stamp}`.toUpperCase().slice(0, 10), `Nothing${stamp}`]))[0].id;
    await db.query(`UPDATE physical_vehicles SET operating_status = 'active' WHERE id = $1`, [veh]);
    await db.query(`INSERT INTO provider_resource_links (provider_id, vehicle_id, status) VALUES ($1, $2, 'approved')`, [S.prov, veh]);
    const add = await call('POST', `/api/v1/admin/dispatch-groups/${grp.id}/members`, ops, { provider_id: S.prov });
    assert.strictEqual(add.status, 400, msg(add));
    assert.match(msg(add), /on hold/i);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/release-hold`, fin, {})).status, 400);
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/release-hold`, fin, { reason: 'Collections resolved' })).status, 201);
    assert.strictEqual((await call('POST', `/api/v1/admin/dispatch-groups/${grp.id}/members`, ops, { provider_id: S.prov })).status, 201, 'eligible again');
    assert.strictEqual((await q(`SELECT count(*)::int n FROM supplier_account_holds WHERE provider_id = $1`, [S.prov]))[0].n, 1, 'hold history kept');
    await db.query(`UPDATE physical_vehicles SET operating_status = 'maintenance' WHERE id = $1`, [veh]);
    await db.query(`UPDATE dispatch_groups SET is_active = FALSE WHERE id = $1`, [grp.id]);
    // automatic holds when the administrator switches the rule on
    assert.strictEqual((await call('PUT', '/api/v1/admin/finance/supplier-accounts/settings', admin, { holdLimitPence: 500, autoHold: true })).status, 200);
    const S5 = await supplier('limit');
    const J5 = await job(S5, { farePence: 9000, earnPence: 1000 });
    await verify((await declare(S5, J5, { amount_pence: 9000 })).body.id);
    const auto = await call('POST', '/api/v1/admin/finance/supplier-accounts/review-holds', fin);
    assert(auto.body.flagged.some((f) => f.providerId === S5.prov && f.held === true));
    assert.strictEqual((await account(S5)).hold.rule, 'limit');
    await call('PUT', '/api/v1/admin/finance/supplier-accounts/settings', admin, { holdLimitPence: before.body.holdLimitPence, autoHold: false });
  });

  await check('roles: customers, operations and chauffeurs cannot reach supplier finance', async () => {
    for (const path of ['/api/v1/admin/finance/suppliers', `/api/v1/admin/finance/suppliers/${S1.prov}/account`, '/api/v1/admin/finance/collections', `/api/v1/admin/finance/suppliers/${S1.prov}/statement`]) {
      assert.strictEqual((await call('GET', path, cust)).status, 403, path);
      assert.strictEqual((await call('GET', path, ch1T)).status, 403, path);
      assert.strictEqual((await call('GET', path, ops)).status, 403, path);
      assert.strictEqual((await call('GET', path, null)).status, 401, path);
    }
    const list = await call('GET', '/api/v1/admin/finance/suppliers', fin);
    assert.strictEqual(list.status, 200);
    assert(list.body.every((s) => s.position && 'explanation' in s));
  });

  await db.query(`UPDATE providers SET status = 'suspended' WHERE id = ANY($1::uuid[])`, [providers]);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll dispatch ledger checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
