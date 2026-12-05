/**
 * Dispatch Phase 3: dispatch groups, preferred suppliers, publishing opportunities, privacy before award,
 * awarding, and the temporary "Assigned" card.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/dispatch_marketplace.test.js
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

  await check('approximate locations hide house numbers and streets but keep public venues', () => {
    assert.strictEqual(approximateLocation('10 Downing Street, London SW1A 2AA'), 'London SW1A');
    assert.strictEqual(approximateLocation('Heathrow Airport Terminal 5, TW6 2GA'), 'Heathrow Airport Terminal 5');
    assert.strictEqual(approximateLocation('Flat 4, 22 Acacia Avenue, Richmond TW9 1AB'), 'Richmond TW9');
    assert.strictEqual(approximateLocation('London Waterloo Station'), 'London Waterloo Station');
    assert.strictEqual(approximateLocation(''), 'Location to be confirmed');
    assert(!/\d{1,3}\s+\w+\s+(street|road|avenue)/i.test(approximateLocation('77 Private Lane, Esher KT10 9XY')));
  });

  await check('only an administrator creates groups; operations can read; customers and suppliers cannot', async () => {
    const body = { name: `Test group ${stamp}`, vehicle_make: 'Mercedes-Benz', vehicle_model: model, description: 'integration test' };
    assert.strictEqual((await call('POST', '/api/v1/admin/dispatch-groups', ops, body)).status, 403);
    assert.strictEqual((await call('POST', '/api/v1/admin/dispatch-groups', cust, body)).status, 403);
    const ok = await call('POST', '/api/v1/admin/dispatch-groups', admin, body);
    assert.strictEqual(ok.status, 201, msg(ok));
    group = ok.body;
    assert.strictEqual((await call('GET', '/api/v1/admin/dispatch-groups', ops)).status, 200);
    assert.strictEqual((await call('GET', '/api/v1/admin/dispatch-groups', A.token)).status, 403);
    const seeded = (await call('GET', '/api/v1/admin/dispatch-groups', admin)).body.map((g) => g.slug);
    for (const s of ['executive-saloon', 'luxury-saloon', 'mpv', 'mercedes-e-class', 'mercedes-s-class', 'mercedes-v-class']) assert(seeded.includes(s), s);
  });

  await check('automatic eligibility lists only suppliers with an in-date fitting vehicle, as pending', async () => {
    const r = await call('POST', `/api/v1/admin/dispatch-groups/${group.id}/sync-eligibility`, ops);
    assert.strictEqual(r.status, 201, msg(r));
    const m = (await call('GET', `/api/v1/admin/dispatch-groups/${group.id}/members`, ops)).body;
    const ids = m.members.map((x) => x.provider_id);
    for (const s of [A, B, C]) assert(ids.includes(s.prov), `${s.label} listed`);
    assert(!ids.includes(D.prov), 'supplier with expired MOT is not listed');
    // Companies wait for approval. An independent chauffeur with an approved vehicle of this model is a member at once.
    assert(m.members.filter((x) => x.provider_id !== C.prov).every((x) => x.status === 'pending'), 'companies are never approved automatically');
    assert.strictEqual(m.members.find((x) => x.provider_id === C.prov).status, 'approved', 'independent chauffeur joins their model group automatically');
    // The rest of this suite treats C as a supplier staff have not approved, so put them back to pending (a manual decision).
    await db.query(`UPDATE dispatch_group_members SET status = 'pending', auto_managed = FALSE WHERE group_id = $1 AND provider_id = $2`, [group.id, C.prov]);
    const bad = await call('POST', `/api/v1/admin/dispatch-groups/${group.id}/members`, ops, { provider_id: D.prov });
    assert.strictEqual(bad.status, 400);
    assert.match(msg(bad), /vehicle/i);
  });

  await check('admin approves members, ranks preferred suppliers and keeps private notes away from suppliers', async () => {
    for (const s of [A, B]) assert.strictEqual((await call('PUT', `/api/v1/admin/dispatch-groups/${group.id}/members/${s.prov}`, ops, { status: 'approved' })).status, 200);
    const pref = await call('PUT', `/api/v1/admin/dispatch-groups/${group.id}/members/${A.prov}`, ops, { is_preferred: true, preference_rank: 1, private_notes: `SECRET-NOTE-${stamp} reliable but slow to invoice` });
    assert.strictEqual(pref.status, 200, msg(pref));
    assert.strictEqual(pref.body.is_preferred, true);
    const notPending = await call('PUT', `/api/v1/admin/dispatch-groups/${group.id}/members/${C.prov}`, ops, { is_preferred: true });
    assert.strictEqual(notPending.status, 400, 'a supplier that is not approved cannot be preferred');
    assert.strictEqual((await call('PUT', `/api/v1/admin/dispatch-groups/${group.id}/members/${B.prov}`, ops, { status: 'suspended' })).status, 400, 'reason required');
    // suppliers never see the notes anywhere
    for (const s of [A, B]) assert(!JSON.stringify((await call('GET', '/api/v1/supplier/opportunities', s.token)).body).includes('SECRET-NOTE'));
    // preferred chauffeur (a company chauffeur) for the group
    const pc = await call('PUT', `/api/v1/admin/dispatch-groups/${group.id}/preferred-chauffeurs`, ops, { chauffeur_id: ch1.id, preference_rank: 1, private_notes: 'good with VIPs' });
    assert.strictEqual(pc.status, 200, msg(pc));
    assert.strictEqual((await call('DELETE', `/api/v1/admin/dispatch-groups/${group.id}/preferred-chauffeurs/${ch1.id}`, ops)).status, 200);
  });

  await check('publishing validates the request', async () => {
    const job = await newJob();
    assert.strictEqual((await publish(job, { offered_supplier_price_pence: undefined })).status, 400, 'fixed rate needs a price');
    assert.strictEqual((await publish(job, { mode: 'request_for_quotation', offered_supplier_price_pence: undefined })).status, 400, 'RFQ needs a deadline');
    assert.strictEqual((await publish(job, { mode: 'request_for_quotation', offered_supplier_price_pence: undefined, quotation_deadline: new Date(Date.now() + 3600000).toISOString(), acceptance_method: 'first_accept' })).status, 400, 'first accept only for fixed rate');
    assert.strictEqual((await publish(job, { mode: 'target_price', offered_supplier_price_pence: undefined })).status, 400, 'target price needs a target');
    assert.strictEqual((await publish(job, { quotation_deadline: new Date(Date.now() - 1000).toISOString() })).status, 400, 'deadline in the past');
    assert.strictEqual((await publish(job, { offered_supplier_price_pence: 100.5 })).status, 400, 'whole pence only');
    const empty = await call('POST', '/api/v1/admin/dispatch-groups', admin, { name: `Empty ${stamp}`, vehicle_model: `Nothing${stamp}` });
    assert.strictEqual((await publish(job, { group_id: empty.body.id })).status, 400, 'a group with no approved supplier');
    assert.strictEqual((await call('POST', `/api/v1/admin/jobs/${job.id}/opportunities`, cust, { mode: 'fixed_rate', offered_supplier_price_pence: 1000 })).status, 403);
  });

  let jobMain, oppMain;
  await check('preferred-first: preferred supplier sees it at once, others only after the head start', async () => {
    jobMain = await newJob();
    const r = await publish(jobMain, { window: true });
    assert.strictEqual(r.status, 201, msg(r));
    oppMain = r.body;
    assert.strictEqual(r.body.preferred_recipients, 1);
    assert.strictEqual((await jobRow(jobMain.id)).dispatch_state, 'offered_externally');
    const a = await list(A);
    assert(a.available.some((o) => o.id === oppMain.id), 'A sees it');
    const b = await list(B);
    assert(!b.available.some((o) => o.id === oppMain.id), 'B does not see it yet');
    assert.strictEqual((await call('GET', `/api/v1/supplier/opportunities/${oppMain.id}`, B.token)).status, 404);
    assert.strictEqual((await call('POST', `/api/v1/supplier/opportunities/${oppMain.id}/accept`, B.token)).status, 404, 'cannot accept before the window opens');
    // only eligible suppliers: C (not in the group) and customers never see it
    assert(!(await list(C)).available.some((o) => o.id === oppMain.id));
    assert.strictEqual((await call('GET', '/api/v1/supplier/opportunities', cust)).status, 403);
    assert.strictEqual((await call('GET', `/api/v1/supplier/opportunities/${oppMain.id}`, C.token)).status, 404);
    // A was notified; B was not
    const nA = await q(`SELECT data FROM user_notifications WHERE user_id = $1 AND reference = $2`, [A.uid, oppMain.short_code]);
    assert.strictEqual(nA.length, 1);
    assert.strictEqual((await q(`SELECT 1 FROM user_notifications WHERE user_id = $1 AND reference = $2`, [B.uid, oppMain.short_code])).length, 0);
    // time passes: the window opens and the sweep tells B
    await db.query(`UPDATE opportunity_recipients SET visible_from = NOW() - interval '1 minute' WHERE opportunity_id = $1`, [oppMain.id]);
    assert.strictEqual((await call('POST', '/api/v1/admin/opportunities/sweep', ops)).status, 403, 'admin only');
    const sw = await call('POST', '/api/v1/admin/opportunities/sweep', admin);
    assert(sw.body.notified >= 1);
    assert((await list(B)).available.some((o) => o.id === oppMain.id), 'B sees it after the head start');
    assert.strictEqual((await q(`SELECT 1 FROM user_notifications WHERE user_id = $1 AND reference = $2`, [B.uid, oppMain.short_code])).length, 1);
  });

  await check('before award suppliers see only the redacted summary', async () => {
    const view = await call('GET', `/api/v1/supplier/opportunities/${oppMain.id}`, A.token);
    assert.strictEqual(view.status, 200, msg(view));
    const text = JSON.stringify(view.body) + JSON.stringify(await list(A));
    for (const secret of ['Lady Marketplace', '07700', '+44 7700', '900123', 'customer1@example.com', 'Downing', 'Gate code', '4471', jobMain.reference, jobMain.id, 'booker', 'passenger_phone']) {
      assert(!text.includes(secret), `leaked: ${secret}`);
    }
    assert.strictEqual(view.body.pickupArea, 'London SW1A');
    assert.strictEqual(view.body.destinationArea, 'Heathrow Airport Terminal 5');
    assert.strictEqual(view.body.offeredSupplierPricePence, 18000);
    assert.strictEqual(view.body.instructions, 'Meet at arrivals');
    assert.strictEqual(view.body.passengers, 2);
    // the other supplier's identity or responses are never shown either
    assert(!text.includes(`MP B ${stamp}`));
    // the old offers endpoint does not leak either: its snapshot is separate and unaffected
  });

  await check('one live opportunity per job; preference never bypasses eligibility', async () => {
    assert.strictEqual((await publish(jobMain)).status, 409);
    // A's vehicle falls out of date: A can no longer accept, even though A is preferred
    await db.query(`UPDATE physical_vehicles SET mot_expiry_date = CURRENT_DATE - 1 WHERE id = $1`, [A.veh]);
    try {
      const r = await call('POST', `/api/v1/supplier/opportunities/${oppMain.id}/accept`, A.token);
      assert.strictEqual(r.status, 400, msg(r));
      assert.match(msg(r), /not eligible/i);
      assert.strictEqual((await q(`SELECT count(*)::int n FROM supplier_quotations WHERE opportunity_id = $1 AND provider_id = $2`, [oppMain.id, A.prov]))[0].n, 0);
    } finally {
      await db.query(`UPDATE physical_vehicles SET mot_expiry_date = CURRENT_DATE + 400 WHERE id = $1`, [A.veh]);
    }
  });

  await check('with admin approval an acceptance waits, then the administrator awards it', async () => {
    const acc = await call('POST', `/api/v1/supplier/opportunities/${oppMain.id}/accept`, A.token);
    assert.strictEqual(acc.status, 201, msg(acc));
    assert.strictEqual(acc.body.status, 'pending_approval');
    assert.strictEqual((await call('POST', `/api/v1/supplier/opportunities/${oppMain.id}/accept`, A.token)).body.status, 'pending_approval', 'accepting twice is harmless');
    assert.strictEqual((await call('POST', `/api/v1/supplier/opportunities/${oppMain.id}/accept`, B.token)).body.status, 'pending_approval');
    assert.strictEqual((await jobRow(jobMain.id)).assigned_provider_id, null, 'nothing is awarded yet');
    assert.strictEqual((await list(A)).available.find((o) => o.id === oppMain.id).myResponse, 'submitted');
    const d = (await call('GET', `/api/v1/admin/opportunities/${oppMain.id}`, ops)).body;
    assert.strictEqual(d.quotations.length, 2);
    const qa = d.quotations.find((x) => x.provider_id === A.prov);
    assert.strictEqual((await call('POST', `/api/v1/admin/opportunities/${oppMain.id}/approve`, cust, { quotation_id: qa.id })).status, 403);
    assert.strictEqual((await call('POST', `/api/v1/admin/opportunities/${oppMain.id}/approve`, ops, {})).status, 400);
    const ok = await call('POST', `/api/v1/admin/opportunities/${oppMain.id}/approve`, ops, { quotation_id: qa.id, reason: 'Preferred, good rate' });
    assert.strictEqual(ok.status, 201, msg(ok));
    const job = await jobRow(jobMain.id);
    assert.strictEqual(job.assigned_provider_id, A.prov);
    assert.strictEqual(job.dispatch_state, 'assigned');
    assert.strictEqual(job.provider_commitment_status, 'awaiting_named_resources');
    const o = await oppRow(oppMain.id);
    assert.strictEqual(o.status, 'awarded');
    assert.strictEqual(o.awarded_provider_id, A.prov);
    const statuses = Object.fromEntries((await q(`SELECT provider_id, status FROM supplier_quotations WHERE opportunity_id = $1`, [oppMain.id])).map((r) => [r.provider_id, r.status]));
    assert.strictEqual(statuses[A.prov], 'accepted');
    assert.strictEqual(statuses[B.prov], 'rejected', 'quotation history is kept, not deleted');
    assert.strictEqual((await q(`SELECT amount_pence FROM payable_allocations WHERE job_id = $1 AND provider_id = $2`, [jobMain.id, A.prov]))[0].amount_pence, 18000);
    // stale screen: B can no longer accept
    const late = await call('POST', `/api/v1/supplier/opportunities/${oppMain.id}/accept`, B.token);
    assert.strictEqual(late.status, 409, msg(late));
    assert.match(msg(late), /no longer available/i);
    assert.strictEqual((await call('POST', `/api/v1/admin/opportunities/${oppMain.id}/approve`, ops, { quotation_id: d.quotations.find((x) => x.provider_id === B.prov).id })).status, 409);
  });

  await check('after award: gone from Available, a temporary Assigned card without private details, full job only for the winner', async () => {
    const a = await list(A), b = await list(B);
    assert(!a.available.some((o) => o.id === oppMain.id) && !b.available.some((o) => o.id === oppMain.id), 'removed from actionable list');
    const cardB = b.recentlyAssigned.find((c) => c.id === oppMain.id);
    assert(cardB, 'B sees a recently assigned card');
    assert.strictEqual(cardB.status, 'assigned');
    assert.strictEqual(cardB.awardedToYou, false);
    const cardText = JSON.stringify(cardB);
    for (const secret of ['18000', 'price', 'Lady Marketplace', 'Downing', `MP A ${stamp}`, A.prov, jobMain.reference]) assert(!cardText.includes(secret), `card leaked ${secret}`);
    assert(a.recentlyAssigned.find((c) => c.id === oppMain.id).awardedToYou === true);
    // stale detail within the card window says assigned, with nothing else
    const detail = await call('GET', `/api/v1/supplier/opportunities/${oppMain.id}`, B.token);
    assert.strictEqual(detail.status, 200);
    assert.strictEqual(detail.body.status, 'assigned');
    assert(!JSON.stringify(detail.body).includes('offeredSupplierPricePence'));
    // winner has the full job; the loser does not
    const mineA = await call('GET', '/api/v1/external-chauffeur/jobs', A.token);
    assert(mineA.body.some((j) => j.id === jobMain.id), 'winner has the job');
    assert(!(await call('GET', '/api/v1/external-chauffeur/jobs', B.token)).body.some((j) => j.id === jobMain.id));
    // the card disappears after the configured period
    await db.query(`UPDATE opportunity_recipients SET awarded_card_until = NOW() - interval '1 second' WHERE opportunity_id = $1`, [oppMain.id]);
    assert(!(await list(B)).recentlyAssigned.some((c) => c.id === oppMain.id));
    assert.strictEqual((await call('GET', `/api/v1/supplier/opportunities/${oppMain.id}`, B.token)).status, 404);
    const setting = await q(`SELECT value->>'awardedCardMinutes' m FROM business_settings WHERE key = 'dispatch'`);
    assert.strictEqual(setting[0].m, '5');
    // board shows the job as assigned
    const board = await call('GET', `/api/v1/admin/dispatch/board?pickup_area=Downing&date_from=${jobMain.start.toISOString().slice(0, 10)}&date_to=${jobMain.start.toISOString().slice(0, 10)}`, ops);
    assert(board.body.assigned.some((j) => j.id === jobMain.id));
  });

  await check('first-accept awards the first eligible supplier immediately, and a simultaneous second loses', async () => {
    const job = await newJob();
    const p = await publish(job, { acceptance_method: 'first_accept' });
    assert.strictEqual(p.status, 201, msg(p));
    const [x, y] = await Promise.all([
      call('POST', `/api/v1/supplier/opportunities/${p.body.id}/accept`, A.token),
      call('POST', `/api/v1/supplier/opportunities/${p.body.id}/accept`, B.token)
    ]);
    assert.deepStrictEqual([x.status, y.status].sort(), [201, 409], `${x.status} ${y.status}`);
    const winner = x.status === 201 ? A : B;
    assert.strictEqual(x.status === 201 ? x.body.status : y.body.status, 'awarded');
    assert.strictEqual((await jobRow(job.id)).assigned_provider_id, winner.prov);
    assert.strictEqual((await oppRow(p.body.id)).status, 'awarded');
    assert.strictEqual((await q(`SELECT count(*)::int n FROM supplier_quotations WHERE opportunity_id = $1 AND status = 'accepted'`, [p.body.id]))[0].n, 1);
  });

  await check('assigning the job directly closes the opportunity at once, including for a stale screen', async () => {
    const job = await newJob();
    const p = await publish(job);
    assert.strictEqual(p.status, 201, msg(p));
    assert.strictEqual((await call('POST', `/api/v1/supplier/opportunities/${p.body.id}/accept`, A.token)).body.status, 'pending_approval');
    const assign = await call('POST', '/api/v1/admin/assignments', admin, { job_id: job.id, chauffeur_id: ch1.id, vehicle_id: lux.id });
    assert.strictEqual(assign.status, 201, msg(assign));
    assert.strictEqual((await oppRow(p.body.id)).status, 'awarded');
    assert.strictEqual((await oppRow(p.body.id)).awarded_provider_id, null, 'awarded to our own chauffeur, not a supplier');
    assert.strictEqual((await q(`SELECT status FROM supplier_quotations WHERE opportunity_id = $1`, [p.body.id]))[0].status, 'rejected');
    const stale = await call('POST', `/api/v1/supplier/opportunities/${p.body.id}/accept`, B.token);
    assert.strictEqual(stale.status, 409, msg(stale));
    assert(!(await list(B)).available.some((o) => o.id === p.body.id));
    assert((await list(B)).recentlyAssigned.some((c) => c.id === p.body.id && c.status === 'assigned'));
    await db.query(`UPDATE resource_reservations SET status = 'released' WHERE job_id = $1`, [job.id]);
    await db.query(`UPDATE assignments SET status = 'released', released_at = NOW() WHERE job_id = $1 AND status IN ('assigned','acknowledged')`, [job.id]);
  });

  await check('withdrawing needs a reason; withdrawn, expired and cancelled opportunities cannot be accepted', async () => {
    const j1 = await newJob();
    const p1 = await publish(j1);
    assert.strictEqual((await call('POST', `/api/v1/admin/opportunities/${p1.body.id}/withdraw`, ops, {})).status, 400);
    assert.strictEqual((await call('POST', `/api/v1/admin/opportunities/${p1.body.id}/withdraw`, ops, { reason: 'Customer changed plans' })).status, 201);
    assert.strictEqual((await call('POST', `/api/v1/supplier/opportunities/${p1.body.id}/accept`, A.token)).status, 409);
    assert.strictEqual((await jobRow(j1.id)).dispatch_state, 'unassigned', 'back in the unassigned pool');
    // expiry
    const j2 = await newJob();
    const p2 = await publish(j2, { quotation_deadline: new Date(Date.now() + 3600000).toISOString() });
    assert.strictEqual(p2.status, 201, msg(p2));
    await db.query(`UPDATE opportunities SET quotation_deadline = NOW() - interval '1 minute' WHERE id = $1`, [p2.body.id]);
    assert.strictEqual((await call('POST', `/api/v1/supplier/opportunities/${p2.body.id}/accept`, A.token)).status, 409, 'closed by deadline even before the sweep');
    const sw = await call('POST', '/api/v1/admin/opportunities/sweep', admin);
    assert(sw.body.expired >= 1);
    assert.strictEqual((await oppRow(p2.body.id)).status, 'expired');
    // cancellation
    const j3 = await newJob();
    const p3 = await publish(j3);
    await db.query(`UPDATE booking_jobs SET is_cancelled = TRUE WHERE id = $1`, [j3.id]);
    assert.strictEqual((await oppRow(p3.body.id)).status, 'withdrawn');
    assert.strictEqual((await call('POST', `/api/v1/supplier/opportunities/${p3.body.id}/accept`, A.token)).status, 409);
    assert.strictEqual((await publish(j3)).status, 400, 'a cancelled job cannot be published');
    // an assigned job cannot be published
    assert.strictEqual((await publish(jobMain)).status, 409);
  });

  await check('suspending a supplier removes them from new opportunities and clears preferred status', async () => {
    const r = await call('PUT', `/api/v1/admin/dispatch-groups/${group.id}/members/${B.prov}`, ops, { status: 'suspended', reason: 'Late twice this month' });
    assert.strictEqual(r.status, 200, msg(r));
    assert.strictEqual(r.body.is_preferred, false);
    const job = await newJob();
    const p = await publish(job);
    assert.strictEqual(p.status, 201);
    assert(!(await list(B)).available.some((o) => o.id === p.body.id), 'suspended supplier gets nothing new');
    assert((await list(A)).available.some((o) => o.id === p.body.id));
    await call('POST', `/api/v1/admin/opportunities/${p.body.id}/withdraw`, ops, { reason: 'test cleanup' });
    await call('PUT', `/api/v1/admin/dispatch-groups/${group.id}/members/${B.prov}`, ops, { status: 'approved' });
  });

  // ---- clean up so repeated runs do not leave the fleet or suppliers visible to other suites
  await db.query(`UPDATE resource_reservations SET status = 'released' WHERE job_id = ANY($1::uuid[])`, [created]);
  await db.query(`UPDATE physical_vehicles SET operating_status = 'maintenance' WHERE id = ANY($1::uuid[])`, [[A, B, C, D].map((s) => s.veh)]);
  await db.query(`UPDATE providers SET status = 'suspended' WHERE id = ANY($1::uuid[])`, [allProviders]);
  await db.query(`UPDATE dispatch_groups SET is_active = FALSE WHERE name LIKE $1 OR name LIKE $2`, [`Test group ${stamp}`, `Empty ${stamp}`]);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll dispatch marketplace checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
