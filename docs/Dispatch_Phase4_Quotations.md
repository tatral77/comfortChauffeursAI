# Dispatch Phase 4: supplier quotations and the award workflow

Migration `db/migrations/20261101000001_supplier_quotations.sql` (additive). Apply with
`node scripts/migrate-all.js --env=apps/api/.env --from=20261101000001 --no-seed`.

## Supplier side (web: Available Jobs; mobile: Available tab)
For request-for-quotation and target-price jobs a supplier can send a quotation: price **before VAT in pounds** (stored as whole pence), VAT status (registered or not), proposed vehicle (must be one of its approved, in-date vehicles that fit the group), proposed driver if known, availability confirmation (required), waiting time included, miles or hours included, extra-charge conditions, notes and an optional "valid until".
- **One comparable total.** The server adds 20% VAT in whole pence for a VAT-registered supplier and nothing otherwise; staff always compare the VAT-inclusive total. A supplier cannot type its own VAT figure, so different VAT treatments cannot make quotes misleading.
- **Revisions and withdrawal** until award. Every submission is a numbered revision with a full snapshot (`supplier_quotation_revisions`); withdrawing and re-quoting continues the numbering. A supplier sees only its own quotation and history.
- The proposed vehicle and driver must be free (no overlapping booking or block, with the usual buffers), checked when quoting and again at award.
- Nothing can be sent after the job is awarded, withdrawn or past its deadline (409), including from a stale screen.

## Staff side (Admin > Supplier Marketplace > Opportunities)
`GET /admin/opportunities/:id/comparison` and the comparison table show, per quotation: VAT-inclusive total (and net, VAT note, difference from a target price), vehicle suitability (seats, bags, group fit), availability confirmed and calendar clash check, preferred status and order, customer rating and review count, completed, cancelled and declined/missed job counts, conditions, expiry. It flags the lowest total but **never selects it**; there is no "recommended" field.

## Award (`POST /admin/opportunities/:id/approve`)
One transaction, with the job and opportunity rows locked: the job is still unassigned and open; the quotation is active and not expired; the supplier is still eligible and the proposed vehicle still approved; vehicle and driver are free; the winning quotation becomes **accepted**; the job gets `assigned_provider_id`, **`agreed_supplier_price_pence` and `agreed_terms`** (price, VAT, conditions, revision); the opportunity closes and the other quotations become **rejected** (history kept, via the Phase 3 trigger); a payable allocation is created as `pending_review` (a commitment, not an earned or paid amount); notifications go out after commit.
- A **reason of at least 5 characters is required** for priced quotations and is stored with the quotation and the audit event, so it can be explained later. Two administrators awarding different quotations at once: one wins, the other gets 409, and there is a single payable allocation.
- **The customer fare is never changed.** The supplier price lives in its own fields; a test compares the customer quote rows before and after.
- Unsuccessful suppliers get "Quotation not selected" with no winner and no price. The winner gets "Job awarded to you".

## Supplier awarded, driver pending
A company awarded a job with no named driver is `awaiting_named_resources` with `booking_jobs.nomination_due_at` (default 4 hours before pickup, at least 30 minutes after the award; `business_settings.dispatch.nominationMinutesBeforePickup`). The dispatch board shows "driver pending, due ...". When the deadline passes (checked every minute, or `POST /admin/opportunities/sweep`) staff get a task `driver_nomination_overdue` and a notification once, and the company gets a reminder. Naming the driver uses the existing partner-company allocate screen.

## Rollback
Drop `booking_jobs.agreed_supplier_price_pence`, `agreed_terms`, `nomination_due_at`, `nomination_alerted_at`, the index `idx_booking_jobs_nomination` and the setting `nominationMinutesBeforePickup`. Quotation rows stay in the Phase 1 tables.

## Not in this phase
Reviews feeding the rating column arrive in Phase 6 (the comparison shows "no reviews" until then). Mobile approval for managers is Phase 9. Screens are type-checked, not run on a device.
