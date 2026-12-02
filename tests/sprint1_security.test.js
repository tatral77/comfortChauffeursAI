/**
 * Sprint 1 security regression suite.
 * Needs: API running WITH throttling enabled (THROTTLE_DISABLED unset/false) and a NON-production
 * DATABASE_URL (this suite creates users and rolls back its other writes).
 *
 *   API_URL=http://localhost:4011 DATABASE_URL=... DATABASE_SSL=false node tests/sprint1_security.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4011';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
const ssl = process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false };

async function call(method, path, { headers = {}, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: data, headers: res.headers };
}

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push([true, name]);
    console.log(`PASS  ${name}`);
  } catch (e) {
    results.push([false, name]);
    console.log(`FAIL  ${name}\n      ${e.message}`);
  }
}

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl });
  await db.connect();
  const email = `s1.${crypto.randomBytes(5).toString('hex')}@example.test`;
  const password = 'CorrectHorse-Battery-9';
  let session;

  await check('registration rejects short passwords (validation now active)', async () => {
    const r = await call('POST', '/api/v1/auth/register', { body: { email: 'weak@example.test', password: 'short', fullName: 'Weak Pass' } });
    assert.strictEqual(r.status, 400);
  });

  await check('registration rejects malformed/typed-wrong bodies without a 500', async () => {
    const r = await call('POST', '/api/v1/auth/login', { body: { email: { $ne: 1 }, password: 12345 } });
    assert.strictEqual(r.status, 400);
  });

  await check('register issues access + refresh token; password stored with scrypt', async () => {
    const r = await call('POST', '/api/v1/auth/register', { body: { email, password, fullName: 'Sprint One' } });
    assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    assert.ok(r.body.token && r.body.refreshToken);
    session = r.body;
    const h = await db.query('SELECT password_hash FROM profiles WHERE email = $1', [email]);
    assert.ok(h.rows[0].password_hash.startsWith('scrypt$'));
  });

  await check('JWT carries iss/aud/tv/jti and alg=none tokens are rejected', async () => {
    const [h, p] = session.token.split('.');
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
    assert.ok(payload.iss && payload.aud && payload.jti && payload.tv === 0);
    const none = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${p}.`;
    const r = await call('GET', '/api/v1/me', { headers: { Authorization: `Bearer ${none}` } });
    assert.strictEqual(r.status, 401);
  });

  await check('tampered payload (role escalation) is rejected', async () => {
    const [h, p, s] = session.token.split('.');
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
    payload.roles = ['admin'];
    const forged = `${h}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${s}`;
    const r = await call('GET', '/admin/dashboard', { headers: { Authorization: `Bearer ${forged}` } });
    assert.strictEqual(r.status, 401);
  });

  await check('refresh rotates; reuse of an old refresh token revokes the family', async () => {
    const r1 = await call('POST', '/api/v1/auth/refresh', { body: { refreshToken: session.refreshToken } });
    assert.strictEqual(r1.status, 201);
    const reuse = await call('POST', '/api/v1/auth/refresh', { body: { refreshToken: session.refreshToken } });
    assert.strictEqual(reuse.status, 401);
    const child = await call('POST', '/api/v1/auth/refresh', { body: { refreshToken: r1.body.refreshToken } });
    assert.strictEqual(child.status, 401);
  });

  await check('logout revokes already-issued access tokens immediately', async () => {
    const login = await call('POST', '/api/v1/auth/login', { body: { email, password } });
    assert.strictEqual(login.status, 201);
    const ok = await call('GET', '/api/v1/me', { headers: { Authorization: `Bearer ${login.body.token}` } });
    assert.strictEqual(ok.status, 200);
    const out = await call('POST', '/api/v1/auth/logout', { headers: { Authorization: `Bearer ${login.body.token}` } });
    assert.strictEqual(out.status, 201);
    const after = await call('GET', '/api/v1/me', { headers: { Authorization: `Bearer ${login.body.token}` } });
    assert.strictEqual(after.status, 401);
  });

  await check('password reset: generic answer, single-use token, old sessions revoked, new password works', async () => {
    const unknown = await call('POST', '/api/v1/auth/password/forgot', { body: { email: 'nobody@example.test' } });
    const known = await call('POST', '/api/v1/auth/password/forgot', { body: { email } });
    assert.strictEqual(unknown.status, 200);
    assert.deepStrictEqual(unknown.body, known.body, 'response must not reveal account existence');
    const ob = await db.query(
      `SELECT payload FROM email_outbox WHERE recipient = $1 AND template = 'password_reset' ORDER BY created_at DESC LIMIT 1`, [email]);
    const token = (ob.rows[0].payload.rawContent.match(/token=([A-Za-z0-9_-]+)/) || [])[1];
    assert.ok(token, 'reset link present in queued email');
    const newPassword = 'Another-Strong-Pass-42';
    const reset = await call('POST', '/api/v1/auth/password/reset', { body: { token, password: newPassword } });
    assert.strictEqual(reset.status, 200);
    const again = await call('POST', '/api/v1/auth/password/reset', { body: { token, password: newPassword } });
    assert.strictEqual(again.status, 400, 'token is single-use');
    const oldLogin = await call('POST', '/api/v1/auth/login', { body: { email, password } });
    assert.strictEqual(oldLogin.status, 401);
    const newLogin = await call('POST', '/api/v1/auth/login', { body: { email, password: newPassword } });
    assert.strictEqual(newLogin.status, 201);
  });

  await check('email verification link verifies the account once', async () => {
    const ob = await db.query(
      `SELECT payload FROM email_outbox WHERE recipient = $1 AND template = 'email_verification' ORDER BY created_at DESC LIMIT 1`, [email]);
    const token = (ob.rows[0].payload.rawContent.match(/token=([A-Za-z0-9_-]+)/) || [])[1];
    assert.ok(token);
    const v = await call('POST', '/api/v1/auth/email/verify', { body: { token } });
    assert.strictEqual(v.status, 200);
    const row = await db.query('SELECT email_verified_at FROM profiles WHERE email = $1', [email]);
    assert.ok(row.rows[0].email_verified_at);
    const again = await call('POST', '/api/v1/auth/email/verify', { body: { token } });
    assert.strictEqual(again.status, 400);
  });

  await check('account locks after 5 wrong passwords (429), even for the right password', async () => {
    const lockEmail = `lock.${crypto.randomBytes(5).toString('hex')}@example.test`;
    await call('POST', '/api/v1/auth/register', { body: { email: lockEmail, password, fullName: 'Lock Test' } });
    for (let i = 0; i < 5; i++) {
      const r = await call('POST', '/api/v1/auth/login', { body: { email: lockEmail, password: 'wrong-password-' + i } });
      assert.strictEqual(r.status, 401);
    }
    const locked = await call('POST', '/api/v1/auth/login', { body: { email: lockEmail, password } });
    assert.strictEqual(locked.status, 429);
  });

  await check('security headers + request id are present on API responses', async () => {
    const r = await call('GET', '/api/v1/health');
    assert.ok(r.headers.get('x-content-type-options') === 'nosniff');
    assert.ok(r.headers.get('strict-transport-security'));
    assert.ok(r.headers.get('content-security-policy'));
    assert.ok(r.headers.get('x-request-id'));
    assert.ok(!r.headers.get('x-powered-by'));
  });

  await check('CORS: listed origin allowed, unlisted origin gets no CORS headers', async () => {
    const good = await fetch(`${API}/api/v1/health`, { headers: { Origin: 'http://localhost:3000' } });
    assert.strictEqual(good.headers.get('access-control-allow-origin'), 'http://localhost:3000');
    const bad = await fetch(`${API}/api/v1/health`, { headers: { Origin: 'https://evil.example' } });
    assert.strictEqual(bad.headers.get('access-control-allow-origin'), null);
  });

  await check('error responses never leak SQL/stack details and carry a request id', async () => {
    const r = await call('GET', '/api/v1/vehicles/%27%20OR%201=1--');
    assert.ok(r.body && r.body.requestId);
    assert.ok(!JSON.stringify(r.body).match(/syntax|pg_|SELECT|at \w+\.\w+ \(/i));
  });

  await check('database: anon/authenticated roles cannot read application tables (RLS + grants)', async () => {
    for (const role of ['anon', 'authenticated']) {
      for (const table of ['bookings', 'profiles', 'payment_transactions', 'physical_vehicles', 'refresh_tokens']) {
        await db.query('BEGIN');
        await db.query(`SET LOCAL ROLE ${role}`);
        let denied = false;
        try { await db.query(`SELECT 1 FROM ${table} LIMIT 1`); } catch (e) { denied = e.code === '42501'; }
        await db.query('ROLLBACK');
        assert.ok(denied, `${role} must be denied on ${table}`);
      }
    }
    await db.query('BEGIN');
    await db.query('SET LOCAL ROLE anon');
    const v = await db.query('SELECT count(*)::int AS c FROM vehicles');
    await db.query('ROLLBACK');
    assert.ok(v.rows[0].c >= 1, 'anon can still read published vehicles');
  });

  await check('database: every public table has RLS enabled', async () => {
    const r = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' AND NOT rowsecurity`);
    assert.strictEqual(r.rows.length, 0, 'RLS disabled on: ' + r.rows.map((x) => x.tablename).join(', '));
  });

  await check('database: overlapping committed reservations for one resource are impossible', async () => {
    const job = await db.query('SELECT id FROM booking_jobs LIMIT 1');
    assert.ok(job.rows.length, 'needs at least one booking job (run the acceptance suites first)');
    const resource = crypto.randomUUID();
    await db.query('BEGIN');
    try {
      const ins = `INSERT INTO resource_reservations (resource_type, resource_id, job_id, start_time, end_time, status)
                   VALUES ('vehicle', $1, $2, $3, $4, 'committed')`;
      await db.query(ins, [resource, job.rows[0].id, '2031-01-01T10:00:00Z', '2031-01-01T12:00:00Z']);
      let code = null;
      try { await db.query(ins, [resource, job.rows[0].id, '2031-01-01T11:00:00Z', '2031-01-01T13:00:00Z']); } catch (e) { code = e.code; }
      assert.strictEqual(code, '23P01', 'exclusion violation expected');
    } finally {
      await db.query('ROLLBACK');
    }
  });

  await check('sandbox payment confirm: anonymous 401, unknown attempt 404 (browser cannot invent payments)', async () => {
    const anon = await call('POST', '/api/v1/finance/payments/sandbox/confirm', { body: { externalReference: 'pi_test_x' } });
    assert.strictEqual(anon.status, 401);
    const login = await call('POST', '/api/v1/auth/register', { body: { email: `pay.${crypto.randomBytes(5).toString('hex')}@example.test`, password, fullName: 'Pay Test' } });
    assert.strictEqual(login.status, 201);
    const unknown = await call('POST', '/api/v1/finance/payments/sandbox/confirm', {
      headers: { Authorization: `Bearer ${login.body.token}` }, body: { externalReference: 'pi_test_does_not_exist' } });
    assert.strictEqual(unknown.status, 404);
  });

  await check('rate limit: contact form returns 429 after 5 requests per 10 minutes', async () => {
    let last = 0;
    for (let i = 0; i < 7; i++) last = (await call('POST', '/api/v1/contact-enquiries', { body: {} })).status;
    assert.strictEqual(last, 429);
  });

  await db.end();
  const failed = results.filter((r) => !r[0]).length;
  console.log(`\n${results.length - failed}/${results.length} Sprint 1 checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
