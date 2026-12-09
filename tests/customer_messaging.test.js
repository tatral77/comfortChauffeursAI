/**
 * Text and WhatsApp updates to the customer: booking confirmed, chauffeur assigned, pickup reminder.
 * Runs the messaging service in this process against the database, in "capture" mode (nothing is sent), and checks the Twilio
 * request with a stand-in for the network. Needs the API built (apps/api/dist) and the migration 20261209000002 applied.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/customer_messaging.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
for (const k of ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN']) delete process.env[k]; // capture mode, whatever the shell has
process.env.NODE_ENV = 'test';
const { MessagingService, toInternational } = require('../apps/api/dist/messaging/messaging.service');
const { TwilioAdapter } = require('../apps/api/dist/messaging/messaging.adapter');

async function call(method, path, body) {
  const res = await fetch(`${API}${path}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, body: json, text };
}

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const svc = new MessagingService({ query: (s, p) => db.query(s, p) });
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const stamp = crypto.randomBytes(3).toString('hex');
  const start = new Date(Date.now() + (900 + Math.floor(Math.random() * 100)) * 86400000);
  start.setUTCHours(9, 0, 0, 0);
  const MINH = (await db.query("SELECT published_min_hours FROM vehicles WHERE slug = $1", ['mercedes-benz-s-class-580-e'])).rows[0].published_min_hours || 6;
  const make = async (extra = {}, phone = '07700 900123') => {
    const r = await call('POST', '/api/v1/booking-requests', {
      vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'hourly-hire', hourlyHours: MINH, pickupDateTime: start.toISOString(),
      requestedDropoffDateTime: new Date(start.getTime() + MINH * 3600000).toISOString(),
      pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'As directed', passengers: 1, largeSuitcases: 0, cabinBags: 1,
      bookerName: 'Msg Test', bookerEmail: `msg.${stamp}.${Math.random().toString(36).slice(2, 6)}@example.test`, bookerPhone: phone, isPassengerBooker: true, termsAccepted: true, ...extra
    });
    assert.strictEqual(r.status, 201, r.text);
    return (await db.query(`SELECT id, public_reference, sms_updates, whatsapp_updates FROM bookings WHERE public_reference = $1`, [r.body.reference])).rows[0];
  };
  const confirm = (id) => db.query(`UPDATE bookings SET status = 'confirmed', updated_at = NOW() WHERE id = $1`, [id]);
  const rows = async (id, kind) => (await db.query(`SELECT channel, status, recipient, body, kind FROM message_outbox WHERE booking_id = $1 ${kind ? 'AND kind = $2' : ''} ORDER BY channel`, kind ? [id, kind] : [id])).rows;

  await check('phone numbers become international form, and impossible ones are rejected', () => {
    assert.strictEqual(toInternational('07700 900123'), '+447700900123');
    assert.strictEqual(toInternational('+44 (0) 7700 900123'), '+447700900123'); // the (0) is not dialled from abroad
    assert.strictEqual(toInternational('+44 7700 900123'), '+447700900123');
    assert.strictEqual(toInternational('0044 7700 900123'), '+447700900123');
    assert.strictEqual(toInternational('+971 50 123 4567'), '+971501234567');
    assert.strictEqual(toInternational('12345'), null);
    assert.strictEqual(toInternational(''), null);
  });

  let a, declined, both;
  await check('a booking records the customer\'s choices: texts on by default, WhatsApp only when asked', async () => {
    a = await make();
    assert.strictEqual(a.sms_updates, true); assert.strictEqual(a.whatsapp_updates, false);
    declined = await make({ smsUpdates: false });
    assert.strictEqual(declined.sms_updates, false);
    both = await make({ whatsappUpdates: true });
    assert.strictEqual(both.whatsapp_updates, true);
  });

  await check('nothing is sent for a booking that is not confirmed yet', async () => {
    await svc.sweep();
    assert.strictEqual((await rows(a.id)).length, 0);
  });

  await check('a confirmed booking gets one text with its reference, and a second pass sends nothing more', async () => {
    await confirm(a.id);
    await svc.sweep(); await svc.sweep();
    const r = await rows(a.id, 'confirmed');
    assert.strictEqual(r.length, 1, JSON.stringify(r));
    assert.strictEqual(r[0].channel, 'sms'); assert.strictEqual(r[0].status, 'captured'); assert.strictEqual(r[0].recipient, '+447700900123');
    assert.ok(r[0].body.includes(a.public_reference) && /confirmed/i.test(r[0].body), r[0].body);
  });

  await check('a customer who declined updates gets nothing, and is not looked at again', async () => {
    await confirm(declined.id);
    await svc.sweep(); await svc.sweep();
    const r = await rows(declined.id);
    assert.strictEqual(r.length, 1); assert.strictEqual(r[0].status, 'skipped');
  });

  await check('a customer who asked for WhatsApp gets the text and the WhatsApp message', async () => {
    await confirm(both.id);
    await svc.sweep();
    const r = await rows(both.id, 'confirmed');
    assert.deepStrictEqual(r.map((x) => x.channel).sort(), ['sms', 'whatsapp']);
    assert.ok(r.every((x) => x.status === 'captured'));
  });

  await check('an unusable phone number is recorded as skipped, not sent', async () => {
    const bad = await make({}, '12345 678');
    await confirm(bad.id);
    await svc.sweep();
    const r = await rows(bad.id);
    assert.strictEqual(r.length, 1); assert.strictEqual(r[0].status, 'skipped');
  });

  await check('the chauffeur is told once per chauffeur and vehicle, and again when it changes', async () => {
    const info = { bookingId: a.id, reference: a.public_reference, changed: false, chauffeurFirstName: 'James', vehicle: 'Black Mercedes S-Class', pickupAt: start };
    await svc.chauffeurAssigned({ ...info, pair: 'pairone' });
    await svc.chauffeurAssigned({ ...info, pair: 'pairone' });
    assert.strictEqual((await rows(a.id, 'chauffeur')).length, 1);
    await svc.chauffeurAssigned({ ...info, pair: 'pairtwo', changed: true, chauffeurFirstName: 'Omar' });
    const r = await rows(a.id, 'chauffeur');
    assert.strictEqual(r.length, 2);
    assert.ok(r.some((x) => /James/.test(x.body)) && r.some((x) => /changed/.test(x.body) && /Omar/.test(x.body)));
  });

  await check('a pickup one to three hours away gets one reminder, with the time and the chauffeur', async () => {
    const job = (await db.query(`SELECT id FROM booking_jobs WHERE booking_id = $1 LIMIT 1`, [a.id])).rows[0];
    assert.ok(job, 'the booking has a journey');
    await db.query(`UPDATE booking_jobs SET pickup_at = NOW() + INTERVAL '2 hours' WHERE id = $1`, [job.id]);
    await svc.sweep(); await svc.sweep();
    const r = await rows(a.id, 'reminder');
    assert.strictEqual(r.length, 1, JSON.stringify(r));
    assert.ok(/reminder/i.test(r[0].body) && r[0].body.includes(a.public_reference), r[0].body);
  });

  await check('no reminder for a pickup that is days away', async () => {
    const b = await make();
    await confirm(b.id);
    await svc.sweep();
    assert.strictEqual((await rows(b.id, 'reminder')).length, 0);
  });

  // Twilio, with a stand-in for the network.
  const realFetch = global.fetch;
  const fakeSid = 'AC' + 'a'.repeat(32);
  const tw = new TwilioAdapter(fakeSid, 'secret-token', '+441234567890', undefined, 'whatsapp:+14155238886');
  await check('Twilio: a text and a WhatsApp message are posted with the right sender, number and sign-in', async () => {
    const calls = [];
    global.fetch = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 201, json: async () => ({ sid: 'SM123' }) }; };
    try {
      const r1 = await tw.send('sms', '+447700900123', 'Hello');
      const r2 = await tw.send('whatsapp', '+447700900123', 'Hello');
      assert.ok(r1.ok && r1.providerMessageId === 'SM123' && r2.ok);
      assert.ok(calls[0].url.includes(`/Accounts/${fakeSid}/Messages.json`));
      assert.strictEqual(calls[0].init.headers.Authorization, `Basic ${Buffer.from(`${fakeSid}:secret-token`).toString('base64')}`);
      const f0 = new URLSearchParams(calls[0].init.body.toString()); const f1 = new URLSearchParams(calls[1].init.body.toString());
      assert.strictEqual(f0.get('To'), '+447700900123'); assert.strictEqual(f0.get('From'), '+441234567890');
      assert.strictEqual(f1.get('To'), 'whatsapp:+447700900123'); assert.strictEqual(f1.get('From'), 'whatsapp:+14155238886');
    } finally { global.fetch = realFetch; }
  });

  await check('Twilio: a rejected number is a permanent failure, a server error can be retried, WhatsApp without a sender is unsupported', async () => {
    global.fetch = async () => ({ ok: false, status: 400, json: async () => ({ code: 21211, message: 'Invalid To number' }) });
    try { const r = await tw.send('sms', '+447700900123', 'x'); assert.ok(!r.ok && r.permanent && /21211/.test(r.error)); } finally { global.fetch = realFetch; }
    global.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
    try { const r = await tw.send('sms', '+447700900123', 'x'); assert.ok(!r.ok && !r.permanent); } finally { global.fetch = realFetch; }
    assert.strictEqual(new TwilioAdapter(fakeSid, 't', '+44123', undefined, undefined).supports('whatsapp'), false);
  });

  await check('a failed send is kept as failed with its reason, and a permanent failure is not retried', async () => {
    const c = await make();
    await confirm(c.id);
    const real = new MessagingService({ query: (s, p) => db.query(s, p) });
    global.fetch = async () => ({ ok: false, status: 400, json: async () => ({ code: 21610, message: 'Recipient has opted out' }) });
    try {
      real.adapter = tw;
      await real.sweep();
      const r = await rows(c.id, 'confirmed');
      assert.strictEqual(r[0].status, 'failed');
      const row = (await db.query(`SELECT attempts, error FROM message_outbox WHERE booking_id = $1`, [c.id])).rows[0];
      assert.ok(row.attempts >= 3 && /opted out/.test(row.error), JSON.stringify(row));
    } finally { global.fetch = realFetch; }
  });

  await check('the health check reports how messaging is set up', async () => {
    const h = (await call('GET', '/api/v1/health')).body;
    assert.ok(['twilio', 'capture', 'off'].includes(h.messagingMode), JSON.stringify(h));
  });

  await db.end();
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll customer messaging checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
