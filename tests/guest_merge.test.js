/**
 * A customer who booked as a guest and later opens an account with the same email gets those bookings (with their invoices and
 * payments) once the email address is confirmed. Typing an email is not proof, so nothing moves before confirmation.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/guest_merge.test.js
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
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const stamp = crypto.randomBytes(3).toString('hex');
  const email = `merge.${stamp}@example.test`;
  const other = `merge.other.${stamp}@example.test`;
  const PW = 'Merge-Chosen-Pass-77';
  let day = 700 + Math.floor(Math.random() * 400);
  const book = async (bookerEmail) => {
    const start = new Date(Date.now() + day++ * 86400000); start.setUTCHours(10, 0, 0, 0);
    const r = await call('POST', '/api/v1/booking-requests', {
      vehicleSlug: 'mercedes-benz-e-class', serviceType: 'hourly-hire', hourlyHours: 6, pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 6 * 3600000).toISOString(),
      pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'As directed', passengers: 2, largeSuitcases: 0, cabinBags: 0,
      bookerName: 'Merge Guest', bookerEmail, bookerPhone: '+44 7700 900777', isPassengerBooker: true, termsAccepted: true
    });
    assert.ok([200, 201].includes(r.status), r.text);
    return r.body.reference;
  };
  const owner = async (ref) => (await q(`SELECT customer_user_id FROM bookings WHERE public_reference = $1`, [ref]))[0].customer_user_id;

  const refs = [await book(email), await book(email.toUpperCase())];
  const refOther = await book(other);
  let userId, session;

  await check('guest bookings start with no owner', async () => {
    for (const r of [...refs, refOther]) assert.strictEqual(await owner(r), null);
  });

  await check('creating the account does not take the bookings before the address is confirmed', async () => {
    const r = await call('POST', '/api/v1/auth/register', { email, password: PW, fullName: 'Merge Guest' });
    assert.ok([200, 201].includes(r.status), r.text);
    userId = r.body.user.id;
    for (const ref of refs) assert.strictEqual(await owner(ref), null, 'unconfirmed address: nothing moves');
  });

  await check('confirming the email address moves every guest booking with that address (any letter case)', async () => {
    const row = (await q(`SELECT payload FROM email_outbox WHERE recipient = $1 AND template = 'email_verification' ORDER BY created_at DESC LIMIT 1`, [email]))[0];
    const token = String(row.payload.rawContent).match(/verify-email\?token=([A-Za-z0-9_-]+)/)[1];
    const r = await call('POST', '/api/v1/auth/email/verify', { token });
    assert.ok([200, 201].includes(r.status), r.text);
    for (const ref of refs) assert.strictEqual(await owner(ref), userId);
    assert.ok((await q(`SELECT 1 FROM audit_events WHERE entity_id = $1 AND action = 'guest_bookings_merged'`, [userId])).length === 1, 'the merge is recorded');
  });

  await check('a booking made with a different email is left alone', async () => {
    assert.strictEqual(await owner(refOther), null);
  });

  await check('the customer sees the merged bookings in the portal', async () => {
    const l = await call('POST', '/api/v1/auth/login', { email, password: PW });
    assert.ok([200, 201].includes(l.status), l.text);
    session = l.body.token;
    const list = await call('GET', '/api/v1/customer/bookings', null, session);
    assert.strictEqual(list.status, 200, list.text);
    for (const ref of refs) assert.ok(JSON.stringify(list.body).includes(ref), `${ref} is listed`);
    assert.ok(!JSON.stringify(list.body).includes(refOther));
  });

  await check('a guest booking made later while signed out still joins the account on the next sign-in', async () => {
    await db.query(`UPDATE bookings SET customer_user_id = NULL WHERE public_reference = $1`, [refs[0]]);
    const l = await call('POST', '/api/v1/auth/login', { email, password: PW });
    assert.ok([200, 201].includes(l.status), l.text);
    assert.strictEqual(await owner(refs[0]), userId);
  });

  await db.end();
  console.log(failed ? `\n${failed} FAILED` : '\nAll guest booking merge checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
