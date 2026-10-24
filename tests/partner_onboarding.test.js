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

  // clean up everything this run created
  for (const x of [A, B, C]) {
    await db.query(`DELETE FROM user_notifications WHERE user_id = $1`, [x.userId]);
  }
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll partner onboarding checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
