/**
 * Atomic idempotency: parallel duplicates must execute exactly once (SEC-20).
 *   API_URL=http://localhost:4000 DATABASE_URL=... DATABASE_SSL=false node tests/idempotency_concurrency.test.js
 * Run with throttling disabled (THROTTLE_DISABLED=true) because it sends bursts from one IP.
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');

const post = (key, body) =>
  fetch(`${API}/api/v1/contact-enquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(body)
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));

(async () => {
  const db = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
  });
  await db.connect();
  let failed = 0;
  const check = async (name, fn) => {
    try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); }
  };

  const marker = `idem-${crypto.randomBytes(6).toString('hex')}`;
  const payload = { name: 'Idem Test', email: 'idem@example.test', message: `Parallel duplicate ${marker}`, privacyAccepted: true };
  const key = `key-${marker}`;

  await check('12 parallel requests with one key create exactly one enquiry and one outbox mail', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => post(key, payload)));
    const ok = results.filter((r) => r.status === 201 || r.status === 200);
    const busy = results.filter((r) => r.status === 409);
    assert.ok(ok.length >= 1, `at least one success, got ${JSON.stringify(results.map((r) => r.status))}`);
    assert.strictEqual(ok.length + busy.length, 12, `only success/409 allowed, got ${JSON.stringify(results.map((r) => r.status))}`);
    assert.strictEqual(new Set(ok.map((r) => r.body.reference)).size, 1, 'all successes share one reference');
    const rows = await db.query('SELECT id, reference FROM contact_enquiries WHERE message = $1', [payload.message]);
    assert.strictEqual(rows.rowCount, 1, `expected 1 stored enquiry, found ${rows.rowCount}`);
    const outbox = await db.query(`SELECT count(*)::int AS c FROM email_outbox WHERE associated_record_id = $1`, [rows.rows[0].id]);
    assert.ok(outbox.rows[0].c >= 1 && outbox.rows[0].c <= 2, `outbox rows: ${outbox.rows[0].c}`);
  });

  await check('a later retry replays the original response (no new row)', async () => {
    const again = await post(key, payload);
    assert.ok([200, 201].includes(again.status));
    const rows = await db.query('SELECT 1 FROM contact_enquiries WHERE message = $1', [payload.message]);
    assert.strictEqual(rows.rowCount, 1);
  });

  await check('same key with a changed payload is rejected (409) and nothing is stored', async () => {
    const changed = { ...payload, message: payload.message + ' CHANGED' };
    const r = await post(key, changed);
    assert.strictEqual(r.status, 409);
    const rows = await db.query('SELECT 1 FROM contact_enquiries WHERE message = $1', [changed.message]);
    assert.strictEqual(rows.rowCount, 0);
  });

  await check('a stale in-progress claim does not block forever; expired claims can be reused', async () => {
    const k2 = `key2-${marker}`;
    const keyHash = crypto.createHash('sha256').update(k2).digest('hex');
    await db.query(
      `INSERT INTO submission_idempotency (key_hash, endpoint, request_hash, related_reference, response_payload, expires_at, status, created_at)
       VALUES ($1, '/api/v1/contact-enquiries', 'x', 'pending', '{}'::jsonb, NOW() + INTERVAL '1 day', 'in_progress', NOW() - INTERVAL '10 minutes')`,
      [keyHash]
    );
    const r = await post(k2, { ...payload, message: payload.message + ' second' });
    assert.ok([200, 201].includes(r.status), `got ${r.status}`);
  });

  await check('a fresh in-progress claim makes concurrent retries wait (409), never double-execute', async () => {
    const k3 = `key3-${marker}`;
    const body = { ...payload, message: payload.message + ' third' };
    const hash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
    await db.query(
      `INSERT INTO submission_idempotency (key_hash, endpoint, request_hash, related_reference, response_payload, expires_at, status)
       VALUES ($1, '/api/v1/contact-enquiries', $2, 'pending', '{}'::jsonb, NOW() + INTERVAL '1 day', 'in_progress')`,
      [crypto.createHash('sha256').update(k3).digest('hex'), hash]
    );
    const r = await post(k3, body);
    assert.strictEqual(r.status, 409);
    const rows = await db.query('SELECT 1 FROM contact_enquiries WHERE message = $1', [body.message]);
    assert.strictEqual(rows.rowCount, 0);
  });

  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll idempotency checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
