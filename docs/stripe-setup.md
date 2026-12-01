# Taking card payments with Stripe

Customers can pay the fare, and charges added after a trip, by card (Visa, Mastercard, debit cards, and Apple Pay or Google Pay if you switch them on) on a secure Stripe page. Card details go from the customer's browser straight to Stripe; our servers never see them. A booking is marked paid only when Stripe's signed confirmation reaches our server.

Without Stripe keys the system runs a **pretend** payment provider for development. It refuses to start in production, so a live site cannot silently use it.

## What the customer sees

After the review step and submit, the confirmation screen (website and phone app) asks "How would you like to pay the fare?":

| Choice | What happens |
|---|---|
| **Pay by card now** | Opens the secure Stripe page: card form, with 3D Secure if the bank asks. The page waits for Stripe's confirmation and then shows "Payment received". |
| **Email me a payment link** | The same page is emailed. They can pay later or forward it to whoever is paying. One email per five minutes. |
| **I will pay cash** | The office is notified and the booking shows "The customer chose to pay in cash". When the cash is received, staff record it (Admin > Payments > cash), as before. |
| **Pay later** | Noted. They can use the payment link in their booking email or their customer account. |

Every booking also gets a payment link email automatically when it is made (valid 72 hours). The same page is used for amounts added after a trip.

## What you need to do

1. **Create a Stripe account** at stripe.com for the company and **activate** it (company details, directors, UK bank account for payouts). This takes the longest, often a few days. You can build and test in **test mode** before it is approved.
2. **Switch on the payment methods** in the Stripe Dashboard > Settings > Payment methods: Cards (Visa, Mastercard, debit) are on by default; turn on Apple Pay and Google Pay if wanted. Set the statement descriptor (what shows on the customer's card statement) under Settings > Public details.
3. **Get the keys** (Dashboard > Developers > API keys). In test mode they start `pk_test_` and `sk_test_`; in live mode `pk_live_` and `sk_live_`. Put them in the API settings (never in chat, never in the website code):

   | Setting | Value |
   |---|---|
   | `STRIPE_SECRET_KEY` | the secret key (`sk_...`) |
   | `STRIPE_PUBLISHABLE_KEY` | the publishable key (`pk_...`) |
   | `STRIPE_WEBHOOK_SECRET` | the signing secret of the webhook below (`whsec_...`) |
   | `WEB_BASE_URL` | the public website address, for example `https://comfortchauffeur.com` (used in emailed payment links) |

   The secret and publishable keys must both be test or both be live. On the live site the API refuses a test key unless `ALLOW_STRIPE_TEST_KEYS_IN_PRODUCTION=true` (use that only to try the live site with Stripe's test cards).
4. **Create the webhook** (Dashboard > Developers > Webhooks > Add endpoint):
   - Endpoint URL: `https://<your API address>/api/v1/finance/payments/webhooks`
   - Events to send: `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `charge.refund.updated` (and `refund.updated` if offered).
   - Copy the **signing secret** into `STRIPE_WEBHOOK_SECRET`. The API address must be public and HTTPS, so this needs the site hosted (for example on Railway). For testing on your own PC use the Stripe CLI: `stripe listen --forward-to localhost:4000/api/v1/finance/payments/webhooks`, which prints a temporary `whsec_` secret.
5. **Restart the API.** Check `/api/v1/health`: `"paymentProvider": "stripe-test"` (or `stripe-live`).
6. **Test in test mode** with Stripe's test cards (card 4242 4242 4242 4242, any future date, any CVC; 4000 0027 6000 3184 asks for 3D Secure; 4000 0000 0000 9995 is declined). Make a booking, pay it, check it shows Paid and a receipt, refund it from Admin > Payments, and try cash and the emailed link.
7. **Go live:** switch to the live keys and a live webhook secret, make one small real payment, and refund it.

## Money rules to decide

- Whether a booking counts as confirmed only after payment (today the office confirms bookings; payment status is shown separately).
- Cash: who may pay cash, and whether a deposit is needed. Cash is recorded by staff when received and banked with a bank reference.
- Refunds: made by staff in Admin > Payments. Card refunds go back through Stripe to the original card. Above £50 needs an administrator (existing rule).
- Surcharging card fees: usually not charged to customers; UK rules restrict it.

## Email

Payment links and receipts are sent by email. The mail server must be reachable from where the API runs. From a home PC it times out or resets; from a hosted server it normally works. Check this before going live.

## Notes for developers

- Provider code: `apps/api/src/finance/payment-adapter.ts` (the interface), `stripe-payment.adapter.ts` (Stripe), `sandbox-payment.adapter.ts` (pretend). `finance.module.ts` chooses Stripe when `STRIPE_SECRET_KEY` is set.
- Payments are created as Stripe PaymentIntents with automatic payment methods, so methods switched on in the Dashboard appear without code changes. The hosted page uses Stripe's Payment Element.
- The webhook verifies Stripe's signature over the raw body (5 minute tolerance) before anything is read.
- Card brand and last four digits are read from Stripe after payment (never stored from the browser).
- The website's Content-Security-Policy allows `js.stripe.com`, `api.stripe.com` and Stripe's frames (see `apps/web/next.config.mjs`).
- Supplier payouts are bank transfers recorded by the office; Stripe is used only for customer card payments and refunds.
- Tests: `tests/stripe_adapter.test.js` (adapter and signatures, no network), `tests/payment_choice.test.js` (the customer's choice and emails).
