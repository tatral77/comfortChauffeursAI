# Dispatch Phase 8: cash, card, payment links and refunds

Migration `db/migrations/20261105000001_payments_refunds.sql` (additive, re-runnable). Apply with
`node scripts/migrate-all.js --env=apps/api/.env --from=20261105000001 --no-seed`.

## Payment provider: what exists and what is NOT assumed
The only provider in the system is the **sandbox adapter** (`finance/sandbox-payment.adapter.ts`): Stripe-shaped, refuses to start in production, and simulates intents, refunds and signed webhooks. **No live provider is connected.** The brief asks to confirm that the chosen provider supports the intended flows; none has been chosen, so this phase builds everything that does not depend on that choice and keeps the provider behind one adapter. Before go-live, choose a provider and confirm each row:

| Flow | How it works here | Needed from a real provider |
|---|---|---|
| Customer card payment | Intent per attempt, signed webhook marks it paid | Hosted checkout or hosted fields (no raw card data on our servers) |
| Hosted payment link | Our own link record and page (`/pay/<token>`), amount fixed, expiry, one active attempt | Their payment-link product, or a checkout session created per link |
| Refund to card | Refund against the original transaction; pending, succeeded or failed; later `refund.updated` | Refund API and refund webhooks |
| Supplier remittance by card | The **supplier pays the company** through the same hosted link (an incoming payment only) | Ordinary checkout is enough |
| Company paying a supplier | Recorded by finance as a bank transfer (Phase 7). **No automatic payout.** | Split payments, marketplace payouts or Connect-style onboarding are NOT assumed; confirm separately |
| Signature verification | HMAC over the raw body with a timestamp tolerance (`STRIPE_WEBHOOK_SECRET`) | The same scheme, or an adapter for theirs |

## What was added
- **Cash recorded by the company** (`POST /admin/payments/cash`): same tables as a card payment (totals, per-vehicle allocation, receipt number `RCT-YYYY-n`, emailed receipt), limited to what is unpaid, idempotent. **Reconciliation**: each cash receipt stays "recorded" until finance marks it banked with the paying-in reference; the screen shows the unbanked total.
- **Hosted payment links** (`POST /admin/payments/links`, one-time unguessable token): the amount (partial allowed, never above what is unpaid, rechecked when the customer starts), expiry (default 72 hours, maximum 14 days), cancel with a reason, idempotency key. The public page shows only the amount and purpose. **Returning from checkout never marks anything paid**; only the provider's signed webhook does (a test proves it).
- **Webhook reliability**: the signature is required; the same event twice, or a second event for an intent already paid, changes nothing; `payment_intent.payment_failed` and `.canceled` update the attempt and link (a late "failed" never undoes a success; a retry after "failed" can still succeed); money that arrives on an already expired or cancelled link is recorded and flagged for review (`payment_transactions.needs_review`, shown under Reconciliation). Allocation across vehicles now always adds up exactly, in whole pence.
- **Receipts**: every payment gets a receipt number; customers see payments, receipts and refunds on their booking (`GET /customer/bookings/:reference/payments`).
- **Reconciliation** (`POST /admin/payments/reconcile`): paste the provider's records; matched, different, unknown to us and missing at the provider are listed, and each run is stored.
- **Supplier remittance link**: a pending "supplier pays company" settlement can have a link; when the provider confirms, the settlement completes and the ledger posts once.

## Refunds
Created on the web (Payments and Refunds) and in the mobile management app (More > Refunds). Staff choose the booking, optionally the vehicle/job, and **the original payment**:

| Original money | How it goes back |
|---|---|
| Company card payment | Through the original provider transaction. `pending` stays pending (booking unchanged) until the provider confirms; `failed` is shown as failed, posts nothing and does not use up the refundable amount |
| Cash received by the company | An authorised cash refund with **evidence required**, recorded without calling any card API. The old card-only route refuses cash |
| Money still held by a supplier (verified collection) | Either the supplier returns it to the customer, or the company pays the customer. Both wait for staff to confirm with evidence |

- **Limits**: never more than remains on that payment (amounts held by other open requests count). A partial refund leaves the booking "part refunded"; only a total equal to what was paid makes it "refunded".
- **Approval thresholds** (`business_settings.refunds`, default £50): an administrator may refund directly; finance directly up to the limit; above it, or any operations request, waits for someone else (an administrator above the limit). Rejections keep their reason.
- **Journal**: a successful refund posts a balanced entry (the company refund outflow, or the supplier handing customer money back); failed or pending ones post nothing. The customer is told (email and in-app) only once it has really succeeded.
- **Three separate actions, never interchangeable**: the customer refund; a **customer invoice credit note** (`POST /admin/refunds/:id/credit-note`: a document that moves no money, once, never above the invoice); a **supplier earning adjustment** (`POST /admin/refunds/:id/supplier-share`: none, partial or full with a written reason, decided once, applied only when the refund succeeded, reducing the supplier's earnings and never the customer's refund). Supplier liability is never assumed.

## Also fixed on the way
Single-vehicle bookings could not start a card payment (the quote total column name was wrong), and a partial payment marked a booking fully paid when no itinerary revision existed.

## Rollback
Drop the new columns on `payment_transactions`, `payment_attempts`, `refund_requests` and `refunds`, the tables `payment_links`, `cash_receipts` and `payment_reconciliations`, the sequence `receipt_number_seq`, and the settings `refunds` and `payment_links`. Restore NOT NULL on `refund_requests.transaction_id` only if no supplier-held refund exists.

## Not verified here
Screens are type-checked only. There is no real provider, so real card flows, provider-hosted pages and live webhooks are untested. Stored cards are never charged automatically.
