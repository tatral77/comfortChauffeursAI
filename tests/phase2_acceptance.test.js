function requireDatabaseUrl() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
  return process.env.DATABASE_URL;
}
/**
 * Comfort Chauffeurs — Phase 2 Acceptance Test Suite
 * Validating Criteria lines 98–108 of Comfort_Chauffeurs_Phases_2_to_6_Coding_Prompt.txt:
 * 1. Guest public booking and contact form unaffected.
 * 2. Multi-tenant customer isolation (Customer A cannot access Customer B's bookings).
 * 3. Expiring 6-digit token guest booking claim verification; prevents double-claiming.
 * 4. Granular Staff RBAC enforcement (role restrictions).
 * 5. Customer access denied on staff endpoints (e.g. /quotes/draft, internal notes).
 * 6. Quote versioning and stale quote conflict rejection.
 * 7. Change requests leave original itinerary intact until approved.
 * 8. Complete contact enquiry preservation (Unicode newlines & emoji) and outbox resend.
 */

const { Client } = require('pg');
const crypto = require('crypto');

const API_BASE = process.env.API_URL || process.env.API_BASE_URL || 'http://localhost:4000';
const poolerCs =
  requireDatabaseUrl();

async function runPhase2AcceptanceTests() {
  console.log('===============================================================');
  console.log('COMFORT CHAUFFEURS — PHASE 2 ACCEPTANCE GATE TEST SUITE');
  console.log('===============================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, desc) {
    if (condition) {
      console.log(`  [PASS] ${desc}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${desc}`);
      failed++;
    }
  }

  const client = new Client({
    connectionString: poolerCs,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
  });
  await client.connect();

  try {
    // -------------------------------------------------------------------------
    // SETUP: Authenticate All Personas
    // -------------------------------------------------------------------------
    console.log('Setup: Authenticating Phase 2 Personas...');

    async function login(email, password = 'ComfortChauffeur2026!') {
      const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(`Login failed for ${email}: ${JSON.stringify(data)}`);
      return data;
    }

    const adminAuth = await login('admin@comfortchauffeur.com');
    const opsAuth = await login('operations@comfortchauffeur.com');
    const finAuth = await login('finance@comfortchauffeur.com');
    const editorAuth = await login('editor@comfortchauffeur.com');
    const customer1Auth = await login('customer1@example.com');
    const customer2Auth = await login('customer2@example.com');

    assert(adminAuth.user.roles.includes('admin'), 'Admin authenticated with admin role');
    assert(customer1Auth.user.roles.includes('customer'), 'Customer 1 authenticated with customer role');
    assert(customer2Auth.user.roles.includes('customer'), 'Customer 2 authenticated with customer role');
    assert(editorAuth.user.roles.includes('content_editor'), 'Editor authenticated with content_editor role');

    // -------------------------------------------------------------------------
    // TEST 1: Public booking flow & contact form continue working without auth
    // -------------------------------------------------------------------------
    console.log('\nCriterion 1: Guest Public Booking and Contact Enquiries (Phase 1 Parity)');

    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const dropoffTime = new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString();

    const guestBookingRes = await fetch(`${API_BASE}/api/v1/booking-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vehicleSlug: 'mercedes-benz-s-class-580-e',
        serviceType: 'point-to-point',
        pickupDateTime: tomorrow,
        requestedDropoffDateTime: dropoffTime,
        pickupAddress: 'The Ritz London, 150 Piccadilly',
        dropoffAddress: 'Heathrow Airport Terminal 5',
        passengers: 2,
        largeSuitcases: 2,
        cabinBags: 1,
        bookerName: 'Guest Traveler',
        bookerEmail: 'guest.traveler@example.com',
        bookerPhone: '+44 7700 900555',
        isPassengerBooker: true,
        termsAccepted: true
      })
    });
    const guestBookingData = await guestBookingRes.json();
    assert(guestBookingRes.ok && guestBookingData.reference, `Guest booking accepted: ${guestBookingData.reference}`);

    const guestEnquiryRes = await fetch(`${API_BASE}/api/v1/contact-enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Guest Inquirer',
        email: 'guest.traveler@example.com',
        phone: '+44 7700 900555',
        subject: 'Bespoke Chauffeur Fleet Inquiry',
        message: 'Line 1: Inquiring about Mercedes Maybach.\nLine 2: 🇬🇧 With Unicode & £ quotes.\nLine 3: Multiple days.',
        privacyAccepted: true
      })
    });
    const guestEnquiryData = await guestEnquiryRes.json();
    assert(guestEnquiryRes.ok && guestEnquiryData.reference, `Guest enquiry submitted: ${guestEnquiryData.reference}`);

    // -------------------------------------------------------------------------
    // TEST 2: Customer A cannot view or manage Customer B’s bookings
    // -------------------------------------------------------------------------
    console.log('\nCriterion 2: Multi-tenant Customer Isolation');

    // Create a booking owned by Customer 1
    const c1BookingRes = await fetch(`${API_BASE}/api/v1/booking-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customer1Auth.token}`
      },
      body: JSON.stringify({
        vehicleSlug: 'mercedes-benz-s-class-580-e',
        serviceType: 'point-to-point',
        pickupDateTime: tomorrow,
        requestedDropoffDateTime: dropoffTime,
        pickupAddress: 'Kensington Palace Gardens, London',
        dropoffAddress: 'Harrods, Knightsbridge, London',
        passengers: 1,
        largeSuitcases: 1,
        cabinBags: 1,
        bookerName: customer1Auth.user.fullName,
        bookerEmail: customer1Auth.user.email,
        bookerPhone: customer1Auth.user.phone || '+44 7700 900111',
        isPassengerBooker: true,
        termsAccepted: true
      })
    });
    const c1Booking = await c1BookingRes.json();
    assert(c1BookingRes.ok, `Customer 1 created booking ${c1Booking.reference}`);

    // Customer 1 views their own booking -> 200 OK
    const c1ViewOwn = await fetch(`${API_BASE}/customer/bookings/${c1Booking.reference}`, {
      headers: { Authorization: `Bearer ${customer1Auth.token}` }
    });
    assert(c1ViewOwn.ok, 'Customer 1 successfully retrieved their own booking');

    // Customer 2 attempts to view Customer 1's booking -> MUST return 403 Forbidden
    const c2ViewC1 = await fetch(`${API_BASE}/customer/bookings/${c1Booking.reference}`, {
      headers: { Authorization: `Bearer ${customer2Auth.token}` }
    });
    assert(c2ViewC1.status === 403, `Customer 2 denied access to Customer 1 booking (Status: ${c2ViewC1.status})`);

    // Customer 2 attempts to submit change request on Customer 1's booking -> MUST return 403 Forbidden
    const dbBookingRes = await client.query('SELECT id FROM bookings WHERE public_reference = $1', [c1Booking.reference]);
    const c1BookingId = dbBookingRes.rows[0].id;

    const c2ChangeC1 = await fetch(`${API_BASE}/requests/change`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customer2Auth.token}`
      },
      body: JSON.stringify({
        bookingId: c1BookingId,
        requestType: 'time_change',
        details: 'Attempted unauthorized change by Customer 2'
      })
    });
    assert(c2ChangeC1.status === 403, `Customer 2 denied submitting change on Customer 1 booking (Status: ${c2ChangeC1.status})`);

    // -------------------------------------------------------------------------
    // TEST 3: Booking Claiming with 6-digit Expiring Token & Double-Claim Prevention
    // -------------------------------------------------------------------------
    console.log('\nCriterion 3: Guest Booking Claiming and Double-Claiming Prevention');

    // Guest booking reference from Test 1: guestBookingData.reference
    const guestBookingRef = guestBookingData.reference;

    // 1. Request claim token
    const tokenReqRes = await fetch(`${API_BASE}/claims/request-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customer1Auth.token}`
      },
      body: JSON.stringify({ bookingReference: guestBookingRef })
    });
    assert(tokenReqRes.ok, 'Claim token request processed');

    // Check token was stored hashed in DB and queued in outbox
    const tokenDbRes = await client.query(
      `SELECT t.*, b.public_reference FROM booking_claim_tokens t
       JOIN bookings b ON b.id = t.booking_id
       WHERE b.public_reference = $1 ORDER BY t.created_at DESC LIMIT 1`,
      [guestBookingRef]
    );
    assert(tokenDbRes.rows.length === 1, 'Token record found in booking_claim_tokens');
    assert(tokenDbRes.rows[0].token_hash.length === 64, 'Token stored as SHA-256 64-char hash (not plaintext)');

    // Fetch the plaintext token from email_outbox payload
    const outboxRes = await client.query(
      `SELECT payload FROM email_outbox WHERE associated_record_type = 'booking_claim' AND associated_record_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [tokenDbRes.rows[0].booking_id]
    );
    assert(outboxRes.rows.length === 1, 'Claim email queued in email_outbox');
    const claimCode = outboxRes.rows[0].payload.fullData.token;
    assert(typeof claimCode === 'string' && claimCode.length === 6, `Extracted 6-digit verification code: ${claimCode}`);

    // 2. Attempt claim with WRONG code -> Must fail
    const wrongClaimRes = await fetch(`${API_BASE}/claims/claim`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customer1Auth.token}`
      },
      body: JSON.stringify({ bookingReference: guestBookingRef, token: '000000' })
    });
    assert(!wrongClaimRes.ok, `Incorrect 6-digit code rejected (Status: ${wrongClaimRes.status})`);

    // 3. Claim with CORRECT code by Customer 1 -> Must succeed
    const validClaimRes = await fetch(`${API_BASE}/claims/claim`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customer1Auth.token}`
      },
      body: JSON.stringify({ bookingReference: guestBookingRef, token: claimCode })
    });
    assert(validClaimRes.ok, 'Booking claimed successfully by Customer 1');

    // Verify DB updated customer_user_id
    const claimedDb = await client.query('SELECT customer_user_id FROM bookings WHERE public_reference = $1', [guestBookingRef]);
    assert(claimedDb.rows[0].customer_user_id === customer1Auth.user.id, 'Booking customer_user_id matches Customer 1 ID');

    // 4. Customer 2 attempts to re-claim already-claimed booking -> MUST FAIL
    const reClaimRes = await fetch(`${API_BASE}/claims/claim`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customer2Auth.token}`
      },
      body: JSON.stringify({ bookingReference: guestBookingRef, token: claimCode })
    });
    assert(!reClaimRes.ok, `Attempt to steal or re-claim already-owned booking rejected (Status: ${reClaimRes.status})`);

    // -------------------------------------------------------------------------
    // TEST 4: Granular Staff RBAC Permissions
    // -------------------------------------------------------------------------
    console.log('\nCriterion 4: Granular Staff RBAC Enforcement');

    // Content Editor attempts to access /admin/quotes -> MUST return 403 Forbidden
    const editorQuoteRes = await fetch(`${API_BASE}/admin/quotes`, {
      headers: { Authorization: `Bearer ${editorAuth.token}` }
    });
    assert(editorQuoteRes.status === 403, `Content Editor denied quotes management (Status: ${editorQuoteRes.status})`);

    // Finance attempts to update internal notes -> MUST return 403 Forbidden
    const finNotesRes = await fetch(`${API_BASE}/admin/bookings/${c1BookingId}/notes`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${finAuth.token}`
      },
      body: JSON.stringify({ internalNotes: 'Unauthorized note from finance' })
    });
    assert(finNotesRes.status === 403, `Finance denied updating operational notes (Status: ${finNotesRes.status})`);

    // Content Editor CAN edit CMS content
    const editorCmsRes = await fetch(`${API_BASE}/cms/admin/pages/privacy`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${editorAuth.token}`
      },
      body: JSON.stringify({
        title: 'Privacy Policy 2026',
        content: 'Authoritative Privacy Statement',
        status: 'published'
      })
    });
    assert(editorCmsRes.ok, 'Content Editor permitted to manage CMS pages');

    // -------------------------------------------------------------------------
    // TEST 5: Customer Denied Staff Endpoints & Internal Notes Isolation
    // -------------------------------------------------------------------------
    console.log('\nCriterion 5: Customer Denied Staff Endpoints & Internal Notes Isolation');

    // Customer attempts to create a quote draft -> MUST return 403 Forbidden
    const custCreateQuote = await fetch(`${API_BASE}/quotes/draft`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customer1Auth.token}`
      },
      body: JSON.stringify({
        bookingId: c1BookingId,
        currency: 'GBP',
        lines: [{ lineType: 'base_fare', description: 'Test', unitPricePence: 1000, quantity: 1 }]
      })
    });
    assert(custCreateQuote.status === 403, `Customer denied creating quotes (Status: ${custCreateQuote.status})`);

    // Customer attempts to access Admin Dashboard -> MUST return 403 Forbidden
    const custAdminDash = await fetch(`${API_BASE}/admin/dashboard`, {
      headers: { Authorization: `Bearer ${customer1Auth.token}` }
    });
    assert(custAdminDash.status === 403, `Customer denied access to admin dashboard (Status: ${custAdminDash.status})`);

    // Staff posts an INTERNAL message on Customer 1's booking
    const internalMsgRes = await fetch(`${API_BASE}/messages/booking/${c1BookingId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${opsAuth.token}`
      },
      body: JSON.stringify({
        message: 'CONFIDENTIAL: Chauffeur James assigned. VIP protocol active.',
        visibility: 'internal'
      })
    });
    assert(internalMsgRes.ok, 'Operations posted internal staff note');

    // Operations views messages -> Sees internal note
    const opsMsgsRes = await fetch(`${API_BASE}/messages/booking/${c1BookingId}`, {
      headers: { Authorization: `Bearer ${opsAuth.token}` }
    });
    const opsMsgs = await opsMsgsRes.json();
    assert(opsMsgs.some((m) => m.visibility === 'internal'), 'Operations sees internal message in thread');

    // Customer views messages -> MUST NEVER see the internal message
    const custMsgsRes = await fetch(`${API_BASE}/messages/booking/${c1BookingId}`, {
      headers: { Authorization: `Bearer ${customer1Auth.token}` }
    });
    const custMsgs = await custMsgsRes.json();
    const leaked = custMsgs.some((m) => m.visibility === 'internal' || m.message.includes('CONFIDENTIAL'));
    assert(!leaked, 'Customer thread NEVER leaks internal staff notes (0 internal notes returned)');

    // -------------------------------------------------------------------------
    // TEST 6: Quote Versioning and Stale Quote Conflict Rejection
    // -------------------------------------------------------------------------
    console.log('\nCriterion 6: Quote Versioning and Stale Quote Rejection');

    // 1. Staff creates Quote v1
    const q1Res = await fetch(`${API_BASE}/quotes/draft`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${opsAuth.token}`
      },
      body: JSON.stringify({
        bookingId: c1BookingId,
        currency: 'GBP',
        lines: [
          { lineType: 'base_fare', description: 'S-Class Chauffeur Service', unitPricePence: 18000, quantity: 1 }
        ],
        inclusions: ['Flight tracking'],
        exclusions: ['Congestion charge']
      })
    });
    const q1 = await q1Res.json();
    assert(q1.versionNumber === 1 && q1.status === 'draft', 'Quote v1 created as draft');

    // 2. Staff issues Quote v1
    const q1Issue = await fetch(`${API_BASE}/quotes/${q1.id}/issue`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opsAuth.token}` }
    });
    assert(q1Issue.ok, 'Quote v1 issued to client');

    // 3. Staff creates Quote v2 (higher price or revised route)
    const q2Res = await fetch(`${API_BASE}/quotes/draft`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${opsAuth.token}`
      },
      body: JSON.stringify({
        bookingId: c1BookingId,
        currency: 'GBP',
        lines: [
          { lineType: 'base_fare', description: 'S-Class Chauffeur Service', unitPricePence: 22000, quantity: 1 },
          { lineType: 'airport_fee', description: 'Parking', unitPricePence: 2500, quantity: 1 }
        ]
      })
    });
    const q2 = await q2Res.json();
    assert(q2.versionNumber === 2, 'Quote v2 created with incremented version number');

    // 4. Staff issues Quote v2 -> This MUST mark v1 as superseded
    const q2Issue = await fetch(`${API_BASE}/quotes/${q2.id}/issue`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opsAuth.token}` }
    });
    assert(q2Issue.ok, 'Quote v2 issued to client');

    // Check in DB that v1 is now superseded
    const v1Db = await client.query('SELECT status FROM quote_versions WHERE id = $1', [q1.id]);
    assert(v1Db.rows[0].status === 'superseded', 'Quote v1 status automatically marked superseded');

    // 5. Customer attempts to accept stale Quote v1 -> MUST FAIL with Conflict / BadRequest
    const acceptV1Res = await fetch(`${API_BASE}/quotes/${q1.id}/accept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customer1Auth.token}`
      },
      body: JSON.stringify({})
    });
    assert(acceptV1Res.status === 409 || acceptV1Res.status === 400, `Accepting superseded Quote v1 rejected (Status: ${acceptV1Res.status})`);

    // 6. Customer accepts Quote v2 -> Must succeed and confirm booking
    const acceptV2Res = await fetch(`${API_BASE}/quotes/${q2.id}/accept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customer1Auth.token}`
      },
      body: JSON.stringify({})
    });
    assert(acceptV2Res.ok, 'Quote v2 accepted successfully by customer');

    // Verify booking status is now confirmed
    const confirmedBookingDb = await client.query('SELECT status FROM bookings WHERE id = $1', [c1BookingId]);
    assert(confirmedBookingDb.rows[0].status === 'confirmed', 'Booking status transitioned to confirmed upon quote acceptance');

    // -------------------------------------------------------------------------
    // TEST 7: Change Requests Leave Original Itinerary Intact Until Approved
    // -------------------------------------------------------------------------
    console.log('\nCriterion 7: Change Requests Protect Operational Itinerary');

    // Fetch original pickup address before change request
    const origJobRes = await client.query('SELECT pickup_address, pickup_at FROM booking_jobs WHERE booking_id = $1', [c1BookingId]);
    const origAddress = origJobRes.rows[0].pickup_address;

    // Customer submits change request
    const changeRes = await fetch(`${API_BASE}/requests/change`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customer1Auth.token}`
      },
      body: JSON.stringify({
        bookingId: c1BookingId,
        requestType: 'location_change',
        details: 'Change pickup to The Savoy London, Strand'
      })
    });
    const changeData = await changeRes.json();
    assert(changeRes.ok && changeData.status === 'pending', 'Change request created with status pending');

    // Verify booking job itinerary is UNCHANGED
    const postJobRes = await client.query('SELECT pickup_address FROM booking_jobs WHERE booking_id = $1', [c1BookingId]);
    assert(postJobRes.rows[0].pickup_address === origAddress, 'Confirmed itinerary in booking_jobs remains strictly intact while change is pending');

    // Operations reviews and approves change request
    const approveChangeRes = await fetch(`${API_BASE}/requests/change/${changeData.id}/review`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${opsAuth.token}`
      },
      body: JSON.stringify({
        approve: true,
        staffNotes: 'Approved by dispatch team.'
      })
    });
    assert(approveChangeRes.ok, 'Operations reviewed and approved change request');

    // -------------------------------------------------------------------------
    // TEST 8: Full Original Contact Message Preservation & Outbox Resend
    // -------------------------------------------------------------------------
    console.log('\nCriterion 8: Contact Message Preservation & Email Outbox Resend');

    const rawMessageWithFormatting =
      'Hello Comfort Chauffeurs!\n\nLine 1: Special VIP requirement.\nLine 2: 🇬🇧 Heathrow VIP Terminal.\nLine 3: Quotes £250 & <script>alert("test")</script>.';

    const enqSubmit = await fetch(`${API_BASE}/api/v1/contact-enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Lord Richard Sterling',
        email: 'sterling@example.com',
        phone: '+44 20 7946 0192',
        subject: 'Royal Ascot Chauffeur Service',
        message: rawMessageWithFormatting,
        privacyAccepted: true
      })
    });
    const enqData = await enqSubmit.json();
    assert(enqSubmit.ok, `Enquiry submitted with reference ${enqData.reference}`);

    // Admin queries enquiries
    const adminEnqRes = await fetch(`${API_BASE}/admin/enquiries`, {
      headers: { Authorization: `Bearer ${adminAuth.token}` }
    });
    const adminEnquiries = await adminEnqRes.json();
    const retrievedEnq = adminEnquiries.find((e) => e.reference === enqData.reference);
    assert(retrievedEnq, 'Enquiry retrieved in admin enquiries list');
    assert(retrievedEnq.message === rawMessageWithFormatting, 'Complete original message, Unicode line breaks, and emoji preserved with 100% fidelity');

    // Admin triggers resend to email outbox
    const resendRes = await fetch(`${API_BASE}/admin/enquiries/${retrievedEnq.id}/resend`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminAuth.token}` }
    });
    const resendData = await resendRes.json();
    assert(resendRes.ok && resendData.success, 'Enquiry acknowledgement successfully queued to email_outbox');

    // Verify outbox contains the resend event with untruncated message
    const resendOutboxDb = await client.query(
      `SELECT * FROM email_outbox WHERE event_key = $1`,
      [resendData.eventKey]
    );
    assert(resendOutboxDb.rows.length === 1, 'Resent email record found in email_outbox');
    assert(resendOutboxDb.rows[0].payload.message === rawMessageWithFormatting, 'Outbox payload contains complete, untruncated user message');

    // -------------------------------------------------------------------------
    // SUMMARY
    // -------------------------------------------------------------------------
    console.log('\n===============================================================');
    console.log(`PHASE 2 ACCEPTANCE GATE SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log('===============================================================');

    if (failed > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  } catch (err) {
    console.error('\nAcceptance test suite encountered an unexpected error:', err);
    process.exit(1);
  } finally {
    await client.end();
  }
}

runPhase2AcceptanceTests();
