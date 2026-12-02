# Plan: fix the blocking gaps from the system inventory

Source: section 6 of `docs/system-inventory.md`. Ordered by launch risk, then effort. Sizes: S under half a day, M 1 to 2 days, L more than 2 days.

## Order of work

| # | Gap | Fix | Size | Needs from you |
|---|---|---|---|---|
| 1 | Web sign-up accepts 8-character passwords, server needs 10 | Change the web register form to "min. 10 characters" with `minLength={10}`; show the server's message if it still fails. Same check on the "Work with us" form (already 10). Test: register with 9 and 10 characters. | S | none |
| 2 | Password reset cannot be completed; email links go to pages that do not exist | Web: add "Forgot password?" link on login, page `/auth/forgot-password` (email, always the same reply to avoid revealing accounts), page `/auth/reset-password?token=` (new password typed twice, 10+ characters, success then login), page `/auth/verify-email?token=` (confirms, then login). Phone: add the new-password screen reached from the email link (deep link `comfortchauffeurs://reset?token=`) or send the phone user to the web page. Add tests for token expiry (1 hour), reuse, wrong token. | M | choose: phone deep link, or send phone users to the web page (cheaper) |
| 3 | Customers not told when a change or cancellation request is decided; approving a change does not change the booking | On review, notify the customer (in-app, push, email `partner`-style template `request_decision`) with staff notes and, for cancellations, the fee. Make "approve change" open the journey edit with the requested details pre-filled (phone and web). | M | wording of the emails |
| 4 | Declining a quotation cancels the whole booking | Declining marks only the quote `declined`; the booking returns to `requested` so staff can re-quote; a separate "Cancel booking" stays. Customer text: "Decline and ask for a new quote" vs "Cancel booking". | S | confirm the behaviour you want |
| 5 | Customer pages never show the chauffeur | Return chauffeur first name, vehicle and registration (and phone only if you allow it) in the customer booking API once the chauffeur has accepted; show it on web and phone. | S | decide what customers may see (phone number yes/no) |
| 6 | No automatic cancellation fee schedule | Add a settings table: percentage by hours before pickup (for example over 48 hours free, 24 to 48 hours 50 %, under 24 hours 100 %); prefill the fee on the cancellation review; show the terms to the customer before they request. | M | the real fee rules |
| 7 | Real card payments not connected | Replace the sandbox adapter with Stripe: payment intents, hosted checkout for `/pay/[token]` and `/customer/payments`, signed webhook, refunds, failed-payment emails; keep the sandbox for tests. Add a "Pay now" button on single-booking pages. | L | Stripe account and live and test keys (you enter them in the server settings, not in code) |
| 8 | No automatic pricing | Decide whether to use it. Option A (small): add a staff "Suggest price" button in the quotation builder that calls the existing calculator (needs distance entered by staff). Option B (larger): add maps distance and show instant estimates to customers. Add a screen to edit pricing rules either way. | M (A) / L (B) | A or B; map provider for B |
| 9 | No SMS | Add an SMS adapter (for example Twilio) for: booking confirmed, chauffeur assigned, pickup reminder. Opt-in setting per customer. | M | provider account, wording, consent policy |
| 10 | No screen to create staff users or assign roles | Staff Desk "Users": invite by email (set-password link, reuses the reset flow from item 2), assign roles, suspend or reactivate, audited; administrator only. | M | none |

## Suggested sequence

1. Items 1 and 2 first (one release, no business decisions needed except the phone choice).
2. Items 4, 5 and 10 next (small, remove daily confusion and the need for database access).
3. Items 3 and 6 once you give the wording and fee rules.
4. Item 7 (payments) as its own project; items 8 and 9 after it.

## Also worth doing alongside (small)

- Add the missing web equivalents flagged in the inventory: staff "new booking", change and cancel journey, and change-request review on the web; a Reports page on the web.
- Add a "Settings" screen for administrators (dispatch timings, refund threshold, review windows) and one for the nine feature switches.
- Fill `NEXT_PUBLIC_IOS_APP_URL` and `NEXT_PUBLIC_ANDROID_APP_URL` or hide the footer badges until the apps are published.

## Testing for each item

New or extended suites in `scripts/run-suites.js`; browser check of each new page at phone width; the full suite before merging.
