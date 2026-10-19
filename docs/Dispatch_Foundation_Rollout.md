# Dispatch foundation (Phase 1): rollout, rollback and permissions

## Migration
`db/migrations/20261029000001_dispatch_foundation.sql`, applied with `node scripts/migrate-all.js --env=<file>` (`--check` lists it as pending until applied). It is additive: no column is dropped or renamed. It was applied to both test databases; no booking status changed during the backfill.

| Change | Backfill | Rollback / recovery |
|---|---|---|
| `booking_jobs.dispatch_state`, `acknowledgement_due_at`, triggers `sync_job_dispatch_state`, `sync_dispatch_state_from_offers` | Derived from assigned chauffeur/vehicle and pending offers | Drop the two triggers, then the two columns. Old fields are untouched. |
| `assignments` decline and override columns | none (null) | Drop the columns. |
| `ride_status_history` + trigger on `service_events` | Rebuilt from `service_events` using LAG | Drop trigger and table; `service_events` stays the source. |
| `recompute_booking_status()` + trigger on `booking_jobs` | Ran once; `requested` is never promoted | Drop trigger and function. |
| Dispatch groups, preferred chauffeurs, opportunities, recipients, quotations, revisions, waiting rules and sessions, reviews, moderation, collection declarations, supplier settlements and allocations | Empty | Drop the tables (no data yet). Once a later phase writes to them, export first. |
| `journal_entries`, `journal_postings` | Empty; no opening balances are invented | Append-only by trigger: corrections are reversal entries, never edits. Before any entry exists the tables may be dropped. |
| `feature_flags` | 9 flags, all off | Leave in place; switch off to disable a phase. |

## Feature flags
`dispatch.direct_assignment_v2`, `dispatch.external_marketplace`, `dispatch.supplier_quotations`, `ride.waiting_sessions`, `reviews.customer_ratings`, `finance.supplier_ledger`, `finance.payment_links`, `finance.refund_workflow`, `mobile.manager_workspace`. Each later phase must check its flag; none is on.

## Existing data
Existing `offers` keep working and will be treated as fixed-rate opportunities in Phase 3. Existing settlement tables stay for history; the journal becomes the balance source going forward with a reconciliation report. Confirm the real database before running the migration there.

## Permission matrix (current roles, enforced by `JwtAuthGuard` + `RolesGuard`)
| Action | admin | operations | customer_support | finance | company_chauffeur | external_chauffeur | partner_company_coordinator | customer |
|---|---|---|---|---|---|---|---|---|
| Dispatch, assign, reassign jobs | yes | yes | read | no | no | no | no | no |
| View customer prices and margins | yes | yes | yes | yes | no | no | no | own prices only |
| Supplier prices, settlements, ledger | yes | no | no | yes | no | own only | own company only | no |
| Provider administration | yes | yes | no | no | no | no | own company only | no |
| Run own assigned jobs | yes | yes | no | no | yes | yes | company drivers | no |
| Manage dispatch groups / approve suppliers / publish and award opportunities | yes | yes (groups: create is admin only) | no | no | no | no | no | no |
| See and accept published opportunities (redacted) | no | no | no | no | no | own supplier account | own supplier account | no |
| Verify collections, post settlements/adjustments, place holds | yes | no | no | yes | no | no | no | no |
| Opening balance, offset terms, account rules | yes | no | no | no | no | no | no | no |
| Create refunds (web and mobile) | yes (direct) | yes, as a request (a second person approves) | no | yes (direct up to the limit) | no | no | no | no |
| Record cash, reconcile, create payment links | yes | links only | links only | yes | no | no | no | no |
| Override a schedule conflict (audited, reason required) | yes | no | no | no | no | no | no | no |
| Change own availability / decline an assignment | no | no | no | no | yes | yes | no | no |
| Take, edit, add a vehicle to or cancel a booking on the phone | yes | yes (customer_support may only create) | create only | no | no | no | no | no |
| Message the customer or chauffeur about a job (booking conversation) | yes | yes | yes | no | assigned jobs | assigned jobs | no (never before assignment) | own assigned jobs |
| Nominate driver and vehicle, substitute, monitor jobs for a company | no | no | no | no | no | no (freelancers have no company management) | yes, own company, coordinator role only | no |
| Rate a completed ride | no | no | no | no | no | no | no | own rides |

Boundaries covered by `tests/dispatch_foundation.test.js`: customers cannot reach dispatch, supplier finance or provider administration; a company chauffeur cannot use staff dispatch, finance or provider endpoints; customer-facing responses never contain supplier prices, margins or settlement data. Cross-supplier isolation for the new tables is tested when those endpoints exist (Phases 3 and 4).

## Affected screens (later phases)
Web admin dispatch, booking detail, supplier comparison, finance, partner portal, customer booking detail. Mobile admin Dispatch and Booking, chauffeur Jobs, external chauffeur and partner screens, customer trip review.
