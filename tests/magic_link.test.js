/**
 * Email sign-in links: only customer accounts, single use, 15 minutes, no account-existence leak, no spamming.
 *   DATABASE_URL=... DATABASE_SSL=false API_URL=http://localhost:4012 node tests/magic_link.test.js
 */
const assert = require('assert');
const { Client } = require('pg');
const API = process.env.API_URL || 'http://localhost:4000';
const api = (path, body, token) => fetch(`${API}/api/v1${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const stamp = Date.now();
  const email = `magic.${stamp}@example.test`;
  const staffEmail = `magicstaff.${stamp}@example.test`;
  const reg = await api('/auth/register', { email, password: 'A-long-test-password-1!', fullName: 'Magic Tester' });
  assert.strictEqual(reg.status, 201, 'register ' + reg.status);
  const reg2 = await api('/auth/register', { email: staffEmail, password: 'A-long-test-password-1!', fullName: 'Magic Staff' });
  const staffId = (await reg2.json()).user.id;
  await db.query(`INSERT INTO role_memberships (user_id, role) VALUES ($1, 'admin') ON CONFLICT DO NOTHING`, [staffId]);

  const linkFor = async (to) => {
    const r = await db.query(`SELECT payload FROM email_outbox WHERE recipient = $1 AND template = 'magic_link' ORDER BY created_at DESC LIMIT 1`, [to]);
    if (!r.rows[0]) return null;
    const m = /token=([\w-]+)/.exec(r.rows[0].payload.rawContent);
    return m && m[1];
  };
  const count = async (to) => Number((await db.query(`SELECT COUNT(*) FROM email_outbox WHERE recipient = $1 AND template = 'magic_link'`, [to])).rows[0].count);

  let token;
  await check('a customer gets a link and the answer does not reveal whether the account exists', async () => {
    const a = await api('/auth/magic-link/request', { email });
    const b = await api('/auth/magic-link/request', { email: `nobody.${stamp}@example.test` });
    assert.strictEqual(a.status, 200); assert.strictEqual(b.status, 200);
    assert.deepStrictEqual(await a.json(), await b.json());
    token = await linkFor(email);
    assert.ok(token, 'link emailed');
    assert.strictEqual(await count(`nobody.${stamp}@example.test`), 0);
  });
  await check('asking again straight away does not send a second email', async () => {
    await api('/auth/magic-link/request', { email });
    assert.strictEqual(await count(email), 1);
  });
  await check('an admin account gets no link', async () => {
    await api('/auth/magic-link/request', { email: staffEmail });
    assert.strictEqual(await count(staffEmail), 0);
  });
  await check('the link signs the customer in, once only', async () => {
    const r = await api('/auth/magic-link/verify', { token });
    assert.strictEqual(r.status, 200);
    const s = await r.json();
    assert.ok(s.token && s.refreshToken && s.user.email === email);
    assert.strictEqual((await api('/me', null, s.token)).status, 200);
    const again = await api('/auth/magic-link/verify', { token });
    assert.strictEqual(again.status, 400);
  });
  await check('a made-up or short token is refused', async () => {
    assert.ok((await api('/auth/magic-link/verify', { token: 'x'.repeat(43) })).status === 400);
    assert.ok((await api('/auth/magic-link/verify', { token: 'short' })).status === 400);
  });
  await check('an expired link is refused', async () => {
    await db.query(`UPDATE profiles SET id = id WHERE email = $1`, [email]);
    await db.query(`DELETE FROM email_outbox WHERE recipient = $1`, [email]);
    await db.query(`UPDATE auth_one_time_tokens SET created_at = NOW() - INTERVAL '2 minutes' WHERE purpose = 'magic_link' AND user_id = (SELECT id FROM profiles WHERE email = $1)`, [email]);
    await api('/auth/magic-link/request', { email });
    const t = await linkFor(email);
    assert.ok(t);
    await db.query(`UPDATE auth_one_time_tokens SET expires_at = NOW() - INTERVAL '1 minute' WHERE purpose = 'magic_link' AND consumed_at IS NULL AND user_id = (SELECT id FROM profiles WHERE email = $1)`, [email]);
    assert.strictEqual((await api('/auth/magic-link/verify', { token: t })).status, 400);
  });
  await check('a suspended account gets no link', async () => {
    await db.query(`UPDATE profiles SET status = 'suspended' WHERE email = $1`, [email]);
    await db.query(`UPDATE auth_one_time_tokens SET created_at = NOW() - INTERVAL '2 minutes' WHERE purpose = 'magic_link'`);
    const before = await count(email);
    await api('/auth/magic-link/request', { email });
    assert.strictEqual(await count(email), before);
  });

  await db.query(`DELETE FROM profiles WHERE email IN ($1, $2)`, [email, staffEmail]).catch(() => undefined);
  await db.end();
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll magic link checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
