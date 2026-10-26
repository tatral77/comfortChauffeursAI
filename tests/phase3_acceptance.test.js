/**
 * Comfort Chauffeurs — Phase 3 Acceptance Gate Test Suite
 *
 * Validates:
 * 1. Concurrency-safe overlap prevention (same chauffeur or vehicle cannot be double-booked).
 * 2. Buffer interval enforcement (repositioning buffers prevent overlapping adjacent assignments).
 * 3. Ineligibility constraints (excess passenger load, maintenance blocks, expired licences, approved leave).
 * 4. Reassignment atomicity & former chauffeur access withdrawal.
 * 5. Chauffeur privacy & boundary isolation (cannot access another chauffeur's job or view customer financial/internal data).
 * 6. State machine progression order (planned -> acknowledged -> en_route -> arrived -> passenger_onboard -> in_progress -> completed) and duplicate event idempotency.
 * 7. Resource hold expiration safety.
 * 8. Defect reporting, vehicle maintenance auto-locking, and operational escalation.
 */

const assert = require('assert');

const API_BASE = process.env.API_URL || process.env.API_BASE || 'http://localhost:4000';

async function request(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const contentType = res.headers.get('content-type') || '';
  let body = null;
  if (contentType.includes('application/json')) {
    body = await res.json();
  } else {
    body = await res.text();
  }

  return { status: res.status, ok: res.ok, body, headers: res.headers };
}

function getErrorMessage(body) {
  if (!body) return '';
  if (typeof body === 'string') return body;
  if (body.error?.message) return typeof body.error.message === 'string' ? body.error.message : JSON.stringify(body.error.message);
  if (body.message) return typeof body.message === 'string' ? body.message : JSON.stringify(body.message);
  return JSON.stringify(body);
}

let adminToken = '';
let opsToken = '';
let ch1Token = '';
let ch2Token = '';
let ch3ExpiredToken = '';
let custToken = '';

let vehLuxId = '';
let vehVipId = '';
let vehExpId = '';

let ch1Id = '';
let ch2Id = '';
let ch3Id = '';

let testJobAId = '';
let testJobBId = '';
let testJobCId = '';
let testJobDId = '';
let testJobEId = '';

async function login(email, password) {
  const res = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
  assert.strictEqual(res.status, 201, `Failed to login ${email}: ${JSON.stringify(res.body)}`);
  return res.body.token;
}

async function createBooking(passengerCount, pickupAt, dropoffAt, vehicleSlug = 'mercedes-benz-s-class-580-e') {
  const res = await request('/api/v1/booking-requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${custToken}` },
    body: JSON.stringify({
      vehicleSlug,
      serviceType: 'point-to-point',
      pickupDateTime: pickupAt,
      requestedDropoffDateTime: dropoffAt,
      pickupAddress: '10 Downing Street, London SW1A 2AA',
      dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA',
      passengers: passengerCount,
      largeSuitcases: 2,
      cabinBags: 2,
      bookerName: 'Lord Julian Hastings',
      bookerEmail: 'customer1@example.com',
      bookerPhone: '+44 7700 900111',
      isPassengerBooker: true,
      termsAccepted: true
    })
  });
  assert.strictEqual(res.status, 201, `Failed to create booking: ${JSON.stringify(res.body)}`);
  const reference = res.body.reference;

  const detailRes = await request(`/customer/bookings/${reference}`, {
    headers: { Authorization: `Bearer ${custToken}` }
  });
  assert.strictEqual(detailRes.status, 200, `Failed to get booking details for ${reference}`);
  return detailRes.body.job.id;
}

