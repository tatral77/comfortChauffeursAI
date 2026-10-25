/**
 * Password reset and email verification by emailed one-time link.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/password_reset.test.js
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

  const stamp = crypto.randomBytes(4).toString('hex');
  const email = `pw.reset.${stamp}@example.test`;
  const OLD = 'Original-Pass-1234';
  const NEW = 'Brand-New-Pass-5678';
  const reg = await call('POST', '/api/v1/auth/register', { email, password: OLD, fullName: 'Reset Tester' });
  assert.strictEqual(reg.status, 201, reg.text);
  const userId = reg.body.user.id;

  /** The newest link emailed to the person: its token is only ever in the email. */
  const latestToken = async (template) => {
    const rows = (await db.query(`SELECT payload FROM email_outbox WHERE recipient = $1 AND template = $2 ORDER BY created_at DESC LIMIT 1`, [email, template])).rows;
    const m = rows.length ? String(rows[0].payload.rawContent).match(/token=([A-Za-z0-9_-]+)/) : null;
    return m ? m[1] : null;
  };

  await check('registering needs at least 10 characters (the web form now says so too)', async () => {
    const short = await call('POST', '/api/v1/auth/register', { email: `short.${stamp}@example.test`, password: '123456789', fullName: 'Too Short' });
    assert.strictEqual(short.status, 400);
    const ok = await call('POST', '/api/v1/auth/register', { email: `ten.${stamp}@example.test`, password: '1234567890', fullName: 'Just Enough' });
    assert.strictEqual(ok.status, 201, ok.text);
    await db.query(`DELETE FROM profiles WHERE email IN ($1, $2)`, [`short.${stamp}@example.test`, `ten.${stamp}@example.test`]);
  });

  await check('asking for a reset gives the same answer for a known and an unknown address', async () => {
    const known = await call('POST', '/api/v1/auth/password/forgot', { email });
    const unknown = await call('POST', '/api/v1/auth/password/forgot', { email: `nobody.${stamp}@example.test` });
    assert.strictEqual(known.status, 200);
    assert.strictEqual(unknown.status, 200);
    assert.deepStrictEqual(known.body, unknown.body);
    assert((await db.query(`SELECT 1 FROM email_outbox WHERE recipient = $1`, [`nobody.${stamp}@example.test`])).rows.length === 0, 'no email for an unknown address');
  });

  let token;
  await check('the reset email carries a link to the web reset page', async () => {
    token = await latestToken('password_reset');
    assert(token && token.length >= 20, 'token in email');
    const row = (await db.query(`SELECT payload FROM email_outbox WHERE recipient = $1 AND template = 'password_reset' ORDER BY created_at DESC LIMIT 1`, [email])).rows[0];
    assert(/\/auth\/reset-password\?token=/.test(row.payload.rawContent), 'link goes to /auth/reset-password');
  });

  await check('a wrong or too-short password is refused and the link stays usable', async () => {
    assert.strictEqual((await call('POST', '/api/v1/auth/password/reset', { token: 'x'.repeat(30), password: NEW })).status, 400);
    assert.strictEqual((await call('POST', '/api/v1/auth/password/reset', { token, password: 'short' })).status, 400);
  });

  await check('a valid link sets the new password; the old one stops working and the new one signs in', async () => {
    const r = await call('POST', '/api/v1/auth/password/reset', { token, password: NEW });
    assert.strictEqual(r.status, 200, r.text);
    assert.strictEqual((await call('POST', '/api/v1/auth/login', { email, password: OLD })).status, 401);
    const login = await call('POST', '/api/v1/auth/login', { email, password: NEW });
    assert([200, 201].includes(login.status), login.text);
  });

  await check('the link works once only, and earlier sessions are signed out', async () => {
    assert.strictEqual((await call('POST', '/api/v1/auth/password/reset', { token, password: 'Another-Pass-9999' })).status, 400);
    const stale = await call('GET', '/api/v1/me', null, reg.body.token);
    assert.strictEqual(stale.status, 401, 'the token from before the reset is rejected');
  });

  await check('an expired link is refused', async () => {
    await call('POST', '/api/v1/auth/password/forgot', { email });
    const t = await latestToken('password_reset');
    await db.query(`UPDATE auth_one_time_tokens SET expires_at = NOW() - interval '1 minute' WHERE user_id = $1 AND purpose = 'password_reset' AND consumed_at IS NULL`, [userId]);
    assert.strictEqual((await call('POST', '/api/v1/auth/password/reset', { token: t, password: 'Late-Pass-1234567' })).status, 400);
  });

  await check('a new request replaces the earlier link', async () => {
    await call('POST', '/api/v1/auth/password/forgot', { email });
    const first = await latestToken('password_reset');
    await call('POST', '/api/v1/auth/password/forgot', { email });
    const second = await latestToken('password_reset');
    assert.notStrictEqual(first, second);
    assert.strictEqual((await call('POST', '/api/v1/auth/password/reset', { token: first, password: 'Replaced-Pass-123' })).status, 400, 'older link dead');
    assert.strictEqual((await call('POST', '/api/v1/auth/password/reset', { token: second, password: 'Replaced-Pass-123' })).status, 200);
  });

  await check('the verification link confirms the email address once', async () => {
    const login = await call('POST', '/api/v1/auth/login', { email, password: 'Replaced-Pass-123' });
    assert([200, 201].includes(login.status), login.text);
    await db.query(`UPDATE profiles SET email_verified_at = NULL WHERE id = $1`, [userId]);
    assert.strictEqual((await call('POST', '/api/v1/auth/email/resend', null, login.body.token)).status, 200);
    const t = await latestToken('email_verification');
    assert(t, 'verification token emailed');
    const row = (await db.query(`SELECT payload FROM email_outbox WHERE recipient = $1 AND template = 'email_verification' ORDER BY created_at DESC LIMIT 1`, [email])).rows[0];
    assert(/\/auth\/verify-email\?token=/.test(row.payload.rawContent), 'link goes to /auth/verify-email');
    assert.strictEqual((await call('POST', '/api/v1/auth/email/verify', { token: t })).status, 200);
    assert((await db.query(`SELECT email_verified_at FROM profiles WHERE id = $1`, [userId])).rows[0].email_verified_at, 'verified');
    assert.strictEqual((await call('POST', '/api/v1/auth/email/verify', { token: t })).status, 400, 'once only');
  });

  await db.query(`DELETE FROM email_outbox WHERE recipient = $1`, [email]);
  await db.query(`DELETE FROM profiles WHERE id = $1`, [userId]).catch(() => undefined);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll password reset checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
