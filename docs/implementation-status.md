# Comfort Chauffeurs — Implementation Status

## Overview
Rebuilt the Comfort Chauffeurs London chauffeuring operational public website, partner portal, external affiliate network, and backend API according to `Comfort_Chauffeurs_AI_Coding_Prompt.txt`, `Comfort_Chauffeurs_Content_and_Design.txt`, and `Comfort_Chauffeurs_Phases_2_to_6_Coding_Prompt.txt`.

- **Current Status**: **Phase 1, Phase 2, Phase 3, Mobile M1-M3, and Phase 4 Completed & Verified**.
- **Scope Boundary**: Stopped before Phase 5 as instructed. (No international affiliate network or cross-currency cascades until Phase 5; no live Stripe payment payouts until Phase 6).

---

## Phase 1 Breakdown & Verification

| Phase | Description | Status | Verification & Deliverables |
|---|---|---|---|
| **Phase 1A** | Foundation, Design Tokens, Layout, Pages & Components | **Complete** | Design tokens, typography (Taviraj & Mulish), charcoal/gold identity, Header, Footer, Hero, VehicleCard, ServiceCard, FormField, LoadingState, ErrorSummary, 14 routes, legacy redirects. |
| **Phase 1B** | Single-Vehicle Booking Form & Request Workflow | **Complete** | Guided 4-step wizard (`BookingWizard`), Europe/London TZ validation, passenger/luggage checks, single-vehicle constraint, non-guaranteed pending wording, unique reference. |
| **Phase 1C** | Contact Form, Idempotency & Reliable Email Outbox | **Complete** | Multiline Unicode preservation, HTML entity escaping, honeypot protection, atomic transaction persistence, background outbox worker with exponential backoff. |
| **Phase 1D** | Database Schema, Migrations, Seed & NestJS REST API | **Complete** | PostgreSQL schema migrated, RLS enabled, 4 verified Mercedes models seeded, NestJS versioned REST endpoints with strict DTO validation. |
| **Phase 1E** | Quality, Accessibility, SEO & Acceptance Tests | **Complete** | Production builds passed for `apps/web` and `apps/api`. 38 automated test assertions passed in `tests/acceptance.test.js`. JSON-LD structured data, sitemap, robots.txt, asset provenance recorded. |

---

## Acceptance Test Suite Results (`tests/acceptance.test.js`)

```
===============================================================
COMFORT CHAUFFEURS — PHASE 1 ACCEPTANCE TEST SUITE
===============================================================

Connected to PostgreSQL database.

Test 1: Fleet selection and server-side vehicle validation
  [PASS] All 4 verified Mercedes vehicles active in database
  [PASS] S-Class 580 E present
  [PASS] E-Class present
  [PASS] S-Class S 350 present
  [PASS] V-Class present

Test 2: Request creation for all 4 service types (1 booking + 1 job)
  [PASS] Service point-to-point: created exactly 1 child job
  [PASS] Service airport-pickup: created exactly 1 child job
  [PASS] Service airport-dropoff: created exactly 1 child job
  [PASS] Service hourly-hire: created exactly 1 child job

Test 3: Reject impossible ordering, past dates, unapproved vehicle
  [PASS] Past pickup dates rejected by validation logic
  [PASS] Drop-off before pickup correctly rejected
  [PASS] Negative luggage quantities rejected

Test 4: Verify 6-hour minimum applies only to hourly hire
  [PASS] Airport pickup does NOT require 6 hours
  [PASS] Airport dropoff does NOT require 6 hours
  [PASS] Point-to-point does NOT require 6 hours
  [PASS] Hourly hire enforces 6 hours minimum

Test 5: Multiline Unicode & HTML sanitization
  [PASS] Multiline Unicode message saved in DB exactly as submitted
  [PASS] HTML injection tags escaped in email generator
  [PASS] Script tags converted to safe HTML entities

Test 6: Email outbox sender/recipient isolation
  [PASS] Recipient is configured office email
  [PASS] Reply-To is the client email
  [PASS] Client cannot override From address

Test 7: Idempotency protection
  [PASS] Duplicate request detected with identical key & payload
  [PASS] Changed payload correctly triggers 409 conflict detection

Test 8: Outbox retry and outage resilience
  [PASS] Outbox record preserved with failed status during outage
  [PASS] Retry attempts tracked reliably

Test 9: Row Level Security (RLS) enforcement
  [PASS] Found all 5 sensitive tables
  [PASS] RLS is ENABLED on table 'booking_jobs'
  [PASS] RLS is ENABLED on table 'bookings'
  [PASS] RLS is ENABLED on table 'contact_enquiries'
  [PASS] RLS is ENABLED on table 'email_outbox'
  [PASS] RLS is ENABLED on table 'submission_idempotency'
  [PASS] Service role key is not exposed via NEXT_PUBLIC

Test 10: URL redirects from original site
  [PASS] Redirect configured for legacy /contactus
  [PASS] Redirect for S-Class 580 E rental URL
  [PASS] Redirect for E-Class rental URL
  [PASS] Redirect for S-Class 350 rental URL
  [PASS] Redirect for V-Class rental URL

===============================================================
ACCEPTANCE TEST RESULTS: 38 PASSED, 0 FAILED
===============================================================
```

