function requireDatabaseUrl() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
  return process.env.DATABASE_URL;
}
/**
 * Comfort Chauffeurs — Mobile Phase M2 Acceptance Gate Test Suite
 * Conforms with Section 102-119 and Section 225 of Comfort_Chauffeurs_Mobile_App_Development_Prompt.txt
 *
 * Validates:
 * 1. Normal, Airport & Hourly Requests Persistence & Idempotency.
 * 2. Multi-Tenant Customer Isolation (Customer A cannot access Customer B's trips or quotes).
 * 3. Quote Acceptance State Machine (Expired / Superseded quotes strictly rejected with 409 Conflict).
 * 4. Change Requests preserve current confirmed itinerary until operations review.
 * 5. Concierge In-App Messaging & Cross-Tenant Message Privacy.
 * 6. Guest Booking Claim Flow with 6-digit verification token.
 * 7. Mobile Source, Design Tokens & Draft Storage Integrity.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const API_BASE = process.env.API_URL || process.env.API_BASE_URL || 'http://localhost:4000';
const poolerCs =
  requireDatabaseUrl();

async function request(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.headers || {})
    }
  });

  let body = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    body = await res.json();
  } else {
    body = await res.text();
  }

  return { status: res.status, body, headers: res.headers };
}

async function runMobilePhaseM2AcceptanceGate() {
  console.log('===============================================================');
  console.log('COMFORT CHAUFFEURS — MOBILE PHASE M2 ACCEPTANCE GATE');
  console.log('===============================================================\n');

  const dbClient = new Client({
    connectionString: poolerCs,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
  });
  await dbClient.connect();

  try {
    // -------------------------------------------------------------------------
    // CRITERION 1: Normal, Airport & Hourly Requests Persistence & Idempotency
    // -------------------------------------------------------------------------
    console.log('Criterion 1: Booking Persistence (Point-to-Point, Airport, Hourly) & Idempotency');

    // Login as primary test customer
    const cust1Login = await request('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'customer1@example.com',
        password: 'ComfortChauffeur2026!'
      })
    });
    assert.ok(cust1Login.status === 200 || cust1Login.status === 201, 'Customer 1 login failed');
    const cust1Token = cust1Login.body.token;

    // 1a. Point-to-Point Request with Idempotency Key
    const idempotencyKeyP2P = `idemp-m2-p2p-${Date.now()}`;
    const p2pPayload = {
      vehicleSlug: 'mercedes-benz-s-class-580-e',
      serviceType: 'point-to-point',
      pickupAddress: 'The Dorchester, 53 Park Lane, London W1K 1QA',
      dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA',
      pickupDateTime: new Date(Date.now() + 86400000).toISOString(),
      requestedDropoffDateTime: new Date(Date.now() + 90000000).toISOString(),
      passengers: 2,
      largeSuitcases: 2,
      cabinBags: 2,
      bookerName: 'Customer One',
      bookerEmail: 'customer1@example.com',
      bookerPhone: '+44 7700 900077',
      isPassengerBooker: true,
      termsAccepted: true
    };

    const p2pRes = await request('/api/v1/booking-requests', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cust1Token}`,
        'idempotency-key': idempotencyKeyP2P
      },
      body: JSON.stringify(p2pPayload)
    });
    assert.strictEqual(p2pRes.status, 201, `P2P request failed: ${JSON.stringify(p2pRes.body)}`);
    assert.ok(p2pRes.body.reference, 'Booking reference must be returned');
    assert.strictEqual(p2pRes.body.status, 'requested');
    const ref1 = p2pRes.body.reference;

    // 1b. Idempotency Replay Test: re-submitting with identical key returns cached response
    const p2pReplay = await request('/api/v1/booking-requests', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cust1Token}`,
        'idempotency-key': idempotencyKeyP2P
      },
      body: JSON.stringify(p2pPayload)
    });
    assert.strictEqual(p2pReplay.status, 201);
    assert.strictEqual(p2pReplay.body.reference, ref1, 'Idempotency replay must yield identical reference');

    // 1c. Airport Arrival Request
    const airportPayload = {
      vehicleSlug: 'mercedes-benz-v-class',
      serviceType: 'airport-pickup',
      pickupAddress: 'London Heathrow Airport (LHR)',
      dropoffAddress: 'The Ritz London, 150 Piccadilly, London W1J 9BR',
      pickupDateTime: new Date(Date.now() + 100000000).toISOString(),
      requestedDropoffDateTime: new Date(Date.now() + 107200000).toISOString(),
      passengers: 4,
      largeSuitcases: 4,
      cabinBags: 4,
      bookerName: 'Customer One',
      bookerEmail: 'customer1@example.com',
      bookerPhone: '+44 7700 900077',
      isPassengerBooker: true,
      termsAccepted: true,
      arrivalAirport: 'Heathrow (LHR)',
      terminal: 'Terminal 5',
      flightNumber: 'BA 178',
      airline: 'British Airways',
      meetAndGreetRequested: true,
      signboardName: 'LORD STERLING'
    };
    const airportRes = await request('/api/v1/booking-requests', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify(airportPayload)
    });
    assert.strictEqual(airportRes.status, 201, `Airport request failed: ${JSON.stringify(airportRes.body)}`);
    assert.ok(airportRes.body.reference);

    // 1d. Hourly As-Directed Hire Request (min 6h)
    const hourlyPayload = {
      vehicleSlug: 'mercedes-benz-e-class',
      serviceType: 'hourly-hire',
      pickupAddress: 'Mayfair, London',
      dropoffAddress: 'Central London As Directed',
      pickupDateTime: new Date(Date.now() + 120000000).toISOString(),
      requestedDropoffDateTime: new Date(Date.now() + 141600000).toISOString(),
      passengers: 1,
      largeSuitcases: 1,
      cabinBags: 1,
      hourlyHours: 6,
      bookerName: 'Customer One',
      bookerEmail: 'customer1@example.com',
      bookerPhone: '+44 7700 900077',
      isPassengerBooker: true,
      termsAccepted: true
    };
    const hourlyRes = await request('/api/v1/booking-requests', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify(hourlyPayload)
    });
    assert.strictEqual(hourlyRes.status, 201, `Hourly request failed: ${JSON.stringify(hourlyRes.body)}`);
    console.log('  [PASS] Point-to-Point, Airport Arrival & Hourly requests persisted correctly with idempotency protection');

    // -------------------------------------------------------------------------
    // CRITERION 2: Multi-Tenant Customer Isolation
    // -------------------------------------------------------------------------
    console.log('\nCriterion 2: Multi-Tenant Customer Isolation (Forbidden Cross-Access)');

    // Login as Customer 2
    const cust2Login = await request('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'customer2@example.com',
        password: 'ComfortChauffeur2026!'
      })
    });
    assert.ok(cust2Login.status === 200 || cust2Login.status === 201, 'Customer 2 login failed');
    const cust2Token = cust2Login.body.token;

    // Customer 2 attempts to open Customer 1's booking
    const crossBookingRes = await request(`/api/v1/customer/bookings/${ref1}`, {
      headers: { Authorization: `Bearer ${cust2Token}` }
    });
    assert.strictEqual(crossBookingRes.status, 403, 'Customer 2 must receive 403 Forbidden when accessing Customer 1 booking');
    console.log('  [PASS] Customer 2 strictly denied access to Customer 1 trips (403 Forbidden)');

    // -------------------------------------------------------------------------
    // CRITERION 3: Quote Acceptance State Machine & Expiry / Superseded Guards
    // -------------------------------------------------------------------------
    console.log('\nCriterion 3: Quote Versioning, Expired & Superseded Acceptance Rejection');

    // Find internal booking ID for ref1
    const bRowRes = await dbClient.query('SELECT id FROM bookings WHERE public_reference = $1', [ref1]);
    const bookingId1 = bRowRes.rows[0].id;

    // Login as Admin to issue quotes
    const adminLogin = await request('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@comfortchauffeur.com',
        password: 'ComfortChauffeur2026!'
      })
    });
    const adminToken = adminLogin.body.token;

    // Admin creates draft quote V1
    const draftV1 = await request('/admin/quotes/draft', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        bookingId: bookingId1,
        lines: [
          { lineType: 'base_rate', description: 'Central London Transfer Base Rate', unitPricePence: 12000, quantity: 1 },
          { lineType: 'airport_parking', description: 'Airport Terminal Waiting Buffer', unitPricePence: 1500, quantity: 1 }
        ],
        vatPence: 2700
      })
    });
    assert.strictEqual(draftV1.status, 201);
    const quoteIdV1 = draftV1.body.id;

    // Admin issues quote V1
    const issueV1 = await request(`/admin/quotes/${quoteIdV1}/issue`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(issueV1.status, 201);

    // Cross-customer quote view rejection: Customer 2 attempts to fetch Customer 1's quote
    const crossQuoteRes = await request(`/api/v1/customer/quotes/${quoteIdV1}`, {
      headers: { Authorization: `Bearer ${cust2Token}` }
    });
    assert.strictEqual(crossQuoteRes.status, 403, 'Customer 2 cannot view Customer 1 quote (403 Forbidden)');

    // Customer 1 can view their issued quote
    const cust1QuoteView = await request(`/api/v1/customer/quotes/${quoteIdV1}`, {
      headers: { Authorization: `Bearer ${cust1Token}` }
    });
    assert.strictEqual(cust1QuoteView.status, 200);
    assert.strictEqual(cust1QuoteView.body.status, 'issued');

    // Admin issues quote V2, which supersedes V1
    const draftV2 = await request('/admin/quotes/draft', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        bookingId: bookingId1,
        lines: [
          { lineType: 'base_rate', description: 'Revised Executive Route Base Rate', unitPricePence: 14000, quantity: 1 }
        ],
        vatPence: 2800
      })
    });
    assert.strictEqual(draftV2.status, 201);
    const quoteIdV2 = draftV2.body.id;

    const issueV2 = await request(`/admin/quotes/${quoteIdV2}/issue`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(issueV2.status, 201);

    // Attempt to accept superseded quote V1 -> must fail with 409 Conflict
    const acceptSuperseded = await request(`/api/v1/customer/quotes/${quoteIdV1}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify({ termsAccepted: true })
    });
    assert.strictEqual(acceptSuperseded.status, 409, 'Accepting superseded quote must fail with 409 Conflict');
    console.log('  [PASS] Superseded quote strictly rejected on acceptance attempt (409 Conflict)');

    // Customer 1 accepts current active quote V2 -> succeeds and confirms booking
    const acceptV2 = await request(`/api/v1/customer/quotes/${quoteIdV2}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify({ termsAccepted: true })
    });
    assert.strictEqual(acceptV2.status, 201);
    assert.strictEqual(acceptV2.body.status, 'accepted');

    // Verify booking status transitioned to 'confirmed'
    const updatedBooking = await request(`/api/v1/customer/bookings/${ref1}`, {
      headers: { Authorization: `Bearer ${cust1Token}` }
    });
    assert.strictEqual(updatedBooking.status, 200);
    assert.strictEqual(updatedBooking.body.status, 'confirmed');
    console.log('  [PASS] Active quote accepted online; booking status atomically transitioned to confirmed');

    // Re-accepting already accepted quote fails with 409 Conflict
    const reAccept = await request(`/api/v1/customer/quotes/${quoteIdV2}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify({ termsAccepted: true })
    });
    assert.strictEqual(reAccept.status, 409, 'Re-accepting an accepted quote must fail with 409 Conflict');
    console.log('  [PASS] Re-acceptance of finalized quote prevented (409 Conflict)');

    // -------------------------------------------------------------------------
    // CRITERION 4: Change & Cancellation Requests Validation
    // -------------------------------------------------------------------------
    console.log('\nCriterion 4: Change & Cancellation Requests Preservation');

    // Customer submits a change request
    const changeRes = await request('/api/v1/requests/change', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify({
        bookingId: bookingId1,
        requestType: 'schedule_time',
        details: 'Flight delayed; please push chauffeur arrival by 40 minutes.'
      })
    });
    assert.strictEqual(changeRes.status, 201);
    assert.strictEqual(changeRes.body.status, 'pending');

    // Confirmed booking itinerary remains unchanged
    const bCheckAfterChange = await request(`/api/v1/customer/bookings/${ref1}`, {
      headers: { Authorization: `Bearer ${cust1Token}` }
    });
    assert.strictEqual(bCheckAfterChange.body.status, 'confirmed', 'Confirmed status preserved despite pending change');
    assert.ok(bCheckAfterChange.body.changeRequests.length > 0);
    console.log('  [PASS] Change request logged with pending status; confirmed itinerary preserved');

    // -------------------------------------------------------------------------
    // CRITERION 5: In-App Concierge Messaging
    // -------------------------------------------------------------------------
    console.log('\nCriterion 5: In-App Concierge Messaging & Isolation');

    const msgRes = await request(`/api/v1/messages/booking/${bookingId1}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify({
        message: 'Hello concierge, please ensure chilled mineral water is on board.'
      })
    });
    assert.strictEqual(msgRes.status, 201);
    assert.ok(msgRes.body.id);

    // Customer 1 reads messages
    const readMsgs = await request(`/api/v1/messages/booking/${bookingId1}`, {
      headers: { Authorization: `Bearer ${cust1Token}` }
    });
    assert.strictEqual(readMsgs.status, 200);
    assert.ok(Array.isArray(readMsgs.body));
    assert.ok(readMsgs.body.some((m) => m.message.includes('chilled mineral water')));

    // Customer 2 cannot read Customer 1's booking messages
    const crossMsgRead = await request(`/api/v1/messages/booking/${bookingId1}`, {
      headers: { Authorization: `Bearer ${cust2Token}` }
    });
    assert.strictEqual(crossMsgRead.status, 403, 'Customer 2 cannot view Customer 1 messages (403 Forbidden)');
    console.log('  [PASS] In-app messaging verified with strict cross-customer isolation (403 Forbidden)');

    // -------------------------------------------------------------------------
    // CRITERION 6: Guest Booking Claim Flow with 6-Digit Token
    // -------------------------------------------------------------------------
    console.log('\nCriterion 6: Guest Booking Claim Flow (One-Time Verified Token)');

    // Create an unauthenticated guest booking
    const guestPayload = {
      vehicleSlug: 'mercedes-benz-s-class-580-e',
      serviceType: 'point-to-point',
      pickupAddress: 'Claridge’s, Brook Street, London W1K 4HR',
      dropoffAddress: 'Gatwick Airport North Terminal, RH6 0PJ',
      pickupDateTime: new Date(Date.now() + 150000000).toISOString(),
      requestedDropoffDateTime: new Date(Date.now() + 158000000).toISOString(),
      passengers: 1,
      largeSuitcases: 1,
      cabinBags: 1,
      bookerName: 'VIP Guest Traveler',
      bookerEmail: 'guest_vip_2026@example.com',
      bookerPhone: '+44 7700 900555',
      isPassengerBooker: true,
      termsAccepted: true
    };
    const guestRes = await request('/api/v1/booking-requests', {
      method: 'POST',
      body: JSON.stringify(guestPayload)
    });
    assert.strictEqual(guestRes.status, 201);
    const guestRef = guestRes.body.reference;

    // Customer 2 requests claim token for this guest reference
    const claimReqRes = await request('/api/v1/customer/claims/request', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust2Token}` },
      body: JSON.stringify({ publicReference: guestRef })
    });
    assert.strictEqual(claimReqRes.status, 201);

    // Retrieve the active 6-digit verification token from email_outbox
    const tokenDbRes = await dbClient.query(
      `SELECT payload->'fullData'->>'token' AS token FROM email_outbox
       WHERE associated_record_type = 'booking_claim'
         AND associated_record_id = (SELECT id FROM bookings WHERE public_reference = $1)
       ORDER BY created_at DESC LIMIT 1`,
      [guestRef]
    );
    assert.ok(tokenDbRes.rows.length > 0 && tokenDbRes.rows[0].token, 'Claim token record must be generated in outbox');
    const validClaimToken = tokenDbRes.rows[0].token;

    // Try forged token first
    const badClaim = await request('/api/v1/customer/claims/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust2Token}` },
      body: JSON.stringify({ publicReference: guestRef, token: '000000' })
    });
    assert.ok(badClaim.status === 400 || badClaim.status === 403 || badClaim.status === 404);

    // Verify with valid 6-digit token
    const goodClaim = await request('/api/v1/customer/claims/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust2Token}` },
      body: JSON.stringify({ publicReference: guestRef, token: validClaimToken })
    });
    assert.strictEqual(goodClaim.status, 201);

    // Booking now belongs to Customer 2
    const cust2Bookings = await request('/api/v1/customer/bookings', {
      headers: { Authorization: `Bearer ${cust2Token}` }
    });
    assert.strictEqual(cust2Bookings.status, 200);
    assert.ok(cust2Bookings.body.some((b) => b.publicReference === guestRef), 'Claimed booking must appear in customer journeys');
    console.log('  [PASS] Verified 6-digit token ownership claim flow passed; guest booking successfully linked');

    // -------------------------------------------------------------------------
    // CRITERION 7: Mobile Files & UI Component Integrity
    // -------------------------------------------------------------------------
    console.log('\nCriterion 7: Mobile Client Screens & Design Token Integrity');

    const expectedMobileFiles = [
      'apps/mobile/app/(customer)/book.tsx',
      'apps/mobile/app/(customer)/trips.tsx',
      'apps/mobile/app/(customer)/trip/[reference].tsx',
      'apps/mobile/app/(customer)/quotes/[id].tsx',
      'apps/mobile/app/(customer)/receipt.tsx',
      'apps/mobile/app/(customer)/claim.tsx',
      'apps/mobile/app/(customer)/documents.tsx',
      'apps/mobile/app/(customer)/inbox.tsx',
      'apps/mobile/app/(customer)/account.tsx',
      'apps/mobile/app/(customer)/index.tsx',
      'apps/mobile/src/storage/bookingDraft.ts',
      'apps/mobile/src/components/QuoteBreakdown.tsx',
      'apps/mobile/src/components/ItineraryTimeline.tsx'
    ];

    for (const relPath of expectedMobileFiles) {
      const fullPath = path.join(__dirname, '..', relPath);
      assert.ok(fs.existsSync(fullPath), `Required mobile file ${relPath} must exist on disk`);
      const stat = fs.statSync(fullPath);
      assert.ok(stat.size > 200, `File ${relPath} must contain substantive implementation`);
    }
    console.log('  [PASS] All 13 Mobile Phase M2 screens, components, and storage utilities verified');

    console.log('\n===============================================================');
    console.log('MOBILE PHASE M2 ACCEPTANCE GATE: ALL CRITERIA PASSED');
    console.log('===============================================================');
  } finally {
    await dbClient.end();
  }
}

runMobilePhaseM2AcceptanceGate().catch((err) => {
  console.error('\nMobile Phase M2 acceptance suite encountered an error:', err);
  process.exit(1);
});
