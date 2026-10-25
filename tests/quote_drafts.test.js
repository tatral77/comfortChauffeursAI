/**
 * Quotation drafts: staff can remove a draft, but never an issued quotation.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/quote_drafts.test.js
 */
const assert = require('assert');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
const PASSWORD = 'ComfortChauffeur2026!';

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
const login = async (email) => (await call('POST', '/api/v1/auth/login', null, { email, password: PASSWORD })).body.token;

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const ops = await login('operations@comfortchauffeur.com');
  const email = `qd.${Date.now()}@example.test`;
  const reg = await call('POST', '/api/v1/auth/register', null, { email, password: 'Quote-Draft-99', fullName: 'Quote Drafts' });
  const cust = reg.body.token;
  const start = new Date(Date.now() + (400 + Math.floor(Math.random() * 200)) * 86400000);
  start.setUTCHours(9, 0, 0, 0);
  const created = await call('POST', '/api/v1/booking-requests', cust, {
    vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point', pickupDateTime: start.toISOString(),
    requestedDropoffDateTime: new Date(start.getTime() + 2 * 3600000).toISOString(),
    pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA', passengers: 2, largeSuitcases: 1, cabinBags: 1,
    bookerName: 'Quote Drafts', bookerEmail: email, bookerPhone: '+44 7700 900111', isPassengerBooker: true, termsAccepted: true
  });
  assert.strictEqual(created.status, 201, created.text);
  const bookingId = (await db.query(`SELECT id FROM bookings WHERE public_reference = $1`, [created.body.reference])).rows[0].id;
  const draftBody = { bookingId, currency: 'GBP', lines: [{ lineType: 'base_fare', description: 'Chauffeur service', unitPricePence: 15000, quantity: 1, totalPricePence: 15000 }], inclusions: ['Chauffeur'], exclusions: [], termsAndConditions: 'Test' };

  let draftId;
  await check('a draft can be created and then removed by staff', async () => {
    const d = await call('POST', '/api/v1/admin/quotes/draft', ops, draftBody);
    assert([200, 201].includes(d.status), d.text);
    draftId = d.body.id;
    assert.strictEqual((await call('DELETE', `/api/v1/admin/quotes/${draftId}`, cust)).status, 403, 'customers cannot');
    const del = await call('DELETE', `/api/v1/admin/quotes/${draftId}`, ops);
    assert.strictEqual(del.status, 200, del.text);
    assert.strictEqual((await db.query(`SELECT count(*)::int n FROM quote_versions WHERE id = $1`, [draftId])).rows[0].n, 0);
    assert.strictEqual((await db.query(`SELECT count(*)::int n FROM audit_events WHERE entity_id = $1 AND action = 'quote.draft_deleted'`, [draftId])).rows[0].n, 1, 'audited');
    assert.strictEqual((await call('DELETE', `/api/v1/admin/quotes/${draftId}`, ops)).status, 404, 'already gone');
  });

  await check('an issued quotation cannot be removed', async () => {
    const d = await call('POST', '/api/v1/admin/quotes/draft', ops, draftBody);
    assert([200, 201].includes(d.status), d.text);
    const issued = await call('POST', `/api/v1/admin/quotes/${d.body.id}/issue`, ops);
    assert([200, 201].includes(issued.status), issued.text);
    const del = await call('DELETE', `/api/v1/admin/quotes/${d.body.id}`, ops);
    assert.strictEqual(del.status, 400, del.text);
    assert.strictEqual((await db.query(`SELECT count(*)::int n FROM quote_versions WHERE id = $1`, [d.body.id])).rows[0].n, 1);
  });

  await check('declining a quotation keeps the booking open, tells staff, and a revised quotation can be accepted', async () => {
    const q = (await db.query(`SELECT id FROM quote_versions WHERE booking_id = $1 AND status = 'issued'`, [bookingId])).rows[0];
    assert(q, 'an issued quotation exists from the previous check');
    assert.strictEqual((await db.query(`SELECT status FROM bookings WHERE id = $1`, [bookingId])).rows[0].status, 'awaiting_acceptance');
    const dec = await call('POST', `/api/v1/customer/quotes/${q.id}/decline`, cust, { reason: 'Too expensive for this trip' });
    assert([200, 201].includes(dec.status), dec.text);
    assert.strictEqual((await db.query(`SELECT status FROM quote_versions WHERE id = $1`, [q.id])).rows[0].status, 'declined');
    assert.strictEqual((await db.query(`SELECT status FROM bookings WHERE id = $1`, [bookingId])).rows[0].status, 'requested', 'booking is open again, not cancelled');
    const note = await db.query(`SELECT body FROM user_notifications WHERE title = 'Quotation declined' AND reference = $1`, [created.body.reference]);
    assert(note.rows.length >= 1 && /Too expensive/.test(note.rows[0].body), 'staff notified with the reason');
    assert.strictEqual((await call('POST', `/api/v1/customer/quotes/${q.id}/decline`, cust, {})).status, 409, 'cannot decline twice');
    const d2 = await call('POST', '/api/v1/admin/quotes/draft', ops, { ...draftBody, lines: [{ lineType: 'base_fare', description: 'Chauffeur service', unitPricePence: 12000, quantity: 1, totalPricePence: 12000 }] });
    assert([200, 201].includes(d2.status), d2.text);
    assert([200, 201].includes((await call('POST', `/api/v1/admin/quotes/${d2.body.id}/issue`, ops)).status));
    assert.strictEqual((await db.query(`SELECT status FROM bookings WHERE id = $1`, [bookingId])).rows[0].status, 'awaiting_acceptance');
    const acc = await call('POST', `/api/v1/customer/quotes/${d2.body.id}/accept`, cust, {});
    assert([200, 201].includes(acc.status), acc.text);
    assert.strictEqual((await db.query(`SELECT status FROM bookings WHERE id = $1`, [bookingId])).rows[0].status, 'confirmed');
  });

  await db.end();
  console.log(failed ?`\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
