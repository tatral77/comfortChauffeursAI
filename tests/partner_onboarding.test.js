/**
 * Partner (freelance chauffeur) onboarding: decision emails, partner directory, vehicles, groups.
 * Grows with each phase of improvements/partner-chauffeur-onboarding-plan.md.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/partner_onboarding.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');

async function call(method, path, token, body) {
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
const ok = (r) => r.status >= 200 && r.status < 300;

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const admin = (await call('POST', '/api/v1/auth/login', null, { email: 'admin@comfortchauffeur.com', password: 'ComfortChauffeur2026!' })).body.token;
  const ops = (await call('POST', '/api/v1/auth/login', null, { email: 'operations@comfortchauffeur.com', password: 'ComfortChauffeur2026!' })).body.token;
  const stamp = crypto.randomBytes(3).toString('hex');

  const newApplicant = async (label) => {
    const email = `po.${label}.${stamp}@example.test`;
    const reg = await call('POST', '/api/v1/auth/register', null, { email, password: 'Applicant-Pass-99', fullName: `Partner ${label}` });
    assert(ok(reg), reg.text);
    const token = reg.body.token;
    const apply = await call('POST', '/api/v1/work-with-us/apply', token, {
      applicantType: 'independent_chauffeur', businessName: `Partner ${label} Chauffeur Services`, contactName: `Partner ${label}`, contactEmail: email, contactPhone: '+44 7700 900123',
      addressLine1: '1 Test Street', city: 'London', postcode: 'W1K 7AA', experienceYears: 5, fleetSize: 1, serviceAreas: ['Greater London'], isDraft: false
    });
    assert(ok(apply), apply.text);
    const row = (await q(`SELECT a.id, a.user_id FROM partner_applications a JOIN profiles p ON p.id = a.user_id WHERE p.email = $1 ORDER BY a.created_at DESC LIMIT 1`, [email]))[0];
    return { email, token, appId: row.id, userId: row.user_id };
  };
  const review = (appId, body) => call('POST', `/api/v1/admin/providers/applications/${appId}/review`, admin, body);
  const mails = (email) => q(`SELECT subject, payload, template FROM email_outbox WHERE recipient = $1 AND template = 'partner_decision' ORDER BY created_at`, [email]);
  const notes = (userId) => q(`SELECT title, body, data FROM user_notifications WHERE user_id = $1 ORDER BY created_at`, [userId]);

  // ---------------- Phase 1: the applicant is told about every decision
  const A = await newApplicant('approve');
  await check('approving an application emails the applicant with a login link and next steps, and notifies them in the app', async () => {
    const r = await review(A.appId, { action: 'approve', notes: 'Welcome' });
    assert(ok(r), r.text);
    await new Promise((res) => setTimeout(res, 800));
    const m = await mails(A.email);
    assert.strictEqual(m.length, 1, 'exactly one email');
    assert.match(m[0].subject, /approved/i);
    assert.match(m[0].payload.plainText, /Log in to your console: .*\/auth\/login\?redirect=%2Fexternal-chauffeur%2Fdashboard/);
    assert.match(m[0].payload.plainText, /vehicle/i);
    assert.strictEqual(m[0].payload.ctaUrl.includes('/auth/login?redirect='), true);
    const n = (await notes(A.userId)).filter((x) => /approved/i.test(x.title));
    assert.strictEqual(n.length, 1);
    assert.strictEqual(n[0].data.route, '/(external-chauffeur)');
  });

  const B = await newApplicant('info');
  await check('asking for more information emails the reviewer note and links back to the application', async () => {
    const r = await review(B.appId, { action: 'request_information', notes: 'Please upload your PHV driver licence photo card.' });
    assert(ok(r), r.text);
    await new Promise((res) => setTimeout(res, 800));
    const m = await mails(B.email);
    assert.strictEqual(m.length, 1);
    assert.match(m[0].payload.plainText, /PHV driver licence photo card/);
    assert.match(m[0].payload.ctaUrl, /\/work-with-us$/);
    assert.strictEqual((await notes(B.userId)).some((x) => /more information/i.test(x.title)), true);
  });

  const C = await newApplicant('reject');
  await check('rejecting an application sends a courteous email with the reason, and no console link', async () => {
    const r = await review(C.appId, { action: 'reject', rejectionReason: 'We are not recruiting in your area right now.' });
    assert(ok(r), r.text);
    await new Promise((res) => setTimeout(res, 800));
    const m = await mails(C.email);
    assert.strictEqual(m.length, 1);
    assert.match(m[0].payload.plainText, /not recruiting in your area/);
    assert.strictEqual(m[0].payload.ctaUrl, '');
    assert(!/external-chauffeur/.test(m[0].payload.plainText), 'a rejected applicant is not sent to the console');
  });

  await check('the email is delivered by the outbox worker and is not a data dump', async () => {
    let status = 'pending';
    for (let i = 0; i < 30 && status === 'pending'; i++) {
      status = (await q(`SELECT status FROM email_outbox WHERE recipient = $1 AND template = 'partner_decision'`, [A.email]))[0].status;
      if (status === 'pending') await new Promise((res) => setTimeout(res, 2000));
    }
    assert.notStrictEqual(status, 'pending', 'delivered or at least attempted');
    const plain = (await mails(A.email))[0].payload.plainText;
    assert(!plain.includes('{') && !plain.includes('FULL STRUCTURED'), 'plain text is a letter, not JSON');
  });

  // ---------------- Phase 2: staff can see, edit and change the status of a partner
  const providerId = (await q(`SELECT provider_id FROM partner_applications WHERE id = $1`, [A.appId]))[0].provider_id;
  await check('the partner directory lists the approved partner with counts, and searches by name and email', async () => {
    const list = await call('GET', '/api/v1/admin/partners', ops);
    assert.strictEqual(list.status, 200, list.text);
    const row = list.body.find((r) => r.id === providerId);
    assert(row, 'partner is in the list');
    assert.strictEqual(row.status, 'active');
    assert.strictEqual(row.vehicles_total, 0);
    const found = await call('GET', `/api/v1/admin/partners?q=${encodeURIComponent(A.email)}`, ops);
    assert(found.body.some((r) => r.id === providerId));
    const none = await call('GET', '/api/v1/admin/partners?q=zzz-no-such-partner', ops);
    assert.strictEqual(none.body.length, 0);
    assert.strictEqual((await call('GET', '/api/v1/admin/partners', A.token)).status, 403, 'a partner cannot open the directory');
  });

  await check('the partner detail shows the original application, members, vehicles, documents, groups and history', async () => {
    const d = await call('GET', `/api/v1/admin/partners/${providerId}`, ops);
    assert.strictEqual(d.status, 200, d.text);
    assert.strictEqual(d.body.provider.contact_email, A.email);
    assert.strictEqual(d.body.provider.bank_details, undefined, 'bank details are not sent to this screen');
    assert.strictEqual(d.body.application.id, A.appId);
    assert(d.body.members.some((m) => m.email === A.email && m.role === 'driver'));
    for (const k of ['vehicles', 'documents', 'groups', 'jobs', 'history']) assert(Array.isArray(d.body[k]), k);
    assert.strictEqual(d.body.openJobs, 0);
    assert.strictEqual((await call('GET', `/api/v1/admin/partners/${crypto.randomUUID()}`, ops)).status, 404);
  });

  await check('staff edit partner details: validated, audited with before and after, and only by admin or operations', async () => {
    const bad = await call('PATCH', `/api/v1/admin/partners/${providerId}`, ops, { contactEmail: 'not-an-email' });
    assert.strictEqual(bad.status, 400, bad.text);
    assert.strictEqual((await call('PATCH', `/api/v1/admin/partners/${providerId}`, ops, { businessName: '   ' })).status, 400);
    const r = await call('PATCH', `/api/v1/admin/partners/${providerId}`, ops, { contactPhone: '+44 7700 900999', city: 'Reading', notAField: 'ignored' });
    assert.strictEqual(r.status, 200, r.text);
    assert.deepStrictEqual(r.body.fields.sort(), ['city', 'contactPhone']);
    const row = (await q(`SELECT contact_phone, city FROM providers WHERE id = $1`, [providerId]))[0];
    assert.strictEqual(row.city, 'Reading');
    const ev = (await q(`SELECT previous_state, new_state FROM audit_events WHERE entity_type = 'partner' AND entity_id = $1 AND action = 'partner.updated' ORDER BY created_at DESC LIMIT 1`, [providerId]))[0];
    assert.strictEqual(ev.previous_state.city, 'London');
    assert.strictEqual(ev.new_state.city, 'Reading');
    assert.strictEqual((await call('PATCH', `/api/v1/admin/partners/${providerId}`, A.token, { city: 'Leeds' })).status, 403);
    assert.strictEqual((await call('PATCH', `/api/v1/admin/partners/${providerId}`, ops, { city: 'Reading' })).body.changed, false, 'no change, no audit row');
  });

  await check('suspending needs a reason, is recorded, tells the partner by notice and email, and reactivating restores them', async () => {
    assert.strictEqual((await call('POST', `/api/v1/admin/partners/${providerId}/status`, ops, { status: 'suspended' })).status, 400, 'reason required');
    assert.strictEqual((await call('POST', `/api/v1/admin/partners/${providerId}/status`, ops, { status: 'banana', reason: 'whatever it is' })).status, 400);
    const s1 = await call('POST', `/api/v1/admin/partners/${providerId}/status`, ops, { status: 'suspended', reason: 'Insurance certificate under review' });
    assert.strictEqual(s1.status, 201, s1.text);
    assert.strictEqual(s1.body.changed, true);
    const row = (await q(`SELECT status, status_reason, status_changed_by FROM providers WHERE id = $1`, [providerId]))[0];
    assert.strictEqual(row.status, 'suspended');
    assert.strictEqual(row.status_reason, 'Insurance certificate under review');
    assert((await notes(A.userId)).some((n) => /suspended/i.test(n.title)));
    assert((await mails(A.email)).some((m) => /suspended/i.test(m.subject) && /Insurance certificate under review/.test(m.payload.plainText)));
    assert.strictEqual((await call('POST', `/api/v1/admin/partners/${providerId}/status`, ops, { status: 'suspended', reason: 'Insurance certificate under review' })).body.changed, false, 'same status again is a no-op');
    const s2 = await call('POST', `/api/v1/admin/partners/${providerId}/status`, ops, { status: 'active' });
    assert.strictEqual(s2.status, 201, s2.text);
    const back = (await q(`SELECT status, status_reason FROM providers WHERE id = $1`, [providerId]))[0];
    assert.strictEqual(back.status, 'active');
    assert.strictEqual(back.status_reason, null);
    const hist = (await call('GET', `/api/v1/admin/partners/${providerId}`, ops)).body.history.map((h) => h.action);
    assert(hist.includes('partner.status_changed') && hist.includes('partner.updated'));
    assert.strictEqual((await call('POST', `/api/v1/admin/partners/${providerId}/status`, A.token, { status: 'inactive', reason: 'trying it on' })).status, 403);
  });

  // clean up everything this run created
  for (const x of [A, B, C]) {
    await db.query(`DELETE FROM user_notifications WHERE user_id = $1`, [x.userId]);
  }
  await db.query(`DELETE FROM providers WHERE id = $1`, [providerId]);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll partner onboarding checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
