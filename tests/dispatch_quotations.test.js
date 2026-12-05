/**
 * Dispatch Phase 4: supplier quotations (VAT-consistent totals, revisions), staff comparison, and the award transaction.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/dispatch_quotations.test.js
 * Needs apps/api/dist built and an API running with EMAIL_TEST_MODE=true, OPPORTUNITY_SWEEPER=false and ACK_SWEEPER=false.
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');
const { approximateLocation } = require('../apps/api/dist/common/location');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
const PASSWORD = 'ComfortChauffeur2026!';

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
  const ops = await login('operations@comfortchauffeur.com');
  const cust = await login('customer1@example.com');
  const ch1 = (await q(`SELECT id, user_id FROM chauffeurs WHERE callsign = 'CH-01'`))[0];
  const lux = (await q(`SELECT id FROM physical_vehicles WHERE registration_plate = 'CC26 LUX'`))[0];
  const marketing = (await q(`SELECT id FROM vehicles WHERE slug = 'mercedes-benz-s-class-580-e'`))[0];

  // ---- test suppliers: A (preferred company), B (company), C (independent chauffeur, not in the group), D (company, expired MOT)
  const model = `ZTest${stamp}`;
  const makeSupplier = async (label, type, { motDays = 400 } = {}) => {
    const email = `mp.${label}.${stamp}@example.test`;
    const reg = await call('POST', '/api/v1/auth/register', null, { email, password: 'Marketplace-Pass-99', fullName: `Supplier ${label}` });
    assert([200, 201].includes(reg.status), `register ${label}: ${reg.text}`);
    const uid = reg.body.user?.id || reg.body.userId || reg.body.id;
    assert(uid, `no user id in register response: ${reg.text}`);
    const prov = (await q(
      `INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode, status)
       VALUES ($1, $2, 'T', $3, '0', '1 Test St', 'London', 'SW1A 1AA', 'active') RETURNING id`,
      [type, `MP ${label} ${stamp}`, email]
    ))[0].id;
    await db.query(`INSERT INTO provider_memberships (provider_id, user_id, role, status) VALUES ($1, $2, $3, 'active')`, [prov, uid, type === 'company' ? 'coordinator' : 'driver']);
    const veh = (await q(
      `INSERT INTO physical_vehicles (registration_plate, make, model, year, colour, seating_capacity, large_luggage_capacity, mot_expiry_date, insurance_expiry_date, phv_licence_expiry_date, phv_licence_number, operating_status, marketing_vehicle_id)
       VALUES ($1, 'Mercedes-Benz', $2, 2024, 'Black', 4, 3, CURRENT_DATE + $3::int, CURRENT_DATE + 400, CURRENT_DATE + 400, 'PHV-MP', 'active', $4) RETURNING id`,
      [`MP${label}${stamp}`.slice(0, 12).toUpperCase(), model, motDays, marketing.id]
    ))[0].id;
    await db.query(`INSERT INTO provider_resource_links (provider_id, vehicle_id, status) VALUES ($1, $2, 'approved')`, [prov, veh]);
    const token = (await call('POST', '/api/v1/auth/login', null, { email, password: 'Marketplace-Pass-99' })).body.token;
    return { label, email, uid, prov, veh, token };
  };
  const A = await makeSupplier('A', 'company');
  const B = await makeSupplier('B', 'company');
  const C = await makeSupplier('C', 'independent_chauffeur');
  const D = await makeSupplier('D', 'company', { motDays: -5 });
  const allProviders = [A, B, C, D].map((s) => s.prov);

  // A group that only our test vehicles fit, so leftovers from other suites never become recipients.
  let group;
  const created = [];

  // ---- jobs
  let lastErr = '';
  const newJob = async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const start = new Date(Date.now() + (100 + Math.floor(Math.random() * 230)) * 86400000);
      start.setUTCHours(Math.floor(Math.random() * 20), Math.floor(Math.random() * 60), 0, 0);
      const end = new Date(start.getTime() + 2 * 3600000);
      const busy = await q(
        `SELECT 1 FROM resource_reservations WHERE resource_id = ANY($1::uuid[]) AND status <> 'released' AND start_time < $3 AND end_time > $2
         UNION ALL SELECT 1 FROM resource_blocks WHERE resource_id = ANY($1::uuid[]) AND start_time < $3 AND end_time > $2 LIMIT 1`,
        [[ch1.id, lux.id], new Date(start.getTime() - 4 * 3600000).toISOString(), new Date(end.getTime() + 4 * 3600000).toISOString()]
      );
      if (busy.length) continue;
      const res = await call('POST', '/api/v1/booking-requests', cust, {
        vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point',
        pickupDateTime: start.toISOString(), requestedDropoffDateTime: end.toISOString(),
        pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA',
        passengers: 2, largeSuitcases: 1, cabinBags: 1, bookerName: 'Lady Marketplace Test', bookerEmail: 'customer1@example.com',
        bookerPhone: '+44 7700 900123', isPassengerBooker: true, termsAccepted: true
      });
      if (res.status !== 201) { lastErr = res.text; continue; }
      const d = await call('GET', `/customer/bookings/${res.body.reference}`, cust);
      created.push(d.body.job.id);
      await db.query(`UPDATE booking_jobs SET notes = 'Gate code 4471, ring twice' WHERE id = $1`, [d.body.job.id]);
      return { id: d.body.job.id, reference: res.body.reference, start, end };
    }
    throw new Error(`could not create a job: ${lastErr}`);
  };
  const jobRow = async (id) => (await q(`SELECT * FROM booking_jobs WHERE id = $1`, [id]))[0];
  const oppRow = async (id) => (await q(`SELECT * FROM opportunities WHERE id = $1`, [id]))[0];
  // The 30-minute favourites window is fixed, so tests that are not about it open the window straight away.
  const publish = async (job, { window, ...extra } = {}) => {
    const r = await call('POST', `/api/v1/admin/jobs/${job.id}/opportunities`, ops, { mode: 'fixed_rate', offered_supplier_price_pence: 18000, group_id: group.id, instructions: 'Meet at arrivals', ...extra });
    if (!window && r.status === 201 && r.body && r.body.id) await db.query(`UPDATE opportunity_recipients SET visible_from = NOW() - interval '1 minute' WHERE opportunity_id = $1`, [r.body.id]);
    return r;
  };
  const list = async (s) => (await call('GET', '/api/v1/supplier/opportunities', s.token)).body;

  // ---- group with A (preferred, company) and B (company) approved; C (independent) approved too
  {
    const g = await call('POST', '/api/v1/admin/dispatch-groups', admin, { name: `Quote group ${stamp}`, vehicle_make: 'Mercedes-Benz', vehicle_model: model });
    assert.strictEqual(g.status, 201, msg(g));
    group = g.body;
    for (const s of [A, B, C]) assert.strictEqual((await call('POST', `/api/v1/admin/dispatch-groups/${group.id}/members`, ops, { provider_id: s.prov })).status, 201);
    assert.strictEqual((await call('PUT', `/api/v1/admin/dispatch-groups/${group.id}/members/${A.prov}`, ops, { is_preferred: true, preference_rank: 1 })).status, 200);
  }
  const fareSnapshot = async (jobId) =>
    JSON.stringify(await q(`SELECT qv.* FROM quote_versions qv JOIN booking_jobs j ON j.booking_id = qv.booking_id WHERE j.id = $1 ORDER BY qv.id`, [jobId]));
  const rfq = (job, extra = {}) =>
    publish(job, { mode: 'request_for_quotation', offered_supplier_price_pence: undefined, quotation_deadline: new Date(Date.now() + 6 * 3600000).toISOString(), preferred_invite_minutes: 0, ...extra });
  const quote = (s, oppId, extra = {}) =>
    call('PUT', `/api/v1/supplier/opportunities/${oppId}/quotation`, s.token, { net_price_pence: 10000, vat_status: 'registered', availability_confirmed: true, proposed_vehicle_id: s.veh, ...extra });
  const approve = (token, oppId, quotationId, reason) => call('POST', `/api/v1/admin/opportunities/${oppId}/approve`, token, { quotation_id: quotationId, reason });

  let job1, opp1, qa, qb;
  await check('quotation validation: availability, fixed-rate jobs, vehicle ownership, whole pence', async () => {
    job1 = await newJob();
    const fixed = await publish(job1);
    // On a fixed-rate job a different price is a counter offer for the administrator to agree or refuse.
    const counter = await quote(A, fixed.body.id);
    assert.strictEqual(counter.status, 200, msg(counter));
    assert.strictEqual((await q(`SELECT is_counter FROM supplier_quotations WHERE opportunity_id = $1 AND provider_id = $2`, [fixed.body.id, A.prov]))[0].is_counter, true, 'flagged as a counter offer');
    await call('POST', `/api/v1/admin/opportunities/${fixed.body.id}/withdraw`, ops, { reason: 'switching to quotations' });
    const r = await rfq(job1);
    assert.strictEqual(r.status, 201, msg(r));
    opp1 = r.body;
    assert.strictEqual((await quote(A, opp1.id, { availability_confirmed: false })).status, 400);
    assert.strictEqual((await quote(A, opp1.id, { net_price_pence: 100.5 })).status, 400, 'whole pence only');
    assert.strictEqual((await quote(A, opp1.id, { net_price_pence: 0 })).status, 400);
    assert.strictEqual((await quote(A, opp1.id, { vat_status: 'unknown' })).status, 400, 'VAT status must be declared');
    const other = await quote(A, opp1.id, { proposed_vehicle_id: B.veh });
    assert.strictEqual(other.status, 400, 'cannot propose another supplier vehicle');
    assert.strictEqual((await quote(C, opp1.id, { expires_at: new Date(Date.now() - 1000).toISOString() })).status, 400, 'expiry in the past');
    assert.strictEqual((await call('PUT', `/api/v1/supplier/opportunities/${opp1.id}/quotation`, cust, { net_price_pence: 1, vat_status: 'registered', availability_confirmed: true })).status, 403);
    // supplier outside the group: not a recipient
    const D2 = await makeSupplier('E', 'company');
    assert.strictEqual((await quote(D2, opp1.id)).status, 404);
    await db.query(`UPDATE physical_vehicles SET operating_status = 'maintenance' WHERE id = $1`, [D2.veh]);
  });

  await check('VAT is added in whole pence so totals compare fairly', async () => {
    const a = await quote(A, opp1.id, { net_price_pence: 10000, vat_status: 'registered', notes: 'Includes meet and greet', included_waiting_minutes: 30, included_distance_or_hours: 'Up to 40 miles', additional_charge_conditions: '£1 per extra mile', expires_at: new Date(Date.now() + 5 * 3600000).toISOString() });
    assert.strictEqual(a.status, 200, msg(a));
    assert.strictEqual(a.body.vatPence, 2000);
    assert.strictEqual(a.body.totalPricePence, 12000);
    assert.strictEqual(a.body.revision, 1);
    const b = await quote(B, opp1.id, { net_price_pence: 11000, vat_status: 'not_registered' });
    assert.strictEqual(b.body.vatPence, 0);
    assert.strictEqual(b.body.totalPricePence, 11000);
    const odd = await quote(C, opp1.id, { net_price_pence: 3333, vat_status: 'registered', proposed_vehicle_id: C.veh });
    assert.strictEqual(odd.body.vatPence, 667, '20% of 3333 pence rounds half up to 667');
    await call('POST', `/api/v1/supplier/opportunities/${opp1.id}/withdraw-response`, C.token);
    qa = (await q(`SELECT id FROM supplier_quotations WHERE opportunity_id = $1 AND provider_id = $2`, [opp1.id, A.prov]))[0].id;
    qb = (await q(`SELECT id FROM supplier_quotations WHERE opportunity_id = $1 AND provider_id = $2`, [opp1.id, B.prov]))[0].id;
  });

  await check('revising keeps every earlier version, and suppliers only ever see their own quotation', async () => {
    const rev = await quote(A, opp1.id, { net_price_pence: 9500, vat_status: 'registered', included_waiting_minutes: 30, included_distance_or_hours: 'Up to 40 miles', additional_charge_conditions: '£1 per extra mile', notes: 'Includes meet and greet' });
    assert.strictEqual(rev.body.revision, 2);
    assert.strictEqual(rev.body.totalPricePence, 11400);
    const mine = (await call('GET', `/api/v1/supplier/opportunities/${opp1.id}`, A.token)).body;
    assert.strictEqual(mine.myQuotation.totalPricePence, 11400);
    assert.deepStrictEqual(mine.myQuotation.revisions.map((r) => r.revision), [2, 1]);
    assert.deepStrictEqual(mine.myQuotation.revisions.map((r) => r.total_price_pence), [11400, 12000]);
    const bView = JSON.stringify((await call('GET', `/api/v1/supplier/opportunities/${opp1.id}`, B.token)).body) + JSON.stringify(await list(B));
    assert(!bView.includes('11400') && !bView.includes('12000') && !bView.includes(`MP A ${stamp}`), 'competing quotes are invisible');
    const staff = (await call('GET', `/api/v1/admin/opportunities/${opp1.id}`, ops)).body;
    assert.strictEqual(staff.revisions.filter((r) => r.quotation_id === qa).length, 2);
    // withdrawn quotations can be re-submitted as a new revision
    assert.strictEqual((await call('POST', `/api/v1/supplier/opportunities/${opp1.id}/withdraw-response`, A.token)).status, 201);
    const again = await quote(A, opp1.id, { net_price_pence: 10000, vat_status: 'registered', included_waiting_minutes: 30, included_distance_or_hours: 'Up to 40 miles', additional_charge_conditions: '£1 per extra mile', notes: 'Includes meet and greet', expires_at: new Date(Date.now() + 5 * 3600000).toISOString() });
    assert.strictEqual(again.body.revision, 3);
    assert.strictEqual(again.body.totalPricePence, 12000);
  });

  await check('a vehicle that is already booked cannot be proposed', async () => {
    const busyJob = await newJob();
    await db.query(
      `INSERT INTO resource_reservations (resource_type, resource_id, job_id, start_time, end_time, buffer_before_minutes, buffer_after_minutes, status)
       SELECT 'vehicle', $1, $2, pickup_at - interval '30 minutes', requested_dropoff_at + interval '30 minutes', 0, 0, 'committed' FROM booking_jobs WHERE id = $3`,
      [B.veh, busyJob.id, job1.id]
    );
    const r = await quote(B, opp1.id, { net_price_pence: 9000 });
    assert.strictEqual(r.status, 409, msg(r));
    assert.match(msg(r), /already booked/i);
    await db.query(`UPDATE resource_reservations SET status = 'released' WHERE job_id = $1`, [busyJob.id]);
  });

  await check('comparison shows totals, suitability, preference and history but never picks a winner', async () => {
    assert.strictEqual((await call('GET', `/api/v1/admin/opportunities/${opp1.id}/comparison`, A.token)).status, 403);
    assert.strictEqual((await call('GET', `/api/v1/admin/opportunities/${opp1.id}/comparison`, cust)).status, 403);
    const c = await call('GET', `/api/v1/admin/opportunities/${opp1.id}/comparison`, ops);
    assert.strictEqual(c.status, 200, msg(c));
    const rows = c.body.quotations.filter((r) => ['submitted', 'revised'].includes(r.status));
    assert.strictEqual(rows.length, 2);
    const ra = rows.find((r) => r.supplier.includes(' A '));
    const rb = rows.find((r) => r.supplier.includes(' B '));
    assert.strictEqual(ra.totalPricePence, 12000);
    assert.strictEqual(rb.totalPricePence, 11000);
    assert.strictEqual(rb.isLowest, true);
    assert.strictEqual(ra.isLowest, false);
    assert.strictEqual(ra.preferred, true);
    assert.strictEqual(rb.preferred, false);
    assert.strictEqual(ra.vehicle.fitsPassengers, true);
    assert.strictEqual(ra.vehicle.fitsGroup, true);
    assert.strictEqual(ra.calendarFree, true);
    assert.strictEqual(ra.availabilityConfirmed, true);
    assert.strictEqual(ra.conditions.includedWaitingMinutes, 30);
    assert.strictEqual(ra.conditions.additionalChargeConditions, '£1 per extra mile');
    for (const k of ['rating', 'completedJobs', 'cancelledJobs', 'declinedOrMissed']) assert(k in ra, k);
    assert.strictEqual(ra.rating.reviews, 0);
    assert.strictEqual(c.body.lowestTotalPence, 11000);
    assert(!('recommended' in c.body) && c.body.quotations.every((r) => r.status !== 'accepted'), 'nothing is chosen automatically');
    assert.strictEqual(rows.find((r) => r.supplier.includes(' C ')), undefined, 'withdrawn quotation is not active');
  });

  await check('an expired quotation cannot be awarded', async () => {
    await db.query(`UPDATE supplier_quotations SET expires_at = NOW() - interval '1 minute' WHERE id = $1`, [qa]);
    const r = await approve(ops, opp1.id, qa, 'Preferred supplier, includes waiting time');
    assert.strictEqual(r.status, 409, msg(r));
    assert.match(msg(r), /expired/i);
    await db.query(`UPDATE supplier_quotations SET expires_at = NOW() + interval '3 hours' WHERE id = $1`, [qa]);
  });

  await check('awarding needs a reason, revalidates eligibility, and is not forced to the cheapest', async () => {
    assert.strictEqual((await approve(ops, opp1.id, qa, undefined)).status, 400, 'a reason is required for priced quotations');
    assert.strictEqual((await approve(cust, opp1.id, qa, 'x'.repeat(10))).status, 403);
    await db.query(`UPDATE physical_vehicles SET mot_expiry_date = CURRENT_DATE - 1 WHERE id = $1`, [A.veh]);
    const stale = await approve(ops, opp1.id, qa, 'Preferred supplier, includes waiting time');
    assert.strictEqual(stale.status, 400, msg(stale));
    await db.query(`UPDATE physical_vehicles SET mot_expiry_date = CURRENT_DATE + 400 WHERE id = $1`, [A.veh]);
  });

  let fareBefore;
  await check('award: one transaction assigns, closes, accepts the winner, rejects the rest and records price and terms', async () => {
    fareBefore = await fareSnapshot(job1.id);
    const ok = await approve(ops, opp1.id, qa, 'Preferred supplier; includes 30 minutes waiting although B is cheaper');
    assert.strictEqual(ok.status, 201, msg(ok));
    assert.strictEqual(ok.body.status, 'awarded');
    assert.strictEqual(ok.body.driverPending, true);
    const job = await jobRow(job1.id);
    assert.strictEqual(job.assigned_provider_id, A.prov);
    assert.strictEqual(job.dispatch_state, 'assigned');
    assert.strictEqual(job.agreed_supplier_price_pence, 12000);
    assert.strictEqual(job.agreed_terms.totalPricePence, 12000);
    assert.strictEqual(job.agreed_terms.includedWaitingMinutes, 30);
    assert.strictEqual(job.agreed_terms.additionalChargeConditions, '£1 per extra mile');
    assert.strictEqual(job.provider_commitment_status, 'awaiting_named_resources');
    assert(job.nomination_due_at, 'driver nomination deadline set');
    assert.strictEqual((await oppRow(opp1.id)).status, 'awarded');
    const st = Object.fromEntries((await q(`SELECT provider_id, status FROM supplier_quotations WHERE opportunity_id = $1`, [opp1.id])).map((r) => [r.provider_id, r.status]));
    assert.strictEqual(st[A.prov], 'accepted');
    assert.strictEqual(st[B.prov], 'rejected');
    // a commitment exists but nothing is treated as earned or paid
    const pay = (await q(`SELECT amount_pence, status FROM payable_allocations WHERE job_id = $1 AND provider_id = $2`, [job1.id, A.prov]))[0];
    assert.strictEqual(pay.amount_pence, 12000);
    assert.strictEqual(pay.status, 'pending_review');
    // the customer fare is untouched
    assert.strictEqual(await fareSnapshot(job1.id), fareBefore, 'customer quote unchanged');
    // the reason is kept for staff
    const staff = (await call('GET', `/api/v1/admin/opportunities/${opp1.id}`, ops)).body;
    assert.match(staff.quotations.find((x) => x.id === qa).decision_reason, /includes 30 minutes waiting/);
    assert.strictEqual((await q(`SELECT 1 FROM audit_events WHERE entity_id = $1 AND action = 'opportunity.awarded'`, [opp1.id])).length, 1);
    // dispatch shows "supplier awarded, driver pending"
    const day = job1.start.toISOString().slice(0, 10);
    const board = (await call('GET', `/api/v1/admin/dispatch/board?date_from=${day}&date_to=${day}`, ops)).body.assigned.find((j) => j.id === job1.id);
    assert.strictEqual(board.provider_commitment_status, 'awaiting_named_resources');
    assert(board.nomination_due_at && board.supplier_name.includes(' A '));
  });

  await check('unsuccessful suppliers are told, without the winner or any price; late edits are refused', async () => {
    await new Promise((r) => setTimeout(r, 400));
    const nB = await q(`SELECT title, body, data FROM user_notifications WHERE user_id = $1 AND reference = $2 AND title = 'Quotation not selected'`, [B.uid, opp1.short_code]);
    assert.strictEqual(nB.length, 1);
    const text = JSON.stringify(nB[0]);
    for (const s of ['12000', '120', `MP A ${stamp}`, 'Preferred supplier']) assert(!text.includes(s), `leaked ${s}`);
    const nA = await q(`SELECT body FROM user_notifications WHERE user_id = $1 AND reference = $2 AND title = 'Job awarded to you'`, [A.uid, job1.reference]);
    assert.strictEqual(nA.length, 1);
    assert.match(nA[0].body, /name your driver/i);
    assert.strictEqual((await quote(B, opp1.id, { net_price_pence: 5000 })).status, 409, 'cannot quote after award');
    assert.strictEqual((await quote(A, opp1.id, { net_price_pence: 1 })).status, 409, 'cannot revise after award');
    assert.strictEqual((await approve(ops, opp1.id, qb, 'late attempt for B')).status, 409);
  });

  await check('simultaneous awards of different quotations produce exactly one assignment', async () => {
    const job = await newJob();
    const r = await rfq(job);
    await quote(A, r.body.id, { net_price_pence: 10000 });
    await quote(B, r.body.id, { net_price_pence: 9000 });
    const qs = await q(`SELECT id, provider_id FROM supplier_quotations WHERE opportunity_id = $1`, [r.body.id]);
    const qA = qs.find((x) => x.provider_id === A.prov).id, qB = qs.find((x) => x.provider_id === B.prov).id;
    const [x, y] = await Promise.all([approve(admin, r.body.id, qA, 'Admin picks A'), approve(ops, r.body.id, qB, 'Dispatcher picks B')]);
    assert.deepStrictEqual([x.status, y.status].sort(), [201, 409], `${x.status} ${y.status}`);
    assert.strictEqual((await q(`SELECT count(*)::int n FROM supplier_quotations WHERE opportunity_id = $1 AND status = 'accepted'`, [r.body.id]))[0].n, 1);
    const j = await jobRow(job.id);
    assert([A.prov, B.prov].includes(j.assigned_provider_id));
    assert.strictEqual((await q(`SELECT count(*)::int n FROM payable_allocations WHERE job_id = $1`, [job.id]))[0].n, 1, 'a single financial commitment');
  });

  await check('target-price quotations show the difference from the target; an independent chauffeur needs no nomination', async () => {
    const job = await newJob();
    const r = await publish(job, { mode: 'target_price', offered_supplier_price_pence: undefined, target_price_pence: 15000, quotation_deadline: new Date(Date.now() + 3600000).toISOString() });
    assert.strictEqual(r.status, 201, msg(r));
    assert.strictEqual((await call('GET', `/api/v1/supplier/opportunities/${r.body.id}`, C.token)).body.targetPricePence, 15000);
    await quote(C, r.body.id, { net_price_pence: 14000, vat_status: 'not_registered', proposed_vehicle_id: C.veh });
    await quote(B, r.body.id, { net_price_pence: 17000, vat_status: 'not_registered' });
    const c = (await call('GET', `/api/v1/admin/opportunities/${r.body.id}/comparison`, ops)).body;
    assert.deepStrictEqual(c.quotations.map((x) => x.differenceFromTargetPence).sort((p, q2) => p - q2), [-1000, 2000]);
    const qC = c.quotations.find((x) => x.supplier.includes(' C '));
    const ok = await approve(ops, r.body.id, qC.quotationId, 'Best overall: under target and highly rated');
    assert.strictEqual(ok.status, 201, msg(ok));
    assert.strictEqual(ok.body.driverPending, false);
    assert.strictEqual((await jobRow(job.id)).nomination_due_at, null);
  });

  await check('a company that never names its driver is flagged once, with a task and a notification', async () => {
    await db.query(`UPDATE booking_jobs SET nomination_due_at = NOW() - interval '1 minute' WHERE id = $1`, [job1.id]);
    const s1 = await call('POST', '/api/v1/admin/opportunities/sweep', admin);
    assert(s1.body.nominationsOverdue >= 1);
    assert.strictEqual((await q(`SELECT 1 FROM operational_tasks WHERE reference_id = $1 AND task_type = 'driver_nomination_overdue'`, [job1.id])).length, 1);
    const s2 = await call('POST', '/api/v1/admin/opportunities/sweep', admin);
    assert.strictEqual((await q(`SELECT 1 FROM operational_tasks WHERE reference_id = $1 AND task_type = 'driver_nomination_overdue'`, [job1.id])).length, 1, 'only once');
    assert((await q(`SELECT 1 FROM user_notifications WHERE user_id = $1 AND title = 'Name your driver now'`, [A.uid])).length >= 1);
    // once the driver is named the alert stops being relevant
    await db.query(`UPDATE booking_jobs SET provider_commitment_status = 'resources_allocated' WHERE id = $1`, [job1.id]);
  });

  // ---- clean up so repeated runs leave nothing visible to other suites
  await db.query(`UPDATE resource_reservations SET status = 'released' WHERE job_id = ANY($1::uuid[])`, [created]);
  await db.query(`UPDATE physical_vehicles SET operating_status = 'maintenance' WHERE id = ANY($1::uuid[])`, [[A, B, C, D].map((s) => s.veh)]);
  await db.query(`UPDATE providers SET status = 'suspended' WHERE id = ANY($1::uuid[])`, [allProviders]);
  await db.query(`UPDATE dispatch_groups SET is_active = FALSE WHERE name = $1`, [`Quote group ${stamp}`]);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll dispatch quotation checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
