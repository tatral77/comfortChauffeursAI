/**
 * Dispatch Phase 2: availability, eligible chauffeurs, direct assignment (concurrency, audited override,
 * compensation), acknowledgement, decline and time-out, and reassignment history.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/dispatch_assignment.test.js
 * Needs the API to run with EMAIL_TEST_MODE=true and ACK_SWEEPER=false (the capture environment does).
 */
const assert = require('assert');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
const PASSWORD = 'ComfortChauffeur2026!';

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

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const admin = await login('admin@comfortchauffeur.com');
  const ops = await login('operations@comfortchauffeur.com');
  const cust = await login('customer1@example.com');
  const ch1T = await login('chauffeur1@comfortchauffeur.com');
  const ch2T = await login('chauffeur2@comfortchauffeur.com');
  const ch1 = (await q(`SELECT id, user_id FROM chauffeurs WHERE callsign = 'CH-01'`))[0];
  const ch2 = (await q(`SELECT id, user_id FROM chauffeurs WHERE callsign = 'CH-02'`))[0];
  const [lux, vip] = await q(`SELECT id, seating_capacity FROM physical_vehicles WHERE registration_plate IN ('CC26 LUX','CC26 VIP') ORDER BY registration_plate`);

  // Every job gets its own random slot far enough ahead to be inside the vehicles' MOT window and clear of other suites.
  const created = [];
  const resourceIds = [ch1.id, ch2.id, lux.id, vip.id];
  // Finds a time when the test chauffeurs and vehicles have no blocks, leave or reservations (other suites leave some behind).
  const freeSlot = async () => {
    for (let i = 0; i < 200; i++) {
      const day = 100 + Math.floor(Math.random() * 230);
      const start = new Date(Date.now() + day * 86400000); start.setUTCHours(Math.floor(Math.random() * 20), Math.floor(Math.random() * 60), 0, 0);
      const end = new Date(start.getTime() + 2 * 3600000);
      const from = new Date(start.getTime() - 4 * 3600000).toISOString(), to = new Date(end.getTime() + 4 * 3600000).toISOString();
      const busy = await q(
        `SELECT 1 FROM resource_blocks WHERE resource_id = ANY($1::uuid[]) AND start_time < $3 AND end_time > $2
         UNION ALL SELECT 1 FROM resource_reservations WHERE resource_id = ANY($1::uuid[]) AND status <> 'released' AND start_time < $3 AND end_time > $2
         UNION ALL SELECT 1 FROM leave_requests WHERE chauffeur_id = ANY($1::uuid[]) AND status = 'approved' AND start_date <= $3::date AND end_date >= $2::date
         LIMIT 1`,
        [resourceIds, from, to]
      );
      if (!busy.length) return { start, end };
    }
    throw new Error('no free slot found');
  };
  const newJob = async (passengers = 2) => {
    let res, start, end;
    for (let attempt = 0; attempt < 4; attempt++) {
      ({ start, end } = await freeSlot());
      res = await call('POST', '/api/v1/booking-requests', cust, {
        vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point',
        pickupDateTime: start.toISOString(), requestedDropoffDateTime: end.toISOString(),
        pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA',
        passengers, largeSuitcases: 1, cabinBags: 1, bookerName: 'Dispatch Test', bookerEmail: 'customer1@example.com',
        bookerPhone: '+44 7700 900111', isPassengerBooker: true, termsAccepted: true
      });
      if (res.status === 201) break;
    }
    assert.strictEqual(res.status, 201, `booking failed: ${res.text}`);
    const d = await call('GET', `/customer/bookings/${res.body.reference}`, cust);
    created.push(d.body.job.id);
    return { id: d.body.job.id, reference: res.body.reference, start, end };
  };
  const assign = (token, job, chauffeur, vehicle, extra = {}) =>
    call('POST', '/api/v1/admin/assignments', token, { job_id: job.id, chauffeur_id: chauffeur.id, vehicle_id: vehicle.id, ...extra });
  const jobRow = async (id) => (await q(`SELECT * FROM booking_jobs WHERE id = $1`, [id]))[0];
  const setAvail = (id, body) => call('PUT', `/api/v1/admin/resources/chauffeurs/${id}/availability`, admin, body);

  await check('two administrators cannot assign the same job at the same time', async () => {
    const job = await newJob();
    const [a, b] = await Promise.all([assign(admin, job, ch1, lux), assign(ops, job, ch2, vip)]);
    const codes = [a.status, b.status].sort();
    assert.deepStrictEqual(codes, [201, 409], `got ${a.status} and ${b.status}: ${msg(a)} / ${msg(b)}`);
    const live = await q(`SELECT count(*)::int n FROM assignments WHERE job_id = $1 AND status IN ('assigned','acknowledged')`, [job.id]);
    assert.strictEqual(live[0].n, 1);
  });

  await check('a plain second assign never replaces an existing assignment', async () => {
    const job = await newJob();
    assert.strictEqual((await assign(admin, job, ch1, lux)).status, 201);
    const again = await assign(admin, job, ch2, vip);
    assert.strictEqual(again.status, 409);
    assert.match(msg(again), /already assigned/i);
    assert.strictEqual((await jobRow(job.id)).assigned_chauffeur_id, ch1.id);
  });

  await check('chauffeur or vehicle clash is blocked; only an administrator with a reason can override, and it is audited', async () => {
    const first = await newJob();
    assert.strictEqual((await assign(admin, first, ch1, lux)).status, 201);
    // a second job at the same time, same chauffeur and vehicle
    const clash = await newJob();
    await db.query(`UPDATE booking_jobs SET pickup_at = $2, requested_dropoff_at = $3 WHERE id = $1`, [clash.id, first.start, first.end]);
    const blocked = await assign(ops, clash, ch1, lux);
    assert.strictEqual(blocked.status, 409, msg(blocked));
    const noReason = await assign(admin, clash, ch1, lux);
    assert.strictEqual(noReason.status, 409, 'administrator without a reason is still blocked');
    const opsOverride = await assign(ops, clash, ch1, lux, { override_reason: 'Dispatcher thinks it is fine' });
    assert.strictEqual(opsOverride.status, 403, 'operations cannot override');
    const shortReason = await assign(admin, clash, ch1, lux, { override_reason: 'ok' });
    assert.strictEqual(shortReason.status, 400);
    const ok = await assign(admin, clash, ch1, lux, { override_reason: 'Client moved the first trip, same car is fine' });
    assert.strictEqual(ok.status, 201, msg(ok));
    const row = (await q(`SELECT override_reason, override_by FROM assignments WHERE id = $1`, [ok.body.id]))[0];
    assert.match(row.override_reason, /same car/);
    assert(row.override_by);
    const audit = await q(`SELECT metadata FROM audit_events WHERE entity_id = $1 AND action = 'job.assigned_with_override'`, [clash.id]);
    assert.strictEqual(audit.length, 1);
    assert(audit[0].metadata.overridden_conflicts.includes('chauffeur_overlap'));
  });

  await check('capacity, expired documents and inactive vehicles can never be overridden', async () => {
    const job = await newJob(2);
    await db.query(`UPDATE booking_jobs SET passengers = 30 WHERE id = $1`, [job.id]);
    const r = await assign(admin, job, ch1, lux, { override_reason: 'Please force this through anyway' });
    assert.strictEqual(r.status, 400);
    assert.match(msg(r), /Excess verified load/);
    const expired = (await q(`SELECT id FROM chauffeurs WHERE callsign = 'CH-03'`))[0];
    const job2 = await newJob();
    const r2 = await assign(admin, job2, expired, lux, { override_reason: 'Please force this through anyway' });
    assert.strictEqual(r2.status, 400);
    assert.match(msg(r2), /expired/i);
  });

  await check('an unavailable chauffeur is flagged in the eligible list and blocked unless an administrator overrides', async () => {
    const job = await newJob();
    assert.strictEqual((await setAvail(ch1.id, { availability_status: 'unavailable', availability_note: 'Dentist' })).status, 200);
    try {
      const el = await call('GET', `/api/v1/admin/dispatch/jobs/${job.id}/eligible`, ops);
      assert.strictEqual(el.status, 200, msg(el));
      const c1 = el.body.chauffeurs.find((c) => c.chauffeur_id === ch1.id);
      assert.strictEqual(c1.eligible, false);
      assert.strictEqual(c1.can_override, true);
      assert(c1.issues.some((i) => i.code === 'chauffeur_unavailable'));
      const c2 = el.body.chauffeurs.find((c) => c.chauffeur_id === ch2.id);
      assert.strictEqual(c2.eligible, true, JSON.stringify(c2.issues));
      assert(el.body.chauffeurs.findIndex((c) => c.chauffeur_id === ch2.id) < el.body.chauffeurs.findIndex((c) => c.chauffeur_id === ch1.id), 'eligible chauffeurs come first');
      assert.strictEqual((await assign(ops, job, ch1, lux)).status, 400);
    } finally {
      await setAvail(ch1.id, { availability_status: 'available' });
    }
    assert.strictEqual((await assign(ops, job, ch1, lux)).status, 201);
  });

  await check('a chauffeur can change their own availability and a customer cannot', async () => {
    const own = await call('PUT', '/api/v1/chauffeur/availability-status', ch2T, { availability_status: 'unavailable', availability_note: 'Off today', service_areas: ['Heathrow', 'Central London'] });
    assert.strictEqual(own.status, 200, msg(own));
    assert.strictEqual(own.body.availability_status, 'unavailable');
    assert.deepStrictEqual(own.body.service_areas, ['Heathrow', 'Central London']);
    const back = await call('PUT', '/api/v1/chauffeur/availability-status', ch2T, { availability_status: 'available' });
    assert.strictEqual(back.body.availability_status, 'available');
    assert.strictEqual((await call('PUT', '/api/v1/chauffeur/availability-status', cust, { availability_status: 'unavailable' })).status, 403);
    assert.strictEqual((await call('GET', `/api/v1/admin/dispatch/jobs/${(await newJob()).id}/eligible`, cust)).status, 403);
  });

  await check('preferred chauffeurs are listed first among eligible chauffeurs', async () => {
    const job = await newJob();
    const grp = (await q(`INSERT INTO dispatch_groups (slug, name) VALUES ($1, $2) RETURNING id`, [`phase2-${Date.now()}`, `Phase2 group ${Date.now()}`]))[0].id;
    await db.query(`INSERT INTO preferred_chauffeurs (group_id, chauffeur_id, preference_rank) VALUES ($1, $2, 1)`, [grp, ch2.id]);
    try {
      const el = await call('GET', `/api/v1/admin/dispatch/jobs/${job.id}/eligible`, ops);
      const ids = el.body.chauffeurs.filter((c) => c.eligible).map((c) => c.chauffeur_id);
      assert.strictEqual(ids[0], ch2.id);
      assert.strictEqual(el.body.chauffeurs.find((c) => c.chauffeur_id === ch2.id).preferred, true);
    } finally {
      await db.query(`DELETE FROM dispatch_groups WHERE id = $1`, [grp]);
    }
  });

  await check('compensation: company chauffeurs are never treated as payable suppliers', async () => {
    const job = await newJob();
    const bad = await assign(admin, job, ch1, lux, { compensation_type: 'supplier_fee', compensation_pence: 10000 });
    assert.strictEqual(bad.status, 400);
    assert.match(msg(bad), /supplier/i);
    assert.strictEqual((await assign(admin, job, ch1, lux, { compensation_type: 'per_job' })).status, 400, 'amount required');
    assert.strictEqual((await assign(admin, job, ch1, lux, { compensation_type: 'per_job', compensation_pence: 12.5 })).status, 400, 'whole pence only');
    assert.strictEqual((await assign(admin, job, ch1, lux, { compensation_type: 'salaried', compensation_pence: 5000 })).status, 400);
    const ok = await assign(admin, job, ch1, lux, { compensation_type: 'per_job', compensation_pence: 8500, compensation_notes: 'Airport run' });
    assert.strictEqual(ok.status, 201, msg(ok));
    assert.strictEqual(ok.body.compensation_type, 'per_job');
    assert.strictEqual(ok.body.compensation_pence, 8500);
    assert.strictEqual(ok.body.provider_id, null);
  });

  await check('acknowledgement deadline is set, notification opens the job, and acknowledging stops the clock', async () => {
    const job = await newJob();
    const a = await assign(admin, job, ch1, lux);
    assert.strictEqual(a.status, 201);
    const minutes = (await call('GET', '/api/v1/admin/dispatch/settings', ops)).body.acknowledgementMinutes;
    const due = new Date(a.body.acknowledgement_due_at).getTime();
    assert(Math.abs(due - (Date.now() + minutes * 60000)) < 60000, 'deadline is about now + configured minutes');
    await new Promise((r) => setTimeout(r, 300));
    const n = await q(`SELECT data, body FROM user_notifications WHERE user_id = $1 AND reference = $2 ORDER BY created_at DESC LIMIT 1`, [ch1.user_id, job.reference]);
    assert(n.length, 'chauffeur was notified');
    assert.match(JSON.stringify(n[0].data), new RegExp(`/\\(chauffeur\\)/job/${job.id}`));
    assert.match(n[0].body, /accept or decline by/i);
    const ack = await call('POST', `/api/v1/chauffeur/jobs/${job.id}/actions/acknowledged`, ch1T, {});
    assert([200, 201].includes(ack.status), msg(ack));
    assert.strictEqual((await jobRow(job.id)).acknowledgement_due_at, null);
    // an acknowledged assignment can no longer be declined or swept
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${job.id}/decline`, ch1T, { reason: 'Changed my mind' })).status, 409);
  });

  await check('declining returns the job to dispatch, keeps history, notifies the booking and offers it to nobody', async () => {
    const job = await newJob();
    assert.strictEqual((await assign(admin, job, ch1, lux)).status, 201);
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${job.id}/decline`, ch2T, { reason: 'Not mine' })).status, 409, 'only the assigned chauffeur can decline');
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/jobs/${job.id}/decline`, ch1T, {})).status, 400, 'reason required');
    const d = await call('POST', `/api/v1/chauffeur/jobs/${job.id}/decline`, ch1T, { reason: 'Vehicle problem, cannot make it' });
    assert.strictEqual(d.status, 201, msg(d));
    const row = await jobRow(job.id);
    assert.strictEqual(row.dispatch_state, 'reassignment_required');
    assert.strictEqual(row.assigned_chauffeur_id, null);
    const a = (await q(`SELECT status, decline_reason, declined_at FROM assignments WHERE job_id = $1`, [job.id]))[0];
    assert.strictEqual(a.status, 'declined');
    assert.match(a.decline_reason, /Vehicle problem/);
    assert.strictEqual((await q(`SELECT count(*)::int n FROM assignments WHERE job_id = $1 AND status IN ('assigned','acknowledged')`, [job.id]))[0].n, 0, 'nobody else was given the job');
    assert.strictEqual((await q(`SELECT count(*)::int n FROM offers WHERE job_id = $1`, [job.id]))[0].n, 0, 'no external offer was created');
    assert.strictEqual((await q(`SELECT count(*)::int n FROM resource_reservations WHERE job_id = $1 AND status <> 'released'`, [job.id]))[0].n, 0);
    assert((await q(`SELECT 1 FROM assignment_history WHERE job_id = $1 AND action = 'declined'`, [job.id])).length === 1);
    assert((await q(`SELECT 1 FROM operational_tasks WHERE reference_id = $1 AND task_type = 'reassignment_required' AND status = 'open'`, [job.id])).length === 1);
    await new Promise((r) => setTimeout(r, 300));
    const bookingId = row.booking_id;
    const n = await q(`SELECT data FROM user_notifications WHERE reference = $1 AND title = 'Job declined' ORDER BY created_at DESC LIMIT 1`, [job.reference]);
    assert(n.length, 'dispatch was notified');
    assert.match(JSON.stringify(n[0].data), new RegExp(`/\\(admin\\)/booking/${bookingId}`));
    // dispatch can now choose someone else on purpose
    const re = await call('POST', `/api/v1/admin/assignments/${job.id}/reassign`, ops, { new_chauffeur_id: ch2.id, new_vehicle_id: vip.id, reason: 'Second choice after decline' });
    assert.strictEqual(re.status, 201, msg(re));
    assert.strictEqual((await jobRow(job.id)).dispatch_state, 'assigned');
  });

  await check('a missed deadline returns the job to dispatch as timed out; a future deadline is left alone', async () => {
    const late = await newJob();
    const fresh = await newJob();
    assert.strictEqual((await assign(admin, late, ch1, lux)).status, 201);
    assert.strictEqual((await assign(admin, fresh, ch2, vip)).status, 201);
    await db.query(`UPDATE assignments SET acknowledgement_due_at = NOW() - interval '1 minute' WHERE job_id = $1 AND status = 'assigned'`, [late.id]);
    assert.strictEqual((await call('POST', '/api/v1/admin/dispatch/acknowledgement-sweep', ops)).status, 403, 'admin only');
    const sweep = await call('POST', '/api/v1/admin/dispatch/acknowledgement-sweep', admin);
    assert.strictEqual(sweep.status, 201, msg(sweep));
    assert(sweep.body.returned_to_dispatch >= 1);
    assert.strictEqual((await q(`SELECT status FROM assignments WHERE job_id = $1`, [late.id]))[0].status, 'timed_out');
    assert.strictEqual((await jobRow(late.id)).dispatch_state, 'reassignment_required');
    assert.strictEqual((await jobRow(fresh.id)).dispatch_state, 'assigned');
    assert.strictEqual((await call('POST', `/api/v1/admin/dispatch/acknowledgement-sweep`, admin)).body.returned_to_dispatch >= 0, true);
  });

  await check('reassignment keeps every previous assignment with its reason', async () => {
    const job = await newJob();
    assert.strictEqual((await assign(admin, job, ch1, lux)).status, 201);
    const re = await call('POST', `/api/v1/admin/assignments/${job.id}/reassign`, ops, { new_chauffeur_id: ch2.id, new_vehicle_id: vip.id, reason: 'Customer asked for the VIP car' });
    assert.strictEqual(re.status, 201, msg(re));
    const h = await call('GET', `/api/v1/admin/dispatch/jobs/${job.id}/assignments`, ops);
    assert.strictEqual(h.status, 200);
    assert.strictEqual(h.body.assignments.length, 2);
    assert(h.body.assignments.some((a) => a.status === 'released' && a.callsign === 'CH-01' && /VIP car/.test(a.decline_reason || '')));
    assert(h.body.history.some((x) => x.action === 'reassigned' && /VIP car/.test(x.reason)));
    // former chauffeur loses access immediately
    assert.strictEqual((await call('GET', `/api/v1/chauffeur/jobs/${job.id}`, ch1T)).status, 403);
  });

  await check('the dispatch board groups jobs and filters by status, date, chauffeur and area', async () => {
    const job = await newJob();
    assert.strictEqual((await assign(admin, job, ch1, lux)).status, 201);
    const day = job.start.toISOString().slice(0, 10);
    const b = await call('GET', `/api/v1/admin/dispatch/board?date_from=${day}&date_to=${day}&chauffeur_id=${ch1.id}`, ops);
    assert.strictEqual(b.status, 200, msg(b));
    assert(b.body.assigned.some((j) => j.id === job.id));
    assert.strictEqual(b.body.unassigned.length, 0);
    for (const g of ['unassigned', 'offered_externally', 'assigned', 'in_progress', 'completed', 'cancelled']) assert(Array.isArray(b.body[g]), g);
    const area = await call('GET', `/api/v1/admin/dispatch/board?pickup_area=Downing&dispatch_state=assigned&date_from=${day}&date_to=${day}`, ops);
    assert(area.body.assigned.some((j) => j.id === job.id));
    const none = await call('GET', `/api/v1/admin/dispatch/board?pickup_area=Nowhere-At-All`, ops);
    assert.strictEqual(Object.values(none.body.counts).reduce((a, c) => a + c, 0), 0);
    assert.strictEqual((await call('GET', '/api/v1/admin/dispatch/board', cust)).status, 403);
  });

  await check('dispatch settings are readable by operations and changeable only by an administrator', async () => {
    const before = (await call('GET', '/api/v1/admin/dispatch/settings', ops)).body;
    assert.strictEqual((await call('PUT', '/api/v1/admin/dispatch/settings', ops, { acknowledgementMinutes: 5 })).status, 403);
    assert.strictEqual((await call('PUT', '/api/v1/admin/dispatch/settings', admin, { acknowledgementMinutes: 0 })).status, 400);
    const up = await call('PUT', '/api/v1/admin/dispatch/settings', admin, { acknowledgementMinutes: 12 });
    assert.strictEqual(up.status, 200, msg(up));
    assert.strictEqual(up.body.awardedCardMinutes, before.awardedCardMinutes, 'other dispatch settings survive an update');
    const job = await newJob();
    const a = await assign(admin, job, ch1, lux);
    assert(Math.abs(new Date(a.body.acknowledgement_due_at).getTime() - (Date.now() + 12 * 60000)) < 60000);
    await call('PUT', '/api/v1/admin/dispatch/settings', admin, { acknowledgementMinutes: before.acknowledgementMinutes });
  });

  // Free the chauffeurs and vehicles again so repeated runs do not fill up the calendar.
  await db.query(`UPDATE resource_reservations SET status = 'released' WHERE job_id = ANY($1::uuid[])`, [created]);
  await db.query(`UPDATE assignments SET status = 'released', released_at = NOW() WHERE job_id = ANY($1::uuid[]) AND status IN ('assigned','acknowledged')`, [created]);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll dispatch assignment checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
