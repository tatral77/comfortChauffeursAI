/**
 * Adding a vehicle to a booking: the extra fare is worked out from the vehicle's rates, added to what is owed, a payment link for the
 * whole unpaid amount is emailed, and paying it creates one receipt and settles the booking.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/extra_vehicle.test.js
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
  const ops = await login('operations@comfortchauffeur.com');
  const stamp = crypto.randomBytes(3).toString('hex');
  const start = new Date(Date.now() + (500 + Math.floor(Math.random() * 300)) * 86400000);
  start.setUTCHours(10, 0, 0, 0);
  const email = `extra.${stamp}@example.test`;
  const made = await call('POST', '/api/v1/booking-requests', {
    vehicleSlug: 'mercedes-benz-e-class', serviceType: 'hourly-hire', hourlyHours: 6, pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 6 * 3600000).toISOString(),
    pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'As directed', passengers: 2, largeSuitcases: 0, cabinBags: 0,
    bookerName: 'Extra Vehicle Test', bookerEmail: email, bookerPhone: '+44 7700 900444', isPassengerBooker: true, termsAccepted: true
  });
  assert.ok([200, 201].includes(made.status), `booking created (${made.status} ${made.text})`);
  const ref = made.body.reference;
  const id = (await db.query(`SELECT id FROM bookings WHERE public_reference = $1`, [ref])).rows[0].id;
  const firstFare = made.body.fare.totalPence;
  assert.ok(firstFare > 0, 'the first vehicle has a fare');

  let added;
  await check('preview shows the extra fare and the total to pay without adding anything', async () => {
    const r = await call('POST', `/admin/bookings/${id}/jobs`, { vehicle_slug: 'mercedes-benz-s-class-580-e', passengers: 2, child_seats: 1, preview: true, reason: 'Second car' }, ops);
    assert.strictEqual(r.status, 201, r.text);
    assert.ok(r.body.fare.totalPence > 0, 'a fare is worked out');
    assert.strictEqual(r.body.totalToPayPence, r.body.alreadyOwedPence + r.body.fare.totalPence);
    assert.strictEqual(Number((await db.query(`SELECT COUNT(*) AS n FROM booking_jobs WHERE booking_id = $1`, [id])).rows[0].n), 1);
  });
  await check('adding the vehicle adds its fare to what is owed, including the unpaid first fare', async () => {
    const r = await call('POST', `/admin/bookings/${id}/jobs`, { vehicle_slug: 'mercedes-benz-s-class-580-e', passengers: 2, large_suitcases: 1, child_seats: 1, reason: 'Second car', send_payment_link: true }, ops);
    assert.strictEqual(r.status, 201, r.text);
    added = r.body;
    assert.ok(added.farePence > 0);
    assert.strictEqual(added.outstandingPence, firstFare + added.farePence, 'one amount covers the first and the extra vehicle');
    const job = (await db.query(`SELECT child_seats, large_suitcases FROM booking_jobs WHERE id = $1`, [added.jobId])).rows[0];
    assert.strictEqual(job.child_seats, 1);
    assert.strictEqual(job.large_suitcases, 1);
    assert.ok(added.paymentToken, 'a payment link was created');
  });
  await check('the customer is emailed the payment link', async () => {
    const m = (await db.query(`SELECT subject, payload FROM email_outbox WHERE recipient = $1 AND template = 'payment_link' ORDER BY created_at DESC LIMIT 1`, [email])).rows[0];
    assert.ok(m, 'email queued');
    assert.ok(String(m.payload.rawContent).includes(added.paymentToken));
  });
  await check('paying the link settles everything and emails one receipt for the full amount', async () => {
    const r = await call('POST', `/api/v1/pay/links/${added.paymentToken}/sandbox-complete`);
    assert.ok([200, 201].includes(r.status), r.text);
    const b = (await db.query(`SELECT total_paid_pence, balance_due_pence, payment_status FROM bookings WHERE id = $1`, [id])).rows[0];
    assert.strictEqual(Number(b.total_paid_pence), added.outstandingPence);
    assert.strictEqual(Number(b.balance_due_pence), 0);
    assert.strictEqual(b.payment_status, 'paid');
    const tx = (await db.query(`SELECT receipt_number FROM payment_transactions WHERE booking_id = $1`, [id])).rows;
    assert.strictEqual(tx.length, 1);
    assert.ok(tx[0].receipt_number.startsWith('RCT-'));
    const rcpt = (await db.query(`SELECT 1 FROM email_outbox WHERE associated_record_id = $1 AND template = 'payment_receipt'`, [id])).rows;
    assert.strictEqual(rcpt.length, 1);
  });
  await check('a customer cannot add a vehicle to someone else\'s booking', async () => {
    const other = await call('POST', '/api/v1/auth/login', { email: 'customer@comfortchauffeur.com', password: 'ComfortChauffeur2026!' });
    if (!other.body?.token) return;
    const r = await call('POST', `/api/v1/customer/bookings/${ref}/vehicles`, { vehicle_slug: 'mercedes-benz-s-class-580-e' }, other.body.token);
    assert.ok([400, 403, 404].includes(r.status), String(r.status));
  });
  await db.end();
  console.log(failed ? `\n${failed} FAILED` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
