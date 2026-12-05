/**
 * Live tracking: the assigned chauffeur's phone reports positions during a journey; the booking's customer and staff can see the latest one;
 * nobody else can, and nothing is shown or accepted outside an active journey.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/live_tracking.test.js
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
  const B = await makeFreelancer('b', { docs: true });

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
  const J1 = await award(A.prov), J2 = await award(B.prov);
  const cust = async (tag) => {
    const email = `trk.${tag}.${stamp}@example.test`;
    const reg = await call('POST', '/api/v1/auth/register', null, { email, password: PW, fullName: `Customer ${tag}` });
    assert([200, 201].includes(reg.status), reg.text);
    return { uid: reg.body.user.id, token: (await call('POST', '/api/v1/auth/login', null, { email, password: PW })).body.token };
  };
  const C1 = await cust('one'), C2 = await cust('two');
  await db.query(`UPDATE bookings SET customer_user_id = $1 WHERE id = (SELECT booking_id FROM booking_jobs WHERE id = $2)`, [C1.uid, J1.job]);
  const step = (token, job, action) => call('POST', `/api/v1/chauffeur/jobs/${job}/actions/${action}`, token, { client_event_id: crypto.randomUUID() });
  const ping = (token, job, body) => call('POST', `/api/v1/chauffeur/jobs/${job}/location`, token, body);
  const track = (token, job) => call('GET', `/api/v1/tracking/jobs/${job}`, token);

  await check('the chauffeur drives the job and accepts it', async () => {
    const r = await call('POST', `/api/v1/external-chauffeur/jobs/${J1.job}/start-driving`, A.token, { vehicleId: A.veh });
    assert([200, 201].includes(r.status), r.text);
    assert([200, 201].includes((await step(A.token, J1.job, 'acknowledged')).status), 'accepted');
  });

  await check('before the journey is under way: no position is accepted and the customer sees nothing live', async () => {
    assert.strictEqual((await ping(A.token, J1.job, { lat: 51.5, lng: -0.12 })).status, 409);
    const t = await track(C1.token, J1.job);
    assert.strictEqual(t.status, 200, t.text);
    assert.strictEqual(t.body.available, false);
  });

  await check('on the way: positions are accepted, rate limited, and validated', async () => {
    assert([200, 201].includes((await step(A.token, J1.job, 'en_route')).status), 'on my way');
    const a = await ping(A.token, J1.job, { lat: 51.5007, lng: -0.1246, accuracy_m: 12, speed_mps: 8.5, heading_deg: 90 });
    assert([200, 201].includes(a.status), a.text);
    assert.strictEqual((await ping(A.token, J1.job, { lat: 51.5008, lng: -0.1247 })).status, 429, 'sent again straight away');
    assert.strictEqual((await ping(A.token, J1.job, { lat: 120, lng: 0 })).status, 400, 'latitude out of range');
    assert.strictEqual((await ping(A.token, J1.job, { lat: 'x', lng: 0 })).status, 400, 'not a number');
  });

  await check('the customer sees the latest position without learning who the chauffeur is', async () => {
    const t = await track(C1.token, J1.job);
    assert.strictEqual(t.status, 200, t.text);
    assert.strictEqual(t.body.available, true);
    assert(Math.abs(t.body.position.lat - 51.5007) < 1e-6 && Math.abs(t.body.position.lng + 0.1246) < 1e-6, t.text);
    assert.strictEqual(t.body.stale, false);
    assert(!/Freelancer|fl\.a|callsign|phone|email/i.test(t.text), 'no chauffeur identity in the response');
  });

  await check('only the customer of the booking and staff can look; everyone else gets not found', async () => {
    assert.strictEqual((await track(C2.token, J1.job)).status, 404, 'another customer');
    assert.strictEqual((await track(A.token, J1.job)).status, 404, 'a chauffeur is not the customer of the booking');
    assert.strictEqual((await track(null, J1.job)).status, 401);
    assert.strictEqual((await track(ops, J1.job)).status, 200, 'staff');
    assert.strictEqual((await track(C1.token, 'not-an-id')).status, 400);
  });

  await check('another chauffeur cannot report a position for this job', async () => {
    assert.strictEqual((await ping(B.token, J1.job, { lat: 51.4, lng: -0.1 })).status, 404);
    assert.strictEqual((await ping(B.token, J2.job, { lat: 51.4, lng: -0.1 })).status, 404, 'not even started by them');
  });

  await check('an old position is marked stale', async () => {
    await db.query(`UPDATE job_location_pings SET recorded_at = NOW() - interval '10 minutes' WHERE job_id = $1`, [J1.job]);
    const t = await track(C1.token, J1.job);
    assert.strictEqual(t.body.stale, true);
    assert(t.body.ageSeconds >= 600);
  });

  await check('once the passenger is on board, positions still flow; after completion nothing is shown', async () => {
    await new Promise((r) => setTimeout(r, 5200));
    assert.strictEqual((await step(A.token, J1.job, 'arrived')).status < 300, true, 'arrived');
    assert.strictEqual((await step(A.token, J1.job, 'passenger_onboard')).status < 300, true, 'on board');
    assert([200, 201].includes((await ping(A.token, J1.job, { lat: 51.51, lng: -0.13 })).status));
    await db.query(`UPDATE booking_jobs SET service_status = 'completed' WHERE id = $1`, [J1.job]);
    const t = await track(C1.token, J1.job);
    assert.strictEqual(t.body.available, false);
    assert.strictEqual((await ping(A.token, J1.job, { lat: 51.5, lng: -0.1 })).status, 409);
  });

  await check('retention erases positions older than the privacy setting', async () => {
    const admin = (await call('POST', '/api/v1/auth/login', null, { email: 'admin@comfortchauffeur.com', password: 'ComfortChauffeur2026!' })).body.token;
    await db.query(`UPDATE job_location_pings SET recorded_at = NOW() - interval '400 days' WHERE job_id = $1`, [J1.job]);
    const r = await call('POST', '/api/v1/admin/reports/privacy/retention/run', admin, {});
    assert([200, 201].includes(r.status), r.text);
    assert.strictEqual((await q(`SELECT COUNT(*)::int n FROM job_location_pings WHERE job_id = $1`, [J1.job]))[0].n, 0, 'old positions are gone');
  });

  await db.end();
  if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
  console.log('\nAll live tracking checks passed.');
})().catch((e) => { console.error(e); process.exit(1); });
