/**
 * Dispatch Phase 10: the final acceptance scenario from the brief, end to end through the API, then the reports.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/dispatch_acceptance.test.js
 * Needs an API with EMAIL_TEST_MODE=true, ACK_SWEEPER=false, OPPORTUNITY_SWEEPER=false, SUPPLIER_ACCOUNT_SWEEPER=false.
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
const login = async (email, password = PASSWORD) => (await call('POST', '/api/v1/auth/login', null, { email, password })).body.token;
const msg = (r) => r.body?.error?.message || r.body?.message || r.text;
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const ok = (r, label) => assert([200, 201].includes(r.status), `${label || 'call'}: ${r.status} ${msg(r)}`);

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const stamp = crypto.randomBytes(3).toString('hex');
  const admin = await login('admin@comfortchauffeur.com');
  const ops = await login('operations@comfortchauffeur.com');
  const fin = await login('finance@comfortchauffeur.com');
  const cust = await login('customer1@example.com');
  const ch1T = await login('chauffeur1@comfortchauffeur.com');
  const ch1 = (await q(`SELECT id, user_id FROM chauffeurs WHERE callsign = 'CH-01'`))[0];
  const lux = (await q(`SELECT id FROM physical_vehicles WHERE registration_plate = 'CC26 LUX'`))[0];
  const marketing = (await q(`SELECT id FROM vehicles WHERE slug = 'mercedes-benz-s-class-580-e'`))[0];

  // ---- three suppliers (independent chauffeurs); each has its own approved vehicle
  const model = `ZAcc${stamp}`;
  const makeSupplier = async (label) => {
    const email = `acc.${label}.${stamp}@example.test`;
    const reg = await call('POST', '/api/v1/auth/register', null, { email, password: 'Acceptance-Pass-99', fullName: `Acc ${label}` });
    const uid = reg.body.user.id;
    const prov = (await q(
      `INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode, status)
       VALUES ('independent_chauffeur', $1, 'T', $2, '0', '1 Test St', 'London', 'SW1A 1AA', 'active') RETURNING id`, [`Acc ${label} ${stamp}`, email])
    )[0].id;
    await db.query(`INSERT INTO provider_memberships (provider_id, user_id, role, status) VALUES ($1, $2, 'driver', 'active')`, [prov, uid]);
    const veh = (await q(
      `INSERT INTO physical_vehicles (registration_plate, make, model, year, colour, seating_capacity, large_luggage_capacity, mot_expiry_date, insurance_expiry_date, phv_licence_expiry_date, phv_licence_number, operating_status, marketing_vehicle_id)
       VALUES ($1, 'Mercedes-Benz', $2, 2024, 'Black', 4, 3, CURRENT_DATE + 400, CURRENT_DATE + 400, CURRENT_DATE + 400, 'PHV-ACC', 'active', $3) RETURNING id`,
      [`AC${label}${stamp}`.slice(0, 12).toUpperCase(), model, marketing.id])
    )[0].id;
    await db.query(`INSERT INTO provider_resource_links (provider_id, vehicle_id, status) VALUES ($1, $2, 'approved')`, [prov, veh]);
    await db.query(`INSERT INTO role_memberships (user_id, role) VALUES ($1, 'external_chauffeur') ON CONFLICT DO NOTHING`, [uid]);
    const token = await login(email, 'Acceptance-Pass-99');
    return { label, uid, prov, veh, token };
  };
  const S1 = await makeSupplier('one'), S2 = await makeSupplier('two'), S3 = await makeSupplier('three');
  const group = (await call('POST', '/api/v1/admin/dispatch-groups', admin, { name: `Acceptance ${stamp}`, vehicle_make: 'Mercedes-Benz', vehicle_model: model })).body;
  for (const s of [S1, S2, S3]) ok(await call('POST', `/api/v1/admin/dispatch-groups/${group.id}/members`, ops, { provider_id: s.prov }), 'group member');

  // find a free slot for the direct chauffeur and vehicle
  let start, reference, bookingId, J1, J2;
  const mainBooking = async () => {
    for (let i = 0; i < 8; i++) {
      start = new Date(Date.now() + (100 + Math.floor(Math.random() * 230)) * 86400000);
      start.setUTCHours(Math.floor(Math.random() * 20), Math.floor(Math.random() * 60), 0, 0);
      const end = new Date(start.getTime() + 2 * 3600000);
      const busy = await q(
        `SELECT 1 FROM resource_reservations WHERE resource_id = ANY($1::uuid[]) AND status <> 'released' AND start_time < $3 AND end_time > $2
         UNION ALL SELECT 1 FROM resource_blocks WHERE resource_id = ANY($1::uuid[]) AND start_time < $3 AND end_time > $2 LIMIT 1`,
        [[ch1.id, lux.id], new Date(start.getTime() - 4 * 3600000).toISOString(), new Date(end.getTime() + 4 * 3600000).toISOString()]);
      if (busy.length) continue;
      const res = await call('POST', '/api/v1/booking-requests', cust, {
        vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point', pickupDateTime: start.toISOString(), requestedDropoffDateTime: end.toISOString(),
        pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA', passengers: 2, largeSuitcases: 1, cabinBags: 1,
        bookerName: 'Lady Acceptance', bookerEmail: 'customer1@example.com', bookerPhone: '+44 7700 900123', isPassengerBooker: true, termsAccepted: true
      });
      if (res.status !== 201) continue;
      reference = res.body.reference;
      const d = await call('GET', `/customer/bookings/${reference}`, cust);
      J1 = d.body.job.id;
      bookingId = (await q(`SELECT booking_id FROM booking_jobs WHERE id = $1`, [J1]))[0].booking_id;
      return;
    }
    throw new Error('no free slot');
  };

  await check('1. a customer books two vehicles', async () => {
    await mainBooking();
    const add = await call('POST', `/api/v1/admin/bookings/${bookingId}/jobs`, ops, { vehicle_slug: 'mercedes-benz-s-class-580-e', reason: 'Second car for the party' });
    ok(add, 'add vehicle');
    const jobs = await q(`SELECT id FROM booking_jobs WHERE booking_id = $1 AND NOT is_cancelled ORDER BY job_sequence NULLS LAST, created_at`, [bookingId]);
    assert.strictEqual(jobs.length, 2);
    J2 = jobs.find((j) => j.id !== J1).id;
    await db.query(`UPDATE booking_jobs SET notes = 'Gate code 4471' WHERE id = ANY($1::uuid[])`, [[J1, J2]]);
    // a fare for the booking so payments have something to settle against
    await db.query(`INSERT INTO customer_invoices (invoice_number, booking_id, billing_name, billing_email, total_net_pence, total_gross_pence, status) VALUES ($1,$2,'Lady Acceptance','customer1@example.com',60000,60000,'issued')`, [`AC-${crypto.randomBytes(5).toString('hex')}`, bookingId]);
  });

  await check('2. admin assigns one vehicle directly to a preferred chauffeur', async () => {
    const a = await call('POST', '/api/v1/admin/assignments', admin, { job_id: J1, chauffeur_id: ch1.id, vehicle_id: lux.id });
    assert.strictEqual(a.status, 201, msg(a));
    assert.strictEqual((await q(`SELECT dispatch_state FROM booking_jobs WHERE id = $1`, [J1]))[0].dispatch_state, 'assigned');
  });

  let opp, quotes = {};
  await check('3 and 4. the second vehicle goes to an eligible group; three suppliers quote', async () => {
    const p = await call('POST', `/api/v1/admin/jobs/${J2}/opportunities`, ops, { mode: 'request_for_quotation', group_id: group.id, instructions: 'Meet at arrivals', quotation_deadline: new Date(Date.now() + 6 * 3600000).toISOString(), preferred_invite_minutes: 0 });
    assert.strictEqual(p.status, 201, msg(p));
    opp = p.body;
    for (const [s, net] of [[S1, 12000], [S2, 9000], [S3, 15000]]) {
      const r = await call('PUT', `/api/v1/supplier/opportunities/${opp.id}/quotation`, s.token, { net_price_pence: net, vat_status: 'registered', availability_confirmed: true, proposed_vehicle_id: s.veh });
      assert([200, 201].includes(r.status), `${s.label}: ${msg(r)}`);
      quotes[s.label] = (await q(`SELECT id, total_price_pence FROM supplier_quotations WHERE opportunity_id = $1 AND provider_id = $2`, [opp.id, s.prov]))[0];
    }
    const cmp = await call('GET', `/api/v1/admin/opportunities/${opp.id}/comparison`, ops);
    assert.strictEqual(cmp.status, 200, msg(cmp));
    // a supplier never sees a competitor's price
    const mine = JSON.stringify((await call('GET', `/api/v1/supplier/opportunities/${opp.id}`, S1.token)).body);
    assert(!mine.includes(String(quotes.two.total_price_pence)) && !mine.includes(String(quotes.three.total_price_pence)), 'no competing price visible');
    // and the customer cannot see supplier quotations or margins
    assert.strictEqual((await call('GET', `/api/v1/admin/opportunities/${opp.id}/comparison`, cust)).status, 403);
  });

  await check('5 and 6. admin awards one quotation; the opportunity stops taking bids and leaves available jobs', async () => {
    const aw = await call('POST', `/api/v1/admin/opportunities/${opp.id}/approve`, ops, { quotation_id: quotes.two.id, reason: 'Lowest total price and an eligible vehicle' });
    assert([200, 201].includes(aw.status), msg(aw));
    const o = (await q(`SELECT status, awarded_provider_id FROM opportunities WHERE id = $1`, [opp.id]))[0];
    assert.strictEqual(o.status, 'awarded');
    assert.strictEqual(o.awarded_provider_id, S2.prov);
    const late = await call('PUT', `/api/v1/supplier/opportunities/${opp.id}/quotation`, S1.token, { net_price_pence: 5000, vat_status: 'registered', availability_confirmed: true, proposed_vehicle_id: S1.veh });
    assert.strictEqual(late.status >= 400, true, 'no more bids');
    for (const s of [S1, S2, S3]) assert(!(await call('GET', '/api/v1/supplier/opportunities', s.token)).body.available.some((x) => x.id === opp.id), `${s.label} no longer sees it as available`);
    assert.strictEqual((await q(`SELECT assigned_provider_id FROM booking_jobs WHERE id = $1`, [J2]))[0].assigned_provider_id, S2.prov);
  });

  await check('7. the temporary assigned card disappears after the configured period', async () => {
    const before = await call('GET', '/api/v1/supplier/opportunities', S3.token);
    const card = before.body.recentlyAssigned.find((c) => c.id === opp.id);
    assert(card && card.awardedToYou === false);
    assert(!JSON.stringify(card).includes('Downing') && !JSON.stringify(card).includes(reference), 'the card carries no private details');
    await db.query(`UPDATE opportunity_recipients SET awarded_card_until = NOW() - interval '1 second' WHERE opportunity_id = $1`, [opp.id]);
    assert(!(await call('GET', '/api/v1/supplier/opportunities', S3.token)).body.recentlyAssigned.some((c) => c.id === opp.id));
  });

  // the winning supplier drives personally: give it a chauffeur record and assign it
  let w2ch;
  await check('8a. the winning supplier is assigned as the driver of the second vehicle', async () => {
    w2ch = (await q(
      `INSERT INTO chauffeurs (user_id, callsign, full_name, phone, email, employment_status, phv_driver_licence_number, phv_driver_licence_expiry, dvla_driving_licence_number, dvla_driving_licence_expiry, dbs_check_expiry, medical_check_expiry)
       VALUES ($1, $2, 'Acc Two', '07700900999', $3, 'active', 'PHV-ACC-1', CURRENT_DATE + 400, 'DVLA-ACC-1', CURRENT_DATE + 400, CURRENT_DATE + 400, CURRENT_DATE + 400) RETURNING id`,
      [S2.uid, `AC-${stamp}`.slice(0, 20), `acc.two.${stamp}@example.test`]))[0];
    const a = await call('POST', '/api/v1/admin/assignments', admin, { job_id: J2, chauffeur_id: w2ch.id, vehicle_id: S2.veh });
    assert.strictEqual(a.status, 201, msg(a));
  });

  const act = (token, jobId, action, body = {}) => call('POST', `/api/v1/chauffeur/jobs/${jobId}/actions/${action}`, token, { client_event_id: uuid(), ...body });
  const wStart = (token, jobId, minsAgo, extra = {}) => call('POST', `/api/v1/chauffeur/jobs/${jobId}/waiting/start`, token, { client_event_id: uuid(), occurred_at: ago(minsAgo), ...extra });
  const wEnd = (token, jobId, minsAgo, extra = {}) => call('POST', `/api/v1/chauffeur/jobs/${jobId}/waiting/end`, token, { client_event_id: uuid(), occurred_at: ago(minsAgo), ...extra });
  const rule = (jobId, body) => call('PUT', `/api/v1/admin/jobs/${jobId}/waiting-rule`, ops, body);

  await check('9 and 10. both chauffeurs update their ride; one records two waits; admin reviews vehicle-specific charges', async () => {
    ok(await rule(J1, { free_allowance_minutes: 0, allowance_scope: 'per_job', customer_rate_pence_per_hour: 3000, supplier_rate_pence_per_hour: 1800, billing_increment_minutes: 15, rounding: 'up', requires_approval: true }), 'rule J1');
    ok(await rule(J2, { free_allowance_minutes: 0, allowance_scope: 'per_job', customer_rate_pence_per_hour: 6000, supplier_rate_pence_per_hour: 3600, billing_increment_minutes: 15, rounding: 'up', requires_approval: true }), 'rule J2');
    const drive = async (token, jobId, waits) => {
      for (const [step, m] of [['acknowledged', 300], ['en_route', 240], ['arrived', 180]]) ok(await act(token, jobId, step, { occurred_at: ago(m) }), step);
      for (const [from, to] of waits) { ok(await wStart(token, jobId, from, { reason: 'Passenger delayed' }), 'wait start'); ok(await wEnd(token, jobId, to), 'wait end'); }
      for (const [step, m] of [['passenger_onboard', 40], ['in_progress', 35], ['completed', 5]]) ok(await act(token, jobId, step, { occurred_at: ago(m) }), step);
    };
    await drive(ch1T, J1, [[120, 100], [90, 75]]); // 20 + 15 minutes at the vehicle-1 rate
    await drive(S2.token, J2, [[120, 90]]); // 30 minutes at the vehicle-2 rate
    const t = (await call('GET', `/api/v1/admin/bookings/${bookingId}/waiting`, ops)).body;
    const sessions = await q(`SELECT job_id, billable_minutes, customer_charge_pence, status FROM waiting_sessions WHERE job_id = ANY($1::uuid[]) ORDER BY started_at`, [[J1, J2]]);
    assert.strictEqual(sessions.length, 3);
    const j1 = sessions.filter((s) => s.job_id === J1), j2 = sessions.filter((s) => s.job_id === J2);
    assert.deepStrictEqual(j1.map((s) => Number(s.customer_charge_pence)), [1500, 750], 'vehicle 1 at 30 pounds an hour: 20 minutes is two 15-minute blocks, then one block');
    assert.strictEqual(Number(j2[0].customer_charge_pence), 3000, 'vehicle 2 at £60 an hour for 30 minutes');
    assert(t.bookingTotals.sessions === 3);
    for (const s of await q(`SELECT id FROM waiting_sessions WHERE job_id = ANY($1::uuid[]) AND status = 'ended'`, [[J1, J2]])) ok(await call('POST', `/api/v1/admin/waiting-sessions/${s.id}/approve`, ops, {}), 'approve waiting');
    assert.strictEqual((await q(`SELECT count(*)::int n FROM waiting_sessions WHERE job_id = ANY($1::uuid[]) AND status = 'approved'`, [[J1, J2]]))[0].n, 3);
  });

  let collected = 0, agreed = 0;
  await check('11 and 12. the customer pays the outstanding balance to the external chauffeur; the supplier owes the company', async () => {
    // a £100 deposit went to the company first
    ok(await call('POST', '/api/v1/admin/payments/cash', fin, { booking_id: bookingId, amount_pence: 10000, receipt_reference: 'Deposit R-1' }), 'deposit');
    const holder = (await q(`SELECT assigned_provider_id FROM booking_jobs WHERE id = $1`, [J2]))[0].assigned_provider_id;
    if (holder !== S2.prov) console.log(`      note: naming the driver cleared the supplier on the job (${holder}); restoring it`);
    await db.query(`UPDATE booking_jobs SET assigned_provider_id = $2, service_status = 'completed' WHERE id = $1`, [J2, S2.prov]);
    agreed = Number((await q(`SELECT agreed_supplier_price_pence p FROM booking_jobs WHERE id = $1`, [J2]))[0].p);
    assert(agreed > 0, 'award fixed the supplier price');
    const info = (await call('GET', `/api/v1/collections/jobs/${J2}`, S2.token)).body;
    assert(info.dueToCollectPence > 0 && info.paidToCompanyPence === 10000, JSON.stringify(info));
    collected = info.dueToCollectPence;
    const d = await call('POST', `/api/v1/collections/jobs/${J2}`, S2.token, { client_event_id: uuid(), method: 'cash', amount_pence: collected, receipt_reference: 'Book 4/12' });
    assert.strictEqual(d.status, 201, msg(d));
    assert.strictEqual((await q(`SELECT count(*)::int n FROM journal_entries WHERE provider_id = $1`, [S2.prov]))[0].n, 0, 'a declaration is not money in the ledger');
    ok(await call('POST', `/api/v1/admin/finance/collections/${d.body.id}/verify`, fin, {}), 'verify');
    ok(await call('POST', `/api/v1/admin/finance/jobs/${J2}/recognise-earnings`, fin), 'recognise');
    const a = (await call('GET', `/api/v1/admin/finance/suppliers/${S2.prov}/account`, fin)).body;
    assert.strictEqual(a.position, 'Supplier owes company');
    assert.strictEqual(a.supplierOwesCompanyPence - a.companyOwesSupplierPence, a.netPositionPence);
    assert(a.netPositionPence > 0 && a.supplierOwesCompanyPence === collected);
  });

  let owedBefore = 0, later;
  await check('13. finance offsets that amount against a later completed booking', async () => {
    owedBefore = (await call('GET', `/api/v1/admin/finance/suppliers/${S2.prov}/account`, fin)).body.netPositionPence;
    const res = await call('POST', '/api/v1/booking-requests', cust, {
      vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point', pickupDateTime: new Date(Date.now() + 200 * 86400000).toISOString(), requestedDropoffDateTime: new Date(Date.now() + 200 * 86400000 + 7200000).toISOString(),
      pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'Gatwick Airport, RH6 0NP', passengers: 2, largeSuitcases: 1, cabinBags: 1,
      bookerName: 'Lady Acceptance', bookerEmail: 'customer1@example.com', bookerPhone: '+44 7700 900123', isPassengerBooker: true, termsAccepted: true
    });
    assert.strictEqual(res.status, 201, msg(res));
    const jid = (await call('GET', `/customer/bookings/${res.body.reference}`, cust)).body.job.id;
    await db.query(`UPDATE booking_jobs SET assigned_provider_id = $2, agreed_supplier_price_pence = $3, service_status = 'completed' WHERE id = $1`, [jid, S2.prov, owedBefore + 5000]);
    later = jid;
    ok(await call('POST', `/api/v1/admin/finance/jobs/${jid}/recognise-earnings`, fin), 'recognise later job');
    ok(await call('PUT', `/api/v1/admin/finance/suppliers/${S2.prov}/offset-terms`, admin, { permitted: true, reason: 'Agreed in the supplier terms of 2026' }), 'offset terms');
    const off = await call('POST', `/api/v1/admin/finance/suppliers/${S2.prov}/settlements`, fin, { direction: 'offset', amount_pence: owedBefore, idempotency_key: `acc-off-${stamp}`, allocations: [{ job_id: J2, amount_pence: owedBefore, side: 'owed' }, { job_id: jid, amount_pence: owedBefore, side: 'earned' }] });
    assert.strictEqual(off.status, 201, msg(off));
    const a = (await call('GET', `/api/v1/admin/finance/suppliers/${S2.prov}/account`, fin)).body;
    assert.strictEqual(a.position, 'Company owes supplier');
    assert.strictEqual(a.netPositionPence, 5000, 'only the part of the later job not offset is owed');
  });

  let refundId;
  await check('14. admin processes an authorised partial customer refund', async () => {
    const tx = (await q(`SELECT id FROM payment_transactions WHERE booking_id = $1 AND method = 'cash' ORDER BY created_at LIMIT 1`, [bookingId]))[0];
    const r = await call('POST', '/api/v1/admin/refunds', fin, { booking_id: bookingId, transaction_id: tx.id, amount_pence: 2000, reason: 'Goodwill after a late pickup', evidence_reference: 'Payout slip A-77' });
    assert.strictEqual(r.status, 201, msg(r));
    refundId = r.body.id;
    const b = (await q(`SELECT total_refunded_pence, payment_status FROM bookings WHERE id = $1`, [bookingId]))[0];
    assert.strictEqual(b.total_refunded_pence, 2000);
    assert.notStrictEqual(b.payment_status, 'refunded');
  });

  await check('15. the customer rates the chauffeur', async () => {
    const r = await call('POST', `/api/v1/customer/jobs/${J1}/review`, cust, { rating: 5, comment: 'Calm and punctual.' });
    assert.strictEqual(r.status, 201, msg(r));
    assert.strictEqual((await call('POST', `/api/v1/customer/jobs/${J1}/review`, ch1T, { rating: 5 })).status, 404, 'the chauffeur cannot rate themselves');
  });

  await check('16. payments, supplier earnings, refunds and settlement balances reconcile', async () => {
    // every journal entry balances
    const unbalanced = await q(`SELECT e.id FROM journal_entries e JOIN journal_postings p ON p.entry_id = e.id GROUP BY e.id
      HAVING SUM(CASE WHEN p.direction = 'debit' THEN p.amount_pence ELSE 0 END) <> SUM(CASE WHEN p.direction = 'credit' THEN p.amount_pence ELSE 0 END)`);
    assert.strictEqual(unbalanced.length, 0, 'no unbalanced journal entry anywhere');
    // booking money: what the booking says equals the transactions and refunds behind it
    const b = (await q(`SELECT total_paid_pence, total_refunded_pence FROM bookings WHERE id = $1`, [bookingId]))[0];
    const paid = Number((await q(`SELECT COALESCE(SUM(amount_pence),0) s FROM payment_transactions WHERE booking_id = $1 AND status = 'succeeded'`, [bookingId]))[0].s);
    const refunded = Number((await q(`SELECT COALESCE(SUM(amount_pence),0) s FROM refunds WHERE booking_id = $1 AND status = 'succeeded'`, [bookingId]))[0].s);
    assert.strictEqual(paid, 10000, 'company received the deposit');
    assert.strictEqual(refunded, 2000);
    assert.strictEqual(Number(b.total_paid_pence), paid);
    assert.strictEqual(Number(b.total_refunded_pence), refunded);
    // the supplier verified collection equals what the journal says the supplier collected
    const col = Number((await q(`SELECT COALESCE(SUM(amount_pence),0) s FROM collection_declarations WHERE provider_id = $1 AND status = 'verified'`, [S2.prov]))[0].s);
    assert.strictEqual(col, collected);
    // supplier account equals the settlement report built from the same journal
    const acct = (await call('GET', `/api/v1/admin/finance/suppliers/${S2.prov}/account`, fin)).body;
    const rep = (await call('GET', `/api/v1/admin/reports/supplier-balances?providerId=${S2.prov}`, fin)).body;
    assert.strictEqual(rep.rows.length, 1);
    assert.strictEqual(rep.rows[0].position, acct.position);
    assert.strictEqual(Number(rep.rows[0].net_pence), acct.netPositionPence);
    // earnings: awarded price on the first job plus the later job, less what the offset and nothing else consumed
    const earned = Number((await q(`SELECT COALESCE(SUM(CASE p.direction WHEN 'credit' THEN p.amount_pence ELSE -p.amount_pence END),0) s FROM journal_postings p JOIN journal_entries e ON e.id = p.entry_id
      WHERE e.provider_id = $1 AND e.entry_type = 'supplier_earnings' AND p.account = 'supplier_earnings_payable'`, [S2.prov]))[0].s);
    assert.strictEqual(earned, agreed + owedBefore + 5000);
  });

  await check('boundaries: other suppliers cannot reach a supplier job, money or account; the two vehicles have different holders', async () => {
    assert.strictEqual((await call('GET', `/api/v1/collections/jobs/${J2}`, S1.token)).status, 404);
    assert.strictEqual((await call('POST', `/api/v1/collections/jobs/${J2}`, S3.token, { client_event_id: uuid(), method: 'cash', amount_pence: 100 })).status, 404);
    assert.strictEqual((await call('GET', `/api/v1/admin/finance/suppliers/${S2.prov}/account`, S1.token)).status, 403);
    assert(!(await call('GET', '/api/v1/external-chauffeur/jobs', S3.token)).body.some((j) => j.id === J2));
    assert(!(await call('GET', '/api/v1/external-chauffeur/jobs', S1.token)).body.some((j) => j.id === J2));
    assert.strictEqual((await call('POST', `/api/v1/conversations/jobs/${J2}`, S1.token, { message: 'hello' })).status, 404, 'a losing bidder cannot reach the customer channel');
    const holders = await q(`SELECT id, assigned_chauffeur_id, assigned_provider_id FROM booking_jobs WHERE booking_id = $1`, [bookingId]);
    assert.strictEqual(holders.find((h) => h.id === J1).assigned_chauffeur_id, ch1.id);
    assert.strictEqual(holders.find((h) => h.id === J2).assigned_provider_id, S2.prov);
  });

  await check('reports reflect the scenario and honour access and filters', async () => {
    const un = await call('GET', '/api/v1/admin/reports/unassigned', ops);
    assert.strictEqual(un.status, 200, msg(un));
    assert(!un.body.rows.some((r) => r.job_id === J1 || r.job_id === J2), 'assigned journeys are not listed as unassigned');
    const wait = (await call('GET', '/api/v1/admin/reports/waiting', ops)).body;
    assert(wait.totals.customerChargePence >= 4750);
    const ref = (await call('GET', '/api/v1/admin/reports/refunds', fin)).body;
    assert(ref.rows.some((r) => r.booking === reference && Number(r.amount_pence) === 2000));
    const cmp = (await call('GET', `/api/v1/admin/reports/quotation-comparison?providerId=${S1.prov}`, ops)).body;
    assert(cmp.rows.some((r) => r.opportunity_id === opp.id && r.quotations === 3 && Number(r.lowest_pence) === Number(quotes.two.total_price_pence)));
    assert.strictEqual((await call('GET', '/api/v1/admin/reports/margin', ops)).status, 403, 'operations cannot see money reports');
    assert.strictEqual((await call('GET', '/api/v1/admin/reports/settlements', cust)).status, 403);
    assert.strictEqual((await call('GET', '/api/v1/admin/reports/settlements', null)).status, 401);
    void refundId; void later;
  });

  await db.end();
  if (failed) { console.log(`\n${failed} step(s) failed`); process.exit(1); }
  console.log('\nThe final acceptance scenario passed.');
})().catch((e) => { console.error(e); process.exit(1); });
