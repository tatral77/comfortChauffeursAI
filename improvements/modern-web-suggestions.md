# Modern website suggestions (to implement later)

Saved 2026-12-08 from a quick scan of the web app (keyword search, not a full audit). Ask the owner which to build. Tick or remove an item when built.

## Highest value
1. DONE (found 2026-12-09): card, Apple Pay and Google Pay already built and live in Stripe test mode. Remaining: native in-app wallet payment in the phone app, saved cards.
2. Live chauffeur tracking is DONE (commit 6f8f845). Still open: real flight status and delay tracking (the site promises it).
3. SMS and WhatsApp updates: BUILT 2026-12-09 (Twilio; confirmed, chauffeur assigned, pickup reminder; see docs/messaging-setup.md). Needs Twilio account, UK sender and WhatsApp templates before live; phone app has no opt-in boxes yet.
4. Analytics and error reporting: BUILT 2026-12-09 (Plausible funnel events, web vitals, browser errors to the API log; see docs/analytics-setup.md). Needs the Plausible domain setting on Railway. Not done: Sentry-style alerts, uptime monitoring.
5. Reviews: own published testimonials already existed; Google rating and reviews feed BUILT 2026-12-09 (needs GOOGLE_PLACE_ID on Railway; see docs/google-reviews-setup.md). Not done: review-request messages (need marketing consent).

## Modern web platform
6. Installable web app: BUILT 2026-12-09 (manifest, icons, safe service worker, offline page; see docs/installable-app.md). Not done: web push (text/WhatsApp already cover updates).
7. Passwordless sign-in: email sign-in links BUILT 2026-12-09 (customers only; see docs/passwordless-sign-in.md). Not done: passkeys, Google and Apple sign-in (need library / developer accounts).
8. AI assistant: question-and-price assistant BUILT 2026-12-09 (see docs/assistant-setup.md; needs ANTHROPIC_API_KEY on Railway and a privacy-notice line). Not done: booking by free text, policies/FAQ knowledge.
9. Languages and currencies (Arabic, Chinese, French, Spanish) with hreflang.
10. Speed polish: CHECKED and tuned 2026-12-09 (static file caching, smaller offline logo; home already fast; see docs/performance-notes.md). Not done: storing home/fleet pages (stale-photo risk), view transitions.
11. Dark mode (prefers-color-scheme). Low priority.

## Booking features customers expect
12. Saved addresses and cards, repeat and recurring bookings, favourite chauffeur.
13. Add to calendar, and an Apple/Google Wallet booking pass.
14. Company accounts: corporate billing, cost codes, monthly invoices.

## Also still open
- Cancellation fee schedule and the change/cancellation decision emails (see `outstanding-items.md`).
- WCAG 2.2 AA accessibility check.

Suggested order: card and wallet payments, then customer tracking, then SMS and WhatsApp, then analytics.
