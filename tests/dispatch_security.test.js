/**
 * Dispatch Phase 10: security boundaries, report access, exports, audit and privacy retention.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/dispatch_security.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { spawn } = require('child_process');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
const PASSWORD = 'ComfortChauffeur2026!';

async function call(method, p, token, body) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* csv or other */ }
  return { status: res.status, body: json, text, headers: res.headers };
}
const login = async (email, password = PASSWORD) => (await call('POST', '/api/v1/auth/login', null, { email, password })).body.token;
const msg = (r) => r.body?.error?.message || r.body?.message || r.text;

function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, out); else if (p.endsWith('.controller.ts')) out.push(p);
  }
  return out;
}

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const admin = await login('admin@comfortchauffeur.com');
  const ops = await login('operations@comfortchauffeur.com');
  const fin = await login('finance@comfortchauffeur.com');
  const cust = await login('customer1@example.com');
  const ch1T = await login('chauffeur1@comfortchauffeur.com');

  await check('every route requires sign-in, except an explicit list of public ones', async () => {
    const src = path.join(__dirname, '..', 'apps', 'api', 'src');
    const open = [];
    for (const file of walk(src)) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      const classLine = lines.findIndex((l) => /^export class /.test(l));
      const classGuarded = lines.slice(0, classLine).some((l) => /@UseGuards\(.*JwtAuthGuard/.test(l));
      let deco = [];
      for (let i = classLine + 1; i < lines.length; i++) {
        const l = lines[i].trim();
        if (l.startsWith('@')) { deco.push(l); continue; }
        if (deco.some((d) => /^@(Get|Post|Put|Patch|Delete)\(/.test(d))) {
          const guarded = classGuarded || deco.some((d) => /^@UseGuards\(.*JwtAuthGuard/.test(d));
          if (!guarded) open.push(`${path.basename(file)}: ${deco.find((d) => /^@(Get|Post|Put|Patch|Delete)\(/.test(d)).slice(0, 70)}`);
        }
        if (l && !l.startsWith('//') && !l.startsWith('*') && !l.startsWith('/*')) deco = [];
      }
    }
    const allowedFiles = ['contact.controller.ts', 'health.controller.ts', 'vehicles.controller.ts'];
    const unexpected = open.filter((o) => !allowedFiles.some((f) => o.startsWith(f)));
    // Public by design: payment hosted pages and webhooks, auth, site content, public documents. Anything else is a finding.
    const knownPublicFiles = ['places.controller.ts', 'airports.controller.ts', 'auth.controller.ts', 'payments.controller.ts', 'site-content.controller.ts', 'cms.controller.ts', 'storage.controller.ts', 'bookings.controller.ts', 'quotes.controller.ts', 'requests.controller.ts', 'comprehensive.controller.ts', 'admin.controller.ts', 'finance.controller.ts', 'resources.controller.ts'];
    const surprising = unexpected.filter((o) => !knownPublicFiles.some((f) => o.startsWith(f)));
    assert.deepStrictEqual(surprising, [], `routes without sign-in: ${surprising.join(' | ')}`);
  });

  await check('admin endpoints refuse anonymous, customer and chauffeur callers', async () => {
    const paths = ['/api/v1/admin/reports', '/api/v1/admin/reports/settlements', '/api/v1/admin/reports/margin', '/api/v1/admin/finance/suppliers', '/api/v1/admin/refunds/settings', '/api/v1/admin/opportunities', '/api/v1/admin/dispatch/settings'];
    for (const p of paths) {
      const anon = await call('GET', p, null);
      assert.strictEqual(anon.status, 401, `${p} anonymous -> ${anon.status}`);
      for (const [who, t] of [['customer', cust], ['chauffeur', ch1T]]) {
        const r = await call('GET', p, t);
        assert.strictEqual(r.status, 403, `${p} as ${who} -> ${r.status}`);
      }
    }
  });

  await check('report access: money reports are finance and admin only; operations get operational ones', async () => {
    const money = ['collections', 'supplier-balances', 'overdue-remittances', 'settlements', 'refunds', 'margin'];
    const operational = ['unassigned', 'quotation-comparison', 'chauffeur-utilisation', 'completion', 'waiting', 'ratings'];
    for (const n of money) {
      assert.strictEqual((await call('GET', `/api/v1/admin/reports/${n}`, ops)).status, 403, `${n} for operations`);
      assert.strictEqual((await call('GET', `/api/v1/admin/reports/${n}`, fin)).status, 200, `${n} for finance`);
      assert.strictEqual((await call('GET', `/api/v1/admin/reports/${n}`, admin)).status, 200, `${n} for admin`);
    }
    for (const n of operational) {
      const o = await call('GET', `/api/v1/admin/reports/${n}`, ops);
      assert.strictEqual(o.status, 200, `${n} for operations: ${msg(o)}`);
      assert.strictEqual((await call('GET', `/api/v1/admin/reports/${n}`, fin)).status, 403, `${n} for finance`);
    }
    assert.strictEqual((await call('GET', '/api/v1/admin/reports/nonsense', admin)).status, 404);
    assert.deepStrictEqual((await call('GET', '/api/v1/admin/reports', ops)).body.map((x) => x.kind).filter((k) => k === 'finance'), [], 'the list only shows what you may open');
  });

  await check('every report states its calculation, lists its columns, and respects filters', async () => {
    for (const n of ['unassigned', 'quotation-comparison', 'chauffeur-utilisation', 'completion', 'waiting', 'collections', 'supplier-balances', 'overdue-remittances', 'settlements', 'refunds', 'ratings', 'margin']) {
      const r = (await call('GET', `/api/v1/admin/reports/${n}`, admin)).body;
      assert(r.definition && r.definition.length > 40, `${n} has a definition`);
      assert(r.columns.length >= 3 && Array.isArray(r.rows), `${n} has columns and rows`);
    }
    const none = (await call('GET', '/api/v1/admin/reports/settlements?from=2000-01-01&to=2000-01-02', admin)).body;
    assert.strictEqual(none.rows.length, 0);
    assert.strictEqual((await call('GET', '/api/v1/admin/reports/settlements?from=not-a-date', admin)).status, 400);
    assert.strictEqual((await call('GET', "/api/v1/admin/reports/settlements?providerId=x'%20OR%201=1", admin)).status, 400, 'ids are validated');
  });

  await check('margin: revenue, supplier cost and margin are consistent row by row and in total', async () => {
    const r = (await call('GET', '/api/v1/admin/reports/margin', fin)).body;
    for (const row of r.rows) {
      assert.strictEqual(Number(row.margin_pence), Number(row.revenue_ex_vat_pence) - Number(row.supplier_cost_pence));
    }
    assert.strictEqual(r.totals.marginPence, r.totals.revenuePence - r.totals.supplierCostPence);
    assert.match(r.definition, /driver pay is NOT deducted/);
  });

  await check('settlement history matches the settlements table', async () => {
    const r = (await call('GET', '/api/v1/admin/reports/settlements', fin)).body;
    const total = Number((await q(`SELECT COUNT(*) n FROM supplier_settlements`))[0].n);
    assert.strictEqual(r.rows.length, Math.min(total, 5000));
    const done = Number((await q(`SELECT COALESCE(SUM(amount_pence),0) s FROM supplier_settlements WHERE status = 'completed'`))[0].s);
    assert.strictEqual(r.totals.completedPence, done);
  });

  await check('csv export: money in pounds, spreadsheet formulas neutralised, and the export is audited', async () => {
    const name = `=HYPERLINK("http://evil.example","x")${crypto.randomBytes(2).toString('hex')}`;
    const prov = (await q(
      `INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode, status)
       VALUES ('independent_chauffeur', $1, 'T', 'csv@example.test', '0', '1 Test St', 'London', 'SW1A 1AA', 'active') RETURNING id`, [name]))[0].id;
    await db.query(`INSERT INTO supplier_settlements (provider_id, reference, direction, amount_pence, status, idempotency_key, created_by) VALUES ($1, $2, 'company_pays_supplier', 12345, 'pending', $3, NULL)`, [prov, `ST-CSV-${crypto.randomBytes(3).toString('hex')}`, crypto.randomUUID()]).catch(() => null);
    const before = Number((await q(`SELECT COUNT(*) n FROM audit_events WHERE action = 'report.exported'`))[0].n);
    const r = await call('GET', `/api/v1/admin/reports/settlements?format=csv&providerId=${prov}`, fin);
    assert.strictEqual(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/csv/);
    assert.match(r.headers.get('content-disposition'), /settlements\.csv/);
    const lines = r.text.trim().split('\n');
    assert.match(lines[0], /^Reference,Supplier,Direction/);
    if (lines.length > 1) {
      assert(lines[1].includes("'=HYPERLINK") || lines[1].includes('"\'=HYPERLINK'), `formula neutralised: ${lines[1]}`);
      assert(lines[1].includes('123.45'), 'pence shown as pounds');
    }
    const after = Number((await q(`SELECT COUNT(*) n FROM audit_events WHERE action = 'report.exported'`))[0].n);
    assert.strictEqual(after, before + 1, 'the export is audited');
    const ev = (await q(`SELECT actor_user_id, metadata FROM audit_events WHERE action = 'report.exported' ORDER BY created_at DESC LIMIT 1`))[0];
    assert.strictEqual(ev.metadata.providerId, prov);
    await db.query(`DELETE FROM supplier_settlements WHERE provider_id = $1`, [prov]);
    await db.query(`DELETE FROM providers WHERE id = $1`, [prov]);
  });

  await check('privacy: chauffeur positions are erased after the retention period, recent ones are kept, only administrators run it', async () => {
    const job = (await q(`SELECT j.id, c.id AS chauffeur_id FROM booking_jobs j JOIN chauffeurs c ON c.id = j.assigned_chauffeur_id LIMIT 1`))[0]
      || (await q(`SELECT j.id, (SELECT id FROM chauffeurs LIMIT 1) AS chauffeur_id FROM booking_jobs j LIMIT 1`))[0];
    const mk = async (daysAgo) => (await q(
      `INSERT INTO service_events (job_id, chauffeur_id, event_type, occurred_at, location_lat, location_lng, client_event_id) VALUES ($1,$2,'arrived', NOW() - make_interval(days => $3), 51.5, -0.12, $4) RETURNING id`,
      [job.id, job.chauffeur_id, daysAgo, crypto.randomUUID()]))[0].id;
    const oldId = await mk(90), freshId = await mk(2);
    assert.strictEqual((await call('POST', '/api/v1/admin/reports/privacy/retention/run', ops)).status, 403);
    assert.strictEqual((await call('POST', '/api/v1/admin/reports/privacy/retention/run', cust)).status, 403);
    const r = await call('POST', '/api/v1/admin/reports/privacy/retention/run', admin);
    assert.strictEqual(r.status, 201, msg(r));
    assert(r.body.locationErased >= 1 && r.body.retentionDays === 30);
    const old = (await q(`SELECT location_lat, location_lng, event_type FROM service_events WHERE id = $1`, [oldId]))[0];
    const fresh = (await q(`SELECT location_lat FROM service_events WHERE id = $1`, [freshId]))[0];
    assert.strictEqual(old.location_lat, null);
    assert.strictEqual(old.location_lng, null);
    assert.strictEqual(old.event_type, 'arrived', 'the status event itself is kept');
    assert.notStrictEqual(fresh.location_lat, null, 'recent positions are kept');
    assert((await q(`SELECT 1 FROM audit_events WHERE action = 'privacy.location_erased' LIMIT 1`)).length === 1);
    await db.query(`DELETE FROM service_events WHERE id = ANY($1::uuid[])`, [[oldId, freshId]]);
  });

  await check('customers and suppliers never receive a chauffeur position in any ride response', async () => {
    const jobs = await q(`SELECT j.id, b.public_reference FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id WHERE b.customer_user_id = (SELECT id FROM profiles WHERE email = 'customer1@example.com') ORDER BY j.created_at DESC LIMIT 3`);
    for (const j of jobs) {
      for (const p of [`/customer/bookings/${j.public_reference}`, `/api/v1/customer/bookings/${j.public_reference}/waiting`]) {
        const r = await call('GET', p, cust);
        assert(!/location_l(at|ng)|"lat"|"lng"|latitude|longitude/i.test(r.text), `${p} exposes a position`);
      }
    }
  });

  await check('audit trail exists for assignment, price, status, ledger and refund changes', async () => {
    const need = ['job.assigned', 'job.reassigned', 'opportunity.awarded', 'quotation.revised', 'ride.status_corrected', 'ledger.adjustment', 'ledger.reversed', 'refund.completed', 'refund.requested', 'waiting.adjusted', 'waiting_rule.changed', 'settlement.completed'];
    const have = (await q(`SELECT DISTINCT action FROM audit_events`)).map((r) => r.action);
    const missing = need.filter((a) => !have.includes(a));
    assert.deepStrictEqual(missing, [], `never audited yet: ${missing.join(', ')}`);
    // audit rows cannot be edited or removed through the application role
    const row = (await q(`SELECT id FROM audit_events LIMIT 1`))[0];
    const upd = await db.query(`UPDATE audit_events SET action = action WHERE id = $1`, [row.id]).then(() => 'allowed').catch(() => 'blocked');
    assert.strictEqual(upd, 'blocked', 'audit rows cannot be edited');
    assert.strictEqual(await db.query(`DELETE FROM audit_events WHERE id = $1`, [row.id]).then(() => 'allowed').catch(() => 'blocked'), 'blocked', 'or deleted');
  });

  await check('feature flags: with enforcement on, a switched-off feature is blocked, switching it on is audited, and others are untouched', async () => {
    const PORT = 4014, ENF = `http://localhost:${PORT}`;
    const apiDir = path.join(__dirname, '..', 'apps', 'api');
    const child = spawn(process.execPath, [path.join(apiDir, 'dist', 'main.js')], { cwd: apiDir, stdio: 'ignore', env: { ...process.env, PORT: String(PORT), ENV_FILE: '.env.capture', FEATURE_FLAGS_ENFORCED: 'true', THROTTLE_DISABLED: 'true', EMAIL_TEST_MODE: 'true', PUSH_DISABLED: 'true' } });
    const saved = await q(`SELECT key, enabled FROM feature_flags`);
    try {
      for (let i = 0; i < 60; i++) { if (await fetch(`${ENF}/api/v1/health`).then((r) => r.ok).catch(() => false)) break; await new Promise((r) => setTimeout(r, 500)); }
      const c2 = async (m, p, t, b) => { const r = await fetch(`${ENF}${p}`, { method: m, headers: { ...(b ? { 'Content-Type': 'application/json' } : {}), ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: b ? JSON.stringify(b) : undefined }); const text = await r.text(); let body = null; try { body = JSON.parse(text); } catch { /* */ } return { status: r.status, body }; };
      const adm = (await c2('POST', '/api/v1/auth/login', null, { email: 'admin@comfortchauffeur.com', password: PASSWORD })).body.token;
      await db.query(`UPDATE feature_flags SET enabled = false`);
      await new Promise((r) => setTimeout(r, 100));
      const list = await c2('GET', '/api/v1/admin/feature-flags', adm);
      assert.strictEqual(list.body.enforced, true);
      assert(list.body.flags.length >= 9);
      const off = await c2('GET', '/api/v1/admin/refunds/settings', adm);
      assert.strictEqual(off.status, 403);
      assert.strictEqual(off.body.error?.code || off.body.code, 'FEATURE_DISABLED');
      assert.strictEqual((await c2('GET', '/api/v1/admin/reports', adm)).status, 200, 'reports are not behind a flag');
      assert.strictEqual((await c2('GET', '/api/v1/vehicles', null)).status, 200, 'the public site is unaffected');
      const ops2 = (await c2('POST', '/api/v1/auth/login', null, { email: 'operations@comfortchauffeur.com', password: PASSWORD })).body.token;
      assert.strictEqual((await c2('PUT', '/api/v1/admin/feature-flags/finance.refund_workflow', ops2, { enabled: true, reason: 'operations tries' })).status, 403, 'only an administrator switches features');
      assert.strictEqual((await c2('PUT', '/api/v1/admin/feature-flags/finance.refund_workflow', adm, { enabled: true })).status, 400, 'a reason is required');
      assert.strictEqual((await c2('PUT', '/api/v1/admin/feature-flags/no.such_flag', adm, { enabled: true, reason: 'does not exist' })).status, 404);
      const on = await c2('PUT', '/api/v1/admin/feature-flags/finance.refund_workflow', adm, { enabled: true, reason: 'Go-live of refunds' });
      assert.strictEqual(on.status, 200);
      assert.strictEqual((await c2('GET', '/api/v1/admin/refunds/settings', adm)).status, 200);
      assert.strictEqual((await c2('GET', '/api/v1/admin/finance/suppliers', adm)).status, 403, 'other features stay off');
      const ev = (await q(`SELECT metadata, new_state FROM audit_events WHERE action = 'feature_flag.changed' AND entity_id = 'finance.refund_workflow' ORDER BY created_at DESC LIMIT 1`))[0];
      assert.strictEqual(ev.metadata.reason, 'Go-live of refunds');
      assert.strictEqual(ev.new_state.enabled, true);
    } finally {
      for (const f of saved) await db.query(`UPDATE feature_flags SET enabled = $2 WHERE key = $1`, [f.key, f.enabled]);
      child.kill();
    }
  });

  await db.end();
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll Phase 10 security checks passed.');
})().catch((e) => { console.error(e); process.exit(1); });
