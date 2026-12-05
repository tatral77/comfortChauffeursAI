/**
 * Per-vehicle fares at booking (VAT on its own line, payment link) and the charges added after the trip:
 * chauffeur start and end mileage, extra time and extra miles on an hourly booking, parking and tolls, office approval,
 * the balance, and payment of the later charges.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/trip_charges.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');

async function call(method, path, body, token) {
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
const login = async (email) => (await call('POST', '/api/v1/auth/login', { email, password: 'ComfortChauffeur2026!' })).body.token;

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const admin = await login('admin@comfortchauffeur.com');
  const slug = 'mercedes-benz-s-class-580-e';
  const stamp = crypto.randomBytes(3).toString('hex');
  const email = `trip.${stamp}@example.test`;
  const start = new Date(Date.now() + (500 + Math.floor(Math.random() * 300)) * 86400000);
  start.setUTCHours(9, 0, 0, 0);
  const booking = (over = {}) => ({
    vehicleSlug: slug, serviceType: 'hourly-hire', hourlyHours: H, pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + H * 3600000).toISOString(),
    pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'As directed, Central London', passengers: 1, largeSuitcases: 0, cabinBags: 1,
    bookerName: 'Trip Test', bookerEmail: email, bookerPhone: '+44 7700 900444', isPassengerBooker: true, termsAccepted: true, ...over
  });

  // The S-Class rate in force: £75 an hour, £3.50 a mile (set in the migration from the fare guide).
  const rate = (await db.query(`SELECT vr.* FROM vehicle_rates vr JOIN vehicles v ON v.id = vr.vehicle_id WHERE v.slug = $1 AND vr.effective_from <= CURRENT_DATE ORDER BY vr.effective_from DESC, vr.created_at DESC LIMIT 1`, [slug])).rows[0];
  assert.ok(rate && rate.per_mile_pence > 0, 'the vehicle has per-mile and hourly rates');
  const hourly = rate.hourly_rate_pence, perMile = rate.per_mile_pence;
  const H = (await db.query('SELECT published_min_hours FROM vehicles WHERE slug = $1', [slug])).rows[0].published_min_hours || 3;
  const MPH = rate.included_miles_per_hour || 10;
  const vat = (n) => Math.round(n * 0.2);

  let ref, bookingId, token, jobId;

  await check('quote: a minimum-hours hire is hours x hourly rate, with VAT on its own line', async () => {
    const q = await call('POST', '/api/v1/places/quote', { vehicleSlug: slug, serviceType: 'hourly-hire', hours: H });
    assert.strictEqual(q.status, 201, q.text);
    assert.strictEqual(q.body.available, true);
    assert.strictEqual(q.body.netPence, hourly * H);
    assert.strictEqual(q.body.vatPence, vat(hourly * H));
    assert.strictEqual(q.body.totalPence, hourly * H + vat(hourly * H));
    assert.strictEqual(q.body.includedMiles, MPH * H);
    assert.ok(q.body.laterCharges && q.body.laterCharges.waitingFreeMinutes === rate.waiting_free_minutes);
  });

  await check('quote: two hours is lifted to the vehicle minimum', async () => {
    const q = await call('POST', '/api/v1/places/quote', { vehicleSlug: slug, serviceType: 'hourly-hire', hours: 2 });
    assert.strictEqual(q.body.netPence, hourly * H);
  });

  await check('a booking stores its fare and returns a payment link for it', async () => {
    const r = await call('POST', '/api/v1/booking-requests', booking());
    assert.strictEqual(r.status, 201, r.text);
    ref = r.body.reference;
    assert.strictEqual(r.body.fare.netPence, hourly * H);
    assert.strictEqual(r.body.fare.vatPence, vat(hourly * H));
    assert.strictEqual(r.body.fare.totalPence, hourly * H + vat(hourly * H));
    assert.ok(r.body.paymentToken, 'a payment link is returned');
    token = r.body.paymentToken;
    const row = (await db.query(`SELECT id, fare_net_pence, fare_vat_pence, fare_total_pence FROM bookings WHERE public_reference = $1`, [ref])).rows[0];
    bookingId = row.id;
    assert.strictEqual(row.fare_total_pence, r.body.fare.totalPence);
    jobId = (await db.query(`SELECT id FROM booking_jobs WHERE booking_id = $1`, [bookingId])).rows[0].id;
  });

  await check('the payment page asks for exactly the fare', async () => {
    const v = await call('GET', `/api/v1/pay/links/${token}`);
    assert.strictEqual(v.status, 200, v.text);
    assert.strictEqual(v.body.amountPence, hourly * H + vat(hourly * H));
  });

  await check('paying the link settles the booking', async () => {
    const p = await call('POST', `/api/v1/pay/links/${token}/sandbox-complete`);
    assert.ok(p.status === 200 || p.status === 201, p.text);
    const row = (await db.query(`SELECT payment_status, balance_due_pence, total_paid_pence FROM bookings WHERE id = $1`, [bookingId])).rows[0];
    assert.strictEqual(row.payment_status, 'paid');
    assert.strictEqual(row.balance_due_pence, 0);
    assert.strictEqual(row.total_paid_pence, hourly * H + vat(hourly * H));
  });

  await check('a return journey needs a return date after the pickup', async () => {
    const r = await call('POST', '/api/v1/booking-requests', booking({ serviceType: 'point-to-point', hourlyHours: undefined, returnJourney: true, bookerEmail: `ret.${stamp}@example.test` }));
    assert.strictEqual(r.status, 400, r.text);
    const bad = await call('POST', '/api/v1/booking-requests', booking({ serviceType: 'point-to-point', hourlyHours: undefined, returnJourney: true, returnDateTime: new Date(start.getTime() - 3600000).toISOString(), bookerEmail: `ret.${stamp}@example.test` }));
    assert.strictEqual(bad.status, 400, bad.text);
  });

  // ----- the trip -----
  const ch = (await db.query(`SELECT c.id, c.user_id, p.email FROM chauffeurs c JOIN profiles p ON p.id = c.user_id WHERE p.status = 'active' ORDER BY c.created_at LIMIT 1`)).rows[0];
  const pv = (await db.query(`SELECT id FROM physical_vehicles LIMIT 1`)).rows[0];
  if (!ch || !pv) {
    console.log('SKIP  trip log checks: no chauffeur or physical vehicle in this database');
  } else {
    const chToken = await login(ch.email);
    await db.query(`UPDATE assignments SET status = 'released', released_at = NOW() WHERE chauffeur_id = $1 AND status IN ('assigned', 'acknowledged')`, [ch.id]);
    await db.query(`UPDATE booking_jobs SET assigned_chauffeur_id = $1, assigned_vehicle_id = $2, assigned_status = 'assigned', service_status = 'in_progress' WHERE id = $3`, [ch.id, pv.id, jobId]);
    await db.query(`INSERT INTO assignments (job_id, vehicle_id, chauffeur_id, status) VALUES ($1, $2, $3, 'acknowledged')`, [jobId, pv.id, ch.id]);
    assert.ok(chToken, 'the chauffeur can sign in');

    await check('the chauffeur cannot record an end mileage before a start mileage', async () => {
      const r = await call('POST', `/api/v1/chauffeur/jobs/${jobId}/trip/end`, { end_mileage: 1100 }, chToken);
      assert.strictEqual(r.status, 400, r.text);
    });

    await check('the chauffeur records the start mileage, and repeating it changes nothing', async () => {
      const r = await call('POST', `/api/v1/chauffeur/jobs/${jobId}/trip/start`, { start_mileage: 1000 }, chToken);
      assert.strictEqual(r.status, 201, r.text);
      assert.strictEqual(r.body.startMileage, 1000);
      const again = await call('POST', `/api/v1/chauffeur/jobs/${jobId}/trip/start`, { start_mileage: 1000 }, chToken);
      assert.strictEqual(again.status, 201, again.text);
      const diff = await call('POST', `/api/v1/chauffeur/jobs/${jobId}/trip/start`, { start_mileage: 1005 }, chToken);
      assert.strictEqual(diff.status, 400, 'a different start mileage is a correction for the office');
    });

    await check('the end mileage cannot be lower than the start', async () => {
      const r = await call('POST', `/api/v1/chauffeur/jobs/${jobId}/trip/end`, { end_mileage: 990 }, chToken);
      assert.strictEqual(r.status, 400, r.text);
    });

    await check('ending the trip works out the charges as drafts: two extra hours, ten extra miles, parking and tolls', async () => {
      // The trip ran 5 hours (two beyond the booking) and 60 miles (10 beyond the 50 included in 5 hours).
      await db.query(`UPDATE job_trip_logs SET started_at = NOW() - interval '${H + 2} hours' WHERE job_id = $1`, [jobId]);
      const r = await call('POST', `/api/v1/chauffeur/jobs/${jobId}/trip/end`, { end_mileage: 1000 + MPH * (H + 2) + 10, parking_pence: 1500, toll_pence: 700 }, chToken);
      assert.strictEqual(r.status, 201, r.text);
      assert.strictEqual(r.body.miles, MPH * (H + 2) + 10);
      const rows = (await db.query(`SELECT charge_type, net_pence, vat_pence, total_pence, status FROM booking_charges WHERE booking_id = $1 ORDER BY charge_type`, [bookingId])).rows;
      const by = Object.fromEntries(rows.map((x) => [x.charge_type, x]));
      assert.strictEqual(by.extra_time.net_pence, hourly * 2, 'two extra hours at the hourly rate');
      assert.strictEqual(by.extra_miles.net_pence, perMile * 10, 'ten extra miles at the per-mile rate');
      assert.strictEqual(by.extra_time.vat_pence, vat(hourly * 2));
      assert.strictEqual(by.parking.net_pence, 1500);
      assert.strictEqual(by.parking.vat_pence, 0, 'parking is passed on at cost, no VAT by default');
      assert.strictEqual(by.toll.net_pence, 700);
      assert.ok(rows.every((x) => x.status === 'pending'), 'drafts wait for the office');
    });

    await check('drafts are not billed until approved', async () => {
      const o = await call('GET', `/admin/bookings/${bookingId}/trip-charges`, null, admin);
      assert.strictEqual(o.status, 200, o.text);
      assert.strictEqual(o.body.outstandingPence, 0);
    });

    await check('the office changes, waives and approves; the customer then owes the rest', async () => {
      const v = await call('GET', `/admin/bookings/${bookingId}/trip-charges`, null, admin);
      const toll = v.body.charges.find((c) => c.type === 'toll');
      const w = await call('POST', `/admin/trip-charges/${toll.id}/waive`, { reason: 'Goodwill' }, admin);
      assert.strictEqual(w.status, 201, w.text);
      const miles = v.body.charges.find((c) => c.type === 'extra_miles');
      const e = await call('PUT', `/admin/trip-charges/${miles.id}`, { net_pence: perMile * 8 }, admin);
      assert.strictEqual(e.status, 200, e.text);
      const a = await call('POST', `/admin/bookings/${bookingId}/trip-charges/approve`, {}, admin);
      assert.strictEqual(a.status, 201, a.text);
      const expected = (hourly * 2 + vat(hourly * 2)) + (perMile * 8 + vat(perMile * 8)) + 1500;
      assert.strictEqual(a.body.outstandingPence, expected);
      const bk = (await db.query(`SELECT balance_due_pence, payment_status FROM bookings WHERE id = $1`, [bookingId])).rows[0];
      assert.strictEqual(bk.balance_due_pence, expected);
      assert.strictEqual(bk.payment_status, 'part_paid');
    });

    await check('a payment link now asks for the balance only, and paying it settles the charges', async () => {
      const l = await call('POST', '/admin/payments/links', { booking_id: bookingId }, admin);
      assert.ok(l.status === 200 || l.status === 201, l.text);
      const v = await call('GET', `/api/v1/pay/links/${l.body.token}`);
      const expected = (hourly * 2 + vat(hourly * 2)) + (perMile * 8 + vat(perMile * 8)) + 1500;
      assert.strictEqual(v.body.amountPence, expected);
      const p = await call('POST', `/api/v1/pay/links/${l.body.token}/sandbox-complete`);
      assert.ok(p.status === 200 || p.status === 201, p.text);
      const bk = (await db.query(`SELECT balance_due_pence, payment_status FROM bookings WHERE id = $1`, [bookingId])).rows[0];
      assert.strictEqual(bk.balance_due_pence, 0);
      assert.strictEqual(bk.payment_status, 'paid');
      const st = (await db.query(`SELECT charge_type, status FROM booking_charges WHERE booking_id = $1`, [bookingId])).rows;
      assert.ok(st.filter((c) => c.charge_type !== 'toll').every((c) => c.status === 'paid'));
      assert.strictEqual(st.find((c) => c.charge_type === 'toll').status, 'waived');
    });

    await check('another chauffeur cannot record mileage on this job', async () => {
      const other = await login('customer1@example.com');
      const r = await call('POST', `/api/v1/chauffeur/jobs/${jobId}/trip/start`, { start_mileage: 1 }, other);
      assert.ok(r.status === 403 || r.status === 401, `status ${r.status}`);
    });
  }

  await db.end();
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll trip charge checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
