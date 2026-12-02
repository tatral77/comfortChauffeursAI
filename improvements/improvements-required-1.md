# Improvements Required – 1

Review date: 2026-10-21. Based on a code and test review of the built site (web, API, mobile). No fresh browser audit was run, so performance and accessibility numbers are not measured.

Baseline: last commit is `a9a53e1` (Dispatch Phase 10). A large amount of later work is uncommitted.

---

## A. Must fix before go-live

- [ ] **Live payment provider.** Payments run only through the sandbox adapter (fake Visa 4242). Connect Stripe, Worldpay or similar. Webhook, refund and reconciliation code already exists; mainly an adapter, live keys and a test-mode run.
- [ ] **Test mobile on real devices.** Chat, date/time pickers, current location, keyboard handling and notification routing were only type-checked and API-tested. Test every role on one Android and one iPhone.
- [ ] **Real push notifications.** Expo Go cannot do them. Needs a development/EAS build, FCM/APNs credentials, and a test that a message arrives with the app closed.
- [ ] **Provider coordinator self-approval gap.** A coordinator can link chauffeurs/vehicles as approved. Links must stay "pending" until staff approve.
- [ ] **Cookie/consent banner (UK PECR/GDPR).** Add before any analytics. Review privacy and terms pages against the data actually collected (location, documents, chat).

## B. Customer-facing website

- [ ] **SEO metadata:** home page and `/work-with-us` have none. `/work-with-us` is client-only; split into a server wrapper that holds metadata. Add FAQ and Service structured data (JSON-LD already exists on layout and fleet pages).
- [ ] **Analytics and funnel tracking:** none exists. Use privacy-friendly analytics (Plausible, or GA4 after consent). Track quote shown → details → payment → confirmed.
- [ ] **Images:** 11 files use plain `<img>`, 9 use `next/image`. Convert; run Lighthouse on mobile.
- [ ] **Booking form:** saved draft so refresh does not lose data; price breakdown before details; address autocomplete (Google Places) if not present.
- [ ] **Trust signals:** customer reviews on home page (ratings are now collected), licence numbers, accreditation row.
- [ ] **Accessibility:** run axe over the recoloured light themes (contrast of grey text/borders); keyboard-test dialogs (focus return) and the click-toggle Services menu.
- [ ] **Languages (later):** e.g. Arabic, Chinese, French for airport clients.

## C. Portals and admin

- [ ] **External chauffeur and partner web portals** still use the old top bar; move to the new `PortalShell` side menu.
- [ ] **Admin lists** (bookings, dispatch, customers): saved filters, CSV export, bulk actions, pagination tested with large data (only small data tested so far).
- [ ] **Dispatch board:** real-time updates (WebSocket or short polling) so two operators cannot assign the same job; map of chauffeur locations using stored location data.
- [ ] **Dashboard:** today's jobs, unassigned jobs, unacknowledged assignments, documents expiring in 30 days, overdue supplier balances.
- [ ] **Document expiry:** automatic reminders for licences, insurance, MOT, plus automatic suspension when one lapses.
- [ ] **Audit and roles:** screen showing who changed what; finer permissions (e.g. finance can refund, operations cannot).

## D. Mobile

- [ ] **Freelance chauffeur "Work with us" flow** (apply as independent chauffeur or company) with camera upload of documents. Currently only possible on the website; staff review stays on the web.
- [ ] **Offline/poor signal:** queue status updates (arrived, on board, complete) and send when back online.
- [ ] **Navigate button** on each job (opens Google/Apple Maps).
- [ ] **Customer live tracking** of the chauffeur once on the way.
- [ ] **Chat extras:** image sending, delivered/read ticks, quick replies ("I'm outside", "Running 5 min late").
- [ ] **Biometric login** and an in-app delete-account option (App Store / Play Store requirement).

## E. Platform and engineering

- [ ] **Data protection:** retention/deletion rules for location, chat and documents; confirm the Phase 10 location retention runs on a schedule; customer data export and deletion requests.
- [ ] **Monitoring:** Sentry (web, API, mobile), uptime checks, health endpoint, alerts when emails or webhooks fail.
- [ ] **Email deliverability:** SPF, DKIM, DMARC on the sending domain; monitor the outbox for stuck messages.
- [ ] **Backups:** scheduled off-machine production backups and a tested restore (only manual backups so far).
- [ ] **Tests:** add Playwright specs for the new pages (comprehensive booking, dialogs, chat); run all 30 suites plus Playwright in CI on every push.
- [ ] **Commit the pending work** in logical pieces (nothing committed since Phase 10).
- [ ] **Environment hygiene:** separate production secrets, a proper production seed (admin, content, vehicles) and a rollout checklist (see the Phase 10 rollout docs for feature flags).

---

## Suggested order

1. Commit the pending work.
2. Test on real devices.
3. Connect the live payment provider.
4. Cookie banner and page metadata.
5. Error monitoring and scheduled backups.
6. Fix the coordinator self-approval gap.
7. Run Lighthouse and axe, then fix what they report.
8. Everything else, in the order customers and staff ask for it.

---

## Execution status (2026-10-22)

**Done in code**
- [x] A4 Coordinator self-approval gap: links are now created as `pending_compliance`; staff approve or suspend via `GET /admin/providers/resource-links` and `POST /admin/providers/resource-links/:id/(approve|suspend)`. Also fixed duplicate link rows on repeat requests. Test: `tests/partner_links.test.js`.
- [x] A5 Cookie banner (Accept/Reject, "Cookie settings" in footer, privacy notice section on cookies and on location/chat/document data). Analytics load only after Accept and only when `NEXT_PUBLIC_ANALYTICS_DOMAIN` is set (Plausible by default, `NEXT_PUBLIC_ANALYTICS_SRC` to override).
- [x] B SEO metadata for the home page and `/work-with-us` (server wrapper + `WorkWithUsClient.tsx`). Home FAQ structured data already existed.
- [x] B Booking form draft saved in the browser tab (sessionStorage), restored after refresh; past dates are dropped and terms are never restored.
- [x] C External chauffeur and partner company web portals now use the side-menu `PortalShell`.
- [x] C/E Document expiry: staff alerts already existed; chauffeurs now also get their own reminder. Dispatch already refuses expired documents.
- [x] D Navigate button already existed; it now opens the pickup before the passenger is on board and the drop-off afterwards.
- [x] D Chauffeur quick replies in chat ("I'm on my way", "I'm outside", "Running 5 minutes late", "I have arrived at the pickup point").
- [x] E Retention runs daily (already scheduled in `reports/retention.service.ts`); health endpoint already exists at `/api/v1/health`.

**Not done: needs you, an account, a device or a decision**
- [ ] A1 Live payment provider (needs provider account and live keys).
- [ ] A2 Real-device mobile test; A3 real push (needs EAS build, FCM/APNs credentials).
- [ ] B Analytics id, trust signals content, language support, Places autocomplete (needs API key), `<img>` to `next/image` (public images already lazy-loaded; admin images are user uploads with unknown sizes).
- [ ] C Admin list filters/export/bulk actions, real-time dispatch board and map, operations dashboard, automatic suspension on expiry, finer permissions (larger features, to be scoped one by one).
- [ ] D Mobile "Work with us" flow, offline queue, live tracking, chat images/read ticks, biometric login, delete account.
- [ ] E Sentry (needs account), SPF/DKIM/DMARC (DNS), scheduled off-machine backups (infrastructure), Playwright specs for new pages, CI, production secrets/seed.
