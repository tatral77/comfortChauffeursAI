/**
 * Email flows: booking confirmation to the client, and quotation sent / accepted emails to BOTH the
 * client and the office mailbox. Checks the outbox (what will be sent, to whom).
 *
 *   ENV_FILE=.env.test PORT=4012 node apps/api/dist/main      # test API (captures mail, never sends)
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/email_flows.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
const OFFICE = process.env.BOOKING_TO_EMAIL || 'info@comfortchauffeur.com';

async function call(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const stamp = crypto.randomBytes(4).toString('hex');
  const email = `emailflow.${stamp}@example.test`;
  const reg = await call('POST', '/api/v1/auth/register', null, { email, password: 'EmailFlow-Test-99', fullName: 'Email Flow' });
  assert.strictEqual(reg.status, 201, JSON.stringify(reg.body));
  const ops = await call('POST', '/api/v1/auth/login', null, { email: 'operations@comfortchauffeur.com', password: 'ComfortChauffeur2026!' });
  assert(ops.body.token, 'operations login (seed users required)');

  const day = new Date(Date.now() + 5 * 86400000);
  const pickup = new Date(day.setHours(10, 0, 0, 0)).toISOString();
  const drop = new Date(day.setHours(12, 0, 0, 0)).toISOString();
  const booking = await call('POST', '/api/v1/booking-requests', reg.body.token, {
    vehicleSlug: 'mercedes-benz-e-class', serviceType: 'point-to-point', pickupDateTime: pickup, requestedDropoffDateTime: drop,
    pickupAddress: '10 Downing Street, London', dropoffAddress: 'Claridges, Brook Street, London', passengers: 1, largeSuitcases: 1, cabinBags: 1,
    bookerName: 'Email Flow', bookerEmail: email, bookerPhone: '+44 7700 900123', isPassengerBooker: true, termsAccepted: true
  });
  assert.strictEqual(booking.status, 201, JSON.stringify(booking.body));
  const ref = booking.body.reference;
  const bookingRow = (await db.query('SELECT id FROM bookings WHERE public_reference = $1', [ref])).rows[0];

  const outbox = async (where, params) => (await db.query(`SELECT template, recipient, reply_to, subject, status, payload FROM email_outbox WHERE ${where} ORDER BY created_at`, params)).rows;

  await check('booking request queues a confirmation email to the client (and one to the office)', async () => {
    const rows = await outbox(`associated_record_id = $1`, [bookingRow.id]);
    const client = rows.find((r) => r.template === 'booking_customer_acknowledgment');
    const office = rows.find((r) => r.template === 'booking_office_notification');
    assert(client, 'client confirmation row');
    assert.strictEqual(client.recipient, email);
    assert(client.subject.includes(ref), 'subject carries the reference');
    assert(/subject to|reviewing/i.test(client.payload.rawContent), 'wording does not claim a confirmed booking');
    assert(office, 'office notification row');
    assert.strictEqual(office.recipient, OFFICE);
    assert.strictEqual(office.reply_to, email, 'office can reply straight to the client');
  });

  const draft = await call('POST', '/quotes/draft', ops.body.token, {
    bookingId: bookingRow.id, currency: 'GBP',
    lines: [{ lineType: 'base_fare', description: 'E-Class Chauffeur Service', unitPricePence: 12000, quantity: 1 }],
    inclusions: ['Meet and greet'], exclusions: ['Parking']
  });
  assert.strictEqual(draft.status, 201, JSON.stringify(draft.body));
  const quoteId = draft.body.id;

  await check('issuing a quotation emails the client AND the office', async () => {
    const issue = await call('POST', `/quotes/${quoteId}/issue`, ops.body.token);
    assert([200, 201].includes(issue.status), JSON.stringify(issue.body));
    const rows = await outbox(`associated_record_id = $1 AND template = 'quote_issued'`, [quoteId]);
    const toClient = rows.filter((r) => r.recipient === email);
    const toOffice = rows.filter((r) => r.recipient === OFFICE);
    assert.strictEqual(toClient.length, 1, `client rows: ${toClient.length}`);
    assert.strictEqual(toOffice.length, 1, `office rows: ${toOffice.length}`);
    assert(toOffice[0].subject.includes(email), 'office copy says who it was sent to');
    assert.strictEqual(toOffice[0].reply_to, email);
  });

  await check('re-sending the quotation also copies the office', async () => {
    const before = (await outbox(`associated_record_id = $1 AND template = 'quote_issued'`, [quoteId])).length;
    const r = await call('POST', `/quotes/${quoteId}/send-email`, ops.body.token);
    assert([200, 201].includes(r.status), `${r.status} ${JSON.stringify(r.body)}`);
    const rows = await outbox(`associated_record_id = $1 AND template = 'quote_issued'`, [quoteId]);
    assert.strictEqual(rows.length, before + 2, 'one more for the client and one for the office');
  });

  await check('accepting a quotation emails the client a confirmation AND notifies the office', async () => {
    const acc = await call('POST', `/quotes/${quoteId}/accept`, reg.body.token);
    assert([200, 201].includes(acc.status), `${acc.status} ${JSON.stringify(acc.body)}`);
    const rows = await outbox(`associated_record_id = $1 AND template IN ('quote_accepted', 'acceptance_confirmation')`, [quoteId]);
    const client = rows.find((r) => r.template === 'acceptance_confirmation');
    const office = rows.find((r) => r.template === 'quote_accepted');
    assert(client, 'client acceptance confirmation');
    assert.strictEqual(client.recipient, email);
    const total = (await db.query('SELECT total_pence FROM quote_versions WHERE id = $1', [quoteId])).rows[0].total_pence;
    assert(client.payload.rawContent.includes(ref), 'mentions the booking reference');
    assert(client.payload.rawContent.includes(`Accepted total: £${(total / 100).toFixed(2)}`), 'states the accepted total from the quotation');
    assert(!/chauffeur (has been|is) (assigned|allocated)|payment received/i.test(client.payload.rawContent), 'does not promise assignment or payment');
    assert(office, 'office notification');
    assert.strictEqual(office.recipient, OFFICE);
    assert.strictEqual(office.reply_to, email);
  });

  await check('all of these emails are delivered by the outbox worker (not stuck pending)', async () => {
    // The worker sends 10 per tick, so after a busy suite run our mail may wait behind a backlog.
    let pending = [];
    for (let i = 0; i < 45; i++) {
      const rows = await db.query(
        `SELECT status, count(*)::int n FROM email_outbox WHERE associated_record_id = ANY($1) GROUP BY status`,
        [[bookingRow.id, quoteId]]
      );
      pending = rows.rows.filter((r) => ['pending', 'failed'].includes(r.status));
      if (pending.length === 0) break;
      await new Promise((r) => setTimeout(r, 2000));
    }
    assert.deepStrictEqual(pending, [], `still undelivered: ${JSON.stringify(pending)}`);
  });

  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll email flow checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
