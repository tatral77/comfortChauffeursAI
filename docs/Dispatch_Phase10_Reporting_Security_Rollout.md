# Dispatch Phase 10: reporting, security, testing and rollout

Migration `db/migrations/20261107000001_phase10_hardening.sql` (additive, re-runnable). Apply with
`node scripts/migrate-all.js --env=apps/api/.env --from=20261107000001 --no-seed`.
It makes `audit_events` append-only (a trigger refuses UPDATE and DELETE) and creates the `privacy` setting.
Rollback: `DROP TRIGGER trg_audit_events_append_only ON audit_events; DROP FUNCTION audit_events_append_only();`.

## Reports (`GET /admin/reports`, `/admin/reports/:name?from&to&providerId&chauffeurId&format=csv`)
Every report returns its own `definition`, so a number can be explained. Money is integer pence; CSV shows pounds. A CSV neutralises cells that
start with `= + - @` so a spreadsheet never runs them. Every view and export is written to the audit log with its filters.

| Report | Who | Calculation |
|---|---|---|
| `unassigned` | admin, operations | Future journeys, not cancelled, with no chauffeur or needing reassignment; flags pickup within 24 hours and overdue acknowledgement |
| `quotation-comparison` | admin, operations | Per opportunity: quotes received (VAT-inclusive), lowest, highest, average, awarded price and supplier. Filter by supplier |
| `chauffeur-utilisation` | admin, operations | Journeys assigned and completed per company chauffeur, booked hours (drop-off minus pickup) |
| `completion` | admin, operations | By pickup month: completed / all journeys, cancelled / all journeys, no-shows |
| `waiting` | admin, operations | Closed waiting sessions: billable minutes, customer charge (waived sessions count zero), supplier pay |
| `ratings` | admin, operations | Published reviews only: count, average, low ratings, comments per chauffeur |
| `collections` | admin, finance | Customer money by holder (company or supplier) and method; supplier collections count in balances only once verified |
| `supplier-balances` | admin, finance | From the journal: company owes supplier, supplier owes company, net position in words |
| `overdue-remittances` | admin, finance | Pending "supplier pays company" requests past their due date |
| `settlements` | admin, finance | Every settlement, newest first, with completed total |
| `refunds` | admin, finance | Every refund attempt by method and status; only succeeded refunds are totalled |
| `margin` | admin, finance | Revenue = accepted customer quotation less VAT. Supplier cost = net `supplier_cost` journal postings for the booking. Margin = revenue - supplier cost. Company-chauffeur driver pay is NOT deducted; waiting charges and refunds are reported separately |

Operations never receive money reports (403). Customers and chauffeurs receive 403 on every one; anonymous callers 401. Mobile: More > Reports (period filter and CSV share).

## Security and audit
- **Route protection**: a test scans every controller; any route without sign-in outside a short public list (site content, auth, hosted payment pages, webhooks, health) fails the build.
- **Roles**: admin endpoints are tested to refuse anonymous (401), customers and chauffeurs (403). Supplier isolation is tested for jobs, collections, accounts, opportunities, quotation prices, and the booking conversation (a losing bidder gets 404).
- **Audit coverage** (all present in the event log and checked by a test): assignment and reassignment, override, opportunity award, quotation revisions, ride status corrections, waiting rule and sessions changes, ledger adjustments and reversals, settlements, every refund step, report exports, feature flag changes, location erasure. Audit rows are now append-only in the database.
- **Customer and supplier price secrecy**: customers cannot open comparison or quotation endpoints; a supplier's view contains no competitor price (tested with real numbers).
- **Location**: only a chauffeur's position at a ride status change is stored. No customer location is collected. Positions are never returned by customer, supplier or chauffeur-facing responses (tested). They are erased after `business_settings.privacy.locationRetentionDays` (default 30) by a daily job, or by an administrator on demand (`POST /admin/reports/privacy/retention/run`); the status event stays, the audit records the erasure.
- **Retention of other data**: review erasure on withdrawal (Phase 6), driver conversations close after the configured hours (Phase 9). A formal schedule for bookings, invoices and audit (legal minimums) still needs a decision from the business; nothing is deleted automatically beyond the above.

