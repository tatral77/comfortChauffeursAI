/**
 * UK airports, terminals and meeting / drop-off points: the public list the booking forms use, and who may change it.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/airports.test.js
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
  const cust = await login('customer1@example.com');
  const stamp = crypto.randomBytes(2).toString('hex').toUpperCase();
  let list;

  await check('anyone can read the airport list, with terminals and points', async () => {
    const r = await call('GET', '/api/v1/airports');
    assert.strictEqual(r.status, 200, r.text);
    list = r.body;
    assert.ok(list.length >= 45, `${list.length} airports`);
    for (const region of ['England', 'Scotland', 'Wales', 'Northern Ireland']) assert.ok(list.some((a) => a.region === region), region);
    for (const a of list) {
      assert.ok(a.terminals.length >= 1, `${a.code} has a terminal`);
      for (const t of a.terminals) {
        assert.ok(t.points.some((p) => p.kind === 'arrival_pickup'), `${a.code} ${t.name} has an arrivals point`);
        assert.ok(t.points.some((p) => p.kind === 'departure_dropoff'), `${a.code} ${t.name} has a departures point`);
      }
    }
  });

  await check('Heathrow has four terminals, Gatwick two, Manchester three', async () => {
    const n = (code) => list.find((a) => a.code === code).terminals.length;
    assert.strictEqual(n('LHR'), 4);
    assert.strictEqual(n('LGW'), 2);
    assert.strictEqual(n('MAN'), 3);
  });

  await check('a point can be looked up with its airport and terminal', async () => {
    const p = list.find((a) => a.code === 'LHR').terminals.find((t) => t.name === 'Terminal 5').points.find((x) => x.kind === 'arrival_pickup');
    const r = await call('GET', `/api/v1/airports/points/${p.id}`);
    assert.strictEqual(r.status, 200, r.text);
    assert.strictEqual(r.body.airportCode, 'LHR');
    assert.strictEqual(r.body.terminalName, 'Terminal 5');
    assert.ok(/TW6 2GA/.test(r.body.address));
    assert.strictEqual((await call('GET', '/api/v1/airports/points/not-an-id')).status, 400);
  });

  await check('only staff read the admin list, and only an administrator changes it', async () => {
    assert.strictEqual((await call('GET', '/api/v1/admin/airports')).status, 401);
    assert.strictEqual((await call('GET', '/api/v1/admin/airports', null, cust)).status, 403);
    assert.strictEqual((await call('GET', '/api/v1/admin/airports', null, ops)).status, 200);
    assert.strictEqual((await call('POST', '/api/v1/admin/airports', { code: 'ZZZ', name: 'X', region: 'England' }, ops)).status, 403);
  });

  await check('an administrator adds an airport, a terminal and a point, hides it, and deletes it; each change is audited', async () => {
    const code = 'Z' + Array.from({ length: 3 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');
    const a = await call('POST', '/api/v1/admin/airports', { code, name: `Test Airport ${stamp}`, city: 'Testville', region: 'Wales', postcode: 'CF1 1AA' }, admin);
    assert.strictEqual(a.status, 201, a.text);
    assert.strictEqual((await call('POST', '/api/v1/admin/airports', { code, name: 'Again', region: 'Wales' }, admin)).status, 400, 'duplicate code');
    const t = await call('POST', `/api/v1/admin/airports/${a.body.id}/terminals`, { name: 'Terminal A' }, admin);
    assert.strictEqual(t.status, 201, t.text);
    const p = await call('POST', `/api/v1/admin/airport-terminals/${t.body.id}/points`, { kind: 'arrival_pickup', name: 'Short stay car park', address: 'Test Airport short stay, CF1 1AA' }, admin);
    assert.strictEqual(p.status, 201, p.text);
    assert.strictEqual((await call('POST', `/api/v1/admin/airport-terminals/${t.body.id}/points`, { kind: 'wrong', name: 'x', address: 'y' }, admin)).status, 400);
    assert.ok((await call('GET', '/api/v1/airports')).body.some((x) => x.code === code), 'visible to customers');
    await call('PUT', `/api/v1/admin/airports/${a.body.id}`, { active: false }, admin);
    assert.ok(!(await call('GET', '/api/v1/airports')).body.some((x) => x.code === code), 'hidden once switched off');
    assert.strictEqual((await call('DELETE', `/api/v1/admin/airport-points/${p.body.id}`, null, admin)).status, 200);
    assert.strictEqual((await call('DELETE', `/api/v1/admin/airport-terminals/${t.body.id}`, null, admin)).status, 200);
    const n = (await db.query(`SELECT count(*)::int n FROM audit_events WHERE entity_type IN ('airport','airport_terminal','airport_point') AND (entity_id = $1 OR entity_id = $2 OR entity_id = $3)`, [a.body.id, t.body.id, p.body.id])).rows[0].n;
    assert.ok(n >= 5, `${n} audit rows`);
    await db.query(`DELETE FROM airports WHERE id = $1`, [a.body.id]);
  });

  // ----- bookings that use an airport point -----
  const start = new Date(Date.now() + (600 + Math.floor(Math.random() * 200)) * 86400000);
  start.setUTCHours(11, 0, 0, 0);
  const booking = (over = {}) => ({
    vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'airport-pickup', pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 7200000).toISOString(),
    pickupAddress: 'ignored', dropoffAddress: '10 Downing Street, London SW1A 2AA', passengers: 1, largeSuitcases: 0, cabinBags: 1,
    bookerName: 'Airport Test', bookerEmail: `airport.${stamp.toLowerCase()}@example.test`, bookerPhone: '+44 7700 900555', isPassengerBooker: true, termsAccepted: true,
    flightNumber: 'BA123', ...over
  });
  const point = (code, terminal, kind) => list.find((a) => a.code === code).terminals.find((t) => t.name === terminal).points.find((p) => p.kind === kind).id;
  const jobOf = async (ref) => (await db.query(`SELECT j.pickup_address, j.dropoff_address, j.airport_details FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id WHERE b.public_reference = $1`, [ref])).rows[0];

  await check('an airport pickup uses the arrivals point as the pickup, and records airport and terminal for the chauffeur', async () => {
    const r = await call('POST', '/api/v1/booking-requests', booking({ airportPointId: point('LHR', 'Terminal 5', 'arrival_pickup') }));
    assert.strictEqual(r.status, 201, r.text);
    const j = await jobOf(r.body.reference);
    assert.ok(/Terminal 5/.test(j.pickup_address) && /TW6 2GA/.test(j.pickup_address), j.pickup_address);
    assert.strictEqual(j.dropoff_address, '10 Downing Street, London SW1A 2AA', 'the customer gives the other end');
    assert.strictEqual(j.airport_details.arrivalAirport, 'LHR');
    assert.strictEqual(j.airport_details.terminal, 'Terminal 5');
    assert.strictEqual(j.airport_details.airportName, 'London Heathrow Airport');
  });

  await check('an airport drop-off uses the departures point as the drop-off, and keeps the pickup the customer gave', async () => {
    const r = await call('POST', '/api/v1/booking-requests', booking({ serviceType: 'airport-dropoff', pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'ignored', airportPointId: point('MAN', 'Terminal 2', 'departure_dropoff'), bookerEmail: `out.${stamp.toLowerCase()}@example.test` }));
    assert.strictEqual(r.status, 201, r.text);
    const j = await jobOf(r.body.reference);
    assert.ok(/Manchester Airport Terminal 2/.test(j.dropoff_address), j.dropoff_address);
    assert.strictEqual(j.pickup_address, '10 Downing Street, London SW1A 2AA');
    assert.strictEqual(j.airport_details.departureAirport, 'MAN');
  });

  await check('the wrong kind of point, or a point on another kind of booking, is refused', async () => {
    const wrong = await call('POST', '/api/v1/booking-requests', booking({ airportPointId: point('LHR', 'Terminal 5', 'departure_dropoff') }));
    assert.strictEqual(wrong.status, 400, wrong.text);
    const other = await call('POST', '/api/v1/booking-requests', booking({ serviceType: 'point-to-point', airportPointId: point('LHR', 'Terminal 5', 'arrival_pickup') }));
    assert.strictEqual(other.status, 400, other.text);
    const gone = await call('POST', '/api/v1/booking-requests', booking({ airportPointId: '11111111-1111-1111-1111-111111111111' }));
    assert.strictEqual(gone.status, 404, gone.text);
  });

  await db.end();
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll airport checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