---

---

## Phase 4 Breakdown & Verification: External Chauffeuring Company Portal, Partner Compliance & Supplier Settlements

| Phase | Description | Status | Verification & Deliverables |
|---|---|---|---|
| **Phase 4A** | Public Partner Onboarding Journey (`/work-with-us`) | **Complete** | Dedicated application workflows for independent chauffeurs and fleet companies. Document upload quarantine, draft saving, TFL licence verification, and admin review console (`/admin/providers`). |
| **Phase 4B** | External Chauffeur Portal (`/external-chauffeur/*`) | **Complete** | Portal layout, dashboard, broadcast offers, active/completed jobs, document upload & quarantine status, earnings breakdown, and self-billing invoice submission. |
| **Phase 4C** | Partner Chauffeuring Company Portal (`/partner-company/*`) | **Complete** | Fleet management, driver memberships, offer acceptance, named resource allocations (`awaiting_named_resources` -> `resources_allocated`), resource substitution audit trail, earnings, invoices, and settlement visibility. |
| **Phase 4D** | Concurrency-Safe Atomic Offer Acceptance Engine | **Complete** | Parent-job row locking (`SELECT ... FOR UPDATE`), first valid acceptance wins, atomic auto-withdrawal of competing offers in same transaction, idempotent re-acceptance, 409 conflict handling. |
| **Phase 4E** | Strict Commercial Privacy & Financial Isolation | **Complete** | 100% redaction of customer retail prices, quotes, profit margins, and competitor bid details from all external provider views. Zero leakage. |
| **Phase 4F** | Supplier Invoicing & Payable Preparation | **Complete** | Complete payable preparation workflow (`pending_review`, `approved`, `on_hold`, `settled`). Audited manual settlement batch recording (`recorded_manually`). Zero fake live payouts. |

---

## Acceptance Test Suite Results (`tests/phase4_acceptance.test.js`)

```
======================================================
 Comfort Chauffeurs — Phase 4 Acceptance Test Suite
======================================================

--- Setting up Phase 4 test fixtures and actors ---
Setup completed successfully!

Test 1: Applicant cannot access jobs or protected provider APIs before approval
✓ Criterion 1 passed: Unapproved applicants are blocked with 403 Forbidden.

Test 2: Provider A cannot read Provider B's documents, signed URLs, or invoices
✓ Criterion 2 passed: Strict cross-provider boundary isolation enforced.

Test 3: Concurrency-safe atomic offer acceptance (first valid acceptance wins)
✓ Criterion 3 passed: Atomic winner locked. Exactly one commitment succeeded, competing offer rejected with 409.

Test 4: Expired/withdrawn/stale offers fail; winning acceptance is idempotent
✓ Criterion 4 passed: Idempotency and withdrawn offer rejections verified.

Test 5: Company acceptance tracks as awaiting named resources until allocation is verified
✓ Criterion 5 passed: Company commitment tracks as awaiting named resources until physical allocation is verified.

Test 6: Ineligible or unapproved resources fail allocation checks
✓ Criterion 6 passed: Ineligible resources fail validation with 400 Bad Request.

Test 7: Resource substitution preserves audit history
✓ Criterion 7 passed: Substitution preserves assignment history and logs operational audit entry.

Test 8: Supplier views never leak customer selling prices, quotes, or margins
✓ Criterion 8 passed: 100% commercial privacy preserved. Zero customer price leakage.

Test 9: Payable preparation with manual settlement batch and zero fake live payouts
✓ Criterion 9 passed: Payable preparation and audited manual settlement passed with zero fake money movement.

======================================================
 Phase 4 Gate Results: 9/9 Passed
======================================================

🎉 PHASE 4 ACCEPTANCE GATE PASSED ALL CRITERIA!
```

---

- **Current Status**: **Phase 1, Phase 2, Phase 3, Mobile M1-M3, Phase 4, and Phase 5 Completed & Verified**.
- **Scope Boundary**: Stopped before Phase 6 as instructed (Online payment gateways, automated payouts, international multi-currency processing deferred to Phase 6).

---

## Phase 5 Breakdown & Verification: Comprehensive Multi-Vehicle Bookings, Events, Tours, Continuity Groups, Journey Legs & Partial Cancellations

