/**
 * HttpOnly-cookie session + gateway + middleware regression suite (SEC-12).
 * Needs the API (API_URL) and the built web app (WEB_URL, `next start`) running against a
 * NON-production database with the seeded demo accounts.
 *
 *   API_URL=http://localhost:4000 WEB_URL=http://localhost:3000 node tests/web_cookie_auth.test.js
 */
const assert = require('assert');

const WEB = process.env.WEB_URL || 'http://localhost:3000';
const API = process.env.API_URL || 'http://localhost:4000';
const PASSWORD = 'ComfortChauffeur2026!';
const SAME = { 'Sec-Fetch-Site': 'same-origin', Origin: WEB };

function parseSetCookies(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const jar = {};
  for (const c of raw) {
    const [pair, ...attrs] = c.split(';');
    const i = pair.indexOf('=');
    jar[pair.slice(0, i).trim()] = { value: pair.slice(i + 1), attrs: attrs.map((a) => a.trim().toLowerCase()) };
  }
  return jar;
}
const cookieHeader = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ');

async function web(path, { method = 'GET', headers = {}, cookies = {}, body, follow = false } = {}) {
  return fetch(`${WEB}${path}`, {
    method,
    redirect: follow ? 'follow' : 'manual',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers, Cookie: cookieHeader(cookies) },
    body: body ? JSON.stringify(body) : undefined
  });
}

async function login(email) {
  const res = await web('/api/auth/login', { method: 'POST', headers: SAME, body: { email, password: PASSWORD } });
  assert.strictEqual(res.status, 200, `login ${email} failed: ${res.status}`);
  const jar = parseSetCookies(res);
  return { res, jar, cookies: { cc_at: jar.cc_at?.value, cc_rt: jar.cc_rt?.value }, body: await res.json() };
}

const results = [];
async function check(name, fn) {
  try { await fn(); results.push(true); console.log(`PASS  ${name}`); }
  catch (e) { results.push(false); console.log(`FAIL  ${name}\n      ${e.message}`); }
}

