/**
 * A customer's own account: edit details, change password, download data, close the account.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/account_self_service.test.js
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
  const email = `acct.${stamp}@example.test`;
  const PW = 'Account-Pass-1234';
  const reg = await call('POST', '/api/v1/auth/register', { email, password: PW, fullName: 'Acct Tester' });
  assert.strictEqual(reg.status, 201, reg.text);
  let token = reg.body.token;
  const userId = reg.body.user.id;
  const admin = (await call('POST', '/api/v1/auth/login', { email: 'admin@comfortchauffeur.com', password: 'ComfortChauffeur2026!' })).body.token;
  const support = (await call('POST', '/api/v1/auth/login', { email: 'operations@comfortchauffeur.com', password: 'ComfortChauffeur2026!' })).body.token;

  await check('a customer can change their name and phone; bad values are refused; nobody else is touched', async () => {
    const r = await call('PATCH', '/api/v1/me/profile', { fullName: 'Acct Renamed', phone: '+44 7700 900456' }, token);
    assert.strictEqual(r.status, 200, r.text);
    assert.strictEqual(r.body.fullName, 'Acct Renamed');
    assert.strictEqual(r.body.phone, '+44 7700 900456');
    assert.strictEqual((await call('PATCH', '/api/v1/me/profile', { fullName: 'A' }, token)).status, 400);
    assert.strictEqual((await call('PATCH', '/api/v1/me/profile', { phone: 'abc' }, token)).status, 400);
    assert.strictEqual((await call('PATCH', '/api/v1/me/profile', { fullName: 'No Token' })).status, 401);
    assert.strictEqual((await call('PATCH', '/api/v1/me/profile', { email: 'steal@example.test' }, token)).status, 400, 'email cannot be changed here');
  });

  await check('the profile change is audited', async () => {
    assert((await db.query(`SELECT 1 FROM audit_events WHERE entity_id = $1 AND action = 'profile.updated'`, [userId])).rows.length >= 1);
  });

  await check('changing the password needs the right current password and a 10+ character new one', async () => {
    assert.strictEqual((await call('POST', '/api/v1/me/password', { currentPassword: 'wrong-wrong-1', newPassword: 'Another-Pass-5678' }, token)).status, 401);
    assert.strictEqual((await call('POST', '/api/v1/me/password', { currentPassword: PW, newPassword: 'short' }, token)).status, 400);
    assert.strictEqual((await call('POST', '/api/v1/me/password', { currentPassword: PW, newPassword: PW }, token)).status, 400);
  });

  await check('a changed password signs the person out everywhere and the new one works', async () => {
    const NEW = 'Another-Pass-5678';
    const r = await call('POST', '/api/v1/me/password', { currentPassword: PW, newPassword: NEW }, token);
    assert.strictEqual(r.status, 200, r.text);
    assert.strictEqual((await call('GET', '/api/v1/me', null, token)).status, 401, 'old session ended');
    assert.strictEqual((await call('POST', '/api/v1/auth/login', { email, password: PW })).status, 401);
    const login = await call('POST', '/api/v1/auth/login', { email, password: NEW });
    assert.strictEqual(login.status, 201, login.text);
    token = login.body.token;
  });

  await check('the data download holds the person\'s own details and nothing internal', async () => {
    const r = await call('GET', '/api/v1/me/export', null, token);
    assert.strictEqual(r.status, 200, r.text);
    assert.strictEqual(r.body.profile.email, email);
    assert(Array.isArray(r.body.bookings) && Array.isArray(r.body.quotations));
    assert(!JSON.stringify(r.body).includes('password'), 'no credentials');
    assert(!JSON.stringify(r.body).includes('internal_notes'), 'no internal notes');
    assert.strictEqual((await call('GET', '/api/v1/me/export')).status, 401);
  });

  let reqId;
  await check('a customer can ask to close their account, once, and withdraw it', async () => {
    const r = await call('POST', '/api/v1/me/deletion-request', { reason: 'No longer needed' }, token);
    assert([200, 201].includes(r.status), r.text);
    reqId = r.body.id;
    assert.strictEqual((await call('POST', '/api/v1/me/deletion-request', {}, token)).status, 409, 'only one waiting request');
    assert.strictEqual((await call('GET', '/api/v1/me/deletion-request', null, token)).body.status, 'pending');
    assert.strictEqual((await call('DELETE', '/api/v1/me/deletion-request', null, token)).status, 200);
    const again = await call('POST', '/api/v1/me/deletion-request', { reason: 'Changed my mind again' }, token);
    assert([200, 201].includes(again.status), again.text);
    reqId = again.body.id;
    assert((await db.query(`SELECT 1 FROM user_notifications WHERE title = 'Account closure requested' AND data->>'requestId' = $1`, [reqId])).rows.length >= 1, 'staff told');
  });

  await check('only an administrator completes it; the personal details go, the sign-in stops, the email is queued', async () => {
    assert.strictEqual((await call('POST', `/api/v1/admin/account-closures/${reqId}/decision`, { action: 'complete' }, token)).status, 403, 'customer cannot');
    assert.strictEqual((await call('POST', `/api/v1/admin/account-closures/${reqId}/decision`, { action: 'complete' }, support)).status, 403, 'operations cannot');
    assert.strictEqual((await call('POST', `/api/v1/admin/account-closures/${reqId}/decision`, { action: 'reject' }, admin)).status, 400, 'a reason is needed to refuse');
    const list = await call('GET', '/api/v1/admin/account-closures?status=pending', null, admin);
    assert(list.body.some((x) => x.id === reqId));
    const done = await call('POST', `/api/v1/admin/account-closures/${reqId}/decision`, { action: 'complete' }, admin);
    assert([200, 201].includes(done.status), done.text);
    const p = (await db.query(`SELECT email, full_name, phone, status FROM profiles WHERE id = $1`, [userId])).rows[0];
    assert.strictEqual(p.full_name, 'Closed account');
    assert(!p.phone && !p.email.includes(stamp), 'details removed');
    assert.strictEqual((await call('POST', '/api/v1/auth/login', { email, password: 'Another-Pass-5678' })).status, 401, 'cannot sign in');
    assert.strictEqual((await call('GET', '/api/v1/me', null, token)).status, 401, 'old session ended');
    assert((await db.query(`SELECT 1 FROM email_outbox WHERE recipient = $1 AND subject LIKE '%closed%'`, [email])).rows.length === 1, 'confirmation to the old address');
    assert.strictEqual((await call('POST', `/api/v1/admin/account-closures/${reqId}/decision`, { action: 'complete' }, admin)).status, 409, 'once only');
  });

  await check('an account with an unfinished booking cannot be closed, and staff accounts cannot use this at all', async () => {
    const e2 = `acct2.${stamp}@example.test`;
    const r2 = await call('POST', '/api/v1/auth/register', { email: e2, password: PW, fullName: 'Has Booking' });
    const start = new Date(Date.now() + 500 * 86400000); start.setUTCHours(9, 0, 0, 0);
    const b = await call('POST', '/api/v1/booking-requests', {
      vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point', pickupDateTime: start.toISOString(),
      requestedDropoffDateTime: new Date(start.getTime() + 7200000).toISOString(), pickupAddress: '10 Downing Street, London SW1A 2AA',
      dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA', passengers: 1, largeSuitcases: 0, cabinBags: 1, bookerName: 'Has Booking',
      bookerEmail: e2, bookerPhone: '+44 7700 900111', isPassengerBooker: true, termsAccepted: true
    }, r2.body.token);
    assert.strictEqual(b.status, 201, b.text);
    assert.strictEqual((await call('POST', '/api/v1/me/deletion-request', {}, r2.body.token)).status, 409);
    assert.strictEqual((await call('POST', '/api/v1/me/deletion-request', {}, admin)).status, 403);
    await db.query(`DELETE FROM profiles WHERE id = $1`, [r2.body.user.id]).catch(() => undefined);
  });

  await db.query(`DELETE FROM email_outbox WHERE recipient = $1`, [email]);
  await db.query(`DELETE FROM account_deletion_requests WHERE user_id = $1`, [userId]);
  await db.query(`DELETE FROM profiles WHERE id = $1`, [userId]).catch(() => undefined);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll account self-service checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