## Required tests (15) and the final scenario
| # | Required test | Where |
|---|---|---|
| 1 | Two admins assign the same job | `dispatch_assignment`: two administrators cannot assign the same job at the same time |
| 2 | Two suppliers accept the same fixed-rate offer | `dispatch_marketplace`: first-accept awards the first, a simultaneous second loses |
| 3 | Awarding an expired or withdrawn quotation | `dispatch_quotations`: an expired quotation cannot be awarded; withdrawn, expired, cancelled cannot be accepted |
| 4 | Vehicle or chauffeur schedule conflicts | `dispatch_assignment`: clash blocked, audited admin override only |
| 5 | Multi-vehicle booking, different suppliers | `dispatch_acceptance` steps 1-6 (company chauffeur on one vehicle, awarded supplier on the other) |
| 6 | Multiple waiting sessions, different vehicle rates | `dispatch_ride` and `dispatch_acceptance` step 9-10 (vehicle 1 at £30/h, vehicle 2 at £60/h) |
| 7 | Duplicate offline waiting events | `dispatch_ride`: duplicates and double taps never create a second session or charge |
| 8 | Partial payments collected by different parties | `dispatch_acceptance` step 11 (company deposit, supplier collects the rest) and `dispatch_ledger` example 4 |
| 9 | Supplier offsets across bookings | `dispatch_ledger` example 3 and `dispatch_acceptance` step 13 |
| 10 | Full and partial refunds | `dispatch_payments` (card, cash, supplier-held) and `dispatch_acceptance` step 14 |
| 11 | Duplicate and out-of-order payment webhooks | `dispatch_payments`: duplicates and replays change nothing; failed, retried and out-of-order events |
| 12 | Customer review permissions | `dispatch_reviews` |
| 13 | Cross-supplier data access | `dispatch_marketplace`, `dispatch_ledger`, `dispatch_acceptance` boundaries step, `dispatch_mobile` |
| 14 | Reassignment after a chauffeur declines | `dispatch_assignment`: declining returns the job to dispatch; reassignment keeps history |
| 15 | Awarded opportunities leave available jobs | `dispatch_marketplace`, `dispatch_acceptance` step 6-7 |

`tests/dispatch_acceptance.test.js` runs the 16-step final scenario through the API (two vehicles; direct assignment; RFQ to a group; three quotes; award; opportunity closes; temporary card expires; ride statuses by two chauffeurs; two waits; waiting review; customer pays the external chauffeur; supplier owes the company; offset against a later booking; partial refund; rating; reconciliation that checks every journal entry balances, booking totals equal the transactions behind them, the supplier account equals the report built from the journal, and earnings equal the awarded prices). `tests/dispatch_security.test.js` covers route protection, report access and exports, retention, audit and feature flags.

Observation recorded by the acceptance test: when an administrator names a chauffeur directly on a job already awarded to a supplier, the job's supplier is cleared. Suppliers should name their own driver through their nomination screen, not through staff assignment.

## Rollout
1. **Back up**, then run migrations in order from the first not yet applied (`node scripts/migrate-all.js --env=<file> --from=<prefix> --no-seed`; without `--from` it replays old files). Each phase file lists its own rollback in its document; nothing is destructive.
2. **Payment credentials**: only the sandbox adapter exists and it refuses to start in production. Choose a provider and confirm the capability table in `Dispatch_Phase8_Payments_Refunds.md` before go-live. Use the provider's test keys until then.
3. **Feature flags** (`GET/PUT /admin/feature-flags`, administrators only, reason required, audited). Set `FEATURE_FLAGS_ENFORCED=true` in production to make them bite; with it unset (development, tests, the current database) nothing is blocked. Each flag guards its routes (marketplace, quotations, waiting, ratings, ledger, payment links, refunds, manager workspace). Suggested order: marketplace, quotations, waiting, ratings, ledger (after reconciling balances), payment links, refunds, manager workspace. Switching a flag off stops new use and keeps all data.
4. **Backfill**: existing offers, settlements and bookings are left as they are; dispatch state is derived from existing assignments by the Phase 1 migration. **No opening balance is invented.** Enter each supplier's opening balance through the audited opening-balance action (Phase 7, administrator), compare the supplier-balances report with the old records, and only then switch on `finance.supplier_ledger` and allow settlements.
5. **Reconciling imported balances before settlements**: run the supplier-balances report and the settlements report for each supplier, agree the net position in words with the supplier, then enable offsets (administrator records that the supplier agreement allows it).
6. **Privacy**: confirm `privacy.locationRetentionDays` (default 30) and that the daily retention job is not disabled (`RETENTION_SWEEPER` unset).
7. **Monitoring after launch**: unassigned and overdue report each morning; overdue remittances weekly; refund history and unbanked cash weekly; audit log exports reviewed monthly.

## Administrator configuration guide
Dispatch settings (acknowledgement minutes, buffers, how long suppliers see the Assigned card); waiting rules per job (free allowance, hourly rates, increments, rounding, approval); messaging (close hours, length, rate); refund thresholds; supplier account limits, overdue days, automatic holds; privacy retention. All changes by administrators, all audited.

## Chauffeur and supplier workflows (short)
- **Company chauffeur**: notification opens the job; acknowledge; en route, arrived, passenger on board, in progress, completed; start and end waiting from the job; message the customer and dispatch after assignment; declare any cash collected; see earnings and anonymous ratings.
- **Freelance (external) chauffeur**: sees redacted opportunities in their group, accepts a fixed rate or submits a quotation, runs awarded jobs the same way, declares customer money collected and sees what they owe or are owed in plain words, and the link to pay Comfort Chauffeurs.
- **Company coordinator**: the same, plus nominating drivers and vehicles, substituting, monitoring all company jobs and statements. Freelancers cannot do any of the company-management actions.

## Known gaps before go-live
- No live payment provider has been chosen or tested; payouts to suppliers are manual bank transfers recorded by finance.
- A provider coordinator can still link a chauffeur or vehicle record as approved without staff review.
- A written retention schedule for bookings, invoices and audit data is a business decision still needed.
- Mobile and web screens are type-checked and exercised through the API, not run on physical devices; real push needs an EAS project and credentials.
- Web admin screens for the new reports were not built; the same data is served by the API and the mobile app.