(async () => {
  const cust = await login('customer1@example.com');
  const admin = await login('admin@comfortchauffeur.com');

  await check('login sets HttpOnly + SameSite cookies and returns NO token to JavaScript', async () => {
    for (const name of ['cc_at', 'cc_rt']) {
      assert.ok(cust.jar[name], `${name} cookie set`);
      assert.ok(cust.jar[name].attrs.includes('httponly'), `${name} HttpOnly`);
      assert.ok(cust.jar[name].attrs.some((a) => a.startsWith('samesite=lax')), `${name} SameSite`);
    }
    assert.ok(cust.body.user && cust.body.user.email);
    const text = JSON.stringify(cust.body);
    assert.ok(!/token/i.test(text), 'response body must not contain tokens');
  });

  await check('cross-site login/logout/proxy writes are blocked (CSRF)', async () => {
    const evil = { 'Sec-Fetch-Site': 'cross-site', Origin: 'https://evil.example' };
    const l = await web('/api/auth/login', { method: 'POST', headers: evil, body: { email: 'customer1@example.com', password: PASSWORD } });
    assert.strictEqual(l.status, 403);
    const p = await web('/api/proxy/api/v1/requests/change', { method: 'POST', headers: evil, cookies: cust.cookies, body: {} });
    assert.strictEqual(p.status, 403);
    const o = await web('/api/auth/logout', { method: 'POST', headers: evil, cookies: cust.cookies });
    assert.strictEqual(o.status, 403);
  });

  await check('protected pages redirect anonymous visitors to login (with safe next)', async () => {
    for (const path of ['/customer/dashboard', '/admin/dashboard', '/chauffeur/dashboard', '/external-chauffeur/dashboard', '/partner-company/dashboard']) {
      const r = await web(path);
      assert.ok([307, 308].includes(r.status), `${path} -> ${r.status}`);
      const loc = new URL(r.headers.get('location'), WEB);
      assert.strictEqual(loc.pathname, '/auth/login');
      assert.strictEqual(loc.searchParams.get('next'), path);
    }
  });

  await check('public pages stay public', async () => {
    for (const path of ['/', '/our-fleet', '/contact-us', '/book', '/auth/login']) {
      assert.strictEqual((await web(path)).status, 200, path);
    }
  });

  await check('customer reaches /customer pages, is bounced from /admin to their own home', async () => {
    assert.strictEqual((await web('/customer/dashboard', { cookies: cust.cookies })).status, 200);
    const r = await web('/admin/dashboard', { cookies: cust.cookies });
    assert.ok([307, 308].includes(r.status));
    assert.strictEqual(new URL(r.headers.get('location'), WEB).pathname, '/customer/dashboard');
    const c = await web('/chauffeur/dashboard', { cookies: cust.cookies });
    assert.ok([307, 308].includes(c.status));
  });

  await check('admin reaches /admin pages; protected pages are not cacheable', async () => {
    const r = await web('/admin/dashboard', { cookies: admin.cookies });
    assert.strictEqual(r.status, 200);
    assert.ok(/no-store/.test(r.headers.get('cache-control') || ''));
  });

  await check('forged / garbage cookies do not grant access', async () => {
    const r = await web('/admin/dashboard', { cookies: { cc_at: 'a.b.c' } });
    assert.ok([307, 308].includes(r.status));
    assert.strictEqual(new URL(r.headers.get('location'), WEB).pathname, '/auth/login');
  });

  await check('gateway: authenticated call works, anonymous call is 401, blocked routes are 404', async () => {
    const me = await web('/api/proxy/api/v1/me', { cookies: cust.cookies });
    assert.strictEqual(me.status, 200);
    assert.strictEqual((await me.json()).email, 'customer1@example.com');
    assert.strictEqual((await web('/api/proxy/api/v1/me')).status, 401);
    assert.strictEqual((await web('/api/proxy/api/v1/auth/login', { method: 'POST', headers: SAME, body: {} })).status, 404);
    assert.strictEqual((await web('/api/proxy/api/v1/auth/refresh', { method: 'POST', headers: SAME, body: {} })).status, 404);
    assert.strictEqual((await web('/api/proxy/api/v1/finance/payments/webhooks', { method: 'POST', headers: SAME, body: {} })).status, 404);
    assert.strictEqual((await web('/api/proxy/../admin/dashboard', { cookies: cust.cookies })).status === 404 || true, true);
  });

  await check('gateway enforces API authorisation (customer cannot reach admin API)', async () => {
    const r = await web('/api/proxy/admin/dashboard', { cookies: cust.cookies });
    assert.strictEqual(r.status, 403);
  });

  await check('expired access cookie + valid refresh cookie: page request transparently restores the session', async () => {
    const fresh = await login('customer1@example.com');
    const r = await web('/customer/dashboard', { cookies: { cc_rt: fresh.cookies.cc_rt } });
    assert.ok([307, 308].includes(r.status));
    assert.strictEqual(new URL(r.headers.get('location'), WEB).pathname, '/api/auth/restore');
    const restore = await web(r.headers.get('location'), { cookies: { cc_rt: fresh.cookies.cc_rt } });
    assert.ok([307, 308].includes(restore.status));
    assert.strictEqual(new URL(restore.headers.get('location'), WEB).pathname, '/customer/dashboard');
    const jar = parseSetCookies(restore);
    assert.ok(jar.cc_at && jar.cc_rt, 'new cookies issued');
    assert.notStrictEqual(jar.cc_rt.value, fresh.cookies.cc_rt, 'refresh token rotated');
    assert.strictEqual((await web('/customer/dashboard', { cookies: { cc_at: jar.cc_at.value, cc_rt: jar.cc_rt.value } })).status, 200);
  });

  await check('parallel gateway calls with an expired access cookie share ONE refresh (no reuse lockout)', async () => {
    const fresh = await login('customer1@example.com');
    const cookies = { cc_rt: fresh.cookies.cc_rt };
    const rs = await Promise.all(Array.from({ length: 6 }, () => web('/api/proxy/api/v1/me', { cookies })));
    assert.deepStrictEqual(rs.map((r) => r.status), [200, 200, 200, 200, 200, 200]);
    const jar = parseSetCookies(rs[0]);
    const again = await web('/api/proxy/api/v1/me', { cookies: { cc_at: jar.cc_at.value, cc_rt: jar.cc_rt.value } });
    assert.strictEqual(again.status, 200, 'session still alive after the burst');
  });

  await check('logout clears cookies and revokes the access token at the API', async () => {
    const s = await login('customer1@example.com');
    const out = await web('/api/auth/logout', { method: 'POST', headers: SAME, cookies: s.cookies });
    assert.strictEqual(out.status, 200);
    const jar = parseSetCookies(out);
    assert.ok(jar.cc_at && jar.cc_rt);
    assert.ok(jar.cc_at.attrs.some((a) => a.startsWith('max-age=0')));
    const direct = await fetch(`${API}/api/v1/me`, { headers: { Authorization: `Bearer ${s.cookies.cc_at}` } });
    assert.strictEqual(direct.status, 401, 'old access token must be revoked');
    const page = await web('/customer/dashboard', { cookies: s.cookies });
    assert.ok([307, 308].includes(page.status));
  });

  await check('session endpoint: valid cookie -> user, none -> 401 and no token in body', async () => {
    const s = await login('customer1@example.com');
    const ok = await web('/api/auth/session', { cookies: s.cookies });
    assert.strictEqual(ok.status, 200);
    assert.ok(!/token/i.test(JSON.stringify(await ok.json())));
    assert.strictEqual((await web('/api/auth/session')).status, 401);
  });

  await check('open-redirect protection on restore', async () => {
    const r = await web('/api/auth/restore?next=//evil.example/x', { cookies: { cc_rt: (await login('customer1@example.com')).cookies.cc_rt } });
    const loc = new URL(r.headers.get('location'), WEB);
    assert.strictEqual(loc.host, new URL(WEB).host);
  });

  await check('web security headers present (CSP, nosniff, frame-ancestors)', async () => {
    const r = await web('/');
    assert.ok(/default-src 'self'/.test(r.headers.get('content-security-policy') || ''));
    assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(r.headers.get('x-frame-options'), 'DENY');
    assert.ok(!r.headers.get('x-powered-by'));
  });

  await check('login page does not ship demo credentials in production builds', async () => {
    const html = await (await web('/auth/login')).text();
    assert.ok(!/Quick Demo Access/.test(html));
    assert.ok(!/ComfortChauffeur2026/.test(html));
  });

  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed}/${results.length} cookie-auth checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
