/**
 * A guest's booking creates their portal account (disabled until the email is confirmed), and a job posted to a supplier
 * group follows the vehicle into the new vehicle's group when staff change the vehicle.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/booking_account.test.js
 * Needs the API running with EMAIL_TEST_MODE=true.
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
const login = async (email, password = 'ComfortChauffeur2026!') => call('POST', '/api/v1/auth/login', { email, password });

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const stamp = crypto.randomBytes(3).toString('hex');
  const ops = (await login('operations@comfortchauffeur.com')).body.token;
  const start = new Date(Date.now() + (500 + Math.floor(Math.random() * 300)) * 86400000);
  start.setUTCHours(10, 0, 0, 0);
  const body = (over = {}) => ({
    vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point', pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 7200000).toISOString(),
    pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA', passengers: 2, largeSuitcases: 0, cabinBags: 1,
    bookerName: 'Guest Booker', bookerEmail: `guest.${stamp}@example.test`, bookerPhone: '+44 7700 900444', isPassengerBooker: true, termsAccepted: true, ...over
  });
  const PW = 'Guest-Chosen-Pass-77';

  // ---------- account created by a booking ----------
  let email = `guest.${stamp}@example.test`;
  let ref;

  await check('the two passwords must match', async () => {
    const r = await call('POST', '/api/v1/booking-requests', body({ password: PW, confirmPassword: 'Different-Pass-12' }));
    assert.strictEqual(r.status, 400, r.text);
    assert.strictEqual((await q(`SELECT 1 FROM profiles WHERE email = $1`, [email])).length, 0, 'no account for a refused booking');
  });

  await check('a short password is refused', async () => {
    const r = await call('POST', '/api/v1/booking-requests', body({ password: 'short', confirmPassword: 'short' }));
    assert.strictEqual(r.status, 400, r.text);
  });

  await check('a guest booking with a password is accepted and creates a switched-off account', async () => {
    const r = await call('POST', '/api/v1/booking-requests', body({ password: PW, confirmPassword: PW }));
    assert.strictEqual(r.status, 201, r.text);
    assert.strictEqual(r.body.accountPending, true);
    assert.ok(/confirm your email/i.test(r.body.message), r.body.message);
    ref = r.body.reference;
    const p = (await q(`SELECT id, status, email_verified_at FROM profiles WHERE email = $1`, [email]))[0];
    assert.strictEqual(p.status, 'pending_verification');
    assert.strictEqual(p.email_verified_at, null);
    const roles = (await q(`SELECT role FROM role_memberships WHERE user_id = $1`, [p.id])).map((x) => x.role);
    assert.deepStrictEqual(roles, ['customer']);
    const b = (await q(`SELECT customer_user_id FROM bookings WHERE public_reference = $1`, [ref]))[0];
    assert.strictEqual(b.customer_user_id, p.id, 'the booking belongs to the new account');
  });

  await check('the password is never written to the email queue', async () => {
    const rows = await q(`SELECT payload::text AS t FROM email_outbox WHERE recipient = $1 OR payload::text ILIKE $2`, [email, `%${email}%`]);
    assert.ok(rows.length >= 1, 'emails were queued');
    assert.ok(rows.every((r) => !r.t.includes(PW)), 'no password in any email');
  });

  await check('the portal stays switched off until the email is confirmed', async () => {
    const r = await login(email, PW);
    assert.strictEqual(r.status, 403, r.text);
    assert.ok(/confirm your email/i.test(r.text), r.text);
    const wrong = await login(email, 'Wrong-Password-123');
    assert.strictEqual(wrong.status, 401, 'a wrong password is still just refused');
  });

  let token;
  await check('the confirmation email links to the confirmation page', async () => {
    const row = (await q(`SELECT subject, payload FROM email_outbox WHERE recipient = $1 AND template = 'email_verification' ORDER BY created_at DESC LIMIT 1`, [email]))[0];
    assert.ok(row, 'a confirmation email was queued');
    assert.ok(/confirm your email/i.test(row.subject), row.subject);
    const m = String(row.payload.rawContent).match(/verify-email\?token=([A-Za-z0-9_-]+)/);
    assert.ok(m, 'the link carries a token');
    token = m[1];
  });

  await check('a new link can be requested, and asking about an unknown address says the same thing', async () => {
    const a = await call('POST', '/api/v1/auth/email/resend-link', { email });
    const b = await call('POST', '/api/v1/auth/email/resend-link', { email: `nobody.${stamp}@example.test` });
    assert.strictEqual(a.status, 200); assert.strictEqual(b.status, 200);
    assert.strictEqual(a.text, b.text);
    // the first link was replaced by the new one
    const row = (await q(`SELECT payload FROM email_outbox WHERE recipient = $1 AND template = 'email_verification' ORDER BY created_at DESC LIMIT 1`, [email]))[0];
    token = String(row.payload.rawContent).match(/verify-email\?token=([A-Za-z0-9_-]+)/)[1];
  });

  let session;
  await check('using the link switches the portal on and signs the customer in', async () => {
    const r = await call('POST', '/api/v1/auth/email/verify', { token });
    assert.strictEqual(r.status, 200, r.text);
    assert.strictEqual(r.body.activated, true);
    assert.ok(r.body.token && r.body.user.roles.includes('customer'));
    session = r.body.token;
    const p = (await q(`SELECT status, email_verified_at FROM profiles WHERE email = $1`, [email]))[0];
    assert.strictEqual(p.status, 'active');
    assert.ok(p.email_verified_at);
    const again = await call('POST', '/api/v1/auth/email/verify', { token });
    assert.strictEqual(again.status, 400, 'a link works once');
  });

  await check('the customer can now sign in with their password and sees the booking', async () => {
    const r = await login(email, PW);
    assert.ok([200, 201].includes(r.status), r.text);
    const mine = await call('GET', '/api/v1/bookings/my', null, r.body.token).catch(() => null);
    const list = await call('GET', '/api/v1/customer/bookings', null, session);
    const found = [mine, list].some((x) => x && x.status === 200 && JSON.stringify(x.body).includes(ref));
    assert.ok(found, 'the new account owns the booking');
  });

  await check('an existing account is never changed by a booking that uses its email', async () => {
    const before = (await q(`SELECT password_hash FROM profiles WHERE email = $1`, [email]))[0].password_hash;
    const r = await call('POST', '/api/v1/booking-requests', body({ password: 'Another-Password-88', confirmPassword: 'Another-Password-88' }));
    assert.strictEqual(r.status, 201, r.text);
    assert.notStrictEqual(r.body.accountPending, true);
    assert.strictEqual((await q(`SELECT password_hash FROM profiles WHERE email = $1`, [email]))[0].password_hash, before);
  });

  await check('a signed-in customer needs no password, and staff bookings create no account', async () => {
    const t = (await login(email, PW)).body.token;
    const r = await call('POST', '/api/v1/booking-requests', body(), t);
    assert.strictEqual(r.status, 201, r.text);
    const walkin = `walkin.${stamp}@example.test`;
    const s = await call('POST', '/admin/staff-bookings', { ...body({ bookerEmail: walkin }), enquirySource: 'phone' }, ops);
    assert.strictEqual(s.status, 201, s.text);
    assert.strictEqual((await q(`SELECT 1 FROM profiles WHERE email = $1`, [walkin])).length, 0);
  });

  // ---------- a posted job follows the vehicle into its group ----------
  await check('changing the vehicle of a posted job moves it to the new vehicle\'s group', async () => {
    const S = (await q(`SELECT id FROM vehicles WHERE slug = 'mercedes-benz-s-class-580-e'`))[0].id;
    const E = (await q(`SELECT id FROM vehicles WHERE slug = 'mercedes-benz-e-class'`))[0].id;
    // Groups left behind by earlier runs would compete for the same models.
    await db.query(`UPDATE dispatch_groups SET is_active = FALSE WHERE slug LIKE 'ztest-%'`);
    // Groups are per vehicle model. These are named to sort first, so they are the best fit for their model.
    const mkGroup = async (name, model) => (await q(
      `INSERT INTO dispatch_groups (slug, name, vehicle_make, vehicle_model, auto_membership, is_active) VALUES ($1, $2, 'Mercedes-Benz', $3, false, true) RETURNING id`,
      [`ztest-${name}-${stamp}`, `AAA ${name} ${stamp}`, model]
    ))[0].id;
    const gS = await mkGroup('s', 'S-Class');
    const gE = await mkGroup('e', 'E-Class');
    // A group for the whole type must not win over the model's own group, even when it has suppliers.
    await db.query(`INSERT INTO dispatch_groups (slug, name, vehicle_category, auto_membership, is_active) VALUES ($1, $2, 'Executive Saloon', false, true)`, [`ztest-type-${stamp}`, `AAA type ${stamp}`]);
    const mkSupplier = async (label, model, marketing) => {
      const mail = `grp.${label}.${stamp}@example.test`;
      const prov = (await q(
        `INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode, status)
         VALUES ('company', $1, 'T', $2, '0', '1 Test St', 'London', 'SW1A 1AA', 'active') RETURNING id`, [`Grp ${label} ${stamp}`, mail]
      ))[0].id;
      const veh = (await q(
        `INSERT INTO physical_vehicles (registration_plate, make, model, year, colour, seating_capacity, large_luggage_capacity, mot_expiry_date, insurance_expiry_date, phv_licence_expiry_date, phv_licence_number, operating_status, marketing_vehicle_id)
         VALUES ($1, 'Mercedes-Benz', $2, 2024, 'Black', 4, 3, CURRENT_DATE + 400, CURRENT_DATE + 400, CURRENT_DATE + 400, 'PHV-G', 'active', $3) RETURNING id`,
        [`G${label}${stamp}`.slice(0, 12).toUpperCase(), model, marketing]
      ))[0].id;
      await db.query(`INSERT INTO provider_resource_links (provider_id, vehicle_id, status) VALUES ($1, $2, 'approved')`, [prov, veh]);
      return prov;
    };
    const pS = await mkSupplier('s', 'S-Class', S);
    const pE = await mkSupplier('e', 'E-Class', E);
    await db.query(`INSERT INTO dispatch_group_members (group_id, provider_id, status) VALUES ($1, $2, 'approved'), ($3, $4, 'approved')`, [gS, pS, gE, pE]);

    const r = await call('POST', '/api/v1/booking-requests', body({ bookerEmail: `grp.cust.${stamp}@example.test` }));
    const job = (await call('GET', `/admin/bookings/${r.body.reference}`, null, ops)).body.job;
    const pub = await call('POST', `/api/v1/admin/jobs/${job.id}/opportunities`, { mode: 'fixed_rate', offered_supplier_price_pence: 18000, group_id: gS }, ops);
    assert.strictEqual(pub.status, 201, pub.text);
    const oppId = pub.body.id;
    assert.deepStrictEqual((await q(`SELECT provider_id FROM opportunity_recipients WHERE opportunity_id = $1`, [oppId])).map((x) => x.provider_id), [pS]);

    const e = await call('PATCH', `/admin/jobs/${job.id}`, { vehicle_slug: 'mercedes-benz-e-class', reason: 'Customer prefers the E-Class' }, ops);
    assert.strictEqual(e.status, 200, e.text);
    assert.strictEqual(e.body.groupMove.moved, true, JSON.stringify(e.body.groupMove));
    const opp = (await q(`SELECT status, group_id, public_summary FROM opportunities WHERE id = $1`, [oppId]))[0];
    assert.strictEqual(opp.status, 'open', 'still posted');
    assert.strictEqual(opp.group_id, gE, 'now in the E-Class group');
    assert.strictEqual(opp.public_summary.vehicle.name, 'Mercedes Benz E-Class');
    assert.deepStrictEqual((await q(`SELECT provider_id FROM opportunity_recipients WHERE opportunity_id = $1`, [oppId])).map((x) => x.provider_id), [pE], 'only the new group\'s supplier sees it');
    assert.ok((await q(`SELECT 1 FROM audit_events WHERE entity_id = $1 AND action = 'opportunity.moved_group'`, [oppId])).length === 1);
  });

  await db.end();
  console.log(failed ? `\n${failed} FAILED` : '\nAll booking account and group move checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
