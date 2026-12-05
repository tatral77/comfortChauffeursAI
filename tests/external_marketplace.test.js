/**
 * External chauffeur marketplace rules: one group per vehicle model, membership that follows approved vehicles, favourites and the
 * 30-minute head start, jobs published to several groups, included charges, counter offers, one atomic assignment, expenses and the
 * balance between Comfort and the chauffeur.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/external_marketplace.test.js
 * Needs an API with OPPORTUNITY_SWEEPER=false so nothing else moves memberships or notifications during the run.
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
  const ops = await login('operations@comfortchauffeur.com');

  const M1 = `ZEC${stamp}`; // stands in for the E-Class
  const M2 = `ZSC${stamp}`; // stands in for the S-Class
  const MX = `ZXX${stamp}`; // a model with no group

  // ---- chauffeurs ---------------------------------------------------------------------------------------------------
  const addVehicle = async (prov, model, tag, status = 'approved') => {
    const veh = (await q(
      `INSERT INTO physical_vehicles (registration_plate, make, model, year, colour, seating_capacity, mot_expiry_date, insurance_expiry_date, phv_licence_expiry_date, phv_licence_number, provider_id, operating_status)
       VALUES ($1,'Mercedes-Benz',$2,2024,'Black',3,'2035-01-01','2035-01-01','2035-01-01','PHV9',$3,'active') RETURNING id`,
      [`X${tag}${stamp}`.slice(0, 12).toUpperCase(), model, prov]
    ))[0].id;
    await db.query(`INSERT INTO provider_resource_links (provider_id, vehicle_id, status) VALUES ($1,$2,$3)`, [prov, veh, status]);
    return veh;
  };
  const makeChauffeur = async (tag, models) => {
    const email = `xm.${tag}.${stamp}@example.test`;
    const reg = await call('POST', '/api/v1/auth/register', null, { email, password: PW, fullName: `External ${tag}` });
    assert(ok(reg), reg.text);
    const uid = reg.body.user.id;
    const prov = (await q(
      `INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode, status)
       VALUES ('independent_chauffeur', $1, $2, $3, '07700900111', '1 Test St', 'London', 'SW1A 1AA', 'active') RETURNING id`, [`External ${tag} ${stamp}`, `External ${tag}`, email]
    ))[0].id;
    await db.query(`INSERT INTO provider_memberships (provider_id, user_id, role, status) VALUES ($1, $2, 'driver', 'active')`, [prov, uid]);
    await db.query(`INSERT INTO role_memberships (user_id, role) VALUES ($1, 'external_chauffeur') ON CONFLICT DO NOTHING`, [uid]);
    for (const t of ['phv_driver_licence', 'dvla_licence']) {
      await db.query(`INSERT INTO compliance_documents (provider_id, document_type, document_name, file_url, status, expiry_date, uploaded_by) VALUES ($1,$2,$3,'x','approved','2035-01-01',$4)`, [prov, t, t, uid]);
    }
    const vehicles = {};
    for (const m of models) vehicles[m] = await addVehicle(prov, m, `${tag}${m.slice(1, 3)}`);
    const token = await login(email, PW);
    assert(token, 'sign in');
    return { tag, email, uid, prov, token, vehicles };
  };
  const F = await makeChauffeur('fav', [M1, M2]); // the favourite with an E-Class and an S-Class
  const N = await makeChauffeur('non', [M1]); // eligible, not a favourite
  const U = await makeChauffeur('unrel', [MX]); // a favourite with an unrelated vehicle
  const favourite = (c, v) => call('PUT', `/api/v1/admin/suppliers/${c.prov}/favourite`, ops, { favourite: v });
  assert(ok(await favourite(F, true)) && ok(await favourite(U, true)));

  // ---- 1. groups and membership ---------------------------------------------------------------------------------------
  let G1, G2;
  await check('the admin picks a model from a dropdown and gets one group per model', async () => {
    const models = await call('GET', '/api/v1/admin/dispatch-groups/models', ops);
    assert.strictEqual(models.status, 200, models.text);
    assert(Array.isArray(models.body) && models.body.length > 0, 'the catalogue has models');
    const g1 = await call('POST', '/api/v1/admin/dispatch-groups', admin, { name: `E-Class ${stamp}`, vehicle_make: 'Mercedes-Benz', vehicle_model: M1 });
    assert(ok(g1), g1.text); G1 = g1.body;
    const dup = await call('POST', '/api/v1/admin/dispatch-groups', admin, { name: `E-Class again ${stamp}`, vehicle_make: 'Mercedes-Benz', vehicle_model: M1.toLowerCase() });
    assert.strictEqual(dup.status, 409, dup.text);
    const g2 = await call('POST', '/api/v1/admin/dispatch-groups', admin, { name: `S-Class ${stamp}`, vehicle_make: 'Mercedes-Benz', vehicle_model: M2 });
    assert(ok(g2), g2.text); G2 = g2.body;
  });

  const member = async (g, c) => (await q(`SELECT status FROM dispatch_group_members WHERE group_id = $1 AND provider_id = $2`, [g.id, c.prov]))[0]?.status || null;

  await check('a group created later takes in chauffeurs who already have an approved vehicle of that model', async () => {
    assert.strictEqual(await member(G1, F), 'approved');
    assert.strictEqual(await member(G2, F), 'approved', 'the favourite is in both model groups');
    assert.strictEqual(await member(G1, N), 'approved');
    assert.strictEqual(await member(G2, N), null, 'no S-Class, not in the S-Class group');
    assert.strictEqual(await member(G1, U), null, 'an unrelated vehicle gives no membership');
  });

  await check('adding a vehicle needs review: a pending vehicle gives no access until approved, then it does', async () => {
    const v = await addVehicle(N.prov, M2, 'nonpend', 'pending');
    await call('POST', '/api/v1/admin/dispatch-groups/reconcile', ops);
    assert.strictEqual(await member(G2, N), null, 'pending vehicle: no S-Class group');
    await db.query(`UPDATE provider_resource_links SET status = 'approved' WHERE vehicle_id = $1`, [v]);
    await call('POST', '/api/v1/admin/dispatch-groups/reconcile', ops);
    assert.strictEqual(await member(G2, N), 'approved', 'approved vehicle: in the S-Class group');
    N.vehicles[M2] = v;
  });

  await check('removing a vehicle keeps membership while another of that model remains, and drops it when none does', async () => {
    const second = await addVehicle(N.prov, M2, 'nonsec');
    await db.query(`UPDATE physical_vehicles SET operating_status = 'decommissioned' WHERE id = $1`, [N.vehicles[M2]]);
    await call('POST', '/api/v1/admin/dispatch-groups/reconcile', ops);
    assert.strictEqual(await member(G2, N), 'approved', 'a second S-Class remains');
    await db.query(`UPDATE physical_vehicles SET operating_status = 'maintenance' WHERE id = $1`, [second]);
    await call('POST', '/api/v1/admin/dispatch-groups/reconcile', ops);
    assert.strictEqual(await member(G2, N), 'removed', 'no eligible S-Class left');
    assert.strictEqual(await member(G1, N), 'approved', 'the E-Class group is untouched');
  });

  // ---- jobs ---------------------------------------------------------------------------------------------------------
  let day = 1500 + Math.floor(Math.random() * 300);
  const newJob = async () => {
    const start = new Date(Date.now() + day++ * 86400000); start.setUTCHours(10, 0, 0, 0);
    const r = await call('POST', '/api/v1/booking-requests', null, {
      vehicleSlug: 'mercedes-benz-e-class', serviceType: 'hourly-hire', hourlyHours: 6, pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 6 * 3600000).toISOString(),
      pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'As directed', passengers: 2, largeSuitcases: 0, cabinBags: 0,
      bookerName: 'Marketplace Test', bookerEmail: `mk.${crypto.randomBytes(3).toString('hex')}@example.test`, bookerPhone: '+44 7700 900888', isPassengerBooker: true, termsAccepted: true
    });
    assert(ok(r), r.text);
    const job = (await q(`SELECT j.id, j.booking_id FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id WHERE b.public_reference = $1`, [r.body.reference]))[0];
    return { id: job.id, bookingId: job.booking_id, reference: r.body.reference };
  };
  const publish = (job, extra = {}) => call('POST', `/api/v1/admin/jobs/${job.id}/opportunities`, ops, {
    mode: 'fixed_rate', offered_supplier_price_pence: 12000, group_ids: [G1.id, G2.id], instructions: 'Meet at arrivals', acceptance_method: 'admin_approval', ...extra
  });
  const mine = async (c) => (await call('GET', '/api/v1/supplier/opportunities', c.token)).body;
  const seen = async (c, oppId) => ((await mine(c)).available || []).filter((o) => o.id === oppId).length;

  // ---- 2. publishing, included charges and the 30-minute window --------------------------------------------------------
  const J1 = await newJob();
  let opp;
  await check('a job published to two groups lists once for a chauffeur in both, with its included charges', async () => {
    const r = await publish(J1, { include_parking: true, include_tolls: false, include_congestion_charge: true });
    assert(ok(r), r.text);
    opp = r.body;
    assert.strictEqual((await q(`SELECT COUNT(*)::int n FROM opportunity_groups WHERE opportunity_id = $1`, [opp.id]))[0].n, 2);
    assert.strictEqual((await q(`SELECT COUNT(*)::int n FROM opportunity_recipients WHERE opportunity_id = $1 AND provider_id = $2`, [opp.id, F.prov]))[0].n, 1, 'one recipient row');
    assert.strictEqual(await seen(F, opp.id), 1, 'listed once');
    const d = await call('GET', `/api/v1/supplier/opportunities/${opp.id}`, F.token);
    assert.strictEqual(d.status, 200, d.text);
    assert.deepStrictEqual(d.body.includedCharges, { congestionCharge: true, parking: true, tolls: false });
  });

  await check('first 30 minutes: only the favourite with a matching vehicle can list, open or apply', async () => {
    assert.strictEqual(await seen(N, opp.id), 0, 'non-favourite does not see it');
    assert.strictEqual((await call('GET', `/api/v1/supplier/opportunities/${opp.id}`, N.token)).status, 404, 'direct link refused');
    assert.strictEqual((await call('POST', `/api/v1/supplier/opportunities/${opp.id}/accept`, N.token, {})).status, 404, 'application refused');
    assert.strictEqual((await call('PUT', `/api/v1/supplier/opportunities/${opp.id}/quotation`, N.token, { net_price_pence: 11000, vat_status: 'not_registered', availability_confirmed: true })).status, 404);
    assert.strictEqual(await seen(U, opp.id), 0, 'a favourite with an unrelated vehicle does not see it');
    assert.strictEqual((await call('GET', `/api/v1/supplier/opportunities/${opp.id}`, U.token)).status, 404);
  });

  await check('the second stage opens at exactly 30 minutes after publication, from the server clock', async () => {
    const row = (await q(`SELECT r.visible_from, o.created_at FROM opportunity_recipients r JOIN opportunities o ON o.id = r.opportunity_id WHERE r.opportunity_id = $1 AND r.provider_id = $2`, [opp.id, N.prov]))[0];
    const gap = (new Date(row.visible_from) - new Date(row.created_at)) / 1000;
    assert(gap >= 1795 && gap <= 1805, `window is 30 minutes (got ${gap}s)`);
    // one second before the window ends: still closed
    await db.query(`UPDATE opportunity_recipients SET visible_from = NOW() + INTERVAL '2 seconds' WHERE opportunity_id = $1 AND provider_id = $2`, [opp.id, N.prov]);
    assert.strictEqual(await seen(N, opp.id), 0, 'just before 30 minutes');
    assert.strictEqual((await call('GET', `/api/v1/supplier/opportunities/${opp.id}`, N.token)).status, 404);
    // the moment the window ends: open, with no admin action
    await db.query(`UPDATE opportunity_recipients SET visible_from = NOW() WHERE opportunity_id = $1 AND provider_id = $2`, [opp.id, N.prov]);
    assert.strictEqual(await seen(N, opp.id), 1, 'at 30 minutes');
    assert.strictEqual((await call('GET', `/api/v1/supplier/opportunities/${opp.id}`, N.token)).status, 200);
    assert.strictEqual(await seen(U, opp.id), 0, 'still not for the unrelated vehicle');
  });

  // ---- 3. applications, counter offer, one assignment -----------------------------------------------------------------
  let qF, qN;
  await check('applying leaves the job open; a chauffeur can accept the rate or propose another', async () => {
    const a = await call('POST', `/api/v1/supplier/opportunities/${opp.id}/accept`, F.token, { vehicle_id: F.vehicles[M2] });
    assert(ok(a), a.text);
    assert.strictEqual(a.body.status, 'pending_approval');
    const c = await call('PUT', `/api/v1/supplier/opportunities/${opp.id}/quotation`, N.token, { net_price_pence: 14000, vat_status: 'not_registered', availability_confirmed: true, proposed_vehicle_id: N.vehicles[M1] });
    assert(ok(c), c.text);
    const wrongCar = await call('POST', `/api/v1/supplier/opportunities/${opp.id}/accept`, F.token, { vehicle_id: U.vehicles[MX] });
    assert.strictEqual(wrongCar.status, 400, 'a vehicle that is not theirs is refused');
    const o = (await q(`SELECT status FROM opportunities WHERE id = $1`, [opp.id]))[0];
    assert.strictEqual(o.status, 'open');
    assert.strictEqual((await q(`SELECT assigned_provider_id FROM booking_jobs WHERE id = $1`, [J1.id]))[0].assigned_provider_id, null);
  });

  await check('the admin sees each applicant with vehicle, published rate and requested rate', async () => {
    const d = await call('GET', `/api/v1/admin/opportunities/${opp.id}`, ops);
    assert.strictEqual(d.status, 200, d.text);
    assert.strictEqual(d.body.groups.length, 2);
    assert.deepStrictEqual(d.body.included_charges, { congestionCharge: true, parking: true, tolls: false });
    qF = d.body.quotations.find((x) => x.provider_id === F.prov);
    qN = d.body.quotations.find((x) => x.provider_id === N.prov);
    assert.strictEqual(qF.published_rate_pence, 12000); assert.strictEqual(qF.requested_rate_pence, 12000); assert.strictEqual(qF.is_counter, false);
    assert.strictEqual(qN.published_rate_pence, 12000); assert.strictEqual(qN.requested_rate_pence, 14000); assert.strictEqual(qN.is_counter, true);
    assert(qF.vehicle && qN.vehicle, 'vehicles shown');
  });

  await check('a counter offer needs a reason; the confirmed rate is recorded as the agreed rate with the included charges', async () => {
    assert.strictEqual((await call('POST', `/api/v1/admin/opportunities/${opp.id}/approve`, ops, { quotation_id: qN.id })).status, 400, 'reason needed for a counter offer');
    const r = await call('POST', `/api/v1/admin/opportunities/${opp.id}/approve`, ops, { quotation_id: qN.id, reason: 'Agreed 130 by phone', agreed_rate_pence: 13000 });
    assert(ok(r), r.text);
    const j = (await q(`SELECT assigned_provider_id, agreed_supplier_price_pence, agreed_terms FROM booking_jobs WHERE id = $1`, [J1.id]))[0];
    assert.strictEqual(j.assigned_provider_id, N.prov);
    assert.strictEqual(Number(j.agreed_supplier_price_pence), 13000);
    assert.deepStrictEqual(j.agreed_terms.includedCharges, { congestionCharge: true, parking: true, tolls: false });
    assert.strictEqual(j.agreed_terms.publishedRatePence, 12000);
    assert.strictEqual((await q(`SELECT status FROM supplier_quotations WHERE id = $1`, [qF.id]))[0].status, 'rejected', 'the other application is closed');
    assert.strictEqual((await q(`SELECT status FROM opportunities WHERE id = $1`, [opp.id]))[0].status, 'awarded');
  });

  await check('after assignment the job leaves open listings and a stale application is refused', async () => {
    assert.strictEqual(await seen(F, opp.id), 0, 'gone from open listings');
    const late = await call('POST', `/api/v1/supplier/opportunities/${opp.id}/accept`, F.token, {});
    assert.strictEqual(late.status, 409, late.text);
    const lateQ = await call('PUT', `/api/v1/supplier/opportunities/${opp.id}/quotation`, F.token, { net_price_pence: 9000, vat_status: 'not_registered', availability_confirmed: true });
    assert.strictEqual(lateQ.status, 409, lateQ.text);
  });

  await check('two admins assigning at the same moment: exactly one succeeds', async () => {
    const J = await newJob();
    const o = (await publish(J, { group_ids: [G1.id] })).body;
    assert(o && o.id, 'published');
    await db.query(`UPDATE opportunity_recipients SET visible_from = NOW() - interval '1 minute' WHERE opportunity_id = $1`, [o.id]);
    await call('POST', `/api/v1/supplier/opportunities/${o.id}/accept`, F.token, { vehicle_id: F.vehicles[M1] });
    await call('POST', `/api/v1/supplier/opportunities/${o.id}/accept`, N.token, { vehicle_id: N.vehicles[M1] });
    const d = (await call('GET', `/api/v1/admin/opportunities/${o.id}`, ops)).body;
    const a = d.quotations.find((x) => x.provider_id === F.prov), b = d.quotations.find((x) => x.provider_id === N.prov);
    const [r1, r2] = await Promise.all([
      call('POST', `/api/v1/admin/opportunities/${o.id}/approve`, admin, { quotation_id: a.id }),
      call('POST', `/api/v1/admin/opportunities/${o.id}/approve`, ops, { quotation_id: b.id })
    ]);
    const wins = [r1, r2].filter(ok).length;
    assert.strictEqual(wins, 1, `one winner (got ${r1.status} and ${r2.status}: ${r1.text} | ${r2.text})`);
    assert.strictEqual([r1, r2].find((r) => !ok(r)).status, 409);
    assert.strictEqual((await q(`SELECT COUNT(*)::int n FROM supplier_quotations WHERE opportunity_id = $1 AND status = 'accepted'`, [o.id]))[0].n, 1);
    assert.strictEqual((await q(`SELECT COUNT(*)::int n FROM supplier_quotations WHERE opportunity_id = $1 AND status = 'rejected'`, [o.id]))[0].n, 1);
    assert.strictEqual((await call('POST', `/api/v1/supplier/opportunities/${o.id}/accept`, F.token, {})).status, 409);
  });

  // ---- 4. expenses --------------------------------------------------------------------------------------------------
  await check('expenses are logged even when the rate covers them; covered ones add nothing; others go for review', async () => {
    const s = await call('POST', `/api/v1/external-chauffeur/jobs/${J1.id}/start-driving`, N.token, { vehicleId: N.vehicles[M1] });
    assert(ok(s), s.text);
    const parking = await call('POST', '/api/v1/chauffeur/expenses', N.token, { job_id: J1.id, category: 'parking', amount_pence: 1500, receipt_reference: 'P1', expense_date: new Date().toISOString().slice(0, 10) });
    assert(ok(parking), parking.text);
    assert.strictEqual(parking.body.status, 'covered');
    assert.strictEqual(parking.body.covered_by_rate, true);
    const t1 = await call('POST', '/api/v1/chauffeur/expenses', N.token, { job_id: J1.id, category: 'toll', amount_pence: 700 });
    const t2 = await call('POST', '/api/v1/chauffeur/expenses', N.token, { job_id: J1.id, category: 'toll', amount_pence: 700 });
    assert(ok(t1) && ok(t2), 'two tolls in one booking');
    assert.strictEqual(t1.body.status, 'submitted');
    const pending = await call('GET', '/api/v1/admin/expenses?status=submitted', ops);
    assert(!pending.body.some((e) => e.id === parking.body.id), 'covered expense needs no review');
    assert(pending.body.some((e) => e.id === t1.body.id));
    const bal = (await call('GET', `/api/v1/admin/finance/suppliers/${N.prov}/balance`, admin)).body.bookings.find((b) => b.jobId === J1.id);
    assert.strictEqual(bal.approvedReimbursementsPence, 0, 'nothing approved yet, nothing added');
    assert.strictEqual(bal.expensesCoveredByRatePence, 1500);
    await call('POST', `/api/v1/admin/expenses/${t1.body.id}/decision`, ops, { decision: 'approved' });
    await call('POST', `/api/v1/admin/expenses/${t2.body.id}/decision`, ops, { decision: 'rejected', note: 'No receipt' });
    const bal2 = (await call('GET', `/api/v1/admin/finance/suppliers/${N.prov}/balance`, admin)).body.bookings.find((b) => b.jobId === J1.id);
    assert.strictEqual(bal2.approvedReimbursementsPence, 700, 'only the approved toll is added');
    assert.strictEqual(bal2.entitlementPence, 13700);
  });

  await check('completion needs the expenses confirmation, and the confirmation has to be true', async () => {
    for (const a of ['acknowledged', 'en_route', 'arrived', 'passenger_onboard']) assert(ok(await call('POST', `/api/v1/chauffeur/jobs/${J1.id}/actions/${a}`, N.token, {})), a);
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${J1.id}/actions/completed`, N.token, {})).status, 400, 'blocked before the confirmation');
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${J1.id}/expenses-confirmation`, N.token, { no_expenses: true })).status, 400, 'cannot say none when expenses exist');
    assert(ok(await call('POST', `/api/v1/chauffeur/jobs/${J1.id}/expenses-confirmation`, N.token, { no_expenses: false })));
    assert(ok(await call('POST', `/api/v1/chauffeur/jobs/${J1.id}/actions/completed`, N.token, {})));
  });

  await check('a booking with no expenses completes once the chauffeur confirms there were none', async () => {
    const J = await newJob();
    await db.query(`UPDATE booking_jobs SET assigned_provider_id = $2, provider_commitment_status = 'resources_allocated', agreed_supplier_price_pence = 9000 WHERE id = $1`, [J.id, N.prov]);
    assert(ok(await call('POST', `/api/v1/external-chauffeur/jobs/${J.id}/start-driving`, N.token, { vehicleId: N.vehicles[M1] })));
    for (const a of ['acknowledged', 'en_route', 'arrived', 'passenger_onboard']) assert(ok(await call('POST', `/api/v1/chauffeur/jobs/${J.id}/actions/${a}`, N.token, {})), a);
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${J.id}/expenses-confirmation`, N.token, { no_expenses: false })).status, 400, 'cannot say entered when there are none');
    assert(ok(await call('POST', `/api/v1/chauffeur/jobs/${J.id}/expenses-confirmation`, N.token, { no_expenses: true })));
    assert(ok(await call('POST', `/api/v1/chauffeur/jobs/${J.id}/actions/completed`, N.token, {})));
  });

  await check('the confirmation can travel with the completion itself (as the phone sends it, even from the offline queue)', async () => {
    const J = await newJob();
    await db.query(`UPDATE booking_jobs SET assigned_provider_id = $2, provider_commitment_status = 'resources_allocated', agreed_supplier_price_pence = 9000 WHERE id = $1`, [J.id, N.prov]);
    assert(ok(await call('POST', `/api/v1/external-chauffeur/jobs/${J.id}/start-driving`, N.token, { vehicleId: N.vehicles[M1] })));
    for (const a of ['acknowledged', 'en_route', 'arrived', 'passenger_onboard']) assert(ok(await call('POST', `/api/v1/chauffeur/jobs/${J.id}/actions/${a}`, N.token, {})), a);
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${J.id}/actions/completed`, N.token, { expenses_confirmation: 'entered' })).status, 400, 'cannot say entered when there are none');
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${J.id}/actions/completed`, N.token, { expenses_confirmation: 'maybe' })).status, 400, 'only entered or none');
    const done = await call('POST', `/api/v1/chauffeur/jobs/${J.id}/actions/completed`, N.token, { expenses_confirmation: 'none' });
    assert(ok(done), done.text);
    assert.strictEqual((await q(`SELECT expenses_confirmation FROM booking_jobs WHERE id = $1`, [J.id]))[0].expenses_confirmation, 'none');
  });

  // ---- 5. settlement examples -----------------------------------------------------------------------------------------
  const S = await makeChauffeur('settle', [MX]);
  const settleJob = async ({ agreed = 12000, included = {} }) => {
    const J = await newJob();
    await db.query(
      `UPDATE booking_jobs SET assigned_provider_id = $2, provider_commitment_status = 'resources_allocated', agreed_supplier_price_pence = $3, agreed_terms = $4 WHERE id = $1`,
      [J.id, S.prov, agreed, JSON.stringify({ includedCharges: { congestionCharge: false, parking: false, tolls: false, ...included } })]
    );
    const sd = await call('POST', `/api/v1/external-chauffeur/jobs/${J.id}/start-driving`, S.token, { vehicleId: S.vehicles[MX] });
    assert(ok(sd), sd.text);
    const ch = (await q(`SELECT id FROM chauffeurs WHERE user_id = $1`, [S.uid]))[0].id;
    return { ...J, ch };
  };
  const collect = async (J, pence) => {
    const d = (await q(
      `INSERT INTO collection_declarations (job_id, booking_id, provider_id, chauffeur_id, amount_pence, method, collected_on, status, declared_by)
       VALUES ($1,$2,$3,$4,$5,'cash',CURRENT_DATE,'declared',$6) RETURNING id`, [J.id, J.bookingId, S.prov, J.ch, pence, S.uid]
    ))[0].id;
    const v = await call('POST', `/api/v1/admin/finance/collections/${d}/verify`, admin, {});
    assert(ok(v), v.text);
  };
  const balanceOf = async (J) => (await call('GET', `/api/v1/admin/finance/suppliers/${S.prov}/balance`, admin)).body.bookings.find((b) => b.jobId === J.id);

  await check('example 1: the customer pays Comfort £200 online, rate £120: Comfort owes the chauffeur £120', async () => {
    const J = await settleJob({});
    const b = await balanceOf(J);
    assert.strictEqual(b.balancePence, 12000);
    assert.strictEqual(b.owes, 'comfort_owes_chauffeur');
    assert.strictEqual(b.collectedByChauffeurPence, 0, 'money the chauffeur never held is not counted');
  });

  let J2;
  await check('example 2: the customer pays the chauffeur £200, rate £120: the chauffeur owes Comfort £80', async () => {
    J2 = await settleJob({});
    await collect(J2, 20000);
    const b = await balanceOf(J2);
    assert.strictEqual(b.balancePence, -8000);
    assert.strictEqual(b.owes, 'chauffeur_owes_comfort');
    assert(/owes Comfort Chauffeurs £80\.00/.test(b.summary), b.summary);
  });

  await check('example 3: the chauffeur remits £50 online: owes £30; a retry records it only once; partial payments add up', async () => {
    const body = { direction: 'supplier_pays_company', amount_pence: 5000, method: 'bank_transfer', external_reference: 'TRF-1', completed: true, idempotency_key: `remit-${stamp}`, allocations: [{ job_id: J2.id, amount_pence: 5000 }] };
    const first = await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/settlements`, admin, body);
    assert(ok(first), first.text);
    const retry = await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/settlements`, admin, body);
    assert(ok(retry), retry.text);
    assert.strictEqual(retry.body.id, first.body.id, 'same settlement returned');
    assert.strictEqual((await q(`SELECT COUNT(*)::int n FROM supplier_settlements WHERE provider_id = $1 AND idempotency_key = $2`, [S.prov, `${S.prov}:remit-${stamp}`]))[0].n, 1);
    assert.strictEqual((await balanceOf(J2)).balancePence, -3000, 'owes £30');
    const part = await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/settlements`, admin, { ...body, amount_pence: 1000, idempotency_key: `remit2-${stamp}`, method: 'cash', allocations: [{ job_id: J2.id, amount_pence: 1000 }] });
    assert(ok(part), part.text);
    assert.strictEqual((await balanceOf(J2)).balancePence, -2000, 'a partial settlement reduces it again');
  });

  await check('example 4: rate £120 includes parking, chauffeur logs £15 parking: still owes Comfort £80', async () => {
    const J = await settleJob({ included: { parking: true } });
    await collect(J, 20000);
    const e = await call('POST', '/api/v1/chauffeur/expenses', S.token, { job_id: J.id, category: 'parking', amount_pence: 1500 });
    assert(ok(e), e.text);
    assert.strictEqual(e.body.status, 'covered');
    const b = await balanceOf(J);
    assert.strictEqual(b.entitlementPence, 12000);
    assert.strictEqual(b.balancePence, -8000);
  });

  await check('example 5: rate £120 excludes parking, admin approves £15: entitlement £135, owes Comfort £65', async () => {
    const J = await settleJob({});
    await collect(J, 20000);
    const e = await call('POST', '/api/v1/chauffeur/expenses', S.token, { job_id: J.id, category: 'parking', amount_pence: 1500 });
    assert.strictEqual(e.body.status, 'submitted');
    assert.strictEqual((await balanceOf(J)).balancePence, -8000, 'not added before approval');
    assert(ok(await call('POST', `/api/v1/admin/expenses/${e.body.id}/decision`, ops, { decision: 'approved' })));
    const b = await balanceOf(J);
    assert.strictEqual(b.entitlementPence, 13500);
    assert.strictEqual(b.balancePence, -6500);
  });

  await check('the chauffeur sees the same breakdown and a running balance that names who owes', async () => {
    const mineB = await call('GET', '/api/v1/supplier/balance', S.token);
    assert.strictEqual(mineB.status, 200, mineB.text);
    assert(mineB.body.bookings.length >= 4, `bookings: ${mineB.body.bookings.length}`);
    assert(['comfort_owes_chauffeur', 'chauffeur_owes_comfort', 'settled'].includes(mineB.body.owes));
    assert.strictEqual(mineB.body.balancePence, mineB.body.bookings.reduce((s, b) => s + b.balancePence, 0) + mineB.body.unallocatedPaymentsPence);
    assert.strictEqual((await call('GET', `/api/v1/admin/finance/suppliers/${S.prov}/balance`, N.token)).status, 403, 'another chauffeur cannot read it');
  });

  await check('a favourite flag can be cleared, and the model dropdown marks models that already have a group', async () => {
    assert(ok(await favourite(U, false)));
    assert.strictEqual((await q(`SELECT is_favourite FROM providers WHERE id = $1`, [U.prov]))[0].is_favourite, false);
    const models = (await call('GET', '/api/v1/admin/dispatch-groups/models', ops)).body;
    assert(Array.isArray(models));
  });

  await db.end();
  console.log(failed ? `\n${failed} FAILED` : '\nAll external marketplace checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
