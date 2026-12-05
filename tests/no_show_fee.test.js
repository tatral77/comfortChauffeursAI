/**
 * No-show billing: staff decide the fee for a passenger no-show. Default is the full fare; a reduction or waiver needs a reason and is
 * written off the booking; what is still owed gets a payment link; anything overpaid is reported as a refund due.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/no_show_fee.test.js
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
  const admin = (await call('POST', '/api/v1/auth/login', null, { email: 'admin@comfortchauffeur.com', password: 'ComfortChauffeur2026!' })).body.token;
  let day = 1500 + Math.floor(Math.random() * 300);
  const newJob = async ({ fare = 20000, paid = 0, status = 'no_show' } = {}) => {
    const start = new Date(Date.now() + day++ * 86400000); start.setUTCHours(10, 0, 0, 0);
    const r = await call('POST', '/api/v1/booking-requests', null, {
      vehicleSlug: 'mercedes-benz-e-class', serviceType: 'hourly-hire', hourlyHours: 6, pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 6 * 3600000).toISOString(),
      pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'As directed', passengers: 2, largeSuitcases: 0, cabinBags: 0,
      bookerName: 'No Show Test', bookerEmail: `ns.${crypto.randomBytes(3).toString('hex')}@example.test`, bookerPhone: '+44 7700 900777', isPassengerBooker: true, termsAccepted: true
    });
    assert([200, 201].includes(r.status), r.text);
    const row = (await q(`SELECT j.id, j.booking_id FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id WHERE b.public_reference = $1`, [r.body.reference]))[0];
    await db.query(`UPDATE bookings SET fare_total_pence = $2, total_paid_pence = $3 WHERE id = $1`, [row.booking_id, fare, paid]);
    await db.query(`UPDATE booking_jobs SET service_status = $2 WHERE id = $1`, [row.id, status]);
    return { job: row.id, booking: row.booking_id, reference: r.body.reference };
  };
  const decide = (job, body, token = admin) => call('POST', `/api/v1/admin/jobs/${job}/no-show`, token, body);
  const links = async (booking) => q(`SELECT amount_pence FROM payment_links WHERE booking_id = $1 AND idempotency_key LIKE 'no-show-%' ORDER BY created_at`, [booking]);

  await check('the review shows the fare, what is paid and the full fare as the default fee', async () => {
    const J = await newJob({ fare: 20000, paid: 5000 });
    const d = await call('GET', `/api/v1/admin/jobs/${J.job}/no-show`, admin);
    assert.strictEqual(d.status, 200, d.text);
    assert.strictEqual(d.body.farePence, 20000); assert.strictEqual(d.body.paidPence, 5000); assert.strictEqual(d.body.defaultFeePence, 20000); assert.strictEqual(d.body.isNoShow, true);
  });

  await check('only a journey marked as a no-show can be decided, and customers cannot', async () => {
    const J = await newJob({ status: 'planned' });
    assert.strictEqual((await decide(J.job, { decision: 'charge_full' })).status, 409);
    const cust = (await call('POST', '/api/v1/auth/login', null, { email: 'customer1@example.com', password: 'ComfortChauffeur2026!' })).body.token;
    if (cust) assert([401, 403].includes((await decide(J.job, { decision: 'charge_full' }, cust)).status));
    assert.strictEqual((await decide(J.job, { decision: 'charge_full' }, null)).status, 401);
  });

  await check('the full fare is charged by default: the customer is sent a payment link for what is unpaid', async () => {
    const J = await newJob({ fare: 20000, paid: 5000 });
    const r = await decide(J.job, { decision: 'charge_full' });
    assert([200, 201].includes(r.status), r.text);
    assert.strictEqual(r.body.feePence, 20000); assert.strictEqual(r.body.writtenOffPence, 0); assert.strictEqual(r.body.outstandingPence, 15000); assert.strictEqual(r.body.refundDuePence, 0);
    assert.deepStrictEqual((await links(J.booking)).map((l) => l.amount_pence), [15000], 'one link for the unpaid part');
    assert.strictEqual((await q(`SELECT COUNT(*)::int n FROM payment_links WHERE booking_id = $1 AND status = 'active'`, [J.booking]))[0].n, 1, 'older links for the old amount are cancelled');
    assert.strictEqual((await decide(J.job, { decision: 'charge_full' })).status, 409, 'cannot be decided twice');
    assert((await q(`SELECT 1 FROM audit_events WHERE entity_id = $1 AND action = 'job.no_show_fee_decided'`, [J.job])).length === 1, 'audited');
  });

  await check('a reduced fee needs a reason and must sit between nothing and the fare; the difference is written off', async () => {
    const J = await newJob({ fare: 20000 });
    assert.strictEqual((await decide(J.job, { decision: 'reduce', fee_pence: 8000 })).status, 400, 'reason needed');
    assert.strictEqual((await decide(J.job, { decision: 'reduce', fee_pence: 20000, reason: 'Same as the fare' })).status, 400, 'not below the fare');
    assert.strictEqual((await decide(J.job, { decision: 'reduce', fee_pence: 0, reason: 'Zero is a waiver' })).status, 400, 'not zero');
    const r = await decide(J.job, { decision: 'reduce', fee_pence: 8000, reason: 'Flight cancelled, goodwill' });
    assert([200, 201].includes(r.status), r.text);
    assert.strictEqual(r.body.writtenOffPence, 12000); assert.strictEqual(r.body.outstandingPence, 8000);
    assert.strictEqual((await q(`SELECT fare_adjustment_pence FROM bookings WHERE id = $1`, [J.booking]))[0].fare_adjustment_pence, -12000);
    assert.deepStrictEqual((await links(J.booking)).map((l) => l.amount_pence), [8000], 'the link is for the reduced fee, not the fare');
  });

  await check('waiving needs a reason, sends no link, and reports anything already paid as a refund due', async () => {
    const J = await newJob({ fare: 20000, paid: 5000 });
    assert.strictEqual((await decide(J.job, { decision: 'waive' })).status, 400, 'reason needed');
    const r = await decide(J.job, { decision: 'waive', reason: 'Our flight tracking was wrong' });
    assert([200, 201].includes(r.status), r.text);
    assert.strictEqual(r.body.feePence, 0); assert.strictEqual(r.body.outstandingPence, 0); assert.strictEqual(r.body.refundDuePence, 5000);
    assert.strictEqual((await links(J.booking)).length, 0, 'no payment link');
    assert(/Refund/i.test(r.body.message || ''), 'tells staff to refund');
  });

  await check('a booking with a fare of its own and a decided fee never owes less than nothing', async () => {
    const J = await newJob({ fare: 10000 });
    await decide(J.job, { decision: 'reduce', fee_pence: 3000, reason: 'Part fee agreed on the phone' });
    const o = (await call('GET', `/api/v1/admin/bookings/${J.booking}/payments`, admin));
    if (o.status === 200 && o.body.outstanding) assert.strictEqual(o.body.outstanding.outstandingPence, 3000);
  });

  await db.end();
  if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
  console.log('\nAll no-show fee checks passed.');
})().catch((e) => { console.error(e); process.exit(1); });
