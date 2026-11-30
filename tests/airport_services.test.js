/**
 * Optional services on airport transfers (Windsor Suite at Heathrow, meet and greet): offered by booking type and airport,
 * priced per passenger, kept on the booking, told to the customer with VAT, and charged after the journey.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/airport_services.test.js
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
  const stamp = crypto.randomBytes(3).toString('hex');
  const airports = (await call('GET', '/api/v1/airports')).body;
  const point = (code, terminal, kind) => airports.find((a) => a.code === code).terminals.find((t) => t.name === terminal).points.find((p) => p.kind === kind).id;
  const start = new Date(Date.now() + (700 + Math.floor(Math.random() * 200)) * 86400000);
  start.setUTCHours(8, 0, 0, 0);
  let n = 0;
  const booking = (over = {}) => ({
    vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'airport-pickup', pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 7200000).toISOString(),
    pickupAddress: 'x', dropoffAddress: '10 Downing Street, London SW1A 2AA', passengers: 2, largeSuitcases: 0, cabinBags: 1,
    bookerName: 'Services Test', bookerEmail: `svc${++n}.${stamp}@example.test`, bookerPhone: '+44 7700 900666', isPassengerBooker: true, termsAccepted: true,
    flightNumber: 'BA123', airportPointId: point('LHR', 'Terminal 5', 'arrival_pickup'), ...over
  });

  await check('the services on offer: Windsor Suite (Heathrow only) and meet and greet, per passenger, charged after the journey', async () => {
    const r = await call('GET', '/api/v1/places/services');
    assert.strictEqual(r.status, 200, r.text);
    const by = Object.fromEntries(r.body.map((x) => [x.code, x]));
    assert.ok(by.windsor_suite && by.meet_and_greet);
    assert.deepStrictEqual(by.windsor_suite.airportCodes, ['LHR']);
    assert.strictEqual(by.windsor_suite.perPassenger, true);
    assert.strictEqual(by.windsor_suite.chargedWhen, 'after_trip');
    assert.deepStrictEqual(by.meet_and_greet.serviceTypes.sort(), ['airport-dropoff', 'airport-pickup']);
    assert.ok(!r.body.some((x) => x.code === 'child_seat'), 'child seats keep their own control');
  });

  let base, withServices;
  await check('services charged after the journey are not in the fare, but are shown with VAT', async () => {
    const q = (services) => call('POST', '/api/v1/places/quote', { vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'airport-pickup', pickup: { address: 'London Heathrow Airport Terminal 5, TW6 2GA' }, dropoff: { address: '10 Downing Street, London SW1A 2AA' }, extras: { services, passengers: 2, airportCode: 'LHR' } });
    base = (await q([])).body;
    withServices = (await q(['windsor_suite', 'meet_and_greet'])).body;
    assert.ok(base.available && withServices.available);
    assert.strictEqual(withServices.totalPence, base.totalPence, 'the fare does not change');
    const w = withServices.laterServices.find((x) => x.code === 'windsor_suite');
    assert.strictEqual(w.quantity, 2);
    assert.strictEqual(w.netPence, 2 * 15000);
    assert.strictEqual(w.vatPence, 6000);
    assert.strictEqual(w.totalPence, 36000);
    assert.strictEqual(withServices.laterServices.find((x) => x.code === 'meet_and_greet').netPence, 2 * 2500);
    assert.strictEqual(base.laterServices.length, 0);
  });

  let ref, bookingId, jobId;
  await check('a booking keeps its services with the price at the time, and the fare is the same as without them', async () => {
    const r = await call('POST', '/api/v1/booking-requests', booking({ services: ['windsor_suite', 'meet_and_greet'], signboardName: 'MR TEST' }));
    assert.strictEqual(r.status, 201, r.text);
    ref = r.body.reference;
    assert.strictEqual(r.body.fare.totalPence, base.totalPence);
    const row = (await db.query(`SELECT b.id, j.id AS job_id, j.services, j.airport_details FROM bookings b JOIN booking_jobs j ON j.booking_id = b.id WHERE b.public_reference = $1`, [ref])).rows[0];
    bookingId = row.id; jobId = row.job_id;
    const by = Object.fromEntries(row.services.map((x) => [x.code, x]));
    assert.strictEqual(by.windsor_suite.quantity, 2);
    assert.strictEqual(by.windsor_suite.unitPence, 15000);
    assert.strictEqual(by.windsor_suite.chargedWhen, 'after_trip');
    assert.strictEqual(row.airport_details.meetAndGreetRequested, true);
  });

  await check('a service must fit the airport and the kind of booking', async () => {
    const man = await call('POST', '/api/v1/booking-requests', booking({ airportPointId: point('MAN', 'Terminal 1', 'arrival_pickup'), services: ['windsor_suite'] }));
    assert.strictEqual(man.status, 400, man.text);
    assert.ok(/only available at LHR/.test(man.text), man.text);
    const unknown = await call('POST', '/api/v1/booking-requests', booking({ services: ['no_such_service'] }));
    assert.strictEqual(unknown.status, 400, unknown.text);
    const p2p = await call('POST', '/api/v1/booking-requests', booking({ serviceType: 'point-to-point', airportPointId: undefined, pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'Mayfair, London W1K', services: ['meet_and_greet'] }));
    assert.strictEqual(p2p.status, 400, p2p.text);
    const dep = await call('POST', '/api/v1/booking-requests', booking({ serviceType: 'airport-dropoff', airportPointId: point('LHR', 'Terminal 2', 'departure_dropoff'), pickupAddress: '10 Downing Street, London SW1A 2AA', services: ['windsor_suite'] }));
    assert.strictEqual(dep.status, 201, `departure at Heathrow: ${dep.text}`);
  });

  const ch = (await db.query(`SELECT c.id, p.email FROM chauffeurs c JOIN profiles p ON p.id = c.user_id WHERE p.status = 'active' ORDER BY c.created_at LIMIT 1`)).rows[0];
  const pv = (await db.query(`SELECT id FROM physical_vehicles LIMIT 1`)).rows[0];
  if (!ch || !pv) {
    console.log('SKIP  after-trip charges: no chauffeur or physical vehicle in this database');
  } else {
    const chToken = await login(ch.email);
    await db.query(`UPDATE assignments SET status = 'released', released_at = NOW() WHERE chauffeur_id = $1 AND status IN ('assigned', 'acknowledged')`, [ch.id]);
    await db.query(`UPDATE booking_jobs SET assigned_chauffeur_id = $1, assigned_vehicle_id = $2, assigned_status = 'assigned', service_status = 'in_progress' WHERE id = $3`, [ch.id, pv.id, jobId]);
    await db.query(`INSERT INTO assignments (job_id, vehicle_id, chauffeur_id, status) VALUES ($1, $2, $3, 'acknowledged')`, [jobId, pv.id, ch.id]);

    await check('the chauffeur sees the services; after the trip they become draft charges, per passenger, with VAT', async () => {
      const j = await call('GET', `/api/v1/chauffeur/jobs/${jobId}`, null, chToken);
      assert.strictEqual(j.status, 200, j.text);
      assert.ok(j.body.services.some((x) => x.code === 'windsor_suite'));
      assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${jobId}/trip/start`, { start_mileage: 5000 }, chToken)).status, 201);
      const e = await call('POST', `/api/v1/chauffeur/jobs/${jobId}/trip/end`, { end_mileage: 5020 }, chToken);
      assert.strictEqual(e.status, 201, e.text);
      const rows = (await db.query(`SELECT charge_type, net_pence, vat_pence, total_pence, quantity, details, status FROM booking_charges WHERE booking_id = $1 AND charge_type = 'service' ORDER BY net_pence DESC`, [bookingId])).rows;
      assert.strictEqual(rows.length, 2);
      assert.strictEqual(rows[0].net_pence, 30000);
      assert.strictEqual(rows[0].vat_pence, 6000);
      assert.strictEqual(rows[0].total_pence, 36000);
      assert.strictEqual(Number(rows[0].quantity), 2);
      assert.strictEqual(rows[1].net_pence, 5000);
      assert.ok(rows.every((x) => x.status === 'pending'));
    });

    await check('approving them adds them to the balance once; working out again does not duplicate', async () => {
      const a = await call('POST', `/admin/bookings/${bookingId}/trip-charges/approve`, {}, admin);
      assert.strictEqual(a.status, 201, a.text);
      const services = a.body.charges.filter((c) => c.type === 'service');
      assert.strictEqual(services.length, 2);
      assert.strictEqual(a.body.outstandingPence >= 36000 + 6000, true, `balance ${a.body.outstandingPence}`);
      const before = (await db.query(`SELECT count(*)::int n FROM booking_charges WHERE booking_id = $1 AND charge_type = 'service'`, [bookingId])).rows[0].n;
      await call('POST', `/admin/bookings/${bookingId}/trip-charges/calculate`, {}, admin);
      const after = (await db.query(`SELECT count(*)::int n FROM booking_charges WHERE booking_id = $1 AND charge_type = 'service'`, [bookingId])).rows[0].n;
      assert.strictEqual(after, before);
    });
  }

  await check('the office can add a new service in Pricing, limited to an airport, and the booking form list shows it', async () => {
    const code = `lounge_${stamp}`;
    const c = await call('POST', '/admin/pricing/charges', { code, name: 'Test lounge', charge_type: 'per_passenger', amount_pence: 4000, service_types: ['airport-pickup'], mandatory: false, charged_when: 'after_trip', airport_codes: ['LGW'] }, admin);
    assert.strictEqual(c.status, 201, c.text);
    const l = (await call('GET', '/api/v1/places/services')).body.find((x) => x.code === code);
    assert.ok(l, 'listed');
    assert.deepStrictEqual(l.airportCodes, ['LGW']);
    assert.strictEqual(l.perPassenger, true);
    await call('DELETE', `/admin/pricing/charges/${c.body.id}`, null, admin);
  });

  await db.end();
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll airport service checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
