/**
 * After booking the customer chooses how to pay (card, emailed link, cash, later). Choosing never marks anything paid; the booking
 * gets its own payment link email; the choice is recorded for the office; the card form's configuration is served by the hosted page.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/payment_choice.test.js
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

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const MINH = (await db.query("SELECT published_min_hours FROM vehicles WHERE slug = $1", ["mercedes-benz-s-class-580-e"])).rows[0].published_min_hours || 3;
  const stamp = crypto.randomBytes(3).toString('hex');
  const email = `paychoice.${stamp}@example.test`;
  const start = new Date(Date.now() + (800 + Math.floor(Math.random() * 100)) * 86400000);
  start.setUTCHours(9, 0, 0, 0);
  const make = async (suffix) => {
    const r = await call('POST', '/api/v1/booking-requests', {
      vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'hourly-hire', hourlyHours: MINH, pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + MINH * 3600000).toISOString(),
      pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'As directed', passengers: 1, largeSuitcases: 0, cabinBags: 1,
      bookerName: 'Pay Choice', bookerEmail: suffix + email, bookerPhone: '+44 7700 900777', isPassengerBooker: true, termsAccepted: true
    });
    assert.strictEqual(r.status, 201, r.text);
    return r.body;
  };
  const prefOf = async (ref) => (await db.query(`SELECT payment_preference, payment_preference_at, payment_status FROM bookings WHERE public_reference = $1`, [ref])).rows[0];
  const emails = async (ref, template) => (await db.query(`SELECT recipient, payload FROM email_outbox e JOIN bookings b ON b.id = e.associated_record_id WHERE b.public_reference = $1 AND e.template = $2`, [ref, template])).rows;

  let b1;
  await check('the health check says which payment provider is running', async () => {
    const h = (await call('GET', '/api/v1/health')).body;
    assert.ok(['sandbox', 'stripe-test', 'stripe-live'].includes(h.paymentProvider), JSON.stringify(h));
  });

  await check('a new booking gets its own payment link email with the fare and the link', async () => {
    b1 = await make('a.');
    assert.ok(b1.paymentToken);
    const rows = await emails(b1.reference, 'payment_link');
    assert.strictEqual(rows.length, 1);
    assert.ok(rows[0].payload.rawContent.includes(`/pay/${b1.paymentToken}`), 'the link is in the email');
    assert.ok(/Visa, Mastercard or debit card/.test(rows[0].payload.rawContent));
    assert.ok(new RegExp(`£${(b1.fare.totalPence / 100).toFixed(2)}`).test(rows[0].payload.rawContent), 'the fare is in the email');
  });

  await check('the hosted page tells the browser which provider to use, without exposing secrets', async () => {
    const s = await call('POST', `/api/v1/pay/links/${b1.paymentToken}/session`);
    assert.strictEqual(s.status, 201, s.text);
    assert.ok(['sandbox', 'stripe'].includes(s.body.provider));
    assert.ok(!/sk_(test|live)_/.test(s.text), 'no secret key is ever sent to the browser');
    if (s.body.provider === 'stripe') assert.ok(/^pk_/.test(s.body.publishableKey || ''), 'only the publishable key');
  });

  await check('choosing cash is recorded for the office and tells the customer what to do; nothing is marked paid', async () => {
    const r = await call('POST', `/api/v1/pay/links/${b1.paymentToken}/choose`, { choice: 'cash' });
    assert.strictEqual(r.status, 201, r.text);
    assert.ok(/cash/i.test(r.body.message));
    const p = await prefOf(b1.reference);
    assert.strictEqual(p.payment_preference, 'cash');
    assert.ok(p.payment_preference_at);
    assert.strictEqual(p.payment_status, 'unpaid');
  });

  await check('choosing "email me the link" queues one email, and pressing again straight away does not queue another', async () => {
    const b = await make('b.');
    const before = (await emails(b.reference, 'payment_link')).length;
    const r1 = await call('POST', `/api/v1/pay/links/${b.paymentToken}/choose`, { choice: 'link' });
    assert.strictEqual(r1.status, 201, r1.text);
    assert.ok(r1.body.message.includes('b.' + email));
    await call('POST', `/api/v1/pay/links/${b.paymentToken}/choose`, { choice: 'link' });
    const after = (await emails(b.reference, 'payment_link')).length;
    assert.ok(after - before <= 1, `${after - before} new emails`);
    assert.strictEqual((await prefOf(b.reference)).payment_preference, 'link');
  });

  await check('later and card are recorded too; an unknown choice or link is refused', async () => {
    const b = await make('c.');
    assert.strictEqual((await call('POST', `/api/v1/pay/links/${b.paymentToken}/choose`, { choice: 'later' })).status, 201);
    assert.strictEqual((await prefOf(b.reference)).payment_preference, 'later');
    assert.strictEqual((await call('POST', `/api/v1/pay/links/${b.paymentToken}/choose`, { choice: 'card' })).status, 201);
    assert.strictEqual((await prefOf(b.reference)).payment_preference, 'card');
    assert.strictEqual((await call('POST', `/api/v1/pay/links/${b.paymentToken}/choose`, { choice: 'bitcoin' })).status, 400);
    assert.strictEqual((await call('POST', `/api/v1/pay/links/${b.paymentToken}/choose`, {})).status, 400);
    assert.strictEqual((await call('POST', '/api/v1/pay/links/not-a-real-token/choose', { choice: 'cash' })).status, 404);
  });

  await check('once a booking is paid, choosing changes nothing and says so', async () => {
    const b = await make('d.');
    const health = (await call('GET', '/api/v1/health')).body;
    if (health.paymentProvider !== 'sandbox') { console.log('      (skipped: the sandbox payment is only available without Stripe keys)'); return; }
    assert.ok([200, 201].includes((await call('POST', `/api/v1/pay/links/${b.paymentToken}/sandbox-complete`)).status));
    const r = await call('POST', `/api/v1/pay/links/${b.paymentToken}/choose`, { choice: 'cash' });
    assert.strictEqual(r.status, 201, r.text);
    assert.ok(/already paid/i.test(r.body.message));
    assert.notStrictEqual((await prefOf(b.reference)).payment_preference, 'cash');
  });

  await db.end();
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll payment choice checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