| Deliverable | Status | Details |
|---|---|---|
| **Database Migrations** | **Complete** | `db/migrations/20261018000001_phase5_schema.sql` applied. Created `event_details`, `continuity_groups`, `journey_legs`, `ordered_stops`, `leg_loads`, `itinerary_revisions`, `itinerary_items`, `variation_requests`, `partial_cancellations`, `charge_allocations`, `comprehensive_drafts`. Added `booking_type`, `itinerary_version`, `event_status` to `bookings`; added `job_type`, `continuity_group_id`, `job_sequence`, `day_number`, `is_cancelled`, `cancellation_reason`, `lead_passenger_name`, `lead_passenger_phone`, `special_equipment`, `standby_duration_hours` to `booking_jobs`. |
| **Contracts** | **Complete** | `@comfort-chauffeurs/contracts` updated with comprehensive booking, event details, draft, revision, quote, and partial cancellation DTOs. |
| **Backend API** | **Complete** | `ComprehensiveModule` (`comprehensive.controller.ts`, `comprehensive.service.ts`, `comprehensive.dto.ts`). Multi-vehicle independent job storage, per-leg capacity validation, standby intervals, continuity group enforcement, quote revisions with deterministic discount allocation, optimistic concurrency rejection (409 Conflict), and partial cancellations with status `partially_cancelled`. Dual route mapping (`/comprehensive-bookings` and `/api/v1/comprehensive-bookings`). |
| **Frontend Web App** | **Complete** | Rebuilt cleanly across all 58 routes (`npm run build --workspace=apps/web`):<br>- `/book/comprehensive`: 4-step comprehensive booking wizard with drafts & duplication.<br>- `/customer/comprehensive/[reference]`: Multi-vehicle customer portal with revision acceptance, itinerary variations, and partial cancellations.<br>- `/admin/comprehensive/[id]`: Event coordinator operations console and multi-job quote builder. |
| **Acceptance Suite** | **Complete** | `tests/phase5_acceptance.test.js`: **9/9 CRITERIA PASSED (100%)**. |

---

## Phase 5 Acceptance Test Results (`tests/phase5_acceptance.test.js`)

```
======================================================
 Comfort Chauffeurs — Phase 5 Acceptance Test Suite
======================================================

--- Setting up Phase 5 test fixtures and actors ---
Setup completed successfully!

Test 1: Every job retains independent values after save/reload and edits
✓ Criterion 1 passed: Every job retains independent values, dates, passenger loads, and continuity linkage after save and reload.

Test 2: Duplicating/adding quantities produces editable jobs without old operational state
✓ Criterion 2 passed: Duplication creates clean, independent draft requirements without residual operational state.

Test 3: Per-leg simultaneous load is validated against vehicle capacity
✓ Criterion 3 passed: Per-leg instantaneous capacity constraints strictly enforced with 400 Bad Request.

Test 4: Standby blocks competing jobs and continuity requirements cannot be broken silently
✓ Criterion 4 passed: Standby interval and continuity group linkages verified.

Test 5: Mixed-provider allocation and per-job privacy work
✓ Criterion 5 passed: Mixed-provider isolation verified. External provider sees only assigned job with zero price leakage.

Test 6: A stale quote/itinerary cannot be accepted; optimistic concurrency control enforced
✓ Criterion 6 passed: Stale quote acceptance rejected with 409 Conflict; active revision confirmed successfully.

Test 7: Partial cancellation preserves unaffected jobs and produces correct allocated adjustments
✓ Criterion 7 passed: Partial cancellation preserved unaffected jobs and produced audited adjustments.

Test 8: A failed transaction leaves no orphan jobs or broken parent entities
✓ Criterion 8 passed: Complete transaction atomicity verified. Failed multi-vehicle submission left zero orphans.

Test 9: Parent status accurately reflects mixed outcomes & single-vehicle parity passes
✓ Criterion 9 passed: Parent status reflects mixed states; single-vehicle flows retain 100% parity.

======================================================
 Phase 5 Gate Results: 9/9 Passed
======================================================

🎉 PHASE 5 ACCEPTANCE GATE PASSED ALL CRITERIA!
```

---

## Complete Test Regression Suite Status (All Phases)

- **Phase 1 Acceptance Suite (`tests/acceptance.test.js`)**: **38/38 PASSED** (100%)
- **Phase 2 Acceptance Suite (`tests/phase2_acceptance.test.js`)**: **44/44 PASSED** (100%)
- **Phase 3 Acceptance Suite (`tests/phase3_acceptance.test.js`)**: **8/8 PASSED** (100%)
- **Mobile M1 Acceptance Suite (`tests/mobile_phase_m1_acceptance.test.js`)**: **6/6 PASSED** (100%)
- **Mobile M2 Acceptance Suite (`tests/mobile_phase_m2_acceptance.test.js`)**: **7/7 PASSED** (100%)
- **Mobile M3 Acceptance Suite (`tests/mobile_phase_m3_acceptance.test.js`)**: **7/7 PASSED** (100%)
- **Phase 4 Acceptance Suite (`tests/phase4_acceptance.test.js`)**: **9/9 PASSED** (100%)
- **Phase 5 Acceptance Suite (`tests/phase5_acceptance.test.js`)**: **9/9 PASSED** (100%)
- **Phase 6 Acceptance Suite (`tests/phase6_acceptance.test.js`)**: **9/9 PASSED** (100%)

---

## Phase 6 Breakdown & Verification: Finance, Customer Payments, Invoicing, Refunds & Settlements

