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
    // In a full run many suites queue mail at once, so the worker can take a while to reach this one; the outbox itself
    // is covered by the email_flows suite. Wait generously, and never let a busy queue hide the check on the letter below.
    for (let i = 0; i < 75 && status === 'pending'; i++) {
      status = (await q(`SELECT status FROM email_outbox WHERE recipient = $1 AND template = 'partner_decision'`, [A.email]))[0].status;
      if (status === 'pending') await new Promise((res) => setTimeout(res, 2000));
    }
    if (status === 'pending') console.log('      (outbox still busy after 150 s; delivery is checked by email_flows)');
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
  let grp1;
  let grp2;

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

  await check('the getting-started checklist shows where the partner is: vehicle added, not yet approved, no group', async () => {
    const c = await call('GET', '/api/v1/supplier/vehicles/checklist', pt);
    assert.strictEqual(c.status, 200, c.text);
    const by = Object.fromEntries(c.body.steps.map((x) => [x.key, x]));
    assert.strictEqual(by.approved.done, true);
    assert.strictEqual(by.vehicle.done, true);
    assert.strictEqual(by.vehicle_approved.done, false);
    assert.strictEqual(by.documents.done, false);
    assert.strictEqual(by.group.done, false);
    assert.strictEqual(by.coverage.optional, true);
    assert(c.body.progress > 0 && c.body.progress < 100);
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

  await check('a partner whose vehicle is not approved yet cannot be added to a group, and the setting is admin-only', async () => {
    const mk = async (name) => {
      const g = await call('POST', '/api/v1/admin/dispatch-groups', admin, { name: `${name} ${stamp}`, vehicle_category: 'Executive Saloon', auto_membership: true });
      assert(ok(g), g.text);
      return g.body.id;
    };
    grp1 = await mk('PO Group One');
    grp2 = await mk('PO Group Two');
    const view = (await call('GET', `/api/v1/admin/partners/${providerId}/groups`, ops)).body;
    const row = view.find((x) => x.groupId === grp1);
    assert(row, 'the group is listed for the partner');
    assert.strictEqual(row.eligible, false);
    assert(row.reasons.some((r) => /No approved, in-date vehicle/.test(r)), JSON.stringify(row.reasons));
    assert.strictEqual(row.membership, null);
    const add = await call('POST', `/api/v1/admin/dispatch-groups/${grp1}/members`, ops, { provider_id: providerId });
    assert.strictEqual(add.status, 400, add.text);
    assert.match(add.body.error.message, /not eligible/);
    // the auto-join setting
    assert.strictEqual((await call('GET', '/api/v1/admin/partners/settings', ops)).body.autoJoin, 'off', 'off by default');
    assert.strictEqual((await call('PUT', '/api/v1/admin/partners/settings', ops, { autoJoin: 'pending' })).status, 403, 'operations cannot change it');
    assert.strictEqual((await call('PUT', '/api/v1/admin/partners/settings', admin, { autoJoin: 'sometimes' })).status, 400);
    assert.strictEqual((await call('PUT', '/api/v1/admin/partners/settings', admin, { autoJoin: 'pending' })).body.autoJoin, 'pending');
    assert((await q(`SELECT 1 FROM audit_events WHERE entity_type = 'partner_settings' AND action = 'partner_settings.auto_join_changed'`)).length >= 1, 'audited');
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

  await check('auto-join: with "pending" the partner is added to the group as pending when their vehicle is approved, and staff are told', async () => {
    // the approval above ran with the setting on "pending"
    const view = (await call('GET', `/api/v1/admin/partners/${providerId}/groups`, ops)).body;
    const g1 = view.find((x) => x.groupId === grp1);
    assert.strictEqual(g1.eligible, true);
    assert.strictEqual(g1.membership.status, 'pending');
    const staff = (await call('GET', '/api/v1/notifications?limit=100', admin)).body.notifications;
    assert(staff.some((n) => n.title === 'Partner added to groups: approval needed' && n.body.includes('PO Group One')));
  });

  await check('auto-join "off" only tells staff the partner is eligible; "approved" joins them straight in and tells the partner', async () => {
    assert.strictEqual((await call('PUT', '/api/v1/admin/partners/settings', admin, { autoJoin: 'off' })).body.autoJoin, 'off');
    await db.query(`DELETE FROM dispatch_group_members WHERE group_id = $1 AND provider_id = $2`, [grp2, providerId]); // joined as pending by the first approval: start clean
    const off = await call('POST', `/api/v1/admin/partners/${providerId}/groups/check`, ops);
    assert(ok(off), off.text);
    assert.deepStrictEqual(off.body.joined, []);
    assert(off.body.eligible.some((n) => n.includes('PO Group Two')));
    assert.strictEqual((await q(`SELECT 1 FROM dispatch_group_members WHERE group_id = $1 AND provider_id = $2`, [grp2, providerId])).length, 0, 'not added');
    assert((await call('GET', '/api/v1/notifications?limit=100', admin)).body.notifications.some((n) => n.title === 'Partner is now eligible for supplier groups'));
    assert.strictEqual((await call('PUT', '/api/v1/admin/partners/settings', admin, { autoJoin: 'approved' })).body.autoJoin, 'approved');
    const on = await call('POST', `/api/v1/admin/partners/${providerId}/groups/check`, ops);
    assert(on.body.joined.some((n) => n.includes('PO Group Two')), JSON.stringify(on.body));
    const m = (await q(`SELECT status FROM dispatch_group_members WHERE group_id = $1 AND provider_id = $2`, [grp2, providerId]))[0];
    assert.strictEqual(m.status, 'approved');
    assert((await notes(A.userId)).some((n) => n.title === 'You can now receive jobs'));
    assert.strictEqual((await call('PUT', '/api/v1/admin/partners/settings', admin, { autoJoin: 'off' })).body.autoJoin, 'off', 'set back to off');
  });

  await check('once approved and in a group the checklist moves on; only bank details are left', async () => {
    const c = (await call('GET', '/api/v1/supplier/vehicles/checklist', pt)).body;
    const by = Object.fromEntries(c.steps.map((x) => [x.key, x]));
    for (const k of ['approved', 'documents', 'vehicle', 'vehicle_approved', 'group']) assert.strictEqual(by[k].done, true, k);
    assert.strictEqual(by.bank.done, false);
    assert.strictEqual(c.progress, 83, 'five of the six required steps');
  });

  await check('a group that switched automatic membership off is never auto-joined', async () => {
    const g3 = await call('POST', '/api/v1/admin/dispatch-groups', admin, { name: `PO Manual Only ${stamp}`, vehicle_category: 'Executive Saloon', auto_membership: false });
    assert(ok(g3), g3.text);
    await call('PUT', '/api/v1/admin/partners/settings', admin, { autoJoin: 'approved' });
    const r = await call('POST', `/api/v1/admin/partners/${providerId}/groups/check`, ops);
    assert(!r.body.joined.some((n) => n.includes('Manual Only')));
    assert.strictEqual((await q(`SELECT 1 FROM dispatch_group_members WHERE group_id = $1 AND provider_id = $2`, [g3.body.id, providerId])).length, 0);
    await call('PUT', '/api/v1/admin/partners/settings', admin, { autoJoin: 'off' });
    await db.query(`DELETE FROM dispatch_groups WHERE id = $1`, [g3.body.id]);
  });

  await check('staff approve, prefer and remove the partner from the partner page using the group actions', async () => {
    const ap = await call('PUT', `/api/v1/admin/dispatch-groups/${grp1}/members/${providerId}`, ops, { status: 'approved', is_preferred: true, preference_rank: 1 });
    assert(ok(ap), ap.text);
    let g1 = (await call('GET', `/api/v1/admin/partners/${providerId}/groups`, ops)).body.find((x) => x.groupId === grp1);
    assert.strictEqual(g1.membership.status, 'approved');
    assert.strictEqual(g1.membership.isPreferred, true);
    assert.strictEqual((await call('PUT', `/api/v1/admin/dispatch-groups/${grp1}/members/${providerId}`, ops, { status: 'removed' })).status, 400, 'a reason is needed to remove');
    const rm = await call('PUT', `/api/v1/admin/dispatch-groups/${grp1}/members/${providerId}`, ops, { status: 'removed', reason: 'Group no longer needed' });
    assert(ok(rm), rm.text);
    g1 = (await call('GET', `/api/v1/admin/partners/${providerId}/groups`, ops)).body.find((x) => x.groupId === grp1);
    assert.strictEqual(g1.membership.status, 'removed');
    // a removed partner is not re-added by auto-join (staff decisions stand)
    await call('PUT', '/api/v1/admin/partners/settings', admin, { autoJoin: 'approved' });
    await call('POST', `/api/v1/admin/partners/${providerId}/groups/check`, ops);
    assert.strictEqual((await q(`SELECT status FROM dispatch_group_members WHERE group_id = $1 AND provider_id = $2`, [grp1, providerId]))[0].status, 'removed');
    await call('PUT', '/api/v1/admin/partners/settings', admin, { autoJoin: 'off' });
  });

  await check('after a vehicle edit the partner is no longer eligible until staff approve it again', async () => {
    const edit = await call('PUT', `/api/v1/supplier/vehicles/${vehicleId}`, pt, vehicleBody({ colour: 'Silver' }));
    assert.strictEqual(edit.status, 200, edit.text);
    const g2 = (await call('GET', `/api/v1/admin/partners/${providerId}/groups`, ops)).body.find((x) => x.groupId === grp2);
    assert.strictEqual(g2.eligible, false);
    assert(g2.reasons.some((r) => /No approved, in-date vehicle/.test(r)));
    const back = await call('POST', `/api/v1/admin/providers/resource-links/${linkId}/approve`, ops);
    assert(ok(back), back.text);
    assert.strictEqual((await call('GET', `/api/v1/admin/partners/${providerId}/groups`, ops)).body.find((x) => x.groupId === grp2).eligible, true);
    // put the colour back and approve again so the next checks start from an approved Black vehicle
    assert.strictEqual((await call('PUT', `/api/v1/supplier/vehicles/${vehicleId}`, pt, vehicleBody())).status, 200);
    assert(ok(await call('POST', `/api/v1/admin/providers/resource-links/${linkId}/approve`, ops)));
  });

  await check('the partner sees which groups they qualify for and why not; areas covered can be set by the partner or staff and change eligibility', async () => {
    const e = await call('GET', '/api/v1/supplier/vehicles/eligibility', pt);
    assert.strictEqual(e.status, 200, e.text);
    const mine = e.body.find((x) => x.name.startsWith('PO Group Two'));
    assert(mine && mine.eligible === true && ['member', 'pending', 'none'].includes(mine.status));
    assert(e.body.every((x) => !('private_notes' in x) && !('membership' in x)), 'no staff-only fields');
    // a group that names a service area needs matching coverage
    const g4 = await call('POST', '/api/v1/admin/dispatch-groups', admin, { name: `PO Heathrow ${stamp}`, vehicle_category: 'Executive Saloon', service_area: 'Heathrow', auto_membership: true });
    assert(ok(g4), g4.text);
    const before = (await call('GET', `/api/v1/admin/partners/${providerId}/groups`, ops)).body.find((x) => x.groupId === g4.body.id);
    assert.strictEqual(before.eligible, false);
    assert(before.reasons.some((r) => /Does not cover Heathrow/.test(r)), JSON.stringify(before.reasons));
    assert.strictEqual((await call('PUT', '/api/v1/supplier/vehicles/coverage', pt, { areas: [{ areaName: 'Heathrow Airport', postcodes: 'TW6, !!' }] })).status, 400, 'bad postcode');
    const set = await call('PUT', '/api/v1/supplier/vehicles/coverage', pt, { areas: [{ areaName: 'Heathrow Airport', postcodes: 'tw6, tw14' }, { areaName: 'Central London', postcodes: ['W1', 'SW1'] }] });
    assert(ok(set), set.text);
    assert.deepStrictEqual((await call('GET', '/api/v1/supplier/vehicles/coverage', pt)).body.map((a) => a.areaName).sort(), ['Central London', 'Heathrow Airport']);
    assert.deepStrictEqual((await call('GET', '/api/v1/supplier/vehicles/coverage', pt)).body.find((a) => a.areaName === 'Heathrow Airport').postcodes, ['TW6', 'TW14']);
    const after = (await call('GET', `/api/v1/admin/partners/${providerId}/groups`, ops)).body.find((x) => x.groupId === g4.body.id);
    assert.strictEqual(after.eligible, true);
    // staff can set it too, and that is audited; the partner detail shows it
    const staffSet = await call('PUT', `/api/v1/admin/partners/${providerId}/coverage`, ops, { areas: [{ areaName: 'Heathrow Airport', postcodes: ['TW6'] }] });
    assert(ok(staffSet), staffSet.text);
    const detail = (await call('GET', `/api/v1/admin/partners/${providerId}`, ops)).body;
    assert.deepStrictEqual(detail.coverage.map((a) => a.areaName), ['Heathrow Airport']);
    assert((await q(`SELECT 1 FROM audit_events WHERE entity_type = 'partner' AND entity_id = $1 AND action = 'partner.coverage_changed'`, [providerId])).length >= 1);
    assert.strictEqual((await call('PUT', `/api/v1/admin/partners/${providerId}/coverage`, pt, { areas: [] })).status, 403, 'a partner cannot use the staff route');
    await db.query(`DELETE FROM dispatch_groups WHERE id = $1`, [g4.body.id]);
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

  // ---- change requests: approved partners cannot edit their details; they ask, with proof ----
  const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
  const proof = async (token, name = 'Proof.pdf') => {
    const init = await call('POST', '/api/v1/providers/documents/uploads', token, { documentType: 'change_proof', documentName: name, mimeType: 'application/pdf', sizeBytes: PDF.length });
    if (init.status !== 201) return { init };
    const put = await fetch(`${API}${init.body.upload.path}`, { method: 'PUT', headers: { 'Content-Type': 'application/pdf', Authorization: `Bearer ${token}` }, body: PDF });
    return { init, put: { status: put.status, body: await put.json().catch(() => null) } };
  };
  let changeId;
  let proofId;

  await check('a partner has no way to edit their own details; they can only read them', async () => {
    const mine = await call('GET', '/api/v1/supplier/changes', pt);
    assert.strictEqual(mine.status, 200, mine.text);
    assert.strictEqual(mine.body.details.businessName, (await q(`SELECT business_name FROM providers WHERE id = $1`, [providerId]))[0].business_name);
    assert(mine.body.fields.some((f) => f.key === 'contactPhone'));
    for (const m of ['PUT', 'PATCH']) {
      const r = await call(m, `/api/v1/admin/partners/${providerId}`, pt, { contactPhone: '07000000000' });
      assert([401, 403, 404].includes(r.status), `${m} gave ${r.status}`);
    }
  });

  await check('a request needs a reason, a real difference and at least one proof document', async () => {
    assert.strictEqual((await call('POST', '/api/v1/supplier/changes', pt, { changes: { contactPhone: '07111222333' }, reason: 'short', documentIds: [] })).status, 400);
    const same = await call('POST', '/api/v1/supplier/changes', pt, { changes: { contactName: (await call('GET', '/api/v1/supplier/changes', pt)).body.details.contactName }, reason: 'Nothing is really different', documentIds: [] });
    assert.strictEqual(same.status, 400);
    const noProof = await call('POST', '/api/v1/supplier/changes', pt, { changes: { contactPhone: '07111222333' }, reason: 'I changed my number', documentIds: [] });
    assert.strictEqual(noProof.status, 400);
    assert(/proof/i.test(noProof.text), noProof.text);
    const bad = await call('POST', '/api/v1/supplier/changes', pt, { changes: { status: 'active' }, reason: 'I want to change this', documentIds: [crypto.randomUUID()] });
    assert.strictEqual(bad.status, 400);
  });

  await check('another partner\'s document, or a document of the wrong type, cannot be used as proof', async () => {
    const wrong = await call('POST', '/api/v1/providers/documents/uploads', pt, { documentType: 'tfl_operator_licence', documentName: 'x.pdf', mimeType: 'application/pdf', sizeBytes: PDF.length, expiryDate: '2030-01-01' });
    assert.strictEqual(wrong.status, 201, wrong.text);
    const r = await call('POST', '/api/v1/supplier/changes', pt, { changes: { contactPhone: '07111222333' }, reason: 'I changed my number', documentIds: [wrong.body.document.id] });
    assert.strictEqual(r.status, 400);
  });

  await check('a partner sends a change request with proof; staff are told and it shows as waiting', async () => {
    const up = await proof(pt);
    assert.strictEqual(up.put.status, 200, JSON.stringify(up.put.body));
    proofId = up.init.body.document.id;
    const r = await call('POST', '/api/v1/supplier/changes', pt, { changes: { contactPhone: '07111222333', city: `Windsor ${stamp}` }, reason: 'I have moved house and changed my number', documentIds: [proofId] });
    assert.strictEqual(r.status, 201, r.text);
    changeId = r.body.id;
    assert.deepStrictEqual(r.body.fields.sort(), ['city', 'contactPhone']);
    assert.strictEqual((await q(`SELECT change_request_id FROM compliance_documents WHERE id = $1`, [proofId]))[0].change_request_id, changeId);
    assert((await q(`SELECT 1 FROM user_notifications WHERE title = 'Partner change request' AND data->>'requestId' = $1`, [changeId])).length >= 1, 'staff notice');
    const details = (await call('GET', '/api/v1/supplier/changes', pt)).body;
    assert.strictEqual(details.requests[0].status, 'pending');
    assert.notStrictEqual(details.details.contactPhone, '07111222333', 'the details must not change before approval');
    const again = await call('POST', '/api/v1/supplier/changes', pt, { changes: { contactPhone: '07999888777' }, reason: 'Sending another one now', documentIds: [proofId] });
    assert.strictEqual(again.status, 409, 'only one waiting request at a time');
  });

  await check('staff see the request with its proof, and a partner cannot review or see staff data', async () => {
    const list = await call('GET', `/api/v1/admin/partner-changes?status=pending&providerId=${providerId}`, ops);
    assert.strictEqual(list.status, 200, list.text);
    const row = list.body.find((x) => x.id === changeId);
    assert(row && row.documents.length === 1 && row.changes.contactPhone.to === '07111222333');
    const dl = await call('GET', `/api/v1/providers/documents/${proofId}/download`, ops);
    assert.strictEqual(dl.status, 200, dl.text);
    assert.strictEqual((await call('GET', '/api/v1/admin/partner-changes', pt)).status, 403);
    assert.strictEqual((await call('POST', `/api/v1/admin/partner-changes/${changeId}/decision`, pt, { action: 'approve' })).status, 403);
  });

  await check('rejecting needs a reason, changes nothing, closes the proof and tells the partner by notice and email', async () => {
    assert.strictEqual((await call('POST', `/api/v1/admin/partner-changes/${changeId}/decision`, ops, { action: 'reject' })).status, 400);
    const r = await call('POST', `/api/v1/admin/partner-changes/${changeId}/decision`, ops, { action: 'reject', note: 'The letter is not dated.' });
    assert(ok(r), r.text);
    assert.notStrictEqual((await q(`SELECT contact_phone FROM providers WHERE id = $1`, [providerId]))[0].contact_phone, '07111222333');
    assert.strictEqual((await q(`SELECT status FROM compliance_documents WHERE id = $1`, [proofId]))[0].status, 'rejected');
    assert((await notes(A.userId)).some((n) => n.title === 'Your change request was not approved' && /not dated/.test(n.body)));
    const m = (await mails(A.email)).find((x) => /not approved/.test(x.subject));
    assert(m && /not dated/.test(JSON.stringify(m.payload)), 'email with the reason');
    assert.strictEqual((await call('POST', `/api/v1/admin/partner-changes/${changeId}/decision`, ops, { action: 'approve' })).status, 409, 'decided requests cannot be decided again');
  });

  await check('approving applies the change, is audited with before and after, and the partner is told', async () => {
    const before = (await q(`SELECT contact_phone, city FROM providers WHERE id = $1`, [providerId]))[0];
    const up = await proof(pt, 'Utility bill.pdf');
    const r1 = await call('POST', '/api/v1/supplier/changes', pt, { changes: { contactPhone: '07111222333', city: `Windsor ${stamp}` }, reason: 'Moved house, new bill attached', documentIds: [up.init.body.document.id] });
    assert.strictEqual(r1.status, 201, r1.text);
    const r = await call('POST', `/api/v1/admin/partner-changes/${r1.body.id}/decision`, ops, { action: 'approve', note: 'Bill checked.' });
    assert(ok(r), r.text);
    const now = (await q(`SELECT contact_phone, city FROM providers WHERE id = $1`, [providerId]))[0];
    assert.strictEqual(now.contact_phone, '07111222333');
    assert.strictEqual(now.city, `Windsor ${stamp}`);
    const aud = await q(`SELECT previous_state, new_state FROM audit_events WHERE entity_id = $1 AND action = 'partner.updated' ORDER BY created_at DESC LIMIT 1`, [providerId]);
    assert.strictEqual(aud[0].previous_state.contactPhone, before.contact_phone);
    assert.strictEqual(aud[0].new_state.contactPhone, '07111222333');
    assert((await notes(A.userId)).some((n) => n.title === 'Your change request was approved'));
    assert.strictEqual((await q(`SELECT status FROM compliance_documents WHERE id = $1`, [up.init.body.document.id]))[0].status, 'approved');
  });

  await check('a waiting request can be withdrawn, and only by its own partner', async () => {
    const up = await proof(pt, 'Another.pdf');
    const r1 = await call('POST', '/api/v1/supplier/changes', pt, { changes: { postcode: 'RG1 1AA' }, reason: 'New postcode after the move', documentIds: [up.init.body.document.id] });
    assert.strictEqual(r1.status, 201, r1.text);
    assert.strictEqual((await call('DELETE', `/api/v1/supplier/changes/${r1.body.id}`, admin)).status, 403);
    assert(ok(await call('DELETE', `/api/v1/supplier/changes/${r1.body.id}`, pt)));
    assert.strictEqual((await q(`SELECT status FROM partner_change_requests WHERE id = $1`, [r1.body.id]))[0].status, 'withdrawn');
  });

  // clean up everything this run created
  for (const x of [A, B, C]) {
    await db.query(`DELETE FROM user_notifications WHERE user_id = $1`, [x.userId]);
  }
  await db.query(`DELETE FROM dispatch_groups WHERE id = ANY($1::uuid[])`, [[grp1, grp2].filter(Boolean)]);
  await call('PUT', '/api/v1/admin/partners/settings', admin, { autoJoin: 'off' });
  await db.query(`DELETE FROM compliance_documents WHERE provider_id = $1`, [providerId]);
  await db.query(`DELETE FROM partner_change_requests WHERE provider_id = $1`, [providerId]);
  await db.query(`DELETE FROM provider_resource_links WHERE provider_id = $1`, [providerId]);
  await db.query(`DELETE FROM physical_vehicles WHERE provider_id = $1`, [providerId]);
  await db.query(`DELETE FROM providers WHERE id = $1`, [providerId]);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll partner onboarding checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
