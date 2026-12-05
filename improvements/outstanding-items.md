# Outstanding items: missing functionality and improvements still required

Kept so it can be read out when asked. Last updated 2026-10-25 (everything open from the system inventory is now listed here). Remove or tick an item when it is built.
Detail for each is in `docs/system-inventory.md` (section 6), `improvements/blocking-gaps-fix-plan.md`, `improvements/partner-collaboration-marketplace-plan.md` and `improvements/improvements-required-1.md`.

## Waiting for information from the owner

| # | Item | What is needed |
|---|---|---|
| 3 | Tell the customer when staff decide a change or cancellation request; approving a change should open the journey edit pre-filled | Email wording for: change approved, change rejected, cancellation approved (with fee), cancellation rejected; confirm in-app, push and email |
| 6 | Automatic cancellation fee schedule, pre-filled on the review and shown to the customer before they cancel | Fee bands by hours before pickup, what the percentage applies to, minimum fee, whether staff can change it |

## Blocking gaps still open (from the inventory)

| # | Item | Size | Decision or input needed |
|---|---|---|---|
| 7 | Real card payments (only a test adapter exists; refuses to run in production). Includes a "Pay now" button on single-booking pages | L | Stripe account and keys |
| 8 | Automatic pricing (calculator exists in the API but nothing uses it; waiting rates default to £0). Option A: "Suggest price" button for staff; option B: instant online estimates with a maps provider; plus a screen to edit pricing rules | M or L | Choose A or B; map provider for B |
| 9 | SMS (booking confirmed, chauffeur assigned, pickup reminder) | M | Provider, wording, consent policy |
| 10 | Staff user management screen (invite staff, assign roles, suspend, audited) | M | none |

Done already: web sign-up password rule, forgot/reset/verify-email pages, phone recovery sending the email, declining a quote keeps the booking open, customers see the chauffeur once accepted.

## Other gaps found in the inventory

Done 2026-10-25 (web): new booking, change/cancel journey, change and cancellation request review, Reports page, Settings screen with feature switches, Finance Console and Reports in the menu, customer profile edit / change password / data download / close account (web and phone), customer search on the staff Customers page, phone version text and dev gallery hidden in release builds. App-store badges already show "Coming soon" when the links are not set (not a gap).

Done 2026-10-25 (phone): customer event and multi-vehicle booking (plan, view quotation and accept, request a change, cancel journeys; shown in My Journeys); partner company Company tab with chauffeurs, fleet, invoices, settlements and documents (view).

Done 2026-10-25 (phone, uses `expo-document-picker`): vehicle document upload and replace, partner documents (freelance and company), My details with change requests and proof (freelance and company). Not tried on a real phone yet.

Done 2026-10-25 (phone): bank details and invoices (freelance and company), the Work with us application (create account, save draft, submit, follow status, upload documents).

- Phone screens still missing: Gallery, Journal, About, Terms, Privacy and the contact form.
- Phone staff app still lacks: event bookings, site and page content editing, fleet listings, partner detail and change-request review, payment links, cash, reconciliation, settings, account closure requests.
- No screen for staff to create invoices or credit notes; no staff screen for pricing rules.
- Roles `dispatcher`, `partner_company_finance`, `partner_company_driver`, `partner_applicant` have no (or incomplete) screens.
- Older typed-id settlement screens on the Finance Console sit beside the newer ledger.
- No return-journey booking option; "multi-day" exists as a dispatch filter only.
- Partner companies cannot add and document vehicles on the web (only link existing ones).
- Older direct "Job Offers" page has nothing known to feed it.
- No expense approval or reimbursement screen for chauffeur expenses; no payroll for company chauffeurs' fixed pay.
- Live location is collected but no customer live tracking exists; no flight tracking despite the page promising it.
- No chauffeur-edit screen (licence dates) on the web.
- Partners badge count missing in the staff menu.
- Supplier cancelling an awarded job has no dedicated flow; no-show billing is not automatic.
- Phone event booking form is shorter than the web one (no "copy to all vehicles", suitcase counts or flight numbers per vehicle).
- Web has no three-way journey chat with the chauffeur (phone only); company chauffeur web pages lack waiting sessions, offline use, navigation and ratings.
- Partner companies also cannot add and document vehicles from scratch on the phone.
- The Terms page says cancellation, waiting and flight-delay terms are "subject to final written confirmation"; no schedule exists in the system (see item 6).
- Pricing rules and chauffeur licence dates have no edit screen.

## To check before going live

- Try the new phone screens on a real phone: uploads, event booking, profile, partner screens, Work with us. They are type-checked and the server side is tested, but not run on a device.
- Feature switches only apply when `FEATURE_FLAGS_ENFORCED=true`; with enforcement on, the marketplace, waiting, ratings, supplier ledger, payment links and refunds stay unavailable until switched on in Settings.
- Background jobs (compliance checks, acknowledgement timeouts, opportunity expiry, supplier account checks, privacy retention) run inside the API process, and each new server needs the database migrations run.
- Set `NEXT_PUBLIC_IOS_APP_URL` and `NEXT_PUBLIC_ANDROID_APP_URL` when the apps are published, so the footer badges link to the stores.

## Larger project not started

- Partner collaboration marketplace: partner companies publishing their own jobs, partner-to-partner accounts and netting, calendars for all chauffeurs and admin, earnings by day, week, month and year, subscription plans with booking quotas. Plan: `improvements/partner-collaboration-marketplace-plan.md` (seven decisions still to answer).

## From earlier improvement lists

See `improvements/improvements-required-1.md` and `improvements/website-comparison-improvements.md` for items not marked as executed.

## Done 2026-12-06: external chauffeurs

- A freelance chauffeur names the approved vehicle they will drive on a job they won and then runs the ride (accept, on my way, arrived, on board, complete, passenger no-show) from the phone and web. Before this they could see awarded jobs but not drive them.
- A freelance chauffeur or company coordinator can hand an awarded job back before it starts, with a reason; it returns to staff for reassignment and their unapproved payable is removed.
- Expenses: freelancers and company chauffeurs claim on their own jobs only; staff approve, reject (with a reason) and mark reimbursed on Admin > Chauffeur Expenses; the chauffeur is notified.
- Still open for external chauffeurs: automatic no-show billing, live tracking for the customer, three-way journey chat on the web, paying settlements out automatically, a handed-back job does not yet count against the supplier's reliability record.