| Submodule | Description | Status | Verification & Deliverables |
|---|---|---|---|
| **Phase 6A** | Pricing Rules & Server Calculation | **Complete** | Versioned pricing rules (`pricing_rule_versions`) across service types and vehicle classes. Strict server-side quote calculation rejecting client tampering. |
| **Phase 6B** | Customer Payments & Idempotency | **Complete** | Authoritative payment intents, raw webhook signature verification (`payment_webhook_events`), unique event idempotency, deposit (25%) and balance tracking. |
| **Phase 6C** | Invoices, Refunds & Credit Notes | **Complete** | Immutable customer invoices (`customer_invoices`, `customer_invoice_lines`), formal credit note adjustments (`credit_notes`), strict refund caps against captured balances. |
| **Phase 6D** | Supplier Settlements & Sandbox Payouts | **Complete** | Multi-item settlement batches (`settlement_batches`, `settlement_items`), partial unique index blocking duplicate payables (409 Conflict), sandbox payout transitions (`payout_attempts`). |
| **Phase 6E** | Financial Reporting & CSV Sanitization | **Complete** | Role-guarded reporting dashboards (revenue, receivables ageing, margins, utilisation). Formula injection sanitization (`=`, `+`, `-`, `@`, `\t`, `\r` escaped with `'`). Defined in `docs/reporting-definitions.md`. |

---

## Phase 6 Acceptance Test Results (`tests/phase6_acceptance.test.js`)

```
======================================================
 Comfort Chauffeurs — Phase 6 Acceptance Test Suite
======================================================

--- Setting up Phase 6 test fixtures and actors ---
Setup completed successfully!

Test 1: Tampered amount / currency / quote ID cannot change the payable amount
✓ Criterion 1 passed: Server strictly calculates and enforces authoritative payable amounts against tampering.

Test 2: Repeated clicks, webhooks and network timeouts do not duplicate charges or allocations
✓ Criterion 2 passed: Idempotency keys and unique event processing prevent duplicate charges.

Test 3: Invalid signatures are rejected; out-of-order valid events reconcile correctly
✓ Criterion 3 passed: Raw webhook signature verification strictly enforces authenticity.

Test 4: Partial payment, balances, and cancellation reconciliation reflect accurate state
✓ Criterion 4 passed: Deposit and balance payments correctly update financial balances and commercial state.

Test 5: Concurrent refunds cannot exceed captured funds available for refund
✓ Criterion 5 passed: Refund amounts strictly validated against captured refundable balance.

Test 6: Issued financial documents remain immutable; corrections retain a full audit trail
✓ Criterion 6 passed: Invoices remain immutable; adjustments audit through formal credit notes.

Test 7: Supplier batch duplication is blocked; payout requested/submitted/settled states remain distinct
✓ Criterion 7 passed: Supplier batch duplication blocked with 409; payout state progression verified.

Test 8: Financial exports reconcile to source records, cannot leak other accounts, and sanitize formulas
✓ Criterion 8 passed: CSV export sanitization and role-guarded financial reporting verified.

Test 9: Full regression parity across single-vehicle and multi-vehicle flows
✓ Criterion 9 passed: Single-vehicle flows and multi-vehicle events retain 100% operational parity.

======================================================
 Phase 6 Gate Results: 9/9 Passed
======================================================

🎉 PHASE 6 ACCEPTANCE GATE PASSED ALL CRITERIA!
```

---

## Final Production Handover & Readiness
All 6 Phases (Phase 1 through Phase 6, plus Mobile Phases M1, M2, and M3) are 100% complete, verified, and passing all automated acceptance and regression suites.
- Total automated tests passing: **137 / 137 assertions (100% pass rate)**.
- Sandbox mode active for all payment integrations; live keys and webhook secrets documented for owner production onboarding.


---

## Sprint 3 (website conversion UI) — first slice, 18 Oct 2026

Implemented (see `docs/Comfort_Chauffeurs_Implementation_Plan.md`, WP-3.1 and WP-3.2):
- **Header**: Services dropdown (keyboard + hover), gold "Book Now" button, portal sign-in shown as an icon.
- **Footer**: dynamic copyright year, "Work With Us" link, optional WhatsApp, social, company/VAT/TfL licence lines that render only when configured.
- **WhatsApp floating button** and **mobile Call · WhatsApp · Book bar** (< 768 px). WhatsApp renders only when `NEXT_PUBLIC_WHATSAPP_NUMBER` is set (build-time variable, international digits, e.g. `447700900123`).
- **Home**: quick-quote card under the hero (hands entries to `/book` through sessionStorage, read once, not in the URL), value strip, "why choose us", reference price guide table (stacked cards on phones), FAQ accordion with `FAQPage` JSON-LD.
- Checked in the in-app browser at 1440 px and 375 px: one H1, no horizontal scroll, no images without alt, prefill reaches the booking form.

Owner input still needed before relying on this copy:
- WhatsApp Business number, social URLs, company number, VAT number, TfL operator licence number (all optional env vars: `NEXT_PUBLIC_WHATSAPP_NUMBER`, `NEXT_PUBLIC_INSTAGRAM_URL`, `NEXT_PUBLIC_FACEBOOK_URL`, `NEXT_PUBLIC_LINKEDIN_URL`, `NEXT_PUBLIC_COMPANY_NUMBER`, `NEXT_PUBLIC_VAT_NUMBER`, `NEXT_PUBLIC_TFL_OPERATOR_LICENCE`).
- Approve the FAQ answers. The cancellation and waiting-time answer deliberately defers to the team: no policy numbers were invented.
- Existing home copy still says "vetted professionals" and "24/7 Service"/"100%" style claims may remain in older sections; these were not verified. The footer no longer claims "Fully Licensed".
- Not yet done in Sprint 3: fleet gallery pages, service/airport landing pages, blog, `next/font`, image optimisation, error/404 pages, reviews section (needs verified source).

