/**
 * An independent (external) chauffeur: names the vehicle they will drive on a job they won, runs the ride in the app, claims an expense
 * that staff approve and reimburse, and can hand a job back before it starts.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/external_driving.test.js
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
  const PW = 'Freelance-Pass-9999';
  const ops = (await call('POST', '/api/v1/auth/login', null, { email: 'operations@comfortchauffeur.com', password: 'ComfortChauffeur2026!' })).body.token;

  // a freelance chauffeur account with approved documents and one approved vehicle
  const makeFreelancer = async (tag, { docs }) => {
    const email = `fl.${tag}.${stamp}@example.test`;
    const reg = await call('POST', '/api/v1/auth/register', null, { email, password: PW, fullName: `Freelancer ${tag}` });
    assert([200, 201].includes(reg.status), reg.text);
    const uid = reg.body.user.id;
    const prov = (await q(
      `INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode, status)
       VALUES ('independent_chauffeur', $1, $2, $3, '07700900111', '1 Test St', 'London', 'SW1A 1AA', 'active') RETURNING id`, [`Freelancer ${tag} ${stamp}`, `Freelancer ${tag}`, email]
    ))[0].id;
    await db.query(`INSERT INTO provider_memberships (provider_id, user_id, role, status) VALUES ($1, $2, 'driver', 'active')`, [prov, uid]);
    await db.query(`INSERT INTO role_memberships (user_id, role) VALUES ($1, 'external_chauffeur') ON CONFLICT DO NOTHING`, [uid]);
    if (docs) {
      for (const t of ['phv_driver_licence', 'dvla_licence']) {
        await db.query(
          `INSERT INTO compliance_documents (provider_id, document_type, document_name, file_url, status, expiry_date, uploaded_by) VALUES ($1,$2,$3,'x','approved','2035-01-01',$4)`,
          [prov, t, t, uid]
        );
      }
    }
    const plate = `FL${tag.toUpperCase()}${stamp.toUpperCase()}`.slice(0, 9);
    const veh = (await q(
      `INSERT INTO physical_vehicles (registration_plate, make, model, year, colour, seating_capacity, mot_expiry_date, insurance_expiry_date, phv_licence_expiry_date, phv_licence_number, provider_id)
       VALUES ($1,'Mercedes','E-Class',2024,'Black',3,'2035-01-01','2035-01-01','2035-01-01','PHV9',$2) RETURNING id`, [plate, prov]
    ))[0].id;
    await db.query(`INSERT INTO provider_resource_links (provider_id, vehicle_id, status) VALUES ($1,$2,'approved')`, [prov, veh]);
    const token = (await call('POST', '/api/v1/auth/login', null, { email, password: PW })).body.token;
    assert(token, 'freelancer can sign in');
    return { email, uid, prov, veh, token, plate };
  };
  const A = await makeFreelancer('a', { docs: true });
  const B = await makeFreelancer('b', { docs: false });

  let day = 1100 + Math.floor(Math.random() * 300);
  const award = async (prov) => {
    const start = new Date(Date.now() + day++ * 86400000); start.setUTCHours(10, 0, 0, 0);
    const r = await call('POST', '/api/v1/booking-requests', null, {
      vehicleSlug: 'mercedes-benz-e-class', serviceType: 'hourly-hire', hourlyHours: 6, pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 6 * 3600000).toISOString(),
      pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'As directed', passengers: 2, largeSuitcases: 0, cabinBags: 0,
      bookerName: 'Driving Test', bookerEmail: `drive.${crypto.randomBytes(3).toString('hex')}@example.test`, bookerPhone: '+44 7700 900888', isPassengerBooker: true, termsAccepted: true
    });
    assert([200, 201].includes(r.status), r.text);
    const job = (await q(`SELECT j.id FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id WHERE b.public_reference = $1`, [r.body.reference]))[0].id;
    await db.query(`UPDATE booking_jobs SET assigned_provider_id = $2, provider_commitment_status = 'resources_allocated', agreed_supplier_price_pence = 9000 WHERE id = $1`, [job, prov]);
    await db.query(`INSERT INTO payable_allocations (provider_id, job_id, amount_pence, status) VALUES ($1,$2,9000,'pending_review')`, [prov, job]);
    return { job, reference: r.body.reference };
  };
  const J1 = await award(A.prov), J2 = await award(A.prov), J3 = await award(B.prov);

  await check('without approved licences a freelancer cannot start driving', async () => {
    const r = await call('POST', `/api/v1/external-chauffeur/jobs/${J3.job}/start-driving`, B.token, { vehicleId: B.veh });
    assert.strictEqual(r.status, 400, r.text);
    assert(/documents|licence/i.test(r.text), r.text);
  });

  await check('a freelancer cannot name a vehicle that is not theirs', async () => {
    const r = await call('POST', `/api/v1/external-chauffeur/jobs/${J1.job}/start-driving`, A.token, { vehicleId: B.veh });
    assert.strictEqual(r.status, 400, r.text);
  });

  await check('a freelancer cannot start driving a job awarded to someone else', async () => {
    const r = await call('POST', `/api/v1/external-chauffeur/jobs/${J3.job}/start-driving`, A.token, { vehicleId: A.veh });
    assert.strictEqual(r.status, 404, r.text);
  });

  await check('naming their approved vehicle makes them the driver of the job', async () => {
    const r = await call('POST', `/api/v1/external-chauffeur/jobs/${J1.job}/start-driving`, A.token, { vehicleId: A.veh });
    assert([200, 201].includes(r.status), r.text);
    const ch = (await q(`SELECT engagement, dbs_check_expiry FROM chauffeurs WHERE user_id = $1`, [A.uid]))[0];
    assert.strictEqual(ch.engagement, 'supplier');
    assert.strictEqual(ch.dbs_check_expiry, null);
    const j = (await q(`SELECT assigned_vehicle_id FROM booking_jobs WHERE id = $1`, [J1.job]))[0];
    assert.strictEqual(j.assigned_vehicle_id, A.veh);
  });

  await check('the job shows in their chauffeur jobs and only their own vehicle is offered', async () => {
    const jobs = await call('GET', '/api/v1/chauffeur/jobs', A.token);
    assert.strictEqual(jobs.status, 200, jobs.text);
    assert(jobs.body.some((x) => x.id === J1.job));
    const veh = await call('GET', '/api/v1/chauffeur/vehicles', A.token);
    assert.deepStrictEqual(veh.body.map((v) => v.id), [A.veh]);
  });

  await check('they run the ride: acknowledge, en route, arrived, onboard, complete', async () => {
    for (const action of ['acknowledged', 'en_route', 'arrived', 'passenger_onboard', 'completed']) {
      if (action === 'completed') {
        const blocked = await call('POST', `/api/v1/chauffeur/jobs/${J1.job}/actions/completed`, A.token, {});
        assert.strictEqual(blocked.status, 400, 'completion needs the expenses confirmation');
        assert([200, 201].includes((await call('POST', `/api/v1/chauffeur/jobs/${J1.job}/expenses-confirmation`, A.token, { no_expenses: true })).status));
      }
      const r = await call('POST', `/api/v1/chauffeur/jobs/${J1.job}/actions/${action}`, A.token, {});
      assert([200, 201].includes(r.status), `${action}: ${r.text}`);
    }
    assert.strictEqual((await q(`SELECT service_status FROM booking_jobs WHERE id = $1`, [J1.job]))[0].service_status, 'completed');
  });

  let exp;
  await check('they claim an expense on their own job, but not on someone else\'s', async () => {
    const r = await call('POST', '/api/v1/chauffeur/expenses', A.token, { job_id: J1.job, category: 'parking', amount_pence: 850, receipt_reference: 'P-123' });
    assert([200, 201].includes(r.status), r.text);
    exp = r.body.id;
    const other = await call('POST', '/api/v1/chauffeur/expenses', A.token, { job_id: J3.job, category: 'toll', amount_pence: 500 });
    assert.strictEqual(other.status, 403, other.text);
    const silly = await call('POST', '/api/v1/chauffeur/expenses', A.token, { job_id: J1.job, category: 'toll', amount_pence: -5 });
    assert.strictEqual(silly.status, 400, silly.text);
    const mine = await call('GET', '/api/v1/chauffeur/expenses', A.token);
    assert(mine.body.some((e) => e.id === exp && e.status === 'submitted'));
  });

  await check('staff approve the expense, then mark it reimbursed; a customer-facing role cannot', async () => {
    const list = await call('GET', '/api/v1/admin/expenses?status=submitted', ops);
    assert(list.body.some((e) => e.id === exp), 'staff see it');
    assert.strictEqual((await call('GET', '/api/v1/admin/expenses', A.token)).status, 403);
    assert.strictEqual((await call('POST', `/api/v1/admin/expenses/${exp}/decision`, ops, { decision: 'reimbursed' })).status, 409, 'cannot pay before approving');
    assert([200, 201].includes((await call('POST', `/api/v1/admin/expenses/${exp}/decision`, ops, { decision: 'approved' })).status));
    assert([200, 201].includes((await call('POST', `/api/v1/admin/expenses/${exp}/decision`, ops, { decision: 'reimbursed', reference: 'BACS-77' })).status));
    const row = (await q(`SELECT status, reimbursement_reference FROM approved_expenses WHERE id = $1`, [exp]))[0];
    assert.deepStrictEqual(row, { status: 'reimbursed', reimbursement_reference: 'BACS-77' });
  });

  await check('a rejection needs a reason', async () => {
    const e2 = await call('POST', '/api/v1/chauffeur/expenses', A.token, { job_id: J1.job, category: 'toll', amount_pence: 300 });
    assert.strictEqual((await call('POST', `/api/v1/admin/expenses/${e2.body.id}/decision`, ops, { decision: 'rejected' })).status, 400);
    const ok = await call('POST', `/api/v1/admin/expenses/${e2.body.id}/decision`, ops, { decision: 'rejected', note: 'No receipt' });
    assert([200, 201].includes(ok.status), ok.text);
  });

  await check('a job that has not started can be handed back; it returns to staff and the payable is removed', async () => {
    assert.strictEqual((await call('POST', `/api/v1/external-chauffeur/jobs/${J2.job}/hand-back`, A.token, { reason: 'x' })).status, 400, 'a reason is needed');
    const r = await call('POST', `/api/v1/external-chauffeur/jobs/${J2.job}/hand-back`, A.token, { reason: 'Car in the garage for repair' });
    assert([200, 201].includes(r.status), r.text);
    const j = (await q(`SELECT assigned_provider_id, assigned_status, dispatch_state FROM booking_jobs WHERE id = $1`, [J2.job]))[0];
    assert.strictEqual(j.assigned_provider_id, null);
    assert.strictEqual(j.dispatch_state, 'reassignment_required');
    assert.strictEqual((await q(`SELECT 1 FROM payable_allocations WHERE job_id = $1`, [J2.job])).length, 0);
    assert((await q(`SELECT 1 FROM operational_tasks WHERE reference_id = $1 AND task_type = 'reassignment_required' AND status = 'open'`, [J2.job])).length >= 1, 'staff task raised');
    assert((await q(`SELECT 1 FROM audit_events WHERE entity_id = $1 AND action = 'supplier.handed_back'`, [J2.job])).length === 1);
    // The comparison counts hand-backs from this record, keyed by the supplier.
    assert.strictEqual((await q(`SELECT COUNT(*)::int n FROM audit_events WHERE action = 'supplier.handed_back' AND metadata->>'providerId' = $1::text`, [A.prov]))[0].n, 1, 'hand-back is findable by supplier');
  });

  await check('a finished job cannot be handed back, and nobody can hand back someone else\'s job', async () => {
    assert.strictEqual((await call('POST', `/api/v1/external-chauffeur/jobs/${J1.job}/hand-back`, A.token, { reason: 'Changed my mind' })).status, 409);
    assert.strictEqual((await call('POST', `/api/v1/external-chauffeur/jobs/${J3.job}/hand-back`, A.token, { reason: 'Not mine at all' })).status, 404);
  });

  await db.end();
  console.log(failed ? `\n${failed} FAILED` : '\nAll external chauffeur driving checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
