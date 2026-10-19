/**
 * Dispatch Phase 5: ride execution audit trail and waiting sessions (several per job, independent per vehicle, idempotent,
 * charge maths, approval and correction, customer and chauffeur views).
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/dispatch_ride.test.js
 * Needs apps/api/dist built and an API with EMAIL_TEST_MODE=true and ACK_SWEEPER=false.
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');
const { computeWaiting, pencePerMinutes } = require('../apps/api/dist/ride/waiting-calc');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
const PASSWORD = 'ComfortChauffeur2026!';
const uuid = () => crypto.randomUUID();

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
const login = async (email) => (await call('POST', '/api/v1/auth/login', null, { email, password: PASSWORD })).body.token;
const msg = (r) => r.body?.error?.message || r.body?.message || r.text;
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  // ---------------------------------------------------------------- pure arithmetic
  const rule = (o = {}) => ({ free_allowance_minutes: 10, allowance_scope: 'per_job', customer_rate_pence_per_hour: 3000, supplier_rate_pence_per_hour: 1800, billing_increment_minutes: 15, rounding: 'up', max_customer_charge_pence: null, requires_approval: true, ...o });
  const S = (...mins) => mins.map((m, i) => ({ id: `s${i + 1}`, duration_seconds: m * 60 }));
  await check('waiting maths: allowance per job, increments, rounding, cap, separate customer and supplier rates', () => {
    const r = computeWaiting(rule(), S(20, 30, 5));
    assert.deepStrictEqual(r.map((x) => x.billable_minutes), [15, 30, 15]);
    assert.deepStrictEqual(r.map((x) => x.customer_charge_pence), [750, 1500, 750]);
    assert.deepStrictEqual(r.map((x) => x.supplier_compensation_pence), [450, 900, 450]);
    assert.deepStrictEqual(r.map((x) => x.allowance_applied_minutes), [10, 0, 0]);
    // per session: every wait gets its own allowance
    const ps = computeWaiting(rule({ allowance_scope: 'per_session' }), S(20, 30, 5));
    assert.deepStrictEqual(ps.map((x) => x.billable_minutes), [15, 30, 0]);
    // rounding
    assert.strictEqual(computeWaiting(rule({ free_allowance_minutes: 0, rounding: 'down' }), S(29))[0].billable_minutes, 15);
    assert.strictEqual(computeWaiting(rule({ free_allowance_minutes: 0, rounding: 'nearest' }), S(22))[0].billable_minutes, 15);
    assert.strictEqual(computeWaiting(rule({ free_allowance_minutes: 0, rounding: 'nearest' }), S(23))[0].billable_minutes, 30);
    assert.strictEqual(computeWaiting(rule({ free_allowance_minutes: 0, rounding: 'up' }), S(16))[0].billable_minutes, 30);
    assert.strictEqual(computeWaiting(rule({ free_allowance_minutes: 0 }), S(0))[0].billable_minutes, 0);
    // cap applies to the customer's running total, not to the supplier
    const capped = computeWaiting(rule({ free_allowance_minutes: 0, max_customer_charge_pence: 1000 }), S(60, 60));
    assert.deepStrictEqual(capped.map((x) => x.customer_charge_pence), [1000, 0]);
    assert.deepStrictEqual(capped.map((x) => x.supplier_compensation_pence), [1800, 1800]);
    // whole pence, half up
    assert.strictEqual(pencePerMinutes(15, 1999), 500);
    assert.strictEqual(pencePerMinutes(1, 30), 1);
    assert.strictEqual(computeWaiting(rule({ free_allowance_minutes: 0 }), [{ id: 'w', duration_seconds: 3600, waived: true }])[0].customer_charge_pence, 0);
  });

  // ---------------------------------------------------------------- fixtures
  const admin = await login('admin@comfortchauffeur.com');
  const ops = await login('operations@comfortchauffeur.com');
  const cust = await login('customer1@example.com');
  const ch1T = await login('chauffeur1@comfortchauffeur.com');
  const ch2T = await login('chauffeur2@comfortchauffeur.com');
  const ch1 = (await q(`SELECT id, user_id FROM chauffeurs WHERE callsign = 'CH-01'`))[0];
  const ch2 = (await q(`SELECT id, user_id FROM chauffeurs WHERE callsign = 'CH-02'`))[0];
  const lux = (await q(`SELECT id FROM physical_vehicles WHERE registration_plate = 'CC26 LUX'`))[0];
  const vip = (await q(`SELECT id FROM physical_vehicles WHERE registration_plate = 'CC26 VIP'`))[0];
  const created = [];

  const newBooking = async () => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const start = new Date(Date.now() + (100 + Math.floor(Math.random() * 230)) * 86400000);
      start.setUTCHours(Math.floor(Math.random() * 20), Math.floor(Math.random() * 60), 0, 0);
      const end = new Date(start.getTime() + 2 * 3600000);
      const busy = await q(
        `SELECT 1 FROM resource_reservations WHERE resource_id = ANY($1::uuid[]) AND status <> 'released' AND start_time < $3 AND end_time > $2
         UNION ALL SELECT 1 FROM resource_blocks WHERE resource_id = ANY($1::uuid[]) AND start_time < $3 AND end_time > $2 LIMIT 1`,
        [[ch1.id, ch2.id, lux.id, vip.id], new Date(start.getTime() - 4 * 3600000).toISOString(), new Date(end.getTime() + 4 * 3600000).toISOString()]
      );
      if (busy.length) continue;
      const res = await call('POST', '/api/v1/booking-requests', cust, {
        vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point', pickupDateTime: start.toISOString(), requestedDropoffDateTime: end.toISOString(),
        pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA', passengers: 2, largeSuitcases: 1, cabinBags: 1,
        bookerName: 'Ride Test', bookerEmail: 'customer1@example.com', bookerPhone: '+44 7700 900111', isPassengerBooker: true, termsAccepted: true
      });
      if (res.status !== 201) continue;
      const d = await call('GET', `/customer/bookings/${res.body.reference}`, cust);
      created.push(d.body.job.id);
      return { jobId: d.body.job.id, reference: res.body.reference, bookingId: (await q(`SELECT booking_id FROM booking_jobs WHERE id = $1`, [d.body.job.id]))[0].booking_id };
    }
    throw new Error('could not create a booking');
  };
  const act = (token, jobId, action, body = {}) => call('POST', `/api/v1/chauffeur/jobs/${jobId}/actions/${action}`, token, body);
  const assignAndDrive = async (jobId, chauffeur, vehicle, token, upTo = 'arrived') => {
    const a = await call('POST', '/api/v1/admin/assignments', admin, { job_id: jobId, chauffeur_id: chauffeur.id, vehicle_id: vehicle.id });
    assert.strictEqual(a.status, 201, msg(a));
    const steps = [['acknowledged', 300], ['en_route', 240], ['arrived', 180], ['passenger_onboard', 170], ['in_progress', 165]];
    for (const [step, minsAgo] of steps) {
      const r = await act(token, jobId, step, { occurred_at: ago(minsAgo), client_event_id: uuid() });
      assert([200, 201].includes(r.status), `${step}: ${msg(r)}`);
      if (step === upTo) break;
    }
  };
  const setRule = (jobId, body) => call('PUT', `/api/v1/admin/jobs/${jobId}/waiting-rule`, ops, body);
  const wStart = (token, jobId, minsAgo, extra = {}) => call('POST', `/api/v1/chauffeur/jobs/${jobId}/waiting/start`, token, { client_event_id: uuid(), occurred_at: ago(minsAgo), ...extra });
  const wEnd = (token, jobId, minsAgo, extra = {}) => call('POST', `/api/v1/chauffeur/jobs/${jobId}/waiting/end`, token, { client_event_id: uuid(), occurred_at: ago(minsAgo), ...extra });
  const rideStatus = async (jobId) => (await q(`SELECT service_status FROM booking_jobs WHERE id = $1`, [jobId]))[0].service_status;

  // ---------------------------------------------------------------- ride workflow
  const A = await newBooking();
  await check('ride transitions record job, assignment, previous and new status, actor, time, location and note', async () => {
    assert.strictEqual((await act(ch1T, A.jobId, 'acknowledged')).status, 403, 'not assigned yet');
    const a = await call('POST', '/api/v1/admin/assignments', admin, { job_id: A.jobId, chauffeur_id: ch1.id, vehicle_id: lux.id });
    assert.strictEqual(a.status, 201, msg(a));
    assert.strictEqual((await act(ch2T, A.jobId, 'acknowledged')).status, 403, 'another chauffeur cannot update the job');
    assert.strictEqual((await act(cust, A.jobId, 'acknowledged')).status, 403, 'a customer cannot');
    assert.strictEqual((await act(ch1T, A.jobId, 'completed')).status, 400, 'cannot jump to completed');
    assert.strictEqual((await act(ch1T, A.jobId, 'acknowledged', { occurred_at: new Date(Date.now() + 3600000).toISOString() })).status, 400, 'time in the future');
    const ev = uuid();
    const ok = await act(ch1T, A.jobId, 'acknowledged', { occurred_at: ago(300), client_event_id: ev, location_lat: 51.5, location_lng: -0.12, notes: 'Accepted on the phone' });
    assert([200, 201].includes(ok.status), msg(ok));
    const dup = await act(ch1T, A.jobId, 'acknowledged', { occurred_at: ago(300), client_event_id: ev });
    assert([200, 201].includes(dup.status));
    assert.strictEqual(dup.body.duplicate, true, 'a repeated event id changes nothing');
    await act(ch1T, A.jobId, 'en_route', { occurred_at: ago(240), client_event_id: uuid() });
    const h = await q(`SELECT * FROM ride_status_history WHERE job_id = $1 ORDER BY occurred_at`, [A.jobId]);
    assert.deepStrictEqual(h.map((x) => x.new_status), ['acknowledged', 'en_route']);
    assert.strictEqual(h[1].previous_status, 'acknowledged');
    assert.strictEqual(h[0].actor_user_id, ch1.user_id);
    assert(h[0].assignment_id, 'assignment recorded');
    assert.strictEqual(h[0].reason, 'Accepted on the phone');
    assert.strictEqual(h[0].client_event_id, ev);
    assert.strictEqual(Number(h[0].location_lat), 51.5);
    assert.strictEqual((await q(`SELECT count(*)::int n FROM service_events WHERE client_event_id = $1`, [ev]))[0].n, 1);
  });

  await check('an event reported earlier than the last one is accepted but flagged for review', async () => {
    const r = await act(ch1T, A.jobId, 'arrived', { occurred_at: ago(260), client_event_id: uuid() });
    assert([200, 201].includes(r.status), msg(r));
    const flag = (await q(`SELECT review_flag FROM service_events WHERE job_id = $1 AND event_type = 'arrived'`, [A.jobId]))[0].review_flag;
    assert.match(flag, /earlier_than_previous_event/);
    assert.match(flag, /synced_late/);
    // re-time so later checks have a tidy history: arrival three hours ago
    await db.query(`UPDATE service_events SET occurred_at = $2 WHERE job_id = $1 AND event_type = 'arrived'`, [A.jobId, ago(180)]);
    await db.query(`UPDATE ride_status_history SET occurred_at = $2 WHERE job_id = $1 AND new_status = 'arrived'`, [A.jobId, ago(180)]);
  });

  await check('waiting cannot start before arrival, and only the assigned chauffeur can use it', async () => {
    const early = await newBooking();
    await call('POST', '/api/v1/admin/assignments', admin, { job_id: early.jobId, chauffeur_id: ch2.id, vehicle_id: vip.id });
    await act(ch2T, early.jobId, 'acknowledged', { occurred_at: ago(60), client_event_id: uuid() });
    const r = await wStart(ch2T, early.jobId, 5);
    assert.strictEqual(r.status, 400, msg(r));
    assert.strictEqual((await wStart(ch1T, early.jobId, 5)).status, 403, 'another chauffeur');
    assert.strictEqual((await wStart(cust, A.jobId, 5)).status, 403, 'a customer');
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${A.jobId}/waiting/start`, ch1T, { occurred_at: ago(5) })).status, 400, 'client_event_id is required');
    await call('POST', `/api/v1/admin/assignments/${early.jobId}/release`, admin, { reason: 'test cleanup' });
  });

  await check('administrator sets the waiting rule for each vehicle/job, with a version and audit trail', async () => {
    assert.strictEqual((await call('PUT', `/api/v1/admin/jobs/${A.jobId}/waiting-rule`, ch1T, { customer_rate_pence_per_hour: 1 })).status, 403);
    assert.strictEqual((await setRule(A.jobId, { customer_rate_pence_per_hour: 30.5 })).status, 400, 'whole pence');
    assert.strictEqual((await setRule(A.jobId, { billing_increment_minutes: 0 })).status, 400);
    const r = await setRule(A.jobId, { free_allowance_minutes: 10, allowance_scope: 'per_job', customer_rate_pence_per_hour: 3000, supplier_rate_pence_per_hour: 1800, billing_increment_minutes: 15, rounding: 'up', requires_approval: true });
    assert.strictEqual(r.status, 200, msg(r));
    assert(r.body.version >= 2);
    assert((await q(`SELECT 1 FROM audit_events WHERE entity_id = $1 AND action = 'waiting_rule.changed'`, [A.jobId])).length >= 1);
  });

  let s1, s2, s3;
  await check('three separate waits make three auditable sessions with correct charges; the ride status never changes', async () => {
    const before = await rideStatus(A.jobId);
    const w1 = await wStart(ch1T, A.jobId, 120, { reason: 'Passenger shopping', stop_reference: 'Stop 1: Harrods', notes: 'Said 20 minutes' });
    assert.strictEqual(w1.status, 201, msg(w1));
    assert.strictEqual(w1.body.status, 'active');
    assert.strictEqual(await rideStatus(A.jobId), before, 'starting a wait does not change the ride');
    const e1 = await wEnd(ch1T, A.jobId, 100);
    assert.strictEqual(e1.status, 201, msg(e1));
    s1 = e1.body;
    assert.strictEqual(s1.durationSeconds, 1200);
    assert.strictEqual(s1.billableMinutes, 15);
    assert.strictEqual(s1.customerChargePence, 750);
    assert.strictEqual(s1.supplierCompensationPence, 450);
    assert.strictEqual(s1.status, 'ended', 'waits for approval');
    assert.strictEqual(await rideStatus(A.jobId), before, 'ending a wait does not reset the ride');
    s2 = (await wEnd(ch1T, A.jobId, 60, {}).then(async () => null).catch(() => null)); // placeholder, replaced below
    const w2 = await wStart(ch1T, A.jobId, 90, { reason: 'Meeting overran', stop_reference: 'Stop 2: Mayfair' });
    assert.strictEqual(w2.status, 201, msg(w2));
    const e2 = await wEnd(ch1T, A.jobId, 60);
    s2 = e2.body;
    assert.strictEqual(s2.billableMinutes, 30);
    assert.strictEqual(s2.customerChargePence, 1500);
    const w3 = await wStart(ch1T, A.jobId, 50, { reason: 'Parcel pickup' });
    const e3 = await wEnd(ch1T, A.jobId, 45);
    s3 = e3.body;
    assert.strictEqual(w3.status, 201);
    assert.strictEqual(s3.billableMinutes, 15);
    assert.strictEqual(s3.customerChargePence, 750);
    const rows = await q(`SELECT * FROM waiting_sessions WHERE job_id = $1 ORDER BY started_at`, [A.jobId]);
    assert.strictEqual(rows.length, 3);
    assert(rows.every((r) => r.started_by === ch1.user_id && r.ended_by === ch1.user_id && r.rule_version >= 2 && r.rule_snapshot && r.assignment_id && r.chauffeur_id === ch1.id));
    assert.deepStrictEqual(rows.map((r) => r.stop_reference), ['Stop 1: Harrods', 'Stop 2: Mayfair', null]);
    const t = (await call('GET', `/api/v1/admin/bookings/${A.bookingId}/waiting`, ops)).body;
    assert.strictEqual(t.bookingTotals.sessions, 3);
    assert.strictEqual(t.bookingTotals.billableMinutes, 60);
    assert.strictEqual(t.bookingTotals.customerChargeAwaitingApprovalPence, 3000);
    assert.strictEqual(t.bookingTotals.supplierCompensationAwaitingApprovalPence, 1800);
    assert.strictEqual(t.bookingTotals.totalWaitedSeconds, (20 + 30 + 5) * 60);
  });

  await check('duplicates and double taps never create a second session or charge', async () => {
    const id = uuid();
    const first = await call('POST', `/api/v1/chauffeur/jobs/${A.jobId}/waiting/start`, ch1T, { client_event_id: id, occurred_at: ago(40) });
    const again = await call('POST', `/api/v1/chauffeur/jobs/${A.jobId}/waiting/start`, ch1T, { client_event_id: id, occurred_at: ago(40) });
    assert.strictEqual(first.status, 201, msg(first));
    assert.strictEqual(again.body.duplicate, true);
    assert.strictEqual(again.body.id, first.body.id);
    const tap = await wStart(ch1T, A.jobId, 39);
    assert.strictEqual(tap.status, 409, 'a second tap with a new id while waiting');
    assert.match(msg(tap), /already waiting/i);
    const endId = uuid();
    const e1 = await call('POST', `/api/v1/chauffeur/jobs/${A.jobId}/waiting/end`, ch1T, { client_event_id: endId, occurred_at: ago(35) });
    const e2 = await call('POST', `/api/v1/chauffeur/jobs/${A.jobId}/waiting/end`, ch1T, { client_event_id: endId, occurred_at: ago(35) });
    assert.strictEqual(e1.status, 201, msg(e1));
    assert.strictEqual(e2.body.duplicate, true);
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${A.jobId}/waiting/end`, ch1T, { client_event_id: uuid(), occurred_at: ago(30) })).status, 409, 'nothing to end');
    // race: two phones/taps at the same instant
    const [x, y] = await Promise.all([wStart(ch1T, A.jobId, 25), wStart(ch1T, A.jobId, 24)]);
    assert.deepStrictEqual([x.status, y.status].sort(), [201, 409]);
    assert.strictEqual((await q(`SELECT count(*)::int n FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NULL`, [A.jobId]))[0].n, 1);
    // timing validation
    assert.strictEqual((await wEnd(ch1T, A.jobId, 26)).status, 400, 'end before start');
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${A.jobId}/waiting/end`, ch1T, { client_event_id: uuid(), occurred_at: new Date(Date.now() + 3600000).toISOString() })).status, 400, 'future');
    const closeIt = await wEnd(ch1T, A.jobId, 20);
    assert.strictEqual(closeIt.status, 201, msg(closeIt));
    // overlaps an earlier session
    assert.strictEqual((await wStart(ch1T, A.jobId, 110)).status, 409, 'inside the first session');
    assert.strictEqual((await q(`SELECT count(*)::int n FROM waiting_sessions WHERE job_id = $1`, [A.jobId]))[0].n, 5);
  });

  await check('finishing the ride with a wait still open needs an explicit decision', async () => {
    assert((await act(ch1T, A.jobId, 'passenger_onboard', { occurred_at: ago(175), client_event_id: uuid() })).status < 300);
    assert((await act(ch1T, A.jobId, 'in_progress', { occurred_at: ago(170), client_event_id: uuid() })).status < 300);
    const open = await wStart(ch1T, A.jobId, 15);
    assert.strictEqual(open.status, 201, msg(open));
    const blocked = await act(ch1T, A.jobId, 'completed', { occurred_at: ago(5), client_event_id: uuid() });
    assert.strictEqual(blocked.status, 409, msg(blocked));
    assert.strictEqual(await rideStatus(A.jobId), 'in_progress', 'ride unchanged');
    assert.strictEqual((await q(`SELECT count(*)::int n FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NULL`, [A.jobId]))[0].n, 1, 'wait not touched');
    const ok = await act(ch1T, A.jobId, 'completed', { occurred_at: ago(5), client_event_id: uuid(), waiting_resolution: 'end_now' });
    assert([200, 201].includes(ok.status), msg(ok));
    assert.strictEqual(await rideStatus(A.jobId), 'completed');
    const ended = (await q(`SELECT * FROM waiting_sessions WHERE id = $1`, [open.body.id]))[0];
    assert(ended.ended_at && ended.duration_seconds >= 600 - 5);
  });

  await check('discarding an open wait at completion needs a note and is kept in the record', async () => {
    const B = await newBooking();
    await assignAndDrive(B.jobId, ch2, vip, ch2T, 'in_progress');
    const w = await wStart(ch2T, B.jobId, 30);
    assert.strictEqual(w.status, 201, msg(w));
    const noNote = await act(ch2T, B.jobId, 'completed', { occurred_at: ago(1), client_event_id: uuid(), waiting_resolution: 'discard' });
    assert.strictEqual(noNote.status, 400, msg(noNote));
    const done = await act(ch2T, B.jobId, 'completed', { occurred_at: ago(1), client_event_id: uuid(), waiting_resolution: 'discard', notes: 'Pressed start by mistake' });
    assert([200, 201].includes(done.status), msg(done));
    const s = (await q(`SELECT * FROM waiting_sessions WHERE id = $1`, [w.body.id]))[0];
    assert.strictEqual(s.waived, true);
    assert.strictEqual(s.customer_charge_pence, 0);
    assert.match(s.adjustment_reason, /Pressed start by mistake/);
    assert.strictEqual(s.review_flag, 'discarded_at_completion');
  });

  await check('different vehicles in one booking wait independently and booking totals add up', async () => {
    const M = await newBooking();
    await assignAndDrive(M.jobId, ch1, lux, ch1T, 'in_progress');
    // a second vehicle on the same booking
    const second = (await q(
      `INSERT INTO booking_jobs (booking_id, vehicle_id, service_type, pickup_address, dropoff_address, pickup_at, requested_dropoff_at, passengers, job_sequence)
       SELECT booking_id, vehicle_id, service_type, pickup_address, dropoff_address, pickup_at, requested_dropoff_at, passengers, 2 FROM booking_jobs WHERE id = $1 RETURNING id`,
      [M.jobId]
    ))[0].id;
    created.push(second);
    await assignAndDrive(second, ch2, vip, ch2T, 'in_progress');
    for (const j of [M.jobId, second]) assert.strictEqual((await setRule(j, { free_allowance_minutes: 0, customer_rate_pence_per_hour: 4000, supplier_rate_pence_per_hour: 2000, billing_increment_minutes: 30, rounding: 'up', requires_approval: false })).status, 200);
    const a1 = await wStart(ch1T, M.jobId, 100);
    const b1 = await wStart(ch2T, second, 100);
    assert.strictEqual(a1.status, 201, msg(a1));
    assert.strictEqual(b1.status, 201, 'the other vehicle waits at the same time');
    await wEnd(ch1T, M.jobId, 70);
    await wEnd(ch2T, second, 40);
    const t = (await call('GET', `/api/v1/admin/bookings/${M.bookingId}/waiting`, ops)).body;
    const byJob = Object.fromEntries(t.jobs.map((j) => [j.jobId, j.totals]));
    assert.strictEqual(byJob[M.jobId].billableMinutes, 30);
    assert.strictEqual(byJob[M.jobId].customerChargeConfirmedPence, 2000);
    assert.strictEqual(byJob[second].billableMinutes, 60);
    assert.strictEqual(byJob[second].customerChargeConfirmedPence, 4000, 'auto-approved when approval is not required');
    assert.strictEqual(t.bookingTotals.billableMinutes, 90);
    assert.strictEqual(t.bookingTotals.customerChargeConfirmedPence, 6000);
    assert.strictEqual(t.bookingTotals.supplierCompensationConfirmedPence, 3000);
    // customer sees the breakdown for both vehicles
    const c = await call('GET', `/api/v1/customer/bookings/${M.reference}/waiting`, cust);
    assert.strictEqual(c.status, 200, msg(c));
    assert.strictEqual(c.body.bookingTotals.customerChargeConfirmedPence, 6000);
    assert.strictEqual(c.body.jobs.length, 2);
  });

  await check('staff approve, dispute and correct; corrections need a reason and keep before/after in the audit log', async () => {
    const sess = (await q(`SELECT id, status FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NOT NULL ORDER BY started_at`, [A.jobId]));
    const [id1, id2, id3] = sess.map((x) => x.id);
    assert.strictEqual((await call('POST', `/api/v1/admin/waiting-sessions/${id1}/approve`, ch1T)).status, 403);
    assert.strictEqual((await call('POST', `/api/v1/admin/waiting-sessions/${id1}/approve`, ops)).body.status, 'approved');
    assert.strictEqual((await call('POST', `/api/v1/admin/waiting-sessions/${id2}/dispute`, ops, {})).status, 400);
    assert.strictEqual((await call('POST', `/api/v1/admin/waiting-sessions/${id2}/dispute`, ops, { reason: 'Customer says it was 10 minutes' })).body.status, 'disputed');
    assert.strictEqual((await call('POST', `/api/v1/admin/waiting-sessions/${id3}/adjust`, ops, { waive: true })).status, 400, 'reason required');
    assert.strictEqual((await call('POST', `/api/v1/admin/waiting-sessions/${id3}/adjust`, ops, { reason: 'ok', waive: true })).status, 400, 'reason too short');
    const adj = await call('POST', `/api/v1/admin/waiting-sessions/${id3}/adjust`, ops, { reason: 'Goodwill: customer was kept waiting by us', waive: true });
    assert.strictEqual(adj.status, 201, msg(adj));
    assert.strictEqual(adj.body.customerChargePence, 0);
    assert.strictEqual(adj.body.status, 'adjusted');
    const audit = await q(`SELECT metadata FROM audit_events WHERE entity_id = $1 AND action = 'waiting.adjusted'`, [id3]);
    assert.strictEqual(audit.length, 1);
    assert.strictEqual(audit[0].metadata.before.customerChargePence, 750);
    assert.strictEqual(audit[0].metadata.after.customerChargePence, 0);
    assert.match(audit[0].metadata.reason, /Goodwill/);
    // overlapping correction is refused
    const clash = await call('POST', `/api/v1/admin/waiting-sessions/${id1}/adjust`, ops, { reason: 'Stretching the first wait', ended_at: ago(55) });
    assert.strictEqual(clash.status, 409, msg(clash));
    const t = (await call('GET', `/api/v1/admin/bookings/${A.bookingId}/waiting`, ops)).body;
    assert.strictEqual(t.jobs[0].totals.customerChargeDisputedPence > 0, true);
  });

  await check('customers see charges and how they were worked out, never supplier pay or chauffeur notes; others cannot', async () => {
    const c = await call('GET', `/api/v1/customer/bookings/${A.reference}/waiting`, cust);
    assert.strictEqual(c.status, 200, msg(c));
    const text = JSON.stringify(c.body);
    assert(!/supplierCompensation|compensation|Said 20 minutes|client_event|rule_snapshot/i.test(text), 'no supplier pay, chauffeur notes or internals');
    assert.match(c.body.jobs[0].howItIsCalculated, /10 minutes free/);
    assert(c.body.jobs[0].sessions.length >= 3);
    assert(c.body.jobs[0].sessions.every((s) => 'chargePence' in s && 'waitedMinutes' in s && 'status' in s));
    assert.match(c.body.note, /saved card/i);
    const other = await call('POST', '/api/v1/auth/register', null, { email: `ride.other.${Date.now()}@example.test`, password: 'Ride-Other-Pass-99', fullName: 'Other Customer' });
    assert.strictEqual((await call('GET', `/api/v1/customer/bookings/${A.reference}/waiting`, other.body.token)).status, 404);
    // the chauffeur sees durations and own pay, not the customer charge
    const mine = await call('GET', `/api/v1/chauffeur/jobs/${A.jobId}/waiting`, ch1T);
    assert.strictEqual(mine.status, 200, msg(mine));
    assert(!/customerCharge/.test(JSON.stringify(mine.body)));
    assert(mine.body.sessions.every((s) => 'supplierCompensationPence' in s));
    assert.strictEqual((await call('GET', `/api/v1/chauffeur/jobs/${A.jobId}/waiting`, ch2T)).status, 403);
  });

  await check('changing the rule keeps earlier sessions as calculated until an administrator recalculates with a reason', async () => {
    const before = (await q(`SELECT id, customer_charge_pence FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NOT NULL ORDER BY started_at`, [A.jobId]));
    const r = await setRule(A.jobId, { customer_rate_pence_per_hour: 6000, free_allowance_minutes: 0 });
    assert.strictEqual(r.status, 200);
    const same = (await q(`SELECT customer_charge_pence FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NOT NULL ORDER BY started_at`, [A.jobId]));
    assert.deepStrictEqual(same.map((x) => x.customer_charge_pence), before.map((x) => x.customer_charge_pence), 'nothing changes silently');
    assert.strictEqual((await call('POST', `/api/v1/admin/jobs/${A.jobId}/waiting/recalculate`, ops, { reason: 'Rate corrected' })).status, 403, 'finance or admin only');
    assert.strictEqual((await call('POST', `/api/v1/admin/jobs/${A.jobId}/waiting/recalculate`, admin, {})).status, 400);
    const rc = await call('POST', `/api/v1/admin/jobs/${A.jobId}/waiting/recalculate`, admin, { reason: 'Agreed rate was £60 an hour' });
    assert.strictEqual(rc.status, 201, msg(rc));
    const after = (await q(`SELECT customer_charge_pence, rule_version FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NOT NULL AND NOT waived ORDER BY started_at`, [A.jobId]));
    assert(after.every((x) => x.rule_version === r.body.version));
    assert.strictEqual(after[0].customer_charge_pence, 3000, '20 minutes -> 30 billable at £60/h = £30, no allowance now');
    assert((await q(`SELECT 1 FROM audit_events WHERE entity_id = $1 AND action = 'waiting.recalculated'`, [A.jobId])).length === 1);
  });

  await check('administrator can correct the ride status with a reason; the history keeps it', async () => {
    assert.strictEqual((await call('POST', `/api/v1/admin/jobs/${A.jobId}/ride-status`, ops, { status: 'in_progress', reason: 'Chauffeur forgot to tap' })).status, 403, 'admin only');
    assert.strictEqual((await call('POST', `/api/v1/admin/jobs/${A.jobId}/ride-status`, admin, { status: 'in_progress', reason: 'x' })).status, 400);
    const ok = await call('POST', `/api/v1/admin/jobs/${A.jobId}/ride-status`, admin, { status: 'in_progress', reason: 'Chauffeur completed by mistake' });
    assert.strictEqual(ok.status, 201, msg(ok));
    const last = (await q(`SELECT * FROM ride_status_history WHERE job_id = $1 ORDER BY created_at DESC LIMIT 1`, [A.jobId]))[0];
    assert.strictEqual(last.source, 'admin_correction');
    assert.strictEqual(last.previous_status, 'completed');
    assert.match(last.reason, /by mistake/);
    assert.strictEqual(await rideStatus(A.jobId), 'in_progress');
  });

  // ---- clean up so repeated runs leave the fleet free
  await db.query(`UPDATE resource_reservations SET status = 'released' WHERE job_id = ANY($1::uuid[])`, [created]);
  await db.query(`UPDATE assignments SET status = 'released', released_at = NOW() WHERE job_id = ANY($1::uuid[]) AND status IN ('assigned','acknowledged')`, [created]);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll dispatch ride checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