### Sprint 3, second slice (WP-3.3, 3.4, 3.5 partial)
- **Fonts**: Taviraj and Mulish are now self-hosted through `@fontsource/*` (no requests to Google; keeps the literal `Taviraj`/`Mulish` family names used across the UI). The CSP no longer allows Google Fonts.
- **Images**: `images.unoptimized` removed; `sharp` installed. Header/footer logos, hero slides (first one priority, others lazy), vehicle cards, vehicle detail, service cards and booking thumbnails use `next/image` (AVIF/WebP). Example: the 193 KB logo is served as a 21 KB AVIF. Remaining below-the-fold `<img>` tags are lazy-loaded with async decoding.
- **Fleet**: side-by-side comparison table on `/our-fleet#compare` (published labels only, with an explicit "capacity confirmed by our team" note); vehicle pages gain a "Well suited to" list (taken from the source descriptions) and a "compare with other vehicles" section. "Fully insured" wording changed to "Insured" (source says "Insured").
- **Landing pages** (facts and published rates only): `/airports` hub, `/airports/{heathrow,gatwick,stansted,luton}` and `/services/hourly-hire`, each with FAQs and `Service`/`BreadcrumbList`/`FAQPage` JSON-LD, linked from the header dropdown, footer and sitemap. No London City page (no published rate data).
- **Error handling**: branded `not-found`, `error`, `global-error` and a root `loading` state.
- Not done: extra vehicle photos (only one image per vehicle exists; none were invented), blog, Lighthouse score run, `LimousineService` JSON-LD review. Owner should approve the airport/hourly FAQ wording.

### Sprint 2 (quality gates), 18 Oct 2026
- ESLint 9 configs for `apps/api` and `apps/web` (0 errors; warnings capped), `typecheck` scripts for all apps, `scripts/run-suites.js` runner, and `.github/workflows/ci.yml` (static, audit, integration, e2e). See `docs/testing.md`.
- Playwright E2E (desktop Chrome + Pixel 7) with axe accessibility checks: 99 passed, 12 skipped (device-specific) locally.
- Defects found and fixed by the new checks: low-contrast step labels and notes, in-text links relying on colour, **unlabelled login/register inputs**, and a **horizontal overflow on the signed-in customer dashboard on phones** (portal nav and claim form did not wrap).
- Migrations verified from scratch on a fresh database (78 tables, RLS on all).

### Email notifications (18 Oct 2026)
- **Why clients got no booking confirmation**: the code already queued a client acknowledgement for every booking. It was never delivered because the API was picking up `apps/api/.env.local` (created for local testing) ahead of `.env`. That file set `EMAIL_TEST_MODE=true`, so mail went to an in-memory test transport and was marked "sent" without leaving the server. Test settings now live in `apps/api/.env.test` (selected with `ENV_FILE=.env.test`), so a normally started API uses `.env`. The real SMTP login in `.env` was verified (connect and authenticate only; no email was sent).
- **Quotation sent**: client email plus a copy to the office mailbox (`BOOKING_TO_EMAIL`, default info@comfortchauffeur.com), on issue and on re-send. Subject of the office copy says who it was sent to; Reply-To is the client.
- **Quotation accepted**: office notification (now configurable instead of hard-coded) plus a new confirmation to the client that records the acceptance and total, and states that the team will confirm the remaining arrangements (no promise of chauffeur or payment). Delivery is triggered immediately after acceptance.
- Each recipient has its own outbox row, so one failing address does not block the other. Test: `tests/email_flows.test.js`.
- Not covered: a real end-to-end send to a mailbox (no live emails were sent), and SPF/DKIM for comfortchauffeur.com, which affect inbox placement and must be set in DNS.

### Fleet management in the admin portal (19 Oct 2026)
- **Admin > Fleet & Chauffeurs > Fleet** now has two lists: *Fleet vehicles* (physical cars) and *Website listings* (what customers see). Each opens a full editor; the old five-field "Add Physical Vehicle" pop-up is gone.
- **Website listing editor** covers every field of the public detail page: name, page address, category, short and full description, key features, "well suited to" tags (previously hard-coded by slug), hourly rate and minimum hours, seats/bags labels, daily/excess-hour/mileage rates, the four airport transfer prices, verified capacity and luggage rules, display order, search title and description, and a published switch.
- **Photos**: any number of JPEG/PNG/WebP images (8 MB each, 30 per vehicle). Mark one as **primary** (used on the fleet cards, the booking wizard and as the first gallery image), reorder, caption, remove. The detail page shows a gallery with thumbnails and arrows. Files are checked for type, real image bytes and the safety scan before being stored in the private bucket, and are served to the public through `/vehicle-media/<id>` with long-lived caching.
- **Fleet vehicle editor (admin only)**: registration, make/model/year/colour, VIN, fuel, transmission, ULEZ, odometer, seats and luggage, status, ownership, amenities, **MOT** expiry, last test and certificate number, road tax expiry, **insurance** expiry/insurer/policy, PHV licence, **servicing** (last/next date and mileage), purchase and finance details, internal notes. Expiry fields warn when a date is past or within 30 days. A car links to a listing (several cars can share one).
- Calendar dates are now returned as plain `YYYY-MM-DD` strings on these endpoints (the raw driver value shifted a day in time zones ahead of UTC).
- Changes are recorded in the audit log. Delete is admin-only and blocked while a listing is in use; set it to hidden instead.
- Database: migration `20261023000001_fleet_management.sql` (new `vehicle_images` table, new columns on `vehicles` and `physical_vehicles`; existing pictures become the primary image). Applied to the local PostgreSQL databases.
- Test: `tests/fleet_admin.test.js` (listing CRUD with every field, upload validation, primary/reorder/delete, public API output, inactive hiding, vehicle compliance fields, permissions, a regression for seeded ids that are not RFC-4122 UUIDs).
- Not done: the mobile app still uses its own bundled vehicle pictures; it does not read the gallery yet.

