/**
 * Extras and seat limits on bookings: child seats, airport parking and meet and greet, the vehicle seat limit,
 * and moving a pickup keeping the journey the same length.
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/booking_extras.test.js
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

  const ops = await login('operations@comfortchauffeur.com');
  const slug = 'mercedes-benz-s-class-580-e';
  const seats = (await db.query(`SELECT verified_passenger_capacity AS c FROM vehicles WHERE slug = $1`, [slug])).rows[0].c;
  assert.ok(seats >= 1, 'the vehicle has a passenger-seat number');

  const stamp = crypto.randomBytes(3).toString('hex');
  const start = new Date(Date.now() + (400 + Math.floor(Math.random() * 300)) * 86400000);
  start.setUTCHours(10, 0, 0, 0);
  const body = (over = {}) => ({
    vehicleSlug: slug, serviceType: 'point-to-point', pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 7200000).toISOString(),
    pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA', passengers: 1, largeSuitcases: 0, cabinBags: 1,
    bookerName: 'Extras Test', bookerEmail: `extras.${stamp}@example.test`, bookerPhone: '+44 7700 900333', isPassengerBooker: true, termsAccepted: true, ...over
  });
  const job = async (ref) => (await call('GET', `/admin/bookings/${ref}`, null, ops)).body.job;

  await check('a booking cannot have more passengers than the vehicle has seats', async () => {
    const r = await call('POST', '/api/v1/booking-requests', body({ passengers: seats + 1 }));
    assert.strictEqual(r.status, 400, r.text);
    assert.ok(/seats up to/.test(r.text), r.text);
    const ok = await call('POST', '/api/v1/booking-requests', body({ passengers: seats }));
    assert.strictEqual(ok.status, 201, ok.text);
  });

  await check('child seats are stored, and more than 2 is refused', async () => {
    const r = await call('POST', '/api/v1/booking-requests', body({ childSeats: 2 }));
    assert.strictEqual(r.status, 201, r.text);
    assert.strictEqual((await job(r.body.reference)).childSeats, 2);
    const bad = await call('POST', '/api/v1/booking-requests', body({ childSeats: 3 }));
    assert.strictEqual(bad.status, 400, bad.text);
  });

  await check('airport parking and meet and greet are kept for an airport transfer only when chosen', async () => {
    const air = await call('POST', '/api/v1/booking-requests', body({ serviceType: 'airport-pickup', arrivalAirport: 'LHR', flightNumber: 'BA123', airportParkingRequested: true, meetAndGreetRequested: false }));
    assert.strictEqual(air.status, 201, air.text);
    const j = await job(air.body.reference);
    assert.strictEqual(j.airportParking, true);
    assert.strictEqual(!!j.airportDetails.meetAndGreetRequested, false);
    const none = await call('POST', '/api/v1/booking-requests', body({ serviceType: 'airport-pickup', arrivalAirport: 'LHR', flightNumber: 'BA123' }));
    assert.strictEqual((await job(none.body.reference)).airportParking, false);
  });

  await check('parking requested on a point-to-point booking is ignored', async () => {
    const r = await call('POST', '/api/v1/booking-requests', body({ airportParkingRequested: true, meetAndGreetRequested: true }));
    assert.strictEqual(r.status, 201, r.text);
    assert.strictEqual((await job(r.body.reference)).airportParking, false);
  });

  await check('staff moving the pickup later keeps the journey length, and can change child seats', async () => {
    const r = await call('POST', '/api/v1/booking-requests', body());
    const j = await job(r.body.reference);
    const newPickup = new Date(start.getTime() + 5 * 3600000).toISOString();
    const e = await call('PATCH', `/admin/jobs/${j.id}`, { pickup_at: newPickup, child_seats: 1, reason: 'Customer asked for a later pickup' }, ops);
    assert.strictEqual(e.status, 200, e.text);
    const after = await job(r.body.reference);
    assert.strictEqual(new Date(after.pickupAt).getTime(), new Date(newPickup).getTime());
    assert.strictEqual(new Date(after.requestedDropoffAt).getTime() - new Date(after.pickupAt).getTime(), 7200000);
    assert.strictEqual(after.childSeats, 1);
  });

  await check('staff cannot raise the passengers above the vehicle seats', async () => {
    const r = await call('POST', '/api/v1/booking-requests', body());
    const j = await job(r.body.reference);
    const e = await call('PATCH', `/admin/jobs/${j.id}`, { passengers: seats + 1, reason: 'Too many passengers' }, ops);
    assert.strictEqual(e.status, 400, e.text);
    assert.strictEqual((await job(r.body.reference)).vehicleSeats, seats);
  });

  await check('staff can change the vehicle, but not to one with too few seats', async () => {
    const others = (await db.query(`SELECT slug, verified_passenger_capacity AS c FROM vehicles WHERE active AND slug <> $1 ORDER BY verified_passenger_capacity`, [slug])).rows;
    assert.ok(others.length, 'another active vehicle exists');
    const r = await call('POST', '/api/v1/booking-requests', body({ passengers: Math.min(seats, 3) }));
    const j = await job(r.body.reference);
    const small = others.find((o) => o.c && o.c < Math.min(seats, 3));
    if (small) {
      const bad = await call('PATCH', `/admin/jobs/${j.id}`, { vehicle_slug: small.slug, reason: 'Try a smaller car' }, ops);
      assert.strictEqual(bad.status, 400, bad.text);
    }
    const target = others.find((o) => !o.c || o.c >= Math.min(seats, 3));
    const ok = await call('PATCH', `/admin/jobs/${j.id}`, { vehicle_slug: target.slug, reason: 'Customer wants a different car' }, ops);
    assert.strictEqual(ok.status, 200, ok.text);
    assert.ok(ok.body.changed.includes('vehicle'), 'the change is reported');
    const after = await job(r.body.reference);
    assert.notStrictEqual(after.vehicleId, j.vehicleId);
    const missing = await call('PATCH', `/admin/jobs/${j.id}`, { vehicle_slug: 'no-such-car', reason: 'Bad slug here' }, ops);
    assert.strictEqual(missing.status, 400, missing.text);
  });

  await db.end();
  console.log(failed ? `\n${failed} FAILED` : '\nAll booking extras checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
