/**
 * Quotations with airport services (company price and customer price), the airline on departure bookings, airport map coordinates and
 * the job status timeline shown to staff.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/admin_additions.test.js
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
const login = async (email) => (await call('POST', '/api/v1/auth/login', { email, password: 'ComfortChauffeur2026!' })).body.token;

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const admin = await login('admin@comfortchauffeur.com');
  const ops = await login('operations@comfortchauffeur.com');
  const customer = await login('customer1@example.com');
  const stamp = crypto.randomBytes(3).toString('hex');
  const airports = (await call('GET', '/api/v1/airports')).body;
  const point = (code, terminal, kind) => airports.find((a) => a.code === code).terminals.find((t) => t.name === terminal).points.find((p) => p.kind === kind).id;
  const start = new Date(Date.now() + (900 + Math.floor(Math.random() * 100)) * 86400000);
  start.setUTCHours(8, 0, 0, 0);
  const booking = (over = {}) => ({
    vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'airport-pickup', pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 7200000).toISOString(),
    pickupAddress: 'x', dropoffAddress: '10 Downing Street, London SW1A 2AA', passengers: 2, largeSuitcases: 0, cabinBags: 1,
    bookerName: 'Additions Test', bookerEmail: 'customer1@example.com', bookerPhone: '+44 7700 900555', isPassengerBooker: true, termsAccepted: true,
    flightNumber: 'BA123', airportPointId: point('LHR', 'Terminal 5', 'arrival_pickup'), ...over
  });

  // ----- Airline on departures -----
  await check('a departure booking keeps the airline and flight number', async () => {
    const r = await call('POST', '/api/v1/booking-requests', booking({ serviceType: 'airport-dropoff', pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'x', airportPointId: point('LHR', 'Terminal 5', 'departure_dropoff'), flightNumber: 'VS10', airline: 'Virgin Atlantic' }), customer);
    assert.strictEqual(r.status, 201, r.text);
    const d = (await db.query(`SELECT j.airport_details FROM bookings b JOIN booking_jobs j ON j.booking_id = b.id WHERE b.public_reference = $1`, [r.body.reference])).rows[0].airport_details;
    assert.strictEqual(d.airline, 'Virgin Atlantic');
    assert.strictEqual(d.flightNumber, 'VS10');
  });

  // ----- Airport map coordinates -----
  await check('an airport keeps its exact map position, and half a position or an impossible one is refused', async () => {
    const code = 'Z' + crypto.randomBytes(2).toString('hex').toUpperCase().replace(/[0-9]/g, 'A').slice(0, 2);
    try {
      const bad1 = await call('POST', '/api/v1/admin/airports', { code, name: 'Test Field', region: 'England', latitude: 51.47 }, admin);
      assert.strictEqual(bad1.status, 400, 'latitude without longitude');
      const bad2 = await call('POST', '/api/v1/admin/airports', { code, name: 'Test Field', region: 'England', latitude: 95, longitude: 0 }, admin);
      assert.strictEqual(bad2.status, 400, 'latitude beyond 90');
      const ok = await call('POST', '/api/v1/admin/airports', { code, name: 'Test Field', region: 'England', latitude: 51.4700123, longitude: -0.4543 }, admin);
      assert.strictEqual(ok.status, 201, ok.text);
      let a = (await call('GET', '/api/v1/admin/airports', null, admin)).body.find((x) => x.code === code);
      assert.deepStrictEqual([a.latitude, a.longitude], [51.470012, -0.4543]);
      const moved = await call('PUT', `/api/v1/admin/airports/${a.id}`, { latitude: 52.1, longitude: -1.5, place_id: 'ChIJtestplace123' }, admin);
      assert.strictEqual(moved.status, 200, moved.text);
      a = (await call('GET', '/api/v1/admin/airports', null, admin)).body.find((x) => x.code === code);
      assert.deepStrictEqual([a.latitude, a.longitude, a.placeId], [52.1, -1.5, 'ChIJtestplace123']);
      assert.strictEqual((await call('PUT', `/api/v1/admin/airports/${a.id}`, { name: 'Renamed Field' }, admin)).status, 200);
      a = (await call('GET', '/api/v1/admin/airports', null, admin)).body.find((x) => x.code === code);
      assert.deepStrictEqual([a.latitude, a.longitude], [52.1, -1.5], 'a change to the name leaves the position alone');
      assert.strictEqual((await call('PUT', `/api/v1/admin/airports/${a.id}`, { latitude: null, longitude: null }, admin)).status, 200);
      a = (await call('GET', '/api/v1/admin/airports', null, admin)).body.find((x) => x.code === code);
      assert.deepStrictEqual([a.latitude, a.longitude], [null, null]);
      assert.strictEqual((await call('PUT', `/api/v1/admin/airports/${a.id}`, { latitude: 10 }, ops)).status, 403, 'only an administrator changes airports');
    } finally {
      await db.query(`DELETE FROM airports WHERE code = $1`, [code]);
    }
  });

  await check('the Google place lookup is staff only and refuses a made-up place id', async () => {
    assert.strictEqual((await call('GET', '/api/v1/admin/airport-place?placeId=ChIJ1234567890')).status, 401);
    assert.strictEqual((await call('GET', '/api/v1/admin/airport-place?placeId=ChIJ1234567890', null, customer)).status, 403);
    assert.strictEqual((await call('GET', '/api/v1/admin/airport-place?placeId=x', null, admin)).status, 400);
  });

  // ----- Quotations with airport services -----
  let b, quote;
  await check('staff see the airport services at the booking\'s airport with our usual price to start from', async () => {
    const r = await call('POST', '/api/v1/booking-requests', booking(), customer);
    assert.strictEqual(r.status, 201, r.text);
    b = (await db.query(`SELECT b.id, j.id AS job_id FROM bookings b JOIN booking_jobs j ON j.booking_id = b.id WHERE b.public_reference = $1`, [r.body.reference])).rows[0];
    const s = await call('GET', `/api/v1/admin/bookings/${b.id}/airport-services`, null, ops);
    assert.strictEqual(s.status, 200, s.text);
    assert.strictEqual(s.body.airportCode, 'LHR');
    const by = Object.fromEntries(s.body.services.map((x) => [x.code, x]));
    for (const c of ['windsor_suite', 'meet_and_greet', 'buggy', 'porter']) assert.ok(by[c], c);
    assert.strictEqual(by.meet_and_greet.suggestedNetPence, 15000);
    assert.strictEqual(by.buggy.suggestedNetPence, 5000);
    assert.ok(!('costPence' in by.buggy), 'no company price is stored in the catalogue');
    assert.strictEqual((await call('GET', `/api/v1/admin/bookings/${b.id}/airport-services`, null, customer)).status, 403);
  });

  await check('an airport service line needs a service and the company price; a negative price is refused', async () => {
    const line = (over) => ({ lineType: 'airport_service', serviceCode: 'meet_and_greet', description: 'Meet and greet (LHR)', unitPricePence: 15000, quantity: 1, unitCostPence: 9000, ...over });
    const draft = (l) => call('POST', '/api/v1/admin/quotes/draft', { bookingId: b.id, lines: [{ lineType: 'base_rate', description: 'Chauffeur', unitPricePence: 10000, quantity: 1 }, l] }, ops);
    assert.strictEqual((await draft(line({ unitCostPence: undefined }))).status, 400, 'no company price');
    assert.strictEqual((await draft(line({ unitCostPence: -5 }))).status, 400, 'negative company price');
    assert.strictEqual((await draft(line({ serviceCode: undefined }))).status, 400, 'no service');
  });

  await check('a quotation stores each airport service with the company price and the customer price, and staff see the margin', async () => {
    const r = await call('POST', '/api/v1/admin/quotes/draft', {
      bookingId: b.id,
      lines: [
        { lineType: 'base_rate', description: 'Chauffeur', unitPricePence: 10000, quantity: 1 },
        { lineType: 'airport_service', serviceCode: 'meet_and_greet', description: 'Meet and greet (LHR)', unitPricePence: 15000, quantity: 1, unitCostPence: 9000, supplierName: 'Heathrow Meet Co' },
        { lineType: 'airport_service', serviceCode: 'porter', description: 'Porter (LHR)', unitPricePence: 6000, quantity: 2, unitCostPence: 4000 }
      ]
    }, ops);
    assert.strictEqual(r.status, 201, r.text);
    quote = r.body;
    const mg = quote.lines.find((l) => l.serviceCode === 'meet_and_greet');
    assert.deepStrictEqual([mg.unitPricePence, mg.unitCostPence, mg.marginPence, mg.supplierName], [15000, 9000, 6000, 'Heathrow Meet Co']);
    const pt = quote.lines.find((l) => l.serviceCode === 'porter');
    assert.deepStrictEqual([pt.totalPricePence, pt.marginPence], [12000, 4000]);
    assert.strictEqual(quote.subtotalPence + quote.extrasPence, 10000 + 15000 + 12000, 'the customer prices are what is charged');
    assert.strictEqual(quote.vatPence, Math.round((10000 + 15000 + 12000) * 0.2), 'VAT is added on the customer prices only');
    const row = (await db.query(`SELECT service_code, unit_cost_pence, supplier_name FROM quote_lines WHERE quote_version_id = $1 AND service_code = 'meet_and_greet'`, [quote.id])).rows[0];
    assert.deepStrictEqual([row.service_code, row.unit_cost_pence, row.supplier_name], ['meet_and_greet', 9000, 'Heathrow Meet Co']);
    const list = (await call('GET', `/api/v1/admin/bookings/${b.id}/quotes`, null, ops)).body;
    assert.ok(list.find((q) => q.id === quote.id).lines.some((l) => l.unitCostPence === 9000), 'staff list shows the company price');
  });

  await check('the customer never sees the company price, the supplier or the margin, on screen or in the email', async () => {
    assert.strictEqual((await call('POST', `/api/v1/admin/quotes/${quote.id}/issue`, null, ops)).status, 201);
    const seen = await call('GET', `/api/v1/customer/quotes/${quote.id}`, null, customer);
    assert.strictEqual(seen.status, 200, seen.text);
    for (const word of ['unitCostPence', 'supplierName', 'marginPence', 'Heathrow Meet Co']) assert.ok(!seen.text.includes(word), `${word} leaked to the customer`);
    assert.ok(seen.body.lines.some((l) => l.serviceCode === 'meet_and_greet' && l.unitPricePence === 15000), 'the customer sees their price');
    const mails = (await db.query(`SELECT payload::text AS p FROM email_outbox WHERE payload->>'quoteId' = $1`, [quote.id])).rows;
    assert.ok(mails.length > 0, 'the quotation was emailed');
    for (const m of mails) for (const word of ['unitCostPence', 'Heathrow Meet Co', 'marginPence']) assert.ok(!m.p.includes(word), `${word} in the email`);
    const accepted = await call('POST', `/api/v1/customer/quotes/${quote.id}/accept`, { termsAccepted: true }, customer);
    assert.ok([200, 201].includes(accepted.status), accepted.text);
    for (const word of ['unitCostPence', 'supplierName', 'marginPence']) assert.ok(!accepted.text.includes(word), `${word} leaked when accepting`);
  });

  // ----- Status timeline -----
  await check('staff see a timeline: the request, the assignment, the chauffeur\'s acknowledgement and each trip status with its time', async () => {
    const empty = (await call('GET', `/admin/bookings/${b.id}`, null, ops)).body;
    assert.ok(Array.isArray(empty.timeline));
    assert.strictEqual(empty.timeline[0].label, 'Booking request received');
    const ch = (await db.query(`SELECT c.id, c.full_name, c.user_id FROM chauffeurs c WHERE c.user_id IS NOT NULL LIMIT 1`)).rows[0];
    const pv = (await db.query(`SELECT id, registration_plate FROM physical_vehicles LIMIT 1`)).rows[0];
    assert.ok(ch && pv, 'a chauffeur and a vehicle exist');
    const t0 = Date.now() - 3600000;
    const at = (min) => new Date(t0 + min * 60000).toISOString();
    const a = (await db.query(
      `INSERT INTO assignments (job_id, vehicle_id, chauffeur_id, status, assigned_at, acknowledged_at) VALUES ($1,$2,$3,'acknowledged',$4,$5) RETURNING id`,
      [b.job_id, pv.id, ch.id, at(0), at(5)]
    )).rows[0];
    for (const [status, min] of [['en_route', 20], ['arrived', 40], ['passenger_onboard', 45], ['completed', 80]]) {
      await db.query(`INSERT INTO ride_status_history (job_id, assignment_id, new_status, actor_user_id, source, occurred_at) VALUES ($1,$2,$3,$4,'service_event',$5)`, [b.job_id, a.id, status, ch.user_id, at(min)]);
    }
    const t = (await call('GET', `/admin/bookings/${b.id}`, null, ops)).body.timeline;
    const kinds = t.map((x) => x.kind);
    assert.deepStrictEqual(kinds.filter((k) => k !== 'submitted'), ['assigned', 'acknowledged', 'en_route', 'arrived', 'passenger_onboard', 'completed']);
    assert.ok(t.find((x) => x.kind === 'assigned').label.includes(pv.registration_plate));
    assert.ok(t.find((x) => x.kind === 'acknowledged').label.includes('acknowledged'));
    assert.strictEqual(t.find((x) => x.kind === 'completed').label, 'Journey completed');
    assert.strictEqual(t.find((x) => x.kind === 'en_route').actor, ch.full_name);
    const times = t.map((x) => new Date(x.at).getTime());
    assert.deepStrictEqual(times, [...times].sort((p, q) => p - q), 'oldest first');
    assert.strictEqual(new Date(t.find((x) => x.kind === 'completed').at).toISOString(), at(80));
  });

  await db.end();
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll admin additions checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