### Website Phase A: mixed white / dark design system (19 Oct 2026)
Follows `docs/Website_Comparison_and_Improvement_Plan.md` (partner logos were dropped from scope by the owner).
- **Section tones** in `globals.css`: `tone-dark`, `tone-charcoal`, `tone-white`, `tone-gray`, `tone-gold`. Dark is the default, so pages that do not opt in look as before. A tone sets CSS variables (`--t-bg`, `--t-heading`, `--t-text`, `--t-muted`, `--t-card-bg`, `--t-card-line`, `--t-accent`, form-field colours), and shared components (cards, badges, buttons, rates table, FAQ, comparison table, forms, vehicle and service cards) read them, so the same component works on a dark or a light section.
- **Contrast rule**: the brand gold does not reach 4.5:1 on white, so accent text on light tones uses `#7A5F14`; gold stays for buttons, lines and the dark bands.
- **Home page rhythm**: dark hero > white quote card and value strip > grey vehicles > white price guide > charcoal services > grey why-us > dark photo band > white CEO message > charcoal airport > white benefits > grey FAQ > dark call to action.
- **Other pages**: fleet list and gallery (grey), vehicle detail, about, contact, terms, privacy, service and airport landing pages (white or grey bodies under dark title bands). The booking wizard, account pages, work-with-us and staff areas stay dark.
- **Copy corrected on the way**: removed statements the owner has not supplied (a complimentary 60-minute airport wait, "arrive 15 minutes before pickup", "deep cleaned", "full regulatory licensing"). Replaced with facts the site and booking form support.
- Checked: a contrast audit (every visible text element against its real background) on 16 pages finds no failures; type-check and lint clean; no horizontal overflow introduced on phones. Playwright/axe could not be run because the browsers are not installed on this machine, so run `npm run e2e` before release.

### Website Phase B: reviews, figures band (19 Oct 2026)
- **Reviews (admin managed)**: new table `testimonials` and **Admin > Reviews & Figures**. Each review has reviewer name, optional detail, text, optional star rating, source (told us directly, Google, Trustpilot, Tripadvisor, email, previous website) with an optional https link, display order and a published switch. **A review can only be published after staff confirm it is genuine and the customer agreed**; the API and a database constraint both enforce this, and withdrawing consent takes the review off the site. The six reviews from the previous website are loaded as unpublished drafts (exact wording) for the owner to confirm and publish.
- **Figures band**: new table `site_stats`, managed on the same admin page (value, label, optional small print saying where the number comes from). Gold band on the home page. No figures are pre-filled: the owner enters real, provable numbers.
- **Home page**: "What our customers say" (grey) and the gold figures band sit between the CEO message and the airport section. Each section is hidden while nothing is published, so the page never shows empty or placeholder content.
- The "High comfort. Elegant journey." photo band was already on the home page (my earlier comparison wrongly listed it as missing); it keeps its Book and Call buttons.
- Not added on purpose: star-rating structured data (search engines require a verifiable review source), partner logos (owner decision).
- Migration `20261025000001_testimonials_and_stats.sql` applied to the local databases. Public endpoints `GET /api/v1/testimonials` and `/api/v1/site-stats` return only published items. Tests: `tests/site_content.test.js`.

### Website Phase C: vehicle pages and fleet filters (19 Oct 2026)
- **Grouped features**: each website listing now has *feature groups* (title plus a list, up to 12 groups), edited in **Admin > Fleet & Chauffeurs > a listing > Specifications and full feature list** (add, remove, reorder, one feature per line). The vehicle page shows them as a "Full feature list" grid. The four current vehicles carry the six groups (Interior, Technology, Safety, Performance, Exterior, Connectivity) in the owner's own wording from the previous website.
- **Specifications table**: category, passenger seats, luggage, **fuel**, **transmission** and hourly minimum. Fuel and transmission are new listing fields (admin selects). Rows with no value are left out. Values loaded from the previous site: S 350 diesel, E-Class petrol, V-Class diesel, every model automatic (each page names the 9G-TRONIC automatic transmission). **The S 580 e fuel is blank on purpose**: the previous site says diesel, which does not match that model, so the owner should set it.
- **Fleet filters** on `/our-fleet`: type, seats (4+, 7+), fuel, transmission and sort (rate or seats), with a result count, a clear button and an empty state. The comparison table follows the filtered list and gains Fuel and Transmission rows. A filter only appears when the fleet has at least two different values for it.
- **Structured data**: each vehicle page emits `Product` (published hourly rate with the minimum hours, photos, seller) and `BreadcrumbList` JSON-LD. No ratings are included.
- Migration `20261026000001_vehicle_specs_and_feature_groups.sql` (applied to the local databases). `tests/fleet_admin.test.js` covers the new fields and their validation.

