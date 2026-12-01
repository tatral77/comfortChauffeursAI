/**
 * Airport services with a price list per airport: Windsor Suite (group price by size, VAT included), meet and greet (base price plus
 * an amount for each extra passenger), buggy (per booking) and porter (per porter). Offered only where an airport has a price, kept on
 * the booking, told to the customer with VAT, and charged after the journey. Administrators manage the prices per airport.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/airport_services.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');
const sp = require('../apps/api/dist/places/service-pricing');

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

  const VAT = { ratePercent: 20, taxable: { service: true } };
  const bands = [{ from: 1, to: 3, pence: 406021 }, { from: 4, to: 6, pence: 516696 }, { from: 7, to: 9, pence: 627370 }, { from: 10, to: 12, pence: 738045 }];
  const windsor = { model: 'bands', vatIncluded: true, params: { bands } };
  const meet = { model: 'base_plus_extra', vatIncluded: false, params: { basePence: 15000, includedPassengers: 3, extraPence: 3500 } };

  await check('Windsor Suite group prices include VAT: the total is exactly the price, with VAT split out', () => {
    for (const [pax, gross] of [[1, 406021], [3, 406021], [4, 516696], [9, 627370], [10, 738045], [12, 738045]]) {
      const p = sp.priceService('Windsor Suite', null, 1, windsor, pax, 1, VAT);
      assert.strictEqual(p.totalPence, gross, `${pax} passengers`);
      assert.strictEqual(p.netPence + p.vatPence, gross);
      assert.ok(Math.abs(p.vatPence - Math.round(gross / 6)) <= 1, 'VAT is a sixth of a VAT-inclusive price');
    }
    assert.ok(sp.priceService('Windsor Suite', null, 1, windsor, 13, 1, VAT).error, 'no price for a group of 13');
    assert.ok(sp.priceService('Windsor Suite', null, 1, windsor, 1, 1, VAT).description.includes('group of 1'));
  });

  await check('Meet and greet at Heathrow: £150 for up to 3, then £35 each; VAT added on top', () => {
    const at = (pax) => sp.priceService('Meet and greet', null, 1, meet, pax, 1, VAT);
    assert.deepStrictEqual([at(1).netPence, at(3).netPence, at(4).netPence, at(6).netPence], [15000, 15000, 18500, 25500]);
    assert.strictEqual(at(4).vatPence, 3700);
    assert.strictEqual(at(4).totalPence, 22200);
  });

  await check('buggy is one price a booking; porters are priced each, up to the most allowed', () => {
    const buggy = sp.priceService('Buggy', null, 1, { model: 'fixed', vatIncluded: false, params: { pence: 5000 } }, 3, 1, VAT);
    assert.deepStrictEqual([buggy.netPence, buggy.vatPence, buggy.totalPence], [5000, 1000, 6000]);
    const porter = { model: 'per_unit', vatIncluded: false, params: { pence: 6000 } };
    const two = sp.priceService('Porter', 'porter', 10, porter, 1, 2, VAT);
    assert.deepStrictEqual([two.quantity, two.netPence, two.vatPence], [2, 12000, 2400]);
    assert.ok(sp.priceService('Porter', 'porter', 10, porter, 1, 11, VAT).error);
  });

  await check('rate figures are checked: overlapping bands and missing prices are refused', () => {
    assert.throws(() => sp.cleanRateParams('bands', { bands: [{ from: 1, to: 4, pence: 1 }, { from: 3, to: 6, pence: 1 }] }), /overlap/);
    assert.throws(() => sp.cleanRateParams('fixed', {}), /pence/);
    assert.deepStrictEqual(sp.cleanRateParams('none', {}), {});
  });

  const admin = await login('admin@comfortchauffeur.com');
  const ops = await login('operations@comfortchauffeur.com');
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

  await check('services are offered only where an airport has a price, with the price described', async () => {
    const lhr = (await call('GET', '/api/v1/places/services?airport=LHR&serviceType=airport-pickup')).body;
    const by = Object.fromEntries(lhr.map((x) => [x.code, x]));
    for (const c of ['windsor_suite', 'meet_and_greet', 'buggy', 'porter']) assert.ok(by[c], `${c} at Heathrow`);
    assert.strictEqual(by.windsor_suite.minPassengers, 1);
    assert.strictEqual(by.windsor_suite.maxPassengers, 12);
    assert.strictEqual(by.windsor_suite.vatIncluded, true);
    assert.ok(by.windsor_suite.summary.includes('£4,060.21'), by.windsor_suite.summary);
    assert.ok(/£35\.00/.test(by.meet_and_greet.summary), by.meet_and_greet.summary);
    assert.strictEqual(by.porter.perUnit, true);
    assert.strictEqual(by.porter.unitLabel, 'porter');
    assert.strictEqual(by.porter.maxQuantity, 10);
    assert.ok(!lhr.some((x) => x.code === 'child_seat'), 'child seats keep their own control');
    const man = (await call('GET', '/api/v1/places/services?airport=MAN&serviceType=airport-pickup')).body;
    assert.ok(!man.some((x) => ['windsor_suite', 'meet_and_greet', 'buggy', 'porter'].includes(x.code)), 'no prices at Manchester yet');
    const none = (await call('GET', '/api/v1/places/services')).body;
    assert.ok(!none.some((x) => ['windsor_suite', 'buggy'].includes(x.code)), 'no airport, no airport services');
  });

  let base, withServices;
  const q = (extras) => call('POST', '/api/v1/places/quote', { vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'airport-pickup', pickup: { address: 'London Heathrow Airport Terminal 5, TW6 2GA' }, dropoff: { address: '10 Downing Street, London SW1A 2AA' }, extras });
  await check('services charged after the journey are not in the fare, but are shown with VAT', async () => {
    base = (await q({ services: [], passengers: 2, airportCode: 'LHR' })).body;
    withServices = (await q({ services: ['windsor_suite', 'meet_and_greet', 'buggy', 'porter'], serviceQuantities: { porter: 2 }, passengers: 2, airportCode: 'LHR' })).body;
    assert.ok(base.available && withServices.available);
    assert.strictEqual(withServices.totalPence, base.totalPence, 'the fare does not change');
    const by = Object.fromEntries(withServices.laterServices.map((x) => [x.code, x]));
    assert.strictEqual(by.windsor_suite.totalPence, 406021);
    assert.strictEqual(by.meet_and_greet.netPence, 15000);
    assert.strictEqual(by.meet_and_greet.vatPence, 3000);
    assert.strictEqual(by.buggy.netPence, 5000);
    assert.strictEqual(by.porter.netPence, 12000);
    assert.strictEqual(by.porter.quantity, 2);
    assert.ok(/2 porters at £60\.00 each/.test(by.porter.description), by.porter.description);
  });

  await check('a service that cannot be priced is reported: too many porters, a group beyond the bands', async () => {
    const r = (await q({ services: ['porter'], serviceQuantities: { porter: 11 }, passengers: 2, airportCode: 'LHR' })).body;
    assert.ok(r.serviceProblems.some((x) => x.code === 'porter'), JSON.stringify(r.serviceProblems));
    const big = (await q({ services: ['windsor_suite'], passengers: 13, airportCode: 'LHR' })).body;
    assert.ok(big.serviceProblems.some((x) => /1 to 12/.test(x.message)), JSON.stringify(big.serviceProblems));
  });

  let ref, bookingId, jobId;
  await check('a booking keeps each service with its price at the time, and the fare is the same as without them', async () => {
    const r = await call('POST', '/api/v1/booking-requests', booking({ services: ['windsor_suite', 'meet_and_greet', 'buggy', 'porter'], serviceQuantities: { porter: 2 }, signboardName: 'MR TEST' }));
    assert.strictEqual(r.status, 201, r.text);
    ref = r.body.reference;
    assert.strictEqual(r.body.fare.totalPence, base.totalPence);
    assert.strictEqual(r.body.fare.services.length, 4);
    assert.strictEqual(r.body.fare.servicesTotalPence, 406021 + 18000 + 6000 + 14400);
    assert.strictEqual(r.body.fare.grandTotalPence, base.totalPence + r.body.fare.servicesTotalPence);
    assert.strictEqual(r.body.fare.services.find((x) => x.code === 'windsor_suite').vatIncluded, true);
    const row = (await db.query(`SELECT b.id, j.id AS job_id, j.services, j.airport_details FROM bookings b JOIN booking_jobs j ON j.booking_id = b.id WHERE b.public_reference = $1`, [ref])).rows[0];
    bookingId = row.id; jobId = row.job_id;
    const by = Object.fromEntries(row.services.map((x) => [x.code, x]));
    assert.strictEqual(by.windsor_suite.totalPence, 406021);
    assert.strictEqual(by.meet_and_greet.netPence, 15000);
    assert.strictEqual(by.porter.quantity, 2);
    assert.strictEqual(by.porter.netPence, 12000);
    assert.strictEqual(by.windsor_suite.chargedWhen, 'after_trip');
    assert.strictEqual(row.airport_details.meetAndGreetRequested, true);
  });

  await check('a service must have a price at the airport, and fit the booking', async () => {
    const man = await call('POST', '/api/v1/booking-requests', booking({ airportPointId: point('MAN', 'Terminal 1', 'arrival_pickup'), services: ['windsor_suite'] }));
    assert.strictEqual(man.status, 400, man.text);
    assert.ok(/not available at MAN/.test(man.text), man.text);
    const unknown = await call('POST', '/api/v1/booking-requests', booking({ services: ['no_such_service'] }));
    assert.strictEqual(unknown.status, 400, unknown.text);
    const manyPorters = await call('POST', '/api/v1/booking-requests', booking({ services: ['porter'], serviceQuantities: { porter: 11 } }));
    assert.strictEqual(manyPorters.status, 400, manyPorters.text);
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

    await check('the chauffeur sees the services; after the trip they become draft charges at exactly the price told at booking', async () => {
      const j = await call('GET', `/api/v1/chauffeur/jobs/${jobId}`, null, chToken);
      assert.strictEqual(j.status, 200, j.text);
      assert.ok(j.body.services.some((x) => x.code === 'windsor_suite'));
      assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${jobId}/trip/start`, { start_mileage: 5000 }, chToken)).status, 201);
      assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${jobId}/trip/end`, { end_mileage: 5020 }, chToken)).status, 201);
      const rows = (await db.query(`SELECT description, net_pence, vat_pence, total_pence, quantity, status FROM booking_charges WHERE booking_id = $1 AND charge_type = 'service'`, [bookingId])).rows;
      assert.strictEqual(rows.length, 4);
      const w = rows.find((x) => /Windsor/.test(x.description));
      assert.strictEqual(w.total_pence, 406021, 'the Windsor Suite total is exactly the price');
      const m = rows.find((x) => /Meet/.test(x.description));
      assert.deepStrictEqual([m.net_pence, m.vat_pence, m.total_pence], [15000, 3000, 18000]);
      assert.strictEqual(rows.find((x) => /Porter/.test(x.description)).total_pence, 14400);
      assert.strictEqual(rows.find((x) => /Buggy/.test(x.description)).total_pence, 6000);
      assert.ok(rows.every((x) => x.status === 'pending'));
    });

    await check('approving them adds them to the balance once; working out again does not duplicate', async () => {
      const a = await call('POST', `/admin/bookings/${bookingId}/trip-charges/approve`, {}, admin);
      assert.strictEqual(a.status, 201, a.text);
      assert.strictEqual(a.body.charges.filter((c) => c.type === 'service').length, 4);
      assert.ok(a.body.outstandingPence >= 406021 + 18000 + 14400 + 6000, `balance ${a.body.outstandingPence}`);
      await call('POST', `/admin/bookings/${bookingId}/trip-charges/calculate`, {}, admin);
      assert.strictEqual((await db.query(`SELECT count(*)::int n FROM booking_charges WHERE booking_id = $1 AND charge_type = 'service'`, [bookingId])).rows[0].n, 4);
    });
  }

  await check('only an administrator changes prices; staff can read them', async () => {
    assert.strictEqual((await call('GET', '/admin/pricing/services', null, ops)).status, 200);
    const svc = (await call('GET', '/admin/pricing/services', null, admin)).body.find((x) => x.code === 'buggy');
    assert.strictEqual((await call('POST', `/admin/pricing/services/${svc.id}/rates`, { airport_code: 'MAN', model: 'fixed', params: { pence: 4000 } }, ops)).status, 403);
  });

  await check('an administrator adds a price for another airport; the service is then offered there, and a started price cannot be deleted', async () => {
    const svc = (await call('GET', '/admin/pricing/services', null, admin)).body.find((x) => x.code === 'buggy');
    const bad = await call('POST', `/admin/pricing/services/${svc.id}/rates`, { airport_code: 'MAN', model: 'bands', params: { bands: [] } }, admin);
    assert.strictEqual(bad.status, 400, bad.text);
    const nope = await call('POST', `/admin/pricing/services/${svc.id}/rates`, { airport_code: 'ZZZ', model: 'fixed', params: { pence: 100 } }, admin);
    assert.strictEqual(nope.status, 400, nope.text);
    const add = await call('POST', `/admin/pricing/services/${svc.id}/rates`, { airport_code: 'MAN', model: 'fixed', vat_included: false, params: { pence: 4000 } }, admin);
    assert.strictEqual(add.status, 201, add.text);
    const man = (await call('GET', '/api/v1/places/services?airport=MAN&serviceType=airport-pickup')).body;
    assert.ok(man.some((x) => x.code === 'buggy'), 'offered at Manchester now');
    assert.ok(/£40\.00/.test(man.find((x) => x.code === 'buggy').summary));
    const del = await call('DELETE', `/admin/pricing/service-rates/${add.body.id}`, null, admin);
    assert.strictEqual(del.status, 400, 'a rate in use is not deleted');
    // a scheduled change can be removed; "not offered" stops the service from a date
    const future = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    const sched = await call('POST', `/admin/pricing/services/${svc.id}/rates`, { airport_code: 'MAN', model: 'none', effective_from: future }, admin);
    assert.strictEqual(sched.status, 201, sched.text);
    assert.ok((await call('GET', '/api/v1/places/services?airport=MAN&serviceType=airport-pickup')).body.some((x) => x.code === 'buggy'), 'still offered until the date');
    assert.strictEqual((await call('DELETE', `/admin/pricing/service-rates/${sched.body.id}`, null, admin)).status, 200);
    await db.query(`DELETE FROM service_rates WHERE airport_code = 'MAN' AND charge_id = $1`, [svc.id]);
    assert.ok(!(await call('GET', '/api/v1/places/services?airport=MAN&serviceType=airport-pickup')).body.some((x) => x.code === 'buggy'));
  });

  await check('a new service can be created and priced for an airport', async () => {
    const c = await call('POST', '/admin/pricing/services', { name: `Fast track ${stamp}`, service_types: ['airport-pickup'] }, admin);
    assert.strictEqual(c.status, 201, c.text);
    const r = await call('POST', `/admin/pricing/services/${c.body.id}/rates`, { airport_code: 'LGW', model: 'per_passenger', vat_included: false, params: { pence: 1500 } }, admin);
    assert.strictEqual(r.status, 201, r.text);
    const l = (await call('GET', '/api/v1/places/services?airport=LGW&serviceType=airport-pickup')).body.find((x) => x.code === c.body.code);
    assert.ok(l && /£15\.00 \+ VAT per passenger/.test(l.summary), l && l.summary);
    await db.query(`DELETE FROM charge_rules WHERE id = $1`, [c.body.id]);
  });

  await db.end();
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll airport service checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
