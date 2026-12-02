/**
 * Event and multi-vehicle (comprehensive) bookings: creation, ownership, quotation, acceptance, change requests, cancellations.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/comprehensive_events.test.js
 * Needs an API with EMAIL_TEST_MODE=true.
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
const PASSWORD = 'ComfortChauffeur2026!';

async function call(method, p, token, body) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* */ }
  return { status: res.status, body: json, text };
}
const login = async (email, password = PASSWORD) => (await call('POST', '/api/v1/auth/login', null, { email, password })).body.token;
const msg = (r) => r.body?.error?.message || r.body?.message || r.text;

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const admin = await login('admin@comfortchauffeur.com');
  const ops = await login('operations@comfortchauffeur.com');
  const support = await login('support@comfortchauffeur.com').catch(() => null);
  const cust = await login('customer1@example.com');
  const stamp = crypto.randomBytes(3).toString('hex');
  const other = (await call('POST', '/api/v1/auth/register', null, { email: `evt.other.${stamp}@example.test`, password: 'Event-Other-99', fullName: 'Other Person' })).body.token;
  const ch1T = await login('chauffeur1@comfortchauffeur.com');
  const vehicles = (await call('GET', '/api/v1/vehicles', null)).body;
  const small = vehicles.find((v) => /s-class-580/.test(v.slug)).slug;
  const big = vehicles.find((v) => /v-class/.test(v.slug)).slug;
  const bigCap = vehicles.find((v) => v.slug === big).verifiedPassengerCapacity || 3;

  const start = new Date(Date.now() + (60 + Math.floor(Math.random() * 200)) * 86400000);
  const day = start.toISOString().slice(0, 10);
  const at = (h, m = 0) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCHours(h, m); return d.toISOString(); };
  const payload = (over = {}) => ({
    eventDetails: { eventName: `Summit ${stamp}`, eventType: 'corporate_event', organiserName: 'Event Organiser', organiserEmail: 'customer1@example.com', organiserPhone: '+44 7700 900555', startDate: day, endDate: day, planningPassengerTotal: 5, billingParty: 'Summit Ltd' },
    jobs: [
      { jobSequence: 1, dayNumber: 1, jobType: 'transfer', vehicleSlug: small, serviceType: 'point-to-point', pickupAddress: 'Heathrow Terminal 5', pickupAt: at(9), dropoffAddress: 'The Connaught, Mayfair', dropoffAt: at(11), passengers: 2, largeSuitcases: 2, cabinBags: 1 },
      { jobSequence: 2, dayNumber: 1, jobType: 'transfer', vehicleSlug: big, serviceType: 'point-to-point', pickupAddress: 'Heathrow Terminal 5', pickupAt: at(9, 15), dropoffAddress: 'The Connaught, Mayfair', dropoffAt: at(11, 15), passengers: Math.min(4, bigCap), largeSuitcases: 4, cabinBags: 2 }
    ],
    termsAccepted: true,
    ...over
  });

  let B;
  await check('a customer creates an event booking; validation protects the request', async () => {
    assert.strictEqual((await call('POST', '/api/v1/comprehensive-bookings', cust, payload({ termsAccepted: false }))).status, 400, 'terms required');
    assert.strictEqual((await call('POST', '/api/v1/comprehensive-bookings', cust, payload({ jobs: [] }))).status, 400, 'at least one vehicle');
    const bad = payload(); bad.jobs[0].passengers = 40;
    assert.strictEqual((await call('POST', '/api/v1/comprehensive-bookings', cust, bad)).status, 400, 'capacity');
    const back = payload(); back.jobs[0].dropoffAt = at(8);
    assert.strictEqual((await call('POST', '/api/v1/comprehensive-bookings', cust, back)).status, 400, 'drop-off before pickup');
    const unknown = payload(); unknown.jobs[0].vehicleSlug = 'no-such-car';
    assert.strictEqual((await call('POST', '/api/v1/comprehensive-bookings', cust, unknown)).status, 400, 'unknown vehicle');
    const ok = await call('POST', '/api/v1/comprehensive-bookings', cust, payload());
    assert.strictEqual(ok.status, 201, msg(ok));
    B = ok.body;
    assert.match(B.reference, /^CC-EVT-/);
    assert.strictEqual(B.totalJobs, 2);
    assert.strictEqual((await q(`SELECT count(*)::int n FROM booking_jobs WHERE booking_id = $1`, [B.bookingId]))[0].n, 2);
  });

  await check('the organiser gets an acknowledgement email and staff are notified', async () => {
    const mail = await q(`SELECT recipient, subject FROM email_outbox WHERE associated_record_id = $1`, [B.bookingId]);
    assert(mail.some((m) => m.recipient === 'customer1@example.com' && /Event Booking Request Received/.test(m.subject)), JSON.stringify(mail));
    const n = await q(`SELECT 1 FROM user_notifications WHERE title = 'New event booking request' AND reference = $1`, [B.reference]);
    assert(n.length >= 1, 'staff notified');
  });

  await check('lists: the customer sees only their own, staff see all, others are refused', async () => {
    const mine = await call('GET', '/api/v1/comprehensive-bookings/mine', cust);
    assert(mine.body.some((r) => r.reference === B.reference));
    assert(!(await call('GET', '/api/v1/comprehensive-bookings/mine', other)).body.some((r) => r.reference === B.reference));
    const all = await call('GET', `/api/v1/admin/comprehensive-bookings?search=${B.reference}`, ops);
    assert.strictEqual(all.status, 200, msg(all));
    const row = all.body.find((r) => r.reference === B.reference);
    assert.strictEqual(row.jobs, 2);
    assert.strictEqual(row.unassignedJobs, 2);
    assert.strictEqual((await call('GET', '/api/v1/admin/comprehensive-bookings', cust)).status, 403);
    assert.strictEqual((await call('GET', '/api/v1/admin/comprehensive-bookings', null)).status, 401);
    const mobileList = (await call('GET', '/customer/bookings', cust)).body;
    const refs = (Array.isArray(mobileList) ? mobileList : []).map((b) => b.publicReference || b.reference);
    assert.strictEqual(refs.filter((r) => r === B.reference).length, 1, 'a multi-vehicle booking is listed once');
  });

  await check('details: the owner and staff can open it, an outsider cannot', async () => {
    assert.strictEqual((await call('GET', `/api/v1/comprehensive-bookings/${B.reference}`, cust)).status, 200);
    assert.strictEqual((await call('GET', `/api/v1/comprehensive-bookings/${B.reference}`, ops)).status, 200);
    assert.strictEqual((await call('GET', `/api/v1/comprehensive-bookings/${B.reference}`, other)).status, 403);
    assert.strictEqual((await call('GET', `/api/v1/comprehensive-bookings/${B.reference}`, ch1T)).status, 403);
  });

  let rev;
  await check('only staff issue the quotation; lines must belong to this booking; the customer sees the lines and is told', async () => {
    const jobs = (await call('GET', `/api/v1/comprehensive-bookings/${B.reference}`, ops)).body.jobs;
    const items = jobs.map((j, i) => ({ jobId: j.id, itemType: 'vehicle_service', description: `Vehicle ${i + 1}`, quantity: 1, unitPricePence: 25000 + i * 10000, totalPricePence: 25000 + i * 10000 }));
    assert.strictEqual((await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/quotes`, cust, { items })).status, 403);
    assert.strictEqual((await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/quotes`, ops, { items: [] })).status, 400, 'empty quotation');
    const foreign = [{ ...items[0], jobId: crypto.randomUUID() }];
    assert.strictEqual((await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/quotes`, ops, { items: foreign })).status, 400, 'a line for another booking');
    const q1 = await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/quotes`, ops, { items, discountPence: 5000, taxPence: 12000, termsSnapshot: { paymentPolicy: '50% deposit' } });
    assert.strictEqual(q1.status, 201, msg(q1));
    assert.strictEqual(Number(q1.body.total_gross_pence), 25000 + 35000 - 5000 + 12000);
    const d = (await call('GET', `/api/v1/comprehensive-bookings/${B.reference}`, cust)).body;
    rev = d.revisions.find((r) => r.status === 'issued');
    assert.strictEqual(rev.items.length, 2, 'the customer can read the quotation lines');
    assert.strictEqual(d.status, 'quoted');
    assert((await q(`SELECT 1 FROM email_outbox WHERE associated_record_id = $1 AND subject LIKE 'Your itinerary and quotation%'`, [B.bookingId])).length >= 1, 'customer emailed');
    assert((await q(`SELECT 1 FROM user_notifications WHERE reference = $1 AND title = 'Your event quotation is ready'`, [B.reference])).length >= 1, 'customer notified');
  });

  await check('acceptance: only the owner (or staff for them), on the current version, and it confirms the booking', async () => {
    assert.strictEqual((await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/accept`, other, { expectedRevisionNumber: rev.revision_number })).status, 404, 'a stranger cannot accept');
    assert.strictEqual((await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/accept`, cust, { expectedRevisionNumber: 99 })).status, 409, 'stale version');
    const ok = await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/accept`, cust, { expectedRevisionNumber: rev.revision_number });
    assert.strictEqual(ok.status, 201, msg(ok));
    assert.strictEqual((await q(`SELECT status FROM bookings WHERE id = $1`, [B.bookingId]))[0].status, 'confirmed');
    assert.strictEqual((await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/accept`, cust, { expectedRevisionNumber: rev.revision_number })).body.status, 'confirmed', 'accepting twice changes nothing');
  });

  let variation;
  await check('change requests: only the owner asks, staff decide with a reason, the customer is told', async () => {
    const base = { baseRevisionId: rev.id, customerReason: 'Add a third vehicle on day 1', diffSummary: { note: 'one more V-Class' } };
    assert.strictEqual((await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/variations`, other, base)).status, 404);
    const v = await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/variations`, cust, base);
    assert.strictEqual(v.status, 201, msg(v));
    variation = v.body;
    const dec = (b, t, body) => call('POST', `/api/v1/admin/comprehensive-bookings/${B.bookingId}/variations/${variation.id}/decide`, t, body);
    assert.strictEqual((await dec(B, cust, { decision: 'approved', notes: 'ok ok' })).status, 403);
    assert.strictEqual((await dec(B, ops, { decision: 'approved' })).status, 400, 'a note is required');
    assert.strictEqual((await dec(B, ops, { decision: 'maybe', notes: 'unclear' })).status, 400);
    const ok = await dec(B, ops, { decision: 'approved', notes: 'We will send a revised quotation' });
    assert.strictEqual(ok.status, 201, msg(ok));
    assert.strictEqual((await dec(B, ops, { decision: 'rejected', notes: 'changed my mind' })).status, 409, 'decided once');
    const d = (await call('GET', `/api/v1/comprehensive-bookings/${B.reference}`, cust)).body;
    assert.strictEqual(d.variations[0].status, 'approved');
    assert((await q(`SELECT 1 FROM audit_events WHERE entity_id = $1 AND action = 'variation.approved'`, [B.bookingId])).length === 1);
  });

  await check('cancelling journeys: a stranger cannot; a customer cannot set the fee; staff can; the booking status follows', async () => {
    const jobs = (await call('GET', `/api/v1/comprehensive-bookings/${B.reference}`, cust)).body.jobs;
    assert.strictEqual((await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/cancel-partial`, other, { cancelledJobIds: [jobs[0].id], reason: 'not mine' })).status, 404);
    const c1 = await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/cancel-partial`, cust, { cancelledJobIds: [jobs[0].id], reason: 'One car is enough', cancellationFeePence: 1 });
    assert.strictEqual(c1.status, 201, msg(c1));
    assert.strictEqual(c1.body.cancellationFeePence, 0, 'the customer never decides the fee');
    assert.strictEqual(c1.body.parentStatus, 'partially_cancelled');
    const c2 = await call('POST', `/api/v1/comprehensive-bookings/${B.bookingId}/cancel-partial`, ops, { cancelledJobIds: [jobs[1].id], reason: 'Event cancelled by organiser', cancellationFeePence: 7500 });
    assert.strictEqual(c2.status, 201, msg(c2));
    assert.strictEqual(c2.body.cancellationFeePence, 7500);
    assert.strictEqual(c2.body.parentStatus, 'cancelled');
    assert.strictEqual((await call('POST', `/api/v1/admin/comprehensive-bookings/${B.bookingId}/quotes`, ops, { items: [{ itemType: 'extra', description: 'x', quantity: 1, unitPricePence: 1, totalPricePence: 1 }] })).status, 409, 'no quotation for a cancelled booking');
  });

  await check('an ordinary single booking is not reachable through the event endpoints', async () => {
    const start2 = new Date(Date.now() + 150 * 86400000).toISOString();
    const r = await call('POST', '/api/v1/booking-requests', cust, {
      vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point', pickupDateTime: start2, requestedDropoffDateTime: new Date(Date.now() + 150 * 86400000 + 7200000).toISOString(),
      pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA', passengers: 2, largeSuitcases: 1, cabinBags: 1,
      bookerName: 'Single', bookerEmail: 'customer1@example.com', bookerPhone: '+44 7700 900111', isPassengerBooker: true, termsAccepted: true
    });
    const bid = (await q(`SELECT id FROM bookings WHERE public_reference = $1`, [r.body.reference]))[0].id;
    assert.strictEqual((await call('POST', `/api/v1/comprehensive-bookings/${bid}/accept`, cust, { expectedRevisionNumber: 1 })).status, 404);
    assert.strictEqual((await call('POST', `/api/v1/comprehensive-bookings/${bid}/cancel-partial`, ops, { cancelledJobIds: [], reason: 'nope nope' })).status, 404);
  });

  await db.end();
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll event booking checks passed.');
})().catch((e) => { console.error(e); process.exit(1); });