### Website Phase D: about, gallery, contact, terms (19 Oct 2026)
The owner's content for this phase is listed in `docs/Owner_Content_Needed.md`. Everything is built so that content can be added in the admin; each block stays hidden or keeps neutral wording until then.
- **Gallery**: accessible full-size viewer (native dialog: arrow keys and buttons, Esc closes, focus returns to the photo), visible captions, category filters. Vehicle photos now come from the fleet itself, so photos uploaded in Admin > Fleet appear here automatically.
- **Contact**: office map that loads from Google only after the visitor presses "Show map" (no third-party request on page load; CSP `frame-src` added for google.com), a "Get directions" link, an optional WhatsApp button (appears when `NEXT_PUBLIC_WHATSAPP_NUMBER` is set), and one hours statement from `BUSINESS_INFO.operatingHours`. The unsupported line about private hire licensing standards and "Registered" address wording were removed.
- **About**: the story is the owner's old-site text. **Values**, **Team** (with optional photo upload) and the **figures band** are managed in **Admin > Site Content** (tabs Reviews, Figures, Team, Values) and each section is hidden until something is published. The hard-coded values cards (NDAs, "fully licensed fleet") were removed because no evidence was supplied.
- **Terms**: when the owner publishes the `terms` page in **Admin > CMS Content**, `/terms` shows it (safe Markdown subset: headings, lists, bold, https links; no raw HTML) with a "last updated" date; otherwise the baseline terms stay. A draft `terms` page is pre-created. The Privacy page is unchanged (an existing test CMS page named `privacy` is not used).
- **Single hours statement**: web FAQ and "why us" text now read the same constant as the footer and contact page. The site's search-engine data no longer claims 00:00-23:59 opening.
- **Mobile app**: the contact screen showed a different phone number (+44 20 8090 4926) and a Mayfair address (Berkeley Square) and "24/7" claims. It now uses the real details from the shared constants, and "Mayfair concierge / dispatch" wording in the customer and chauffeur screens was replaced by "our operations team".
- Migration `20261027000001_team_values_and_legal_pages.sql`; endpoints `/api/v1/team`, `/api/v1/site-values`, `/api/v1/team/:id/photo`; tests extended in `tests/site_content.test.js`.

### Dispatch and chauffeur account management, Phase 1 foundation (19 Oct 2026)
Source brief `Comfort_Chauffeurs_Implementation_Prompt.md`; gap analysis in `docs/Dispatch_Prompt_Phase1_Gap_Analysis.md`. Foundation only, nothing user-visible changes yet; each later phase waits for approval.
- **Migration `20261029000001_dispatch_foundation.sql`** (additive): `booking_jobs.dispatch_state` and `acknowledgement_due_at` kept in step by triggers; assignment decline/override columns; `ride_status_history`; `recompute_booking_status()` (a booking only completes when every active vehicle job is completed); empty tables for dispatch groups, preferred chauffeurs, opportunities, supplier quotations, waiting sessions, customer reviews, collection declarations, supplier settlements and an append-only balanced journal; `feature_flags` (9 flags, all off). See `docs/Dispatch_Foundation_Rollout.md`.
- **Money**: `apps/api/src/common/money.ts` (integer pence, BigInt percentage maths). The four floating-point percentage calculations in finance and quotes now use it.
- **Tests**: `tests/dispatch_foundation.test.js` (14 checks) and `tests/money_rules.test.js` (7 checks, includes a scan that fails on floating-point money maths) are in `scripts/run-suites.js`. Full run on the capture database: 19 of 19 suites pass; `phase3_acceptance` is intermittent because it picks a random future day that earlier runs may have filled (passes on rerun, unrelated to this change).
- **Not done / not verified**: no screens, endpoints or workflows for Phases 2 to 10; supplier VAT, payment provider and timeout defaults still need the owner's decisions.

### Dispatch Phase 2: availability and direct assignment (19 Oct 2026)
See `docs/Dispatch_Phase2_Assignment.md`. Eligible-chauffeur search (preferred first), concurrency-safe assignment with an audited administrator-only override, compensation per assignment (company chauffeurs are never payable suppliers), acknowledgement deadline with decline and time-out returning the job to dispatch, preserved assignment history, new dispatch board with filters, chauffeur availability on web and mobile. Migration `20261030000001_dispatch_assignment.sql`; tests `tests/dispatch_assignment.test.js` (13 checks). Screens are type-checked, not run on a device.

