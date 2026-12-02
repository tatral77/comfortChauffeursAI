# Dispatch Phase 3: dispatch groups, preferred suppliers and the opportunity marketplace

Migration `db/migrations/20261031000001_dispatch_marketplace.sql` (additive, re-runnable). Apply with
`node scripts/migrate-all.js --env=apps/api/.env --from=20261031000001 --no-seed`.

## What exists now
**Dispatch groups** (Admin > Supplier Marketplace > Groups and suppliers). A group is a vehicle type, make, model and/or service area. Six starting groups are seeded (Executive saloon, Luxury saloon, MPV, E-Class, S-Class, V-Class); administrators can add more. A supplier (freelance chauffeur or company) can be in several groups.
- "Find eligible suppliers" lists suppliers with an approved, in-date vehicle that fits the group, as **pending**. An administrator or dispatcher must approve them. Manual add, suspend (reason required) and remove are available. Suspending or removing clears preferred status.
- **Preferred suppliers** are ranked inside each group and can carry a private note that is never returned to suppliers. Preferred company chauffeurs per group are stored too (used to rank the internal eligible list from Phase 2).
- **Preference never bypasses eligibility.** Eligibility = active supplier account, no expired approved compliance document, approved in-date vehicle that fits the group (MOT, insurance, PHV), service-area coverage when the group has one. It is checked when approving, publishing and again when a supplier accepts.

**Publishing** (Dispatch > Publish to suppliers, or `POST /admin/jobs/:jobId/opportunities`). Modes: fixed rate, request for quotations, target price. Options: group (default = best fit), price in pence, deadline, preferred head start in minutes, acceptance method, who collects customer payment, public instructions. Rules: the job must be unassigned, not cancelled, in the future; one live opportunity per job; first-accept only for fixed rate; default is administrator approval.
- Preferred suppliers see it immediately; others after the head start. Each supplier is notified when it becomes visible (a minute-by-minute check, `OPPORTUNITY_SWEEPER=false` stops it).
- The job shows as **Offered externally** on the dispatch board.

**Privacy before award.** Suppliers get only `opportunities.public_summary`: booking type, vehicle, approximate pickup and destination areas (postcode district and area, public venues by name), time, duration, passengers and bags, staff-written instructions, price and deadline. Never the customer name, phone, email, exact address, booking reference, booking notes or the job id. The earlier fixed-fee offers (`offers`) also had full addresses in their terms snapshot; they now use the same approximate areas. The full job appears only under **My jobs** of the awarded supplier.

**Awarding.** Fixed rate: the supplier accepts; with administrator approval the acceptance waits (**Approve** in the marketplace page), with first-accept the first eligible supplier wins at once (job and opportunity rows are locked, so two simultaneous accepts give one winner and one 409). The winner's job gets `assigned_provider_id`, a payable allocation is created at the agreed price, and the commitment status follows the existing rules (company: awaiting named resources).

**Closing is enforced by the database.** A trigger ends the live opportunity whenever the job is assigned (direct assignment, supplier award, old-style offer acceptance) or cancelled, in the same transaction: other responses are marked rejected (history kept), the opportunity becomes `awarded`/`withdrawn`, and suppliers who had access get a temporary **Assigned** card (default 5 minutes, `business_settings.dispatch.awardedCardMinutes`). The card shows only the area, time and "This job has been assigned"; no price, winner or customer detail. A stale screen that still shows the job gets 409 "no longer available".

**Offline.** Accepting is never queued: the mobile app only sends it with a live connection and the server refuses anything after the award, so an offline phone cannot win a job later.

**Screens.** Web admin: Supplier Marketplace (opportunities with responses, approve/reject/withdraw; groups, members, preferred order, notes), publish dialog on Dispatch. Web suppliers: Available Jobs for company operators and freelance chauffeurs (refreshes every 20 s). Mobile suppliers: Available (live list, accept, recently assigned) and My jobs (real data; they were placeholder screens). Mobile admin: Dispatch marks jobs offered to suppliers.

## Not in this phase
Suppliers submitting, revising and withdrawing price **quotations**, the comparison table and the award with VAT and reasons are Phase 4. Request-for-quotation and target-price opportunities can already be published and are shown to suppliers, but cannot be answered yet (the screens say so). Mobile publishing and approval for managers is Phase 9.

## Rollback
Drop triggers `trg_close_opportunities`, `trg_opportunities_dispatch_state`, restore the previous `sync_job_dispatch_state` (assigned only from `assigned_status`), drop `opportunities.short_code`, `withdrawn_reason`, `opportunity_recipients.notified_at`, remove `awardedCardMinutes` from `business_settings.dispatch`, and delete the seeded groups if unused. Opportunities created while live must be exported first.

## Fixes made on the way
Saving dispatch settings used to drop settings it did not know about; it now merges. The Phase 1 consistency test accepts supplier-awarded jobs.

## Not verified here
Screens are type-checked only. Push delivery needs real devices and Expo credentials.
