/**
 * Dispatch Phase 6: customer ratings and ride comments.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false node tests/dispatch_reviews.test.js
 * Needs an API with EMAIL_TEST_MODE=true and ACK_SWEEPER=false.
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');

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
  const settingsBefore = (await call('GET', '/api/v1/admin/reviews/settings', admin)).body;

  const otherEmail = `rv.other.${Date.now()}@example.test`;
  const other = (await call('POST', '/api/v1/auth/register', null, { email: otherEmail, password: 'Review-Other-99', fullName: 'Other Customer' })).body.token;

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
        bookerName: 'Review Test', bookerEmail: 'customer1@example.com', bookerPhone: '+44 7700 900111', isPassengerBooker: true, termsAccepted: true
      });
      if (res.status !== 201) continue;
      const d = await call('GET', `/customer/bookings/${res.body.reference}`, cust);
      created.push(d.body.job.id);
      return { jobId: d.body.job.id, reference: res.body.reference, bookingId: (await q(`SELECT booking_id FROM booking_jobs WHERE id = $1`, [d.body.job.id]))[0].booking_id };
    }
    throw new Error('could not create a booking');
  };
  const act = (token, jobId, action, body = {}) => call('POST', `/api/v1/chauffeur/jobs/${jobId}/actions/${action}`, token, { client_event_id: uuid(), ...body });
  const drive = async (jobId, chauffeur, vehicle, token, upTo = 'completed') => {
    const a = await call('POST', '/api/v1/admin/assignments', admin, { job_id: jobId, chauffeur_id: chauffeur.id, vehicle_id: vehicle.id });
    assert.strictEqual(a.status, 201, msg(a));
    const steps = [['acknowledged', 300], ['en_route', 240], ['arrived', 180], ['passenger_onboard', 170], ['in_progress', 165], ['completed', 5]];
    for (const [step, minsAgo] of steps) {
      const r = await act(token, jobId, step, { occurred_at: ago(minsAgo) });
      assert([200, 201].includes(r.status), `${step}: ${msg(r)}`);
      if (step === upTo) break;
    }
  };
  const review = (token, jobId, body = {}) => call('POST', `/api/v1/customer/jobs/${jobId}/review`, token, { rating: 5, ...body });

  const J1 = await newBooking();
  await check('only the customer of a completed ride can rate it', async () => {
    await drive(J1.jobId, ch1, lux, ch1T, 'in_progress');
    const early = await review(cust, J1.jobId);
    assert.strictEqual(early.status, 400, msg(early));
    assert.match(msg(early), /not been completed/i);
    const view = (await call('GET', `/api/v1/customer/bookings/${J1.reference}/reviews`, cust)).body;
    assert.strictEqual(view.jobs[0].canReview, false);
    assert.match(view.jobs[0].reason, /once the journey is completed/i);
    assert.strictEqual((await act(ch1T, J1.jobId, 'completed', { occurred_at: ago(5) })).status < 300, true);
    assert.strictEqual((await review(other, J1.jobId)).status, 404, 'another customer');
    assert.strictEqual((await review(ch1T, J1.jobId)).status, 404, 'the chauffeur');
    assert.strictEqual((await review(ops, J1.jobId)).status, 404, 'staff are not the customer');
    assert.strictEqual((await call('POST', `/api/v1/customer/jobs/${J1.jobId}/review`, null, { rating: 5 })).status, 401);
    assert.strictEqual((await call('GET', `/api/v1/customer/bookings/${J1.reference}/reviews`, other)).status, 404);
  });

  await check('validation: stars 1 to 5, categories 1 to 5, comment length', async () => {
    assert.strictEqual((await review(cust, J1.jobId, { rating: 0 })).status, 400);
    assert.strictEqual((await review(cust, J1.jobId, { rating: 6 })).status, 400);
    assert.strictEqual((await review(cust, J1.jobId, { rating: 4.5 })).status, 400);
    assert.strictEqual((await review(cust, J1.jobId, { punctuality_rating: 9 })).status, 400);
    assert.strictEqual((await review(cust, J1.jobId, { comment: 'x'.repeat(2001) })).status, 400);
    assert.strictEqual((await q(`SELECT count(*)::int n FROM customer_reviews WHERE job_id = $1`, [J1.jobId]))[0].n, 0);
  });

  await check('reassignment after completion never moves the review to the wrong chauffeur', async () => {
    // the job is later (wrongly) shown as held by CH-02
    await db.query(`UPDATE booking_jobs SET assigned_chauffeur_id = $2 WHERE id = $1`, [J1.jobId, ch2.id]);
    const r = await review(cust, J1.jobId, { rating: 5, punctuality_rating: 5, professionalism_rating: 4, vehicle_condition_rating: 5, comfort_rating: 4, comment: 'Excellent, very smooth journey.' });
    assert.strictEqual(r.status, 201, msg(r));
    const row = (await q(`SELECT * FROM customer_reviews WHERE job_id = $1`, [J1.jobId]))[0];
    assert.strictEqual(row.chauffeur_id, ch1.id, 'linked to the chauffeur who completed the ride');
    assert.strictEqual(row.punctuality_rating, 5);
    assert(row.edit_window_ends_at && new Date(row.edit_window_ends_at) > new Date());
    assert.strictEqual((await q(`SELECT count(*)::int n FROM customer_review_revisions WHERE review_id = $1`, [row.id]))[0].n, 1);
    await db.query(`UPDATE booking_jobs SET assigned_chauffeur_id = $2 WHERE id = $1`, [J1.jobId, ch1.id]);
  });

  await check('one review per customer and job', async () => {
    const again = await review(cust, J1.jobId, { rating: 1 });
    assert.strictEqual(again.status, 409, msg(again));
    assert.match(msg(again), /already rated/i);
    const view = (await call('GET', `/api/v1/customer/bookings/${J1.reference}/reviews`, cust)).body;
    assert.strictEqual(view.jobs[0].canReview, false);
    assert.strictEqual(view.jobs[0].review.rating, 5);
    assert.strictEqual(view.jobs[0].review.canEdit, true);
  });

  await check('edits inside the edit window keep every version; after it they are refused', async () => {
    const e = await call('PUT', `/api/v1/customer/jobs/${J1.jobId}/review`, cust, { rating: 4, comment: 'Excellent, but a little late.' });
    assert.strictEqual(e.status, 200, msg(e));
    assert.strictEqual(e.body.rating, 4);
    const rv = (await q(`SELECT * FROM customer_reviews WHERE job_id = $1`, [J1.jobId]))[0];
    assert.strictEqual(rv.edit_count, 1);
    const revs = await q(`SELECT revision, rating, comment FROM customer_review_revisions WHERE review_id = $1 ORDER BY revision`, [rv.id]);
    assert.deepStrictEqual(revs.map((x) => x.rating), [5, 4]);
    assert.match(revs[0].comment, /very smooth/);
    assert.strictEqual((await call('PUT', `/api/v1/customer/jobs/${J1.jobId}/review`, other, { rating: 1 })).status, 404);
    await db.query(`UPDATE customer_reviews SET edit_window_ends_at = NOW() - interval '1 minute' WHERE id = $1`, [rv.id]);
    const late = await call('PUT', `/api/v1/customer/jobs/${J1.jobId}/review`, cust, { rating: 1 });
    assert.strictEqual(late.status, 400, msg(late));
    assert.strictEqual((await q(`SELECT rating FROM customer_reviews WHERE id = $1`, [rv.id]))[0].rating, 4);
  });

  await check('nobody but the customer can rewrite a rating or comment, even with direct SQL; moderation history is append-only', async () => {
    const rv = (await q(`SELECT id FROM customer_reviews WHERE job_id = $1`, [J1.jobId]))[0];
    await assert.rejects(() => db.query(`UPDATE customer_reviews SET rating = 1 WHERE id = $1`, [rv.id]), /only be changed by the customer/);
    await assert.rejects(() => db.query(`UPDATE customer_reviews SET comment = 'rewritten' WHERE id = $1`, [rv.id]), /only be changed by the customer/);
    await assert.rejects(() => db.query(`UPDATE customer_reviews SET chauffeur_id = $2 WHERE id = $1`, [rv.id, ch2.id]), /only be changed by the customer/);
    await db.query(`UPDATE customer_reviews SET reported_reason = 'x' WHERE id = $1`, [rv.id]); // visibility fields are fine
    await db.query(`UPDATE customer_reviews SET reported_reason = NULL WHERE id = $1`, [rv.id]);
    assert.strictEqual((await call('PUT', `/api/v1/admin/ride-reviews/${rv.id}`, admin, { rating: 1 })).status, 404, 'no endpoint lets staff edit');
    assert.strictEqual((await call('PATCH', `/api/v1/admin/ride-reviews/${rv.id}`, admin, { comment: 'x' })).status, 404);
  });

  let J2, J3;
  await check('a multi-vehicle booking has separate reviews for the relevant chauffeurs', async () => {
    J2 = await newBooking();
    await drive(J2.jobId, ch1, lux, ch1T);
    J3 = (await q(
      `INSERT INTO booking_jobs (booking_id, vehicle_id, service_type, pickup_address, dropoff_address, pickup_at, requested_dropoff_at, passengers, job_sequence)
       SELECT booking_id, vehicle_id, service_type, pickup_address, dropoff_address, pickup_at, requested_dropoff_at, passengers, 2 FROM booking_jobs WHERE id = $1 RETURNING id`, [J2.jobId]
    ))[0];
    created.push(J3.id);
    await drive(J3.id, ch2, vip, ch2T);
    const view = (await call('GET', `/api/v1/customer/bookings/${J2.reference}/reviews`, cust)).body;
    assert.strictEqual(view.jobs.length, 2);
    assert(view.jobs.every((j) => j.canReview));
    assert.strictEqual((await review(cust, J2.jobId, { rating: 2, comment: 'Late and the car was not clean.' })).status, 201);
    assert.strictEqual((await review(cust, J3.id, { rating: 5 })).status, 201);
    const rows = await q(`SELECT job_id, chauffeur_id, rating FROM customer_reviews WHERE booking_id = $1 ORDER BY rating`, [J2.bookingId]);
    assert.deepStrictEqual(rows.map((r) => r.chauffeur_id), [ch1.id, ch2.id]);
  });

  await check('submission window: ratings can be added only for the configured number of days', async () => {
    const J = await newBooking();
    await drive(J.jobId, ch2, vip, ch2T);
    await db.query(`UPDATE service_events SET occurred_at = NOW() - interval '20 days' WHERE job_id = $1 AND event_type = 'completed'`, [J.jobId]);
    const late = await review(cust, J.jobId);
    assert.strictEqual(late.status, 400, msg(late));
    assert.match(msg(late), /14-day window/);
    assert.strictEqual((await call('PUT', '/api/v1/admin/reviews/settings', ops, { submissionWindowDays: 30 })).status, 403, 'only an administrator changes it');
    assert.strictEqual((await call('PUT', '/api/v1/admin/reviews/settings', admin, { submissionWindowDays: 0 })).status, 400);
    assert.strictEqual((await call('PUT', '/api/v1/admin/reviews/settings', admin, { submissionWindowDays: 30 })).status, 200);
    assert.strictEqual((await review(cust, J.jobId, { rating: 4 })).status, 201, 'inside the longer window');
    await call('PUT', '/api/v1/admin/reviews/settings', admin, settingsBefore);
  });

  await check('low ratings notify administrators by the configured threshold', async () => {
    await new Promise((r) => setTimeout(r, 300));
    const low = await q(`SELECT body, data FROM user_notifications WHERE reference = $1 AND title = 'Low customer rating'`, [J2.reference]);
    assert(low.length >= 1, 'rating 2 is at or below the default threshold');
    assert.match(JSON.stringify(low[0].data), new RegExp(`/\\(admin\\)/booking/${J2.bookingId}`));
    assert.strictEqual((await q(`SELECT 1 FROM user_notifications WHERE reference = $1 AND title = 'Low customer rating'`, [J1.reference])).length, 0, 'a 4 star rating does not');
    // the threshold is configurable
    await call('PUT', '/api/v1/admin/reviews/settings', admin, { lowRatingThreshold: 4 });
    const J = await newBooking();
    await drive(J.jobId, ch1, lux, ch1T);
    await review(cust, J.jobId, { rating: 4 });
    await new Promise((r) => setTimeout(r, 300));
    assert((await q(`SELECT 1 FROM user_notifications WHERE reference = $1 AND title = 'Low customer rating'`, [J.reference])).length >= 1);
    await call('PUT', '/api/v1/admin/reviews/settings', admin, settingsBefore);
  });

  let ch1ReviewIds;
  await check('average rating with review count; chauffeurs see anonymous reviews only', async () => {
    const mine = await call('GET', '/api/v1/chauffeur/reviews', ch1T);
    assert.strictEqual(mine.status, 200, msg(mine));
    assert(mine.body.summary.reviews >= 3);
    const calc = (await q(`SELECT COUNT(*)::int n, ROUND(AVG(rating)::numeric, 2)::float avg FROM customer_reviews WHERE chauffeur_id = $1 AND status IN ('published','reported')`, [ch1.id]))[0];
    assert.strictEqual(mine.body.summary.reviews, calc.n);
    assert.strictEqual(mine.body.summary.average, calc.avg);
    const text = JSON.stringify(mine.body);
    for (const secret of ['customer1@example.com', 'Review Test', J1.reference, J1.jobId, J1.bookingId, 'customer_user_id', 'Other Customer']) assert(!text.includes(secret), `leaked ${secret}`);
    ch1ReviewIds = mine.body.reviews.map((r) => r.id);
    assert.strictEqual((await call('GET', '/api/v1/chauffeur/reviews', cust)).status, 403);
    const theirs = (await call('GET', '/api/v1/chauffeur/reviews', ch2T)).body.reviews.map((r) => r.id);
    assert(!theirs.some((id) => ch1ReviewIds.includes(id)), 'CH-02 sees only their own');
  });

  await check('ratings appear on the authorised chauffeur profile, the admin chauffeur view and the supplier rating', async () => {
    const prof = (await call('GET', '/api/v1/chauffeur/profile', ch1T)).body;
    assert(prof.rating.reviews >= 3 && prof.rating.average > 0);
    const adm = (await call('GET', `/api/v1/admin/resources/chauffeurs/${ch1.id}`, ops)).body;
    assert.strictEqual(adm.rating.reviews, prof.rating.reviews);
    assert.strictEqual((await call('GET', `/api/v1/admin/ratings/chauffeurs/${ch1.id}`, ops)).body.reviews, prof.rating.reviews);
    assert.strictEqual((await call('GET', `/api/v1/admin/ratings/chauffeurs/${ch1.id}`, ch1T)).status, 403);
    // supplier rating: a job awarded to a supplier keeps the supplier link separate from the chauffeur
    const prov = (await q(`INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode, status)
      VALUES ('company', $1, 'T', 't@example.test', '0', '1 Test St', 'London', 'SW1A 1AA', 'suspended') RETURNING id`, [`Review Supplier ${Date.now()}`]))[0].id;
    const J = await newBooking();
    await drive(J.jobId, ch2, vip, ch2T);
    await db.query(`UPDATE booking_jobs SET assigned_provider_id = $2 WHERE id = $1`, [J.jobId, prov]);
    assert.strictEqual((await review(cust, J.jobId, { rating: 3 })).status, 201);
    const pr = (await call('GET', `/api/v1/admin/ratings/providers/${prov}`, ops)).body;
    assert.deepStrictEqual([pr.reviews, pr.average], [1, 3]);
    assert.strictEqual((await q(`SELECT provider_id FROM customer_reviews WHERE job_id = $1`, [J.jobId]))[0].provider_id, prov);
  });

  await check('reporting and moderation: reasons required, history preserved, customer words untouched', async () => {
    const rid = ch1ReviewIds[0];
    const before = (await q(`SELECT rating, comment FROM customer_reviews WHERE id = $1`, [rid]))[0];
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/reviews/${rid}/report`, ch1T, { reason: 'bad' })).status, 400);
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/reviews/${rid}/report`, ch2T, { reason: 'Not about me at all' })).status, 404, 'cannot report another chauffeur review');
    assert.strictEqual((await call('POST', `/api/v1/chauffeur/reviews/${rid}/report`, ch1T, { reason: 'This was a different journey' })).status, 201);
    assert.strictEqual((await q(`SELECT status FROM customer_reviews WHERE id = $1`, [rid]))[0].status, 'reported');
    assert.strictEqual((await call('POST', `/api/v1/admin/ride-reviews/${rid}/hide`, ops, {})).status, 400, 'reason required');
    assert.strictEqual((await call('POST', `/api/v1/admin/ride-reviews/${rid}/hide`, cust, { reason: 'because I can' })).status, 403);
    assert.strictEqual((await call('POST', `/api/v1/admin/ride-reviews/${rid}/dismiss`, ops, { reason: 'Checked: genuine journey' })).status, 201);
    assert.strictEqual((await call('POST', `/api/v1/admin/ride-reviews/${rid}/hide`, ops, { reason: 'Contains personal details' })).status, 201);
    assert.strictEqual((await q(`SELECT status FROM customer_reviews WHERE id = $1`, [rid]))[0].status, 'hidden');
    assert(!(await call('GET', '/api/v1/chauffeur/reviews', ch1T)).body.reviews.some((r) => r.id === rid), 'hidden reviews leave the chauffeur view');
    const sumHidden = (await call('GET', '/api/v1/chauffeur/reviews', ch1T)).body.summary.reviews;
    assert.strictEqual((await call('POST', `/api/v1/admin/ride-reviews/${rid}/restore`, ops, { reason: 'Details were removed' })).status, 201);
    assert.strictEqual((await call('GET', '/api/v1/chauffeur/reviews', ch1T)).body.summary.reviews, sumHidden + 1, 'restored reviews count again');
    const h = (await call('GET', `/api/v1/admin/ride-reviews/${rid}/history`, ops)).body;
    assert.deepStrictEqual(h.moderation.map((m) => m.action), ['reported', 'dismissed', 'hidden', 'restored']);
    assert(h.moderation.every((m) => m.reason && m.actor));
    const after = (await q(`SELECT rating, comment FROM customer_reviews WHERE id = $1`, [rid]))[0];
    assert.deepStrictEqual(after, before, 'the customer rating and comment never changed');
    await assert.rejects(() => db.query(`DELETE FROM review_moderation_events WHERE review_id = $1`, [rid]), /cannot be changed or deleted/);
    await assert.rejects(() => db.query(`UPDATE review_moderation_events SET reason = 'x' WHERE review_id = $1`, [rid]), /cannot be changed or deleted/);
    assert.strictEqual((await q(`SELECT 1 FROM audit_events WHERE entity_id = $1 AND action LIKE 'review.%'`, [rid])).length, 3);
  });

  await check('staff list shows who wrote what with filters; customers and chauffeurs cannot use it', async () => {
    const l = await call('GET', '/api/v1/admin/ride-reviews?max_rating=2', ops);
    assert.strictEqual(l.status, 200, msg(l));
    assert(l.body.reviews.length >= 1 && l.body.reviews.every((r) => r.rating <= 2));
    assert(l.body.reviews[0].customer && l.body.reviews[0].bookingReference && 'distribution' in l.body && l.body.overall.reviews > 0);
    assert.strictEqual((await call('GET', '/api/v1/admin/ride-reviews', cust)).status, 403);
    assert.strictEqual((await call('GET', '/api/v1/admin/ride-reviews', ch1T)).status, 403);
    const byCh = await call('GET', `/api/v1/admin/ride-reviews?chauffeur_id=${ch2.id}`, ops);
    assert(byCh.body.reviews.every((r) => r.chauffeurId === ch2.id));
  });

  await check('customer privacy: withdrawing erases the comment everywhere and cannot be undone by staff', async () => {
    const rv = (await q(`SELECT id FROM customer_reviews WHERE job_id = $1`, [J2.jobId]))[0];
    assert.strictEqual((await call('DELETE', `/api/v1/customer/jobs/${J2.jobId}/review`, other)).status, 404);
    const w = await call('DELETE', `/api/v1/customer/jobs/${J2.jobId}/review`, cust);
    assert.strictEqual(w.status, 200, msg(w));
    const row = (await q(`SELECT status, comment, withdrawn_by_customer FROM customer_reviews WHERE id = $1`, [rv.id]))[0];
    assert.deepStrictEqual([row.status, row.comment, row.withdrawn_by_customer], ['hidden', null, true]);
    assert((await q(`SELECT comment FROM customer_review_revisions WHERE review_id = $1`, [rv.id])).every((x) => x.comment === null));
    assert.strictEqual((await call('POST', `/api/v1/admin/ride-reviews/${rv.id}/restore`, admin, { reason: 'Put it back please' })).status, 409);
    assert.strictEqual((await call('PUT', `/api/v1/customer/jobs/${J2.jobId}/review`, cust, { rating: 5 })).status, 409);
    const view = (await call('GET', `/api/v1/customer/bookings/${J2.reference}/reviews`, cust)).body;
    assert.strictEqual(view.jobs.find((j) => j.jobId === J2.jobId).review.status, 'withdrawn');
    assert((await q(`SELECT 1 FROM review_moderation_events WHERE review_id = $1 AND action = 'withdrawn'`, [rv.id])).length === 1);
  });

  // ---- clean up so repeated runs leave the fleet free
  await call('PUT', '/api/v1/admin/reviews/settings', admin, settingsBefore);
  await db.query(`UPDATE resource_reservations SET status = 'released' WHERE job_id = ANY($1::uuid[])`, [created]);
  await db.query(`UPDATE assignments SET status = 'released', released_at = NOW() WHERE job_id = ANY($1::uuid[]) AND status IN ('assigned','acknowledged')`, [created]);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll dispatch review checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
