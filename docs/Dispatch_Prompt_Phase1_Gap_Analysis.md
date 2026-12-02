# Dispatch and chauffeur account management: Phase 1 gap analysis and foundation plan

Source brief: `Comfort_Chauffeurs_Implementation_Prompt.md`. Verified against the repository and the local database (79 tables, migrations up to `20261028000001`). The brief says to stop for approval after each phase, so this document covers Phase 1 only; nothing in it has been built yet.

## 1. Verified stack

Next.js 15 web, NestJS 10 API, React Native Expo 57 mobile app, plain PostgreSQL (local; Supabase was removed), custom JWT auth, nodemailer outbox, Expo push (new), Stripe-style payment tables. Money is stored as integer pence everywhere reviewed. Pickup timezone is already stored per job (`booking_jobs.local_timezone`).

## 2. Roles: already present

| Brief role | Existing role (`role_memberships.role`) |
|---|---|
| Admin or owner | `admin` |
| Booking manager or dispatcher | `operations` (also `customer_support`) |
| Finance staff | `finance` |
| Company chauffeur | `company_chauffeur` |
| External freelance chauffeur | `external_chauffeur` |
| External chauffeur company | `partner_company_coordinator` (provider type company) |
| Customer | `customer` |

Supplier account (`providers`) is already separate from the driver (`chauffeurs` / `provider_resource_links`). Company-boundary checks exist on the partner-company endpoints. Phase 1 will document the matrix and add tests for cross-supplier access.

## 3. Entity-by-entity map

| Brief requirement | What exists | Gap |
|---|---|---|
| Booking jobs (one per vehicle) | `booking_jobs` with its own chauffeur, vehicle, provider, continuity group, legs. Single and comprehensive bookings both create jobs. | Parent booking status is not yet derived from all jobs (to verify and fix). |
| Dispatch state | `booking_jobs.assigned_status` (`unassigned`, `assigned`), `provider_commitment_status` | Missing states: `offered_externally`, `reassignment_required`. |
| Ride execution state | `service_events` (event log) + `booking_jobs.service_status` | Needs an enforced transition table and `acknowledged`/`en_route`/`arrived`/`passenger_onboard`/`in_progress`; no per-transition reason/location rules. |
| External opportunity | `offers` (job, provider, fixed `supplier_fee_pence`, status, expiry, `offer_events`) | Fixed-rate only. No opportunity entity separate from per-supplier offers, no request-for-quotation or target price, no audience/eligibility, no deadline model, no privacy-redacted view, no first-accept-wins flag, no recently-awarded card. |
| Supplier quotations and revisions | none (`quote_versions` are CUSTOMER quotations and must stay separate) | New tables for supplier quotations and revisions. |
| Dispatch groups, preferred suppliers | `provider_coverage` (areas and capabilities) only | New: groups, memberships, approval/suspension, preference order and private notes, invitation window. |
| Availability | `shifts`, `leave_requests`, `resource_blocks`, `resource_reservations` (with buffers, concurrency-safe) | Availability by interval and buffers exists for company chauffeurs. Missing for external suppliers and for service areas, plus a single "eligible chauffeurs" query that also checks document expiry and capacity. |
| Assignment and history | `assignments`, `assignment_history`, row locking in `assignJob` | Add acknowledgement deadline, decline/timeout to `reassignment_required`, audited conflict override. |
| Waiting sessions | none | New `waiting_sessions` plus per-job charge rules (customer and supplier). |
| Customer reviews | `completion_reviews` is an internal operational check, not a customer rating | New customer review tables. |
| Customer charges/payments | `customer_invoices`, `payment_transactions`, `payment_allocations`, `payment_webhook_events`, `payment_attempts` | Partial payments across collectors (company vs supplier-held) not modelled. |
| Supplier earnings | `payable_allocations`, `supplier_invoices`, `settlement_batches/items`, `disputes` | No append-only journal; balances are derived from mutable rows. |
| Collection declarations | none | New table and finance verification workflow. |
| Refunds | `refund_requests`, `refunds`, `financial_adjustments` | Need provider-origin handling (card vs cash vs supplier-held) and supplier adjustment separation. |
| Financial journal | none | New append-only, balanced journal. |
| Audit | `audit_events` | Extend coverage (assignment overrides, price changes, ledger). |
| Customer notifications and push | `user_notifications`, Expo push, email outbox | Add event types for the new workflows. |

## 4. Proposed Phase 1 foundation (to be approved)

Additive migration only. No existing column is dropped or renamed; no financial balances are invented.

1. **Dispatch and ride states.** Add check constraints and new columns for dispatch state (`unassigned`, `offered_externally`, `assigned`, `reassignment_required`) alongside the current fields, backfilled from existing values. Add a `ride_status_history` table (job, assignment, from, to, actor, time, optional location, reason) fed from `service_events`, and a documented transition table.
2. **Parent booking status derivation.** One function that computes the booking status from its jobs, used by every writer (completing one vehicle must not complete the booking). Backfill check against current data.
3. **New tables (empty, with indexes and RLS):** `dispatch_groups`, `dispatch_group_members`, `preferred_suppliers`, `opportunities`, `opportunity_recipients`, `supplier_quotations`, `supplier_quotation_revisions`, `waiting_sessions`, `waiting_charge_rules`, `customer_reviews`, `review_moderation_events`, `collection_declarations`, `supplier_settlements`, `settlement_allocations`, `journal_entries`, `journal_postings` (append-only, enforced by triggers that block update and delete).
4. **Money and time rules in code.** A small shared money helper (integer pence only) and a test that fails on floating-point arithmetic in financial code; confirm UTC storage with per-job local timezone display across the DST changes.
5. **Permission matrix and tests.** A written matrix (role by action) and automated tests for the Phase 1 boundaries: supplier isolation, customer cannot see supplier prices or margins, freelance cannot use company management.
6. **Affected screens (planned for later phases).** Web: admin dispatch, booking detail, supplier comparison, finance (ledger, settlements, refunds), partner portal (opportunities, quotations, statements), customer booking detail (reviews, charges breakdown). Mobile: admin Dispatch and Booking screens (already live), chauffeur Jobs (acknowledge, waiting, collection), external-chauffeur and partner-company screens (opportunities, quotations, statements), customer trip screen (review).
7. **Rollout.** Migration works on the existing data (checked on a copy first), rollback notes per table, feature flags for each later phase.

## 5. Decisions I need from you before building

1. Approve the additive Phase 1 migration above (including append-only ledger tables now, with no balances).
2. Dispatch state: add the new states as a new column (safer, recommended) or extend the existing `assigned_status`.
3. Acknowledgement timeout default (suggest 30 minutes) and recently-awarded card duration (brief proposes 5 minutes).
4. Payment provider: confirm which provider you intend for hosted payment links and supplier remittances (the brief warns not to assume checkout supports payouts); Phase 8 depends on this.
5. Supplier VAT: are your suppliers VAT-registered, so quotations must show VAT breakdown?

## 6. Risks found

- The earlier dispatch lists in the capture database show many jobs without chauffeurs (test data), which is fine, but confirm the live database has real data before backfilling.
- Existing `offers` rows must keep working: they will be treated as fixed-rate opportunities by a compatibility view, not rewritten.
- Settlement tables exist with mutable rows. They stay for history; the new journal becomes the source of truth for balances going forward, with a reconciliation report (no opening balances are invented).