async function runPhase3AcceptanceSuite() {
  console.log('===============================================================');
  console.log('COMFORT CHAUFFEURS — PHASE 3 ACCEPTANCE GATE TEST SUITE');
  console.log('===============================================================');

  // SETUP: Authenticate Personas
  console.log('\nSetup: Authenticating Phase 3 Personas...');
  adminToken = await login('admin@comfortchauffeur.com', 'ComfortChauffeur2026!');
  opsToken = await login('operations@comfortchauffeur.com', 'ComfortChauffeur2026!');
  ch1Token = await login('chauffeur1@comfortchauffeur.com', 'ComfortChauffeur2026!');
  ch2Token = await login('chauffeur2@comfortchauffeur.com', 'ComfortChauffeur2026!');
  ch3ExpiredToken = await login('chauffeur3_expired@comfortchauffeur.com', 'ComfortChauffeur2026!');
  custToken = await login('customer1@example.com', 'ComfortChauffeur2026!');
  console.log('  [PASS] All Phase 3 personas authenticated');

  // SETUP: Fetch Resources
  console.log('\nSetup: Loading Fleet Vehicles & Chauffeurs...');
  const vehRes = await request('/admin/resources/vehicles', {
    headers: { Authorization: `Bearer ${opsToken}` }
  });
  assert.strictEqual(vehRes.status, 200);
  const vehicles = vehRes.body;
  const lux = vehicles.find((v) => v.registration_plate === 'CC26 LUX');
  const vip = vehicles.find((v) => v.registration_plate === 'CC26 VIP');
  const exp = vehicles.find((v) => v.registration_plate === 'CC26 EXP');
  assert.ok(lux, 'CC26 LUX not found');
  assert.ok(vip, 'CC26 VIP not found');
  assert.ok(exp, 'CC26 EXP not found');
  vehLuxId = lux.id;
  vehVipId = vip.id;
  vehExpId = exp.id;

  const chRes = await request('/admin/resources/chauffeurs', {
    headers: { Authorization: `Bearer ${opsToken}` }
  });
  assert.strictEqual(chRes.status, 200);
  const chauffeurs = chRes.body;
  const c1 = chauffeurs.find((c) => c.callsign === 'CH-01');
  const c2 = chauffeurs.find((c) => c.callsign === 'CH-02');
  const c3 = chauffeurs.find((c) => c.callsign === 'CH-03');
  assert.ok(c1, 'CH-01 not found');
  assert.ok(c2, 'CH-02 not found');
  assert.ok(c3, 'CH-03 not found');
  ch1Id = c1.id;
  ch2Id = c2.id;
  ch3Id = c3.id;
  console.log(`  [PASS] Loaded Physical Vehicles (${lux.registration_plate}, ${vip.registration_plate}) and Chauffeurs (${c1.callsign}, ${c2.callsign})`);

  // Earlier runs (and other suites) leave future reservations behind; free the shared test fleet so a random date
  // cannot land on a busy slot. Only runs against the throw-away test database the suites already require.
  if (process.env.DATABASE_URL) {
    const { Client } = require('pg');
    const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
    await c.connect();
    await c.query(`UPDATE resource_reservations SET status = 'released' WHERE status IN ('hold','committed','overridden') AND end_time > NOW()`);
    await c.query(`UPDATE assignments SET status = 'released', released_at = NOW() WHERE status IN ('assigned','acknowledged')`);
    await c.query(`DELETE FROM resource_blocks WHERE end_time > NOW()`);
    await c.query(`DELETE FROM leave_requests WHERE end_date > CURRENT_DATE`);
    await c.end();
  }

  // Dynamic date generator for complete test run idempotency (within active MOT window)
  const offset = Math.floor(Math.random() * 320) + 10; // 10 to 330 days in future (vehicles' MOT runs to Oct 2027)
  const baseDate = new Date(Date.now() + offset * 24 * 3600 * 1000);
  const dStr = (dayOffset, hourStr) => {
    const d = new Date(baseDate.getTime() + dayOffset * 24 * 3600 * 1000);
    return `${d.toISOString().split('T')[0]}T${hourStr}Z`;
  };
  const dOnlyStr = (dayOffset) => {
    const d = new Date(baseDate.getTime() + dayOffset * 24 * 3600 * 1000);
    return d.toISOString().split('T')[0];
  };

  // =========================================================================
  // CRITERION 1: Two Simultaneous Allocations Cannot Overlap Same Chauffeur or Vehicle
  // =========================================================================
  console.log('\nCriterion 1: Concurrency-Safe Overlap Prevention');
  testJobAId = await createBooking(2, dStr(0, '10:00:00'), dStr(0, '12:00:00'));
  testJobBId = await createBooking(2, dStr(0, '11:00:00'), dStr(0, '13:00:00')); // Overlaps Job A

  // Assign Job A to CC26 LUX and CH-01
  const assignARes = await request('/admin/assignments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      job_id: testJobAId,
      vehicle_id: vehLuxId,
      chauffeur_id: ch1Id,
      buffer_before_minutes: 45,
      buffer_after_minutes: 45
    })
  });
  assert.strictEqual(assignARes.status, 201, `Failed to assign Job A: ${JSON.stringify(assignARes.body)}`);
  console.log('  [PASS] Job A assigned to CC26 LUX and CH-01 (10:00-12:00 UTC)');

  // Competing allocation: Try assigning Job B to SAME vehicle CC26 LUX with CH-02
  const assignB_VehOverlap = await request('/admin/assignments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      job_id: testJobBId,
      vehicle_id: vehLuxId,
      chauffeur_id: ch2Id
    })
  });
  assert.strictEqual(assignB_VehOverlap.status, 409, 'Expected 409 Conflict for vehicle overlap');
  console.log('  [PASS] Simultaneous allocation of same vehicle rejected with 409 Conflict');

  // Competing allocation: Try assigning Job B to SAME chauffeur CH-01 with CC26 VIP
  const assignB_ChOverlap = await request('/admin/assignments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      job_id: testJobBId,
      vehicle_id: vehVipId,
      chauffeur_id: ch1Id
    })
  });
  assert.strictEqual(assignB_ChOverlap.status, 409, 'Expected 409 Conflict for chauffeur overlap');
  console.log('  [PASS] Simultaneous allocation of same chauffeur rejected with 409 Conflict');

  // =========================================================================
  // CRITERION 2: Repositioning Buffer Interval Validation
  // =========================================================================
  console.log('\nCriterion 2: Repositioning Buffer Interval Enforcement');
  // Job A ends at 12:00:00Z. With 45-min buffer_after, reservation extends to 12:45:00Z.
  // Job C starts at 12:30:00Z (within buffer window).
  testJobCId = await createBooking(2, dStr(0, '12:30:00'), dStr(0, '14:30:00'));
  const assignC_BufferOverlap = await request('/admin/assignments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      job_id: testJobCId,
      vehicle_id: vehLuxId,
      chauffeur_id: ch1Id
    })
  });
  assert.strictEqual(assignC_BufferOverlap.status, 409, 'Expected 409 Conflict for buffer overlap');
  console.log('  [PASS] Adjacent booking overlapping within 45-min turnaround buffer rejected with 409 Conflict');

  // Job D starts at 14:00:00Z (outside buffer window: Job A buffer ends at 12:45:00Z, Job D buffer starts at 13:15:00Z).
  testJobDId = await createBooking(2, dStr(0, '14:00:00'), dStr(0, '16:00:00'));
  const assignD_ValidBuffer = await request('/admin/assignments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      job_id: testJobDId,
      vehicle_id: vehLuxId,
      chauffeur_id: ch1Id
    })
  });
  assert.strictEqual(assignD_ValidBuffer.status, 201, `Failed to assign Job D: ${JSON.stringify(assignD_ValidBuffer.body)}`);
  console.log('  [PASS] Valid back-to-back transfer permitted when repositioning buffers permit');

  // =========================================================================
  // CRITERION 3: Ineligibility Constraints (Load, Maintenance, Expired Documents, Leave)
  // =========================================================================
  console.log('\nCriterion 3: Ineligibility Constraints Enforcement');

  // Test 3a: Excess verified passenger load
  // A booking can no longer ask for more passengers than the vehicle seats, so a job with an excess load is set up directly.
  const excessLoadJobId = await createBooking(2, dStr(1, '10:00:00'), dStr(1, '12:00:00'));
  {
    const { Client } = require('pg');
    const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
    await c.connect();
    await c.query('UPDATE booking_jobs SET passengers = 5 WHERE id = $1', [excessLoadJobId]);
    await c.end();
  }
  const assignExcessLoad = await request('/admin/assignments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      job_id: excessLoadJobId,
      vehicle_id: vehLuxId, // Capacity: 3
      chauffeur_id: ch2Id
    })
  });
  assert.strictEqual(assignExcessLoad.status, 400, 'Expected 400 for excess load');
  assert.ok(getErrorMessage(assignExcessLoad.body).includes('Excess verified load'));
  console.log('  [PASS] Excess passenger load on vehicle rejected (Status: 400)');

  // Test 3b: Vehicle in maintenance
  const assignMaintenanceVeh = await request('/admin/assignments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      job_id: excessLoadJobId,
      vehicle_id: vehExpId, // Status: maintenance
      chauffeur_id: ch2Id
    })
  });
  assert.strictEqual(assignMaintenanceVeh.status, 400, 'Expected 400 for maintenance vehicle');
  console.log('  [PASS] Maintenance status vehicle rejected from assignment (Status: 400)');

  // Test 3c: Chauffeur with expired mandatory documents
  const assignExpiredDocs = await request('/admin/assignments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      job_id: excessLoadJobId,
      vehicle_id: vehVipId, // Capacity: 7
      chauffeur_id: ch3Id   // Expired PHV licence
    })
  });
  assert.strictEqual(assignExpiredDocs.status, 400, 'Expected 400 for expired driver documents');
  assert.ok(getErrorMessage(assignExpiredDocs.body).includes('expired'));
  console.log('  [PASS] Chauffeur with expired PHV driver licence rejected (Status: 400)');

  // Test 3d: Chauffeur on approved leave
  const leaveRes = await request('/chauffeur/leave-requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${ch2Token}` },
    body: JSON.stringify({
      start_date: dOnlyStr(2),
      end_date: dOnlyStr(4),
      reason: 'Approved annual holiday'
    })
  });
  assert.strictEqual(leaveRes.status, 201);
  const leaveId = leaveRes.body.id;

  // Approve leave as operations
  const approveLeaveRes = await request(`/admin/resources/leave-requests/${leaveId}/review`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ status: 'approved', notes: 'Approved holiday' })
  });
  assert.strictEqual(approveLeaveRes.status, 201);

  // Try assigning CH-02 during leave date
  const leaveJobId = await createBooking(2, dStr(3, '10:00:00'), dStr(3, '12:00:00'));
  const assignOnLeave = await request('/admin/assignments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      job_id: leaveJobId,
      vehicle_id: vehVipId,
      chauffeur_id: ch2Id
    })
  });
  assert.strictEqual(assignOnLeave.status, 400, 'Expected 400 for chauffeur on leave');
  console.log('  [PASS] Assignment during approved chauffeur leave rejected (Status: 400)');

  // =========================================================================
  // CRITERION 4: Reassignment Atomicity & Former Driver Access Withdrawal
  // =========================================================================
  console.log('\nCriterion 4: Reassignment Atomicity & Former Driver Access Withdrawal');
  testJobEId = await createBooking(2, dStr(5, '09:00:00'), dStr(5, '11:00:00'));

  // Initial assignment to CH-01
  const assignERes = await request('/admin/assignments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      job_id: testJobEId,
      vehicle_id: vehLuxId,
      chauffeur_id: ch1Id
    })
  });
  assert.strictEqual(assignERes.status, 201);

  // Verify CH-01 can view Job E
  const ch1JobsBefore = await request(`/chauffeur/jobs/${testJobEId}`, {
    headers: { Authorization: `Bearer ${ch1Token}` }
  });
  assert.strictEqual(ch1JobsBefore.status, 200);
  console.log('  [PASS] CH-01 has access to newly assigned Job E');

  // Attempt invalid reassignment (to maintenance vehicle)
  const failReassign = await request(`/admin/assignments/${testJobEId}/reassign`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      new_vehicle_id: vehExpId, // Maintenance
      new_chauffeur_id: ch2Id,
      reason: 'Failed reassignment test'
    })
  });
  assert.strictEqual(failReassign.status, 400);

  // Verify original assignment to CH-01 remained intact
  const ch1JobsStillValid = await request(`/chauffeur/jobs/${testJobEId}`, {
    headers: { Authorization: `Bearer ${ch1Token}` }
  });
  assert.strictEqual(ch1JobsStillValid.status, 200);
  console.log('  [PASS] Failed reassignment preserved original valid assignment to CH-01');

  // Execute valid reassignment to CH-02 and CC26 VIP
  const validReassign = await request(`/admin/assignments/${testJobEId}/reassign`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      new_vehicle_id: vehVipId,
      new_chauffeur_id: ch2Id,
      reason: 'Chauffeur shift rotation'
    })
  });
  assert.strictEqual(validReassign.status, 201);
  console.log('  [PASS] Reassignment to CH-02 and CC26 VIP executed successfully');

  // Verify CH-01 former access is WITHDRAWN immediately
  const ch1FormerAccess = await request(`/chauffeur/jobs/${testJobEId}`, {
    headers: { Authorization: `Bearer ${ch1Token}` }
  });
  assert.strictEqual(ch1FormerAccess.status, 403, 'Expected 403 Forbidden for former chauffeur');
  console.log('  [PASS] Former chauffeur CH-01 access immediately withdrawn (Status: 403)');

  // Verify new chauffeur CH-02 has access
  const ch2NewAccess = await request(`/chauffeur/jobs/${testJobEId}`, {
    headers: { Authorization: `Bearer ${ch2Token}` }
  });
  assert.strictEqual(ch2NewAccess.status, 200);
  console.log('  [PASS] New chauffeur CH-02 successfully granted access to Job E');

  // =========================================================================
  // CRITERION 5: Chauffeurs Denied Other Chauffeurs' Jobs & Financial Data Redaction
  // =========================================================================
  console.log('\nCriterion 5: Chauffeur Boundary Isolation & Financial Redaction');

  // CH-01 tries to access Job E (assigned to CH-02)
  const deniedCrossAccess = await request(`/chauffeur/jobs/${testJobEId}`, {
    headers: { Authorization: `Bearer ${ch1Token}` }
  });
  assert.strictEqual(deniedCrossAccess.status, 403);
  console.log('  [PASS] Chauffeur strictly denied viewing another chauffeur’s job (Status: 403)');

  // In CH-02 view, verify customer pricing and internal staff notes are completely redacted
  assert.strictEqual(ch2NewAccess.body.total_pence, undefined);
  assert.strictEqual(ch2NewAccess.body.vat_pence, undefined);
  assert.strictEqual(ch2NewAccess.body.selling_price, undefined);
  assert.strictEqual(ch2NewAccess.body.internal_notes, undefined);
  console.log('  [PASS] Customer selling prices, quotes, margins, and internal staff notes are 100% redacted from chauffeur view');

  // =========================================================================
  // CRITERION 6: State Machine Progression Order & Idempotent Duplicate Events
  // =========================================================================
  console.log('\nCriterion 6: State Machine Progression & Event Idempotency');

  // Try illegal skip: from planned directly to completed
  const illegalTransition = await request(`/chauffeur/jobs/${testJobEId}/actions/completed`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ch2Token}` },
    body: JSON.stringify({})
  });
  assert.strictEqual(illegalTransition.status, 400);
  assert.ok(getErrorMessage(illegalTransition.body).includes('Illegal transition'));
  console.log('  [PASS] Illegal jump from planned to completed rejected (Status: 400)');

  // Step 1: Acknowledge
  const ackRes = await request(`/chauffeur/jobs/${testJobEId}/actions/acknowledged`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ch2Token}` },
    body: JSON.stringify({})
  });
  assert.strictEqual(ackRes.status, 201);
  assert.strictEqual(ackRes.body.service_status, 'acknowledged');
  console.log('  [PASS] Job acknowledged by chauffeur');

  // Duplicate event test: Submit acknowledged again
  const duplicateAck = await request(`/chauffeur/jobs/${testJobEId}/actions/acknowledged`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ch2Token}` },
    body: JSON.stringify({})
  });
  assert.strictEqual(duplicateAck.status, 201);
  assert.strictEqual(duplicateAck.body.service_status, 'acknowledged');
  console.log('  [PASS] Duplicate acknowledge event handled idempotently without corrupting order');

  // Step 2: En Route
  const enRouteRes = await request(`/chauffeur/jobs/${testJobEId}/actions/en_route`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ch2Token}` },
    body: JSON.stringify({ notes: 'Departing West London base' })
  });
  assert.strictEqual(enRouteRes.status, 201);

  // Step 3: Arrived
  const arrivedRes = await request(`/chauffeur/jobs/${testJobEId}/actions/arrived`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ch2Token}` },
    body: JSON.stringify({})
  });
  assert.strictEqual(arrivedRes.status, 201);

  // Step 4: Passenger On Board
  const pobRes = await request(`/chauffeur/jobs/${testJobEId}/actions/passenger_onboard`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ch2Token}` },
    body: JSON.stringify({})
  });
  assert.strictEqual(pobRes.status, 201);

  // Step 5: Completed
  const completeRes = await request(`/chauffeur/jobs/${testJobEId}/actions/completed`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ch2Token}` },
    body: JSON.stringify({ notes: 'Passenger dropped off at destination' })
  });
  assert.strictEqual(completeRes.status, 201);
  assert.strictEqual(completeRes.body.service_status, 'completed');
  console.log('  [PASS] Strict milestone progression verified through completion');

  // =========================================================================
  // CRITERION 7: Resource Hold Expiration Safety
  // =========================================================================
  console.log('\nCriterion 7: Resource Hold Expiration Safety');
  const pastHoldRes = await request('/admin/dispatch/holds', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      resource_type: 'vehicle',
      resource_id: vehLuxId,
      job_id: testJobAId,
      start_time: dStr(6, '10:00:00'),
      end_time: dStr(6, '12:00:00'),
      duration_minutes: -10 // Expired in past
    })
  });
  assert.strictEqual(pastHoldRes.status, 201);
  console.log('  [PASS] Provisional resource hold registered with past expiry');

  // Verify expired hold does NOT block a new assignment
  const holdTestJobId = await createBooking(2, dStr(6, '10:00:00'), dStr(6, '12:00:00'));
  const assignOverExpiredHold = await request('/admin/assignments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({
      job_id: holdTestJobId,
      vehicle_id: vehLuxId,
      chauffeur_id: ch1Id
    })
  });
  assert.strictEqual(assignOverExpiredHold.status, 201, 'Expired hold should not block allocation');
  console.log('  [PASS] Expired resource hold disregarded by reservation engine');

  // =========================================================================
  // CRITERION 8: Defect Reporting & Operational Escalation
  // =========================================================================
  console.log('\nCriterion 8: Defect Reporting & Dispatch Escalation');

  // Chauffeur reports a critical defect
  const defectRes = await request('/chauffeur/defects', {
    method: 'POST',
    headers: { Authorization: `Bearer ${ch1Token}` },
    body: JSON.stringify({
      vehicle_id: vehVipId,
      severity: 'critical',
      description: 'Severe brake hydraulic pressure warning light illuminated'
    })
  });
  assert.strictEqual(defectRes.status, 201);
  console.log('  [PASS] Critical vehicle defect submitted by chauffeur');

  // Verify vehicle was automatically locked into maintenance status
  const vehCheck = await request(`/admin/resources/vehicles/${vehVipId}`, {
    headers: { Authorization: `Bearer ${opsToken}` }
  });
  assert.strictEqual(vehCheck.status, 200);
  assert.strictEqual(vehCheck.body.operating_status, 'maintenance');
  console.log('  [PASS] Vehicle operating_status automatically updated to maintenance');

  // Verify operational task was queued
  const dispatchOverview = await request('/admin/dispatch', {
    headers: { Authorization: `Bearer ${opsToken}` }
  });
  assert.strictEqual(dispatchOverview.status, 200);
  const defectTask = dispatchOverview.body.escalation_tasks.find((t) => t.reference_id === vehVipId);
  assert.ok(defectTask, 'Escalation task not found for vehicle defect');
  console.log('  [PASS] Dispatcher escalation task generated for critical defect');

  // Dispatcher resolves defect
  const resolveDefectRes = await request(`/admin/resources/defects/${defectRes.body.id}/resolve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${opsToken}` },
    body: JSON.stringify({ action_taken: 'Replaced brake sensor and pressure valve' })
  });
  assert.strictEqual(resolveDefectRes.status, 201);

  // Verify vehicle returned to active
  const vehResolvedCheck = await request(`/admin/resources/vehicles/${vehVipId}`, {
    headers: { Authorization: `Bearer ${opsToken}` }
  });
  assert.strictEqual(vehResolvedCheck.body.operating_status, 'active');
  console.log('  [PASS] Vehicle returned to active operating_status after defect resolution');

  // Resolving the defect must also close its dispatch escalation (no leftover alerts)
  const overviewAfter = await request('/admin/dispatch', { headers: { Authorization: `Bearer ${opsToken}` } });
  const stillOpen = overviewAfter.body.escalation_tasks.filter((t) => t.reference_id === vehVipId && t.status !== 'resolved');
  assert.strictEqual(stillOpen.length, 0, 'Escalation tasks must be resolved with the defect: ' + JSON.stringify(stillOpen.map((t) => [t.task_type, t.title, t.status, t.created_at])));
  console.log('  [PASS] Dispatch escalations for the vehicle closed with the defect');

  console.log('\n===============================================================');
  console.log('PHASE 3 ACCEPTANCE GATE SUMMARY: ALL 8 CRITERIA PASSED');
  console.log('===============================================================');
}

runPhase3AcceptanceSuite().catch((err) => {
  console.error('\nAcceptance test suite encountered an unexpected failure:', err);
  process.exit(1);
});
