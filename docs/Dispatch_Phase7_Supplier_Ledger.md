# Dispatch Phase 7: customer collections and the supplier account ledger

Migration `db/migrations/20261104000001_supplier_ledger.sql` (additive, re-runnable). Apply with
`node scripts/migrate-all.js --env=apps/api/.env --from=20261104000001 --no-seed`.

## How money is kept apart
Nothing here is a single editable balance. Every figure is calculated from the **append-only journal** built in Phase 1 (balanced postings, no update or delete, one reversal per entry). The supplier has two accounts:
- `supplier_earnings_payable`: what Comfort Chauffeurs owes the supplier (agreed price on completed jobs, approved waiting compensation, opening credit).
- `supplier_funds_owed`: customer money the supplier collected on the company's behalf and has not handed over.

**Net position = earnings payable minus customer money held.** Positive is labelled **Company owes supplier**, negative **Supplier owes company**, zero **Settled**. Every screen and the API explain the figure in words and show both sides. Customer invoices, customer payments and refunds stay in their own finance tables (not merged into the supplier balance); a supplier-held collection is recorded against the supplier and never as a company payment-provider transaction, including a customer paying on the chauffeur's own card machine.

## The four examples (all in `tests/dispatch_ledger.test.js`)
1. £300 cash to the chauffeur, £220 earned: collected £300, earned £220, **supplier owes £80**.
2. Customer pays the company by card, £220 earned: **company owes £220**; the chauffeur cannot declare anything ("paid in full").
3. Supplier owes £80, later job earns £150: after an authorised £80 offset the company owes £70, paid with a £70 payment; both bookings keep allocation links on the settlements.
4. £75 deposit already paid, £225 collected, £220 earned: **supplier owes £5**. The chauffeur is told "Collect £225.00. The customer has already paid £75.00 to Comfort Chauffeurs", and a declaration above £225 is refused.

## Workflow
- **Declaration** (`POST /collections/jobs/:jobId`, mobile My Jobs > "Customer paid me directly"): amount, method (cash, own card machine, bank transfer, other), date, receipt number, unique event id. Allowed for the job's assigned chauffeur or the winning supplier's members, never above what is still due. **A declaration is not a bank receipt**: nothing enters the journal until finance **verifies** it (reject, dispute and reverse are also available, each with a reason).
- **Earnings** are posted when a supplier job is completed (automatic, best effort) or by finance (`POST /admin/finance/jobs/:jobId/recognise-earnings`). Only what is not already posted is posted; if the agreed price or an approved waiting compensation later changes, a difference entry is added. Unapproved waiting is not earned.
- **Settlements** (`POST /admin/finance/suppliers/:id/settlements`): ask the supplier to send money (pending request, notification), record money received, record a payment to the supplier, or an **offset**. Allocations tie each amount to bookings (checked to belong to that supplier and to add up; offsets need an "owed" side and an "earned" side that match). Money received cannot exceed what the supplier holds; a payment cannot exceed what is owed. Offsets are refused unless the administrator has recorded that the supplier agreement permits them.
- **Opening balance**: one authorised administrator entry per supplier. **Manual adjustments** need finance or admin, a reason of at least 5 characters, and are audited. Corrections of any entry are **reversals** (one per entry, a reversal cannot be reversed).
- **Idempotency.** Every posting has a unique key: repeating a verification, a settlement, an earnings run or an adjustment returns the first result and writes nothing, also for two simultaneous requests.
- **Statement** (`GET /admin/finance/suppliers/:id/statement`, and the supplier's own `GET /supplier/account`): date, booking reference, description, change, running position in words.
- **Overdue and holds.** Customer money held longer than `overdueDays` (default 14, oldest first) is flagged; a hold is placed manually, or by rule (overdue, or more than `holdLimitPence`) when the administrator switches `autoHold` on (otherwise finance is only alerted). A held supplier is not eligible for new opportunities or quotations until the hold is released with a reason; hold history is kept. A daily check runs unless `SUPPLIER_ACCOUNT_SWEEPER=false`.
- Disputed collections are shown separately and are **not** in the balance until verified.

## Roles
Administrators and finance read and operate the ledger. Operations, customers and chauffeurs cannot. Opening balance, offset terms and the account rules are administrator-only. A supplier sees only its own account.

## Rollback
Drop the new columns (`collection_declarations.receipt_reference/journal_entry_id/declared_by`, `settlement_allocations.side`, `supplier_settlements.journal_entry_id/due_at/completed_by/payment_link_url`, `providers.offset_permitted`), the table `supplier_account_holds` and the setting `supplier_accounts`. The journal is append-only: before any entry exists the tables can be dropped, afterwards post reversals instead.

## Not in this phase / not verified
Payment links to suppliers and card payments for remittances are Phase 8 (`payment_link_url` is reserved). Company-employed chauffeurs' cash is not tracked here. Screens are type-checked only.
