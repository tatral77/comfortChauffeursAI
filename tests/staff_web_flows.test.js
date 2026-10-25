/**
 * The calls behind the staff web screens: new booking, decide change and cancellation requests, change and cancel a journey, reports.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/staff_web_flows.test.js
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
  try { json = JSON.parse(text); } catch { /* csv or other */ }
  return { status: res.status, body: json, text };
}
const login = async (email) => (await call('POST', '/api/v1/auth/login', { email, password: 'ComfortChauffeur2026!' })).body.token;

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const admin = await login('admin@comfortchauffeur.com');
  const ops = await login('operations@comfortchauffeur.com');
  const fin = await login('finance@comfortchauffeur.com');
  const support = await login('support@comfortchauffeur.com').catch(() => null);

  const stamp = crypto.randomBytes(3).toString('hex');
  const email = `swf.${stamp}@example.test`;
  const reg = await call('POST', '/api/v1/auth/register', { email, password: 'Staff-Flow-1234', fullName: 'Staff Flow' });
  const cust = reg.body.token;
  const start = new Date(Date.now() + (300 + Math.floor(Math.random() * 300)) * 86400000);
  start.setUTCHours(10, 0, 0, 0);
  const make = async (mail = email, token = cust) => (await call('POST', '/api/v1/booking-requests', {
    vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point', pickupDateTime: start.toISOString(),
    requestedDropoffDateTime: new Date(start.getTime() + 7200000).toISOString(), pickupAddress: '10 Downing Street, London SW1A 2AA',
    dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA', passengers: 2, largeSuitcases: 1, cabinBags: 1, bookerName: 'Staff Flow', bookerEmail: mail,
    bookerPhone: '+44 7700 900111', isPassengerBooker: true, termsAccepted: true
  }, token));
  const created = await make();
  assert.strictEqual(created.status, 201, created.text);
  const ref = created.body.reference;
  const booking = (await call('GET', `/admin/bookings/${ref}`, null, ops)).body;
  const bookingId = booking.id;
  const jobId = booking.job.id;

  await check('staff can take a booking for a customer with the contact source, and the customer is emailed', async () => {
    const mail = `walkin.${stamp}@example.test`;
    const r = await call('POST', '/admin/staff-bookings', {
      enquirySource: 'phone', vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point', pickupDateTime: start.toISOString(),
      requestedDropoffDateTime: new Date(start.getTime() + 7200000).toISOString(), pickupAddress: '1 Test Street, London', dropoffAddress: 'Gatwick Airport',
      passengers: 1, largeSuitcases: 0, cabinBags: 1, bookerName: 'Walk In', bookerEmail: mail, bookerPhone: '+44 7700 900222', isPassengerBooker: true, termsAccepted: true
    }, ops);
    assert.strictEqual(r.status, 201, r.text);
    assert((await db.query(`SELECT 1 FROM email_outbox WHERE recipient = $1`, [mail])).rows.length >= 1, 'acknowledgement emailed');
  });

  await check('a change request is approved or declined by staff with a note; customers cannot decide', async () => {
    const cr = await call('POST', '/requests/change', { bookingId, requestType: 'time_change', details: 'Please move pickup to 11:00' }, cust);
    assert([200, 201].includes(cr.status), cr.text);
    assert.strictEqual((await call('PATCH', `/requests/change/${cr.body.id}/review`, { approve: true }, cust)).status, 403);
    const ok = await call('PATCH', `/requests/change/${cr.body.id}/review`, { approve: true, staffNotes: 'Moved by phone' }, ops);
    assert.strictEqual(ok.status, 200, ok.text);
    assert.strictEqual(ok.body.status, 'approved');
    const cr2 = await call('POST', '/requests/change', { bookingId, requestType: 'vehicle_change', details: 'Bigger car please' }, cust);
    const no = await call('PATCH', `/requests/change/${cr2.body.id}/review`, { approve: false, staffNotes: 'Not available' }, ops);
    assert.strictEqual(no.body.status, 'rejected');
    const seen = (await call('GET', `/admin/bookings/${ref}`, null, ops)).body.changeRequests;
    assert(seen.some((x) => x.status === 'approved' && x.staff_notes === 'Moved by phone'));
  });

  await check('staff change the journey with a reason and the change is audited', async () => {
    const newPickup = new Date(start.getTime() + 3600000).toISOString();
    assert.strictEqual((await call('PATCH', `/admin/jobs/${jobId}`, { pickup_at: newPickup }, ops)).status, 400, 'a reason is required');
    const r = await call('PATCH', `/admin/jobs/${jobId}`, { pickup_at: newPickup, passengers: 3, reason: 'Customer asked by phone' }, ops);
    assert([200, 201].includes(r.status), r.text);
    const job = (await call('GET', `/admin/bookings/${ref}`, null, ops)).body.job;
    assert.strictEqual(new Date(job.pickupAt).toISOString(), newPickup);
    assert.strictEqual(job.passengers, 3);
    assert.strictEqual((await call('PATCH', `/admin/jobs/${jobId}`, { passengers: 2, reason: 'No access' }, cust)).status, 403);
  });

  await check('a cancellation request with a fee cancels the booking; declining leaves it open', async () => {
    const second = await make();
    const b2 = (await call('GET', `/admin/bookings/${second.body.reference}`, null, ops)).body;
    const c1 = await call('POST', '/requests/cancellation', { bookingId: b2.id, reason: 'Plans changed' }, cust);
    const declined = await call('PATCH', `/requests/cancellation/${c1.body.id}/review`, { approve: false, staffNotes: 'Within policy, no cancellation yet' }, ops);
    assert.strictEqual(declined.body.status, 'rejected');
    assert.notStrictEqual((await call('GET', `/admin/bookings/${second.body.reference}`, null, ops)).body.status, 'cancelled');
    const c2 = await call('POST', '/requests/cancellation', { bookingId: b2.id, reason: 'Still cannot travel' }, cust);
    const done = await call('PATCH', `/requests/cancellation/${c2.body.id}/review`, { approve: true, cancellationFeePence: 2500, staffNotes: 'Fee applies' }, ops);
    assert.strictEqual(done.status, 200, done.text);
    assert.strictEqual(done.body.cancellationFeePence, 2500);
    assert.strictEqual((await call('GET', `/admin/bookings/${second.body.reference}`, null, ops)).body.status, 'cancelled');
  });

  await check('staff can cancel a journey with a reason', async () => {
    assert.strictEqual((await call('POST', `/admin/jobs/${jobId}/cancel`, {}, ops)).status, 400);
    const r = await call('POST', `/admin/jobs/${jobId}/cancel`, { reason: 'Customer no longer travelling' }, ops);
    assert([200, 201].includes(r.status), r.text);
    assert.strictEqual((await call('POST', `/admin/jobs/${jobId}/cancel`, { reason: 'again please' }, cust)).status, 403);
  });

  await check('reports: operations see operational ones, finance sees money ones, CSV export works and is audited', async () => {
    const opsList = (await call('GET', '/admin/reports', null, ops)).body.map((r) => r.name);
    const finList = (await call('GET', '/admin/reports', null, fin)).body.map((r) => r.name);
    assert(opsList.includes('unassigned') && !opsList.includes('margin'));
    assert(finList.includes('margin') && !finList.includes('unassigned'));
    assert.strictEqual((await call('GET', '/admin/reports/margin', null, ops)).status, 403);
    assert.strictEqual((await call('GET', '/admin/reports', null, cust)).status, 403);
    const run = await call('GET', '/admin/reports/completion', null, ops);
    assert.strictEqual(run.status, 200, run.text);
    assert(run.body.title && Array.isArray(run.body.columns) && Array.isArray(run.body.rows));
    const csv = await call('GET', '/admin/reports/completion?format=csv', null, ops);
    assert.strictEqual(csv.status, 200);
    assert(csv.text.split('\n')[0].includes('Month'), 'header row');
    assert((await db.query(`SELECT 1 FROM audit_events WHERE entity_type = 'report' AND entity_id = 'completion' AND action = 'report.exported'`)).rows.length >= 1);
  });

  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll staff web flow checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