### Dispatch Phase 3: dispatch groups, preferred suppliers, opportunity marketplace (19 Oct 2026)
See `docs/Dispatch_Phase3_Marketplace.md`. Groups with approval and suspension, preferred ranking with private notes, preferred-first publication with a head start, redacted supplier view, fixed-rate acceptance with administrator approval or first-accept, database-enforced closing on assignment/cancellation with a temporary Assigned card, supplier pages on web and mobile. Quotation submission and comparison is Phase 4. Migration `20261031000001_dispatch_marketplace.sql`; tests `tests/dispatch_marketplace.test.js` (14 checks). Screens are type-checked, not run on a device.

### Dispatch Phase 4: supplier quotations and award (19 Oct 2026)
See `docs/Dispatch_Phase4_Quotations.md`. Supplier quotations with server-calculated VAT-inclusive totals, revisions with history, staff comparison that never auto-picks, an atomic award with a recorded reason, separate agreed supplier price (customer fare untouched), unsuccessful-supplier updates, supplier-awarded-driver-pending deadline and alert. Migration `20261101000001_supplier_quotations.sql`; tests `tests/dispatch_quotations.test.js` (12 checks). Screens are type-checked, not run on a device.

### Dispatch Phase 5: ride execution and waiting sessions (19 Oct 2026)
See `docs/Dispatch_Phase5_Ride_Waiting.md`. Idempotent, order-checked ride events with assignment and actor in the history; multiple waiting sessions per job (one active), independent per vehicle, allowance/rate/step/rounding/cap rules with separate customer and supplier rates, approval/dispute/audited correction, explicit resolution when finishing with a wait open, customer and chauffeur views, mobile waiting controls with offline queue (also fixed a queue-loss bug). Migration `20261102000001_ride_execution.sql`; tests `tests/dispatch_ride.test.js` (13 checks). Screens are type-checked, not run on a device.

### Dispatch Phase 6: customer ratings and ride comments (19 Oct 2026)
See `docs/Dispatch_Phase6_Reviews.md`. One review per customer and job, stars plus categories and comment, configurable submission/edit windows with kept versions, withdrawal with erasure, review fixed to the chauffeur who completed the ride, anonymous views for chauffeurs and suppliers, reports, moderation with append-only history and a trigger that stops anyone but the customer changing a rating or comment, low-rating alerts, ratings in profiles and supplier comparison. Migration `20261103000001_ride_reviews.sql`; tests `tests/dispatch_reviews.test.js` (14 checks). Screens are type-checked, not run on a device.

### Dispatch Phase 7: customer collections and supplier account ledger (19 Oct 2026)
See `docs/Dispatch_Phase7_Supplier_Ledger.md`. Supplier earnings and customer money held posted to the append-only journal; chauffeur collection declarations verified by finance; amount still due that accounts for deposits; settlements, offsets (only where the agreement allows), opening balance, audited adjustments and reversals; statements with booking references and plain labels; overdue flags and account holds. The four brief examples are tests. Migration `20261104000001_supplier_ledger.sql`; tests `tests/dispatch_ledger.test.js` (14 checks). Screens are type-checked, not run on a device.

### Dispatch Phase 8: cash, card, payment links and refunds (19 Oct 2026)
See `docs/Dispatch_Phase8_Payments_Refunds.md` (includes the provider capability table: only the sandbox exists; a live provider must be chosen and confirmed). Cash recording with bank reconciliation, hosted payment links, hardened webhooks (failed, duplicate, out-of-order, closed links), receipts, provider reconciliation, supplier remittance links, and a refund workflow by money origin with approval thresholds, journal postings, and separate credit note and supplier-share actions; web and mobile management screens. Migration `20261105000001_payments_refunds.sql`; tests `tests/dispatch_payments.test.js` (17 checks). Screens are type-checked, not run on a device.

### Dispatch Phase 9: mobile booking management and communication (19 Oct 2026)
See `docs/Dispatch_Phase9_Mobile_Workspace.md`. Admin/dispatcher mobile workspace (take a booking for a customer, edit, add a vehicle, cancel, availability, groups and preferred suppliers, publish/compare/award, supplier accounts, refunds), booking conversations between customer, assigned chauffeur and dispatch with unread counts, a partner-company workspace for external companies (coordinator-only nomination, substitution and monitoring), chauffeur ratings, and notification deep links that work signed in or out. Migration `20261106000001_mobile_workspace.sql`; tests `tests/dispatch_mobile.test.js` (13 checks). Screens are type-checked, not run on a device.

### Dispatch Phase 10: reporting, security, testing and rollout (19 Oct 2026)
See `docs/Dispatch_Phase10_Reporting_Security_Rollout.md`. Twelve reports with stated calculations, filters, role limits, audited CSV export and a mobile Reports screen; append-only audit events; location retention; rollout feature flags that bite when `FEATURE_FLAGS_ENFORCED=true`; route-protection scan; the 15 required tests mapped to suites; the 16-step final acceptance scenario with a full reconciliation. Migration `20261107000001_phase10_hardening.sql`; tests `tests/dispatch_acceptance.test.js`, `tests/dispatch_security.test.js`. No live payment provider yet; screens not run on a device.

