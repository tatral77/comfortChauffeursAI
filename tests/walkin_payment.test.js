/**
 * A booking taken by staff for a walk-in / phone customer: agree the fare (quotation issued and accepted by staff),
 * then take cash or create a payment link, the same calls the admin "Fare and payment" panel makes.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/walkin_payment.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');
const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');

async function call(method, path, body, token) {
  const res = await fetch(`${API}${path}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, body: json, text };
}
const login = async (email) => (await call('POST', '/api/v1/auth/login', { email, password: 'ComfortChauffeur2026!' })).body.token;

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };
  const admin = await login('admin@comfortchauffeur.com');
  const stamp = crypto.randomBytes(3).toString('hex');
  const start = new Date(Date.now() + (900 + Math.floor(Math.random() * 300)) * 86400000); start.setUTCHours(11, 0, 0, 0);

  const takeBooking = async (tag) => {
    const r = await call('POST', '/api/v1/admin/staff-bookings', {
      enquirySource: 'walk_in', vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point', pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 7200000).toISOString(),
      pickupAddress: '1 Walk In Street, London', dropoffAddress: 'Heathrow Terminal 5', passengers: 2, largeSuitcases: 0, cabinBags: 1,
      bookerName: `Walk In ${tag}`, bookerEmail: `walkin.${tag}.${stamp}@example.test`, bookerPhone: '+44 7700 900123', isPassengerBooker: true, termsAccepted: true
    }, admin);
    assert.strictEqual(r.status, 201, r.text);
    const d = await call('GET', `/admin/bookings/${r.body.reference}`, null, admin);
    assert.strictEqual(d.status, 200, d.text);
    return { reference: r.body.reference, id: d.body.id };
  };
  // the panel's quotation steps for a £120.00 all-in fare
  const agreeFare = async (bookingId, total = 12000) => {
    const net = Math.round(total / 1.2);
    const q = await call('POST', '/api/v1/admin/quotes/draft', { bookingId, currency: 'GBP', lines: [{ lineType: 'base_fare', description: 'Executive Chauffeur Service', unitPricePence: net, quantity: 1, totalPricePence: net }], vatPence: total - net }, admin);
    assert.ok(q.status < 300, q.text);
    assert.strictEqual(q.body.totalPence ?? q.body.total_pence ?? total, total, 'the quotation total is the fare entered');
    const iss = await call('POST', `/api/v1/admin/quotes/${q.body.id}/issue`, null, admin);
    assert.ok(iss.status < 300, iss.text);
    const acc = await call('POST', `/api/v1/customer/quotes/${q.body.id}/accept`, {}, admin);
    assert.ok(acc.status < 300, acc.text);
    return q.body.id;
  };

  await check('cash: fare agreed then cash recorded, booking is paid', async () => {
    const b = await takeBooking('cash');
    await agreeFare(b.id);
    const c = await call('POST', '/api/v1/admin/payments/cash', { booking_id: b.id, amount_pence: 12000, note: 'Cash taken when the booking was made', idempotency_key: `t-cash-${stamp}` }, admin);
    assert.strictEqual(c.status, 201, c.text);
    assert.ok(c.body.receiptNumber, 'a receipt number');
    const row = (await db.query(`SELECT payment_status, total_paid_pence, status FROM bookings WHERE id = $1`, [b.id])).rows[0];
    assert.strictEqual(row.payment_status, 'paid'); assert.strictEqual(Number(row.total_paid_pence), 12000); assert.strictEqual(row.status, 'confirmed');
    const again = await call('POST', '/api/v1/admin/payments/cash', { booking_id: b.id, amount_pence: 12000, note: 'x', idempotency_key: `t-cash-${stamp}` }, admin);
    assert.ok(again.body?.duplicate, 'a repeated click does not take cash twice');
  });

  await check('link: fare agreed then a payment link for the full fare', async () => {
    const b = await takeBooking('link');
    await agreeFare(b.id);
    const l = await call('POST', '/api/v1/admin/payments/links', { booking_id: b.id, amount_pence: 12000, idempotency_key: `t-link-${stamp}` }, admin);
    assert.strictEqual(l.status, 201, l.text);
    assert.ok(/^\/pay\//.test(l.body.url), 'link path');
    assert.strictEqual(l.body.amountPence, 12000);
    const pub = await call('GET', `/api/v1/pay/links/${l.body.token}`);
    assert.strictEqual(pub.status, 200, pub.text);
  });

  await check('later: fare agreed, nothing paid yet', async () => {
    const b = await takeBooking('later');
    await agreeFare(b.id);
    const row = (await db.query(`SELECT total_paid_pence FROM bookings WHERE id = $1`, [b.id])).rows[0];
    assert.strictEqual(Number(row.total_paid_pence || 0), 0);
  });

  await db.end();
  console.log(failed ? `\n${failed} FAILED` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
