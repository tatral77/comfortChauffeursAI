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

  // ---------------- Phase 3: partner vehicles, staff approval, mandatory documents
  const loginAs = async (email, password) => (await call('POST', '/api/v1/auth/login', null, { email, password })).body.token;
  const pt = await loginAs(A.email, 'Applicant-Pass-99'); // signed in again so the new partner role is on the token
  const plate = `PV${stamp.toUpperCase()}`;
  const nextYear = `${new Date().getFullYear() + 1}-06-30`;
  const vehicleBody = (extra = {}) => ({ category: 'Executive Saloon', make: 'Mercedes-Benz', model: 'E-Class', year: 2023, colour: 'Black', registrationPlate: plate, seatingCapacity: 4, motExpiryDate: nextYear, insuranceExpiryDate: nextYear, phvLicenceNumber: 'PHV-V-1234', phvLicenceExpiryDate: nextYear, ...extra });
  let vehicleId;
  let linkId;

  await check('the partner screen data lists the vehicle types and the documents that are required', async () => {
    const m = await call('GET', '/api/v1/supplier/vehicles/meta', pt);
    assert.strictEqual(m.status, 200, m.text);
    assert(m.body.categories.length > 0);
    assert.deepStrictEqual(m.body.vehicleDocuments.map((d) => d.type).sort(), ['hire_and_reward_insurance', 'mot_certificate', 'phv_vehicle_licence', 'v5c_logbook']);
    assert.deepStrictEqual(m.body.partnerDocuments.map((d) => d.type).sort(), ['dvla_licence', 'phv_driver_licence']);
    assert(m.body.partnerGaps.length === 2, 'both chauffeur documents are still missing');
    assert.strictEqual((await call('GET', '/api/v1/supplier/vehicles/meta', await loginAs('customer1@example.com', 'ComfortChauffeur2026!'))).status, 403, 'customers cannot use it');
  });

  await check('adding a vehicle is validated, creates it as to-review and tells the staff', async () => {
    assert.strictEqual((await call('POST', '/api/v1/supplier/vehicles', pt, vehicleBody({ category: 'Flying Carpet' }))).status, 400);
    assert.strictEqual((await call('POST', '/api/v1/supplier/vehicles', pt, vehicleBody({ motExpiryDate: '2020-01-01' }))).status, 400, 'past MOT date');
    assert.strictEqual((await call('POST', '/api/v1/supplier/vehicles', pt, vehicleBody({ registrationPlate: '!!' }))).status, 400);
    assert.strictEqual((await call('POST', '/api/v1/supplier/vehicles', pt, vehicleBody({ seatingCapacity: 40 }))).status, 400);
    const r = await call('POST', '/api/v1/supplier/vehicles', pt, vehicleBody());
    assert.strictEqual(r.status, 201, r.text);
    assert.strictEqual(r.body.status, 'pending_compliance');
    assert.strictEqual(r.body.gaps.length, 4, 'all four vehicle documents are missing');
    vehicleId = r.body.id;
    const link = (await q(`SELECT id, status FROM provider_resource_links WHERE provider_id = $1 AND vehicle_id = $2`, [providerId, vehicleId]))[0];
    linkId = link.id;
    assert.strictEqual(link.status, 'pending_compliance');
    const staffNote = await call('GET', '/api/v1/notifications?limit=100', admin);
    assert(staffNote.body.notifications.some((n) => n.title === 'Partner vehicle to review' && n.body.includes(plate) && n.group === 'partners'));
    assert.strictEqual((await call('POST', '/api/v1/supplier/vehicles', pt, vehicleBody())).status, 409, 'the same registration cannot be added twice');
  });

  await check('another partner cannot see, change or remove it', async () => {
    const D = await newApplicant('other');
    assert(ok(await review(D.appId, { action: 'approve' })));
    const dt = await loginAs(D.email, 'Applicant-Pass-99');
    assert.strictEqual((await call('GET', '/api/v1/supplier/vehicles', dt)).body.vehicles.length, 0);
    assert.strictEqual((await call('PUT', `/api/v1/supplier/vehicles/${vehicleId}`, dt, vehicleBody({ colour: 'Red' }))).status, 404);
    assert.strictEqual((await call('DELETE', `/api/v1/supplier/vehicles/${vehicleId}`, dt)).status, 404);
    await db.query(`DELETE FROM providers WHERE id = (SELECT provider_id FROM partner_applications WHERE id = $1)`, [D.appId]);
    await db.query(`DELETE FROM user_notifications WHERE user_id = $1`, [D.userId]);
  });

  await check('the vehicle list shows what is missing, and uploads of expiring documents must carry an expiry date', async () => {
    const l = await call('GET', '/api/v1/supplier/vehicles', pt);
    assert.strictEqual(l.body.vehicles.length, 1);
    assert.strictEqual(l.body.vehicles[0].readyForReview, false);
    assert(l.body.vehicles[0].gaps.some((g) => /MOT certificate: not uploaded/.test(g)));
    const noExpiry = await call('POST', '/api/v1/providers/documents/uploads', pt, { documentType: 'mot_certificate', documentName: 'mot.pdf', mimeType: 'application/pdf', sizeBytes: 1000, vehicleId });
    assert.strictEqual(noExpiry.status, 400, noExpiry.text);
    const withExpiry = await call('POST', '/api/v1/providers/documents/uploads', pt, { documentType: 'mot_certificate', documentName: 'mot.pdf', mimeType: 'application/pdf', sizeBytes: 1000, expiryDate: nextYear, vehicleId });
    assert.strictEqual(withExpiry.status, 201, withExpiry.text);
    await db.query(`DELETE FROM compliance_documents WHERE id = $1`, [withExpiry.body.document.id]);
  });

  await check('staff cannot approve the vehicle until its documents and the chauffeur documents are approved and in date', async () => {
    const early = await call('POST', `/api/v1/admin/providers/resource-links/${linkId}/approve`, ops);
    assert.strictEqual(early.status, 400, early.text);
    assert.match(early.body.error.message, /MOT certificate: not uploaded/);
    assert.match(early.body.error.message, /Partner: PHV driver licence: not uploaded/);
    // one vehicle document is still waiting for review, one expired: both are reported
    await db.query(`INSERT INTO compliance_documents (provider_id, vehicle_id, document_type, document_name, file_url, status, expiry_date, uploaded_by) VALUES ($1, $2, 'mot_certificate', 'mot', 't://m', 'pending_review', $3, $4)`, [providerId, vehicleId, nextYear, A.userId]);
    await db.query(`INSERT INTO compliance_documents (provider_id, vehicle_id, document_type, document_name, file_url, status, expiry_date, uploaded_by) VALUES ($1, $2, 'v5c_logbook', 'v5c', 't://v', 'approved', '2020-01-01', $3)`, [providerId, vehicleId, A.userId]);
    const mid = await call('POST', `/api/v1/admin/providers/resource-links/${linkId}/approve`, ops);
    assert.match(mid.body.error.message, /MOT certificate: waiting for review/);
    assert.match(mid.body.error.message, /V5C logbook: expired/);
  });

  await check('with every required document approved and in date the vehicle is approved, and the partner is told', async () => {
    await db.query(`DELETE FROM compliance_documents WHERE vehicle_id = $1`, [vehicleId]);
    for (const t of ['mot_certificate', 'hire_and_reward_insurance', 'v5c_logbook', 'phv_vehicle_licence']) {
      await db.query(`INSERT INTO compliance_documents (provider_id, vehicle_id, document_type, document_name, file_url, status, expiry_date, uploaded_by) VALUES ($1, $2, $3, $3, 't://x', 'approved', $4, $5)`, [providerId, vehicleId, t, nextYear, A.userId]);
    }
    for (const t of ['phv_driver_licence', 'dvla_licence']) {
      await db.query(`INSERT INTO compliance_documents (provider_id, document_type, document_name, file_url, status, expiry_date, uploaded_by) VALUES ($1, $2, $2, 't://x', 'approved', $3, $4)`, [providerId, t, nextYear, A.userId]);
    }
    const r = await call('POST', `/api/v1/admin/providers/resource-links/${linkId}/approve`, ops);
    assert(ok(r), r.text);
    assert.strictEqual(r.body.status, 'approved');
    assert((await notes(A.userId)).some((n) => /Vehicle approved/.test(n.title) && n.title.includes(plate)));
    const l = await call('GET', '/api/v1/supplier/vehicles', pt);
    assert.strictEqual(l.body.vehicles[0].link_status, 'approved');
    assert.strictEqual(l.body.vehicles[0].category, 'Executive Saloon');
    assert.deepStrictEqual(l.body.partnerGaps, []);
  });

  await check('any edit sends an approved vehicle back for approval; an unchanged save does nothing', async () => {
    const same = await call('PUT', `/api/v1/supplier/vehicles/${vehicleId}`, pt, vehicleBody());
    assert.strictEqual(same.body.changed, false);
    assert.strictEqual((await q(`SELECT status FROM provider_resource_links WHERE id = $1`, [linkId]))[0].status, 'approved');
    const edit = await call('PUT', `/api/v1/supplier/vehicles/${vehicleId}`, pt, vehicleBody({ colour: 'Dark grey' }));
    assert.strictEqual(edit.status, 200, edit.text);
    assert.strictEqual(edit.body.changed, true);
    assert.strictEqual(edit.body.status, 'pending_compliance');
    assert.strictEqual((await q(`SELECT status FROM provider_resource_links WHERE id = $1`, [linkId]))[0].status, 'pending_compliance');
    assert((await call('GET', '/api/v1/notifications?limit=100', admin)).body.notifications.some((n) => n.title === 'Partner vehicle changed' && n.body.includes(plate)));
  });

  await check('staff can reject with a reason (shown to the partner) and the partner can resubmit', async () => {
    assert.strictEqual((await call('POST', `/api/v1/admin/providers/resource-links/${linkId}/reject`, ops, {})).status, 400, 'reason needed');
    const r = await call('POST', `/api/v1/admin/providers/resource-links/${linkId}/reject`, ops, { reason: 'The colour does not match the V5C.' });
    assert(ok(r), r.text);
    const l = (await call('GET', '/api/v1/supplier/vehicles', pt)).body.vehicles[0];
    assert.strictEqual(l.link_status, 'rejected');
    assert.strictEqual(l.review_note, 'The colour does not match the V5C.');
    const fix = await call('PUT', `/api/v1/supplier/vehicles/${vehicleId}`, pt, vehicleBody({ colour: 'Black' }));
    assert.strictEqual(fix.body.status, 'pending_compliance');
  });

  await check('a partner can remove a vehicle that is not on a job; it leaves the list and cannot count toward groups', async () => {
    const r = await call('DELETE', `/api/v1/supplier/vehicles/${vehicleId}`, pt);
    assert(ok(r), r.text);
    assert.strictEqual((await call('GET', '/api/v1/supplier/vehicles', pt)).body.vehicles.length, 0);
    assert.strictEqual((await q(`SELECT status FROM provider_resource_links WHERE id = $1`, [linkId]))[0].status, 'suspended');
  });

  // clean up everything this run created
  for (const x of [A, B, C]) {
    await db.query(`DELETE FROM user_notifications WHERE user_id = $1`, [x.userId]);
  }
  await db.query(`DELETE FROM compliance_documents WHERE provider_id = $1`, [providerId]);
  await db.query(`DELETE FROM provider_resource_links WHERE provider_id = $1`, [providerId]);
  await db.query(`DELETE FROM physical_vehicles WHERE provider_id = $1`, [providerId]);
  await db.query(`DELETE FROM providers WHERE id = $1`, [providerId]);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll partner onboarding checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
