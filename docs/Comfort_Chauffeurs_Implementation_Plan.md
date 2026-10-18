# Comfort Chauffeurs — Implementation Plan for Report Recommendations

Companion to `docs/Comfort_Chauffeurs_Analysis_Report.md` (finding IDs `SEC-xx` refer to that report).
Format: checklist per work package → files to touch → acceptance criteria. Effort: **S** ≤ 1 day · **M** 2–4 days · **L** 1–2 weeks · **XL** > 2 weeks (1–2 developers).

**Ground rules**
- Do work packages in order; **Sprint 0 and Sprint 1 block go-live.**
- Never commit secrets. Never run tests against production DB (WP-0.6).
- Every WP ends with: type-check + build pass, tests added, `docs/implementation-status.md` updated.
- Claims on the site (awards, reviews, stats, 24/7) need written owner approval before publishing.

---

## Sprint 0 — Emergency hygiene (Day 1–2) · BLOCKER

### WP-0.1 Rotate and purge secrets (SEC-01) · S
- [ ] In Supabase: reset the database password; rotate service-role + anon keys; rotate SMTP password; set a new `JWT_SECRET` (≥ 64 random bytes).
- [ ] Delete `apps/api/api.zip`, `users.txt`, `docs/DBConnectionString.txt` (move needed info to a password manager).
- [ ] Remove the hard-coded fallback URL in `apps/api/src/database/database.service.ts`; throw at startup if `DATABASE_URL` is missing.
- [ ] Replace real-looking value in `apps/api/.env.example` with a placeholder (`postgresql://USER:PASSWORD@HOST:5432/postgres`).
- [ ] Remove default admin credentials from seed scripts/docs; create admin through a one-off CLI script reading the password from env/prompt.
- [ ] Add root `.gitignore` (`.env*`, `*.zip`, `node_modules`, `.next`, `dist`, `.expo`, `users.txt`, `docs/*Connection*`), `git init`, run `gitleaks detect` before first commit.
**Accept:** `gitleaks` clean; old credentials no longer work; API refuses to start without `DATABASE_URL`/`JWT_SECRET`.

### WP-0.2 Check RLS exposure now (SEC-08, interim) · S
- [ ] Supabase dashboard → Advisors → fix every "RLS disabled" table; or run `ALTER TABLE … ENABLE ROW LEVEL SECURITY` for all public tables (script in WP-1.5).
- [ ] Revoke default grants: `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;` then re-grant only the safe `vehicles` view/select.
**Accept:** anon-key `GET /rest/v1/<table>` returns 401/empty for every table except published vehicles/CMS.

### WP-0.3 Kill the forged-webhook & self-refund paths (SEC-02, SEC-03) · S
- [ ] `sandbox-payment.adapter.ts`: delete the `test_valid_signature` / `mock_signed_stripe_sig` shortcuts; gate the whole sandbox adapter behind `NODE_ENV !== 'production'`; no default `whsec_*` secret (throw if missing).
- [ ] `finance.controller.ts`: remove `|| 'test_valid_signature'`; require `rawBody` (enable `rawBody: true` in `NestFactory.create`).
- [ ] `requestRefund`: customers create a **pending** `refund_request` only; execution endpoint restricted to `finance`/`admin` with capability check and cancellation-policy calculation; status `succeeded` only after provider confirmation.
- [ ] Update `tests/phase6_acceptance.test.js` to assert forged signature → 400 and customer refund → pending.
**Accept:** unit + integration tests prove both exploits fail.

### WP-0.4 Block unauthenticated/unguarded routes (SEC-05) · S
- [ ] Apply `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles()` to **every** finance and comprehensive route (public ones explicitly `@Public()` decorator, default-deny global guard via `APP_GUARD`).
- [ ] Delete `extractUser`; use `req.user` loaded from DB.
**Accept:** automated route-inventory test fails if any non-`@Public` route lacks a guard.

### WP-0.5 Disable unverified auto-claim (SEC-07) · S
- [ ] Remove `UPDATE bookings SET customer_user_id…` from `AuthService.register` and the email-match auto-link in `bookings.service.ts` (`getBookingByReference`).
- [ ] Claims only through `ClaimsService` one-time code (see WP-1.3).
**Accept:** registering with a guest's email does not expose their booking (add test).

### WP-0.6 Isolate test database · M
- [ ] Create a separate Supabase project (or local Postgres via Docker) for tests; `DATABASE_URL_TEST`; tests abort if URL equals production host.
- [ ] Add npm scripts: `test:api`, `test:accept`.

---

## Sprint 1 — Authentication, perimeter, data-layer hardening · BLOCKER

### WP-1.1 Replace custom auth with Supabase Auth (SEC-04, 11, 13) · L
- [ ] Add `@supabase/supabase-js` server client; migrate registration/login/reset/verification to Supabase Auth (email verification ON, password reset, leaked-password protection).
- [ ] Nest `JwtStrategy` verifying Supabase JWT via **JWKS** (algorithms allow-list, `iss`, `aud`, `exp`), then load `profiles` + `role_memberships` per request (cache ≤ 30 s).
- [ ] One-time migration: invite existing users to set a new password (do **not** copy PBKDF2 hashes).
- [ ] Remove `jwt.util.ts`, `/auth/refresh` custom logic; mobile and web use `supabase.auth` sessions with refresh-token rotation.
- [ ] Web: store session in `HttpOnly; Secure; SameSite=Lax` cookies via `@supabase/ssr`; remove `localStorage` token and JS cookie (SEC-12).
- [ ] Add `middleware.ts` in Next.js to guard `/admin`, `/customer`, `/chauffeur`, `/external-chauffeur`, `/partner-company` server-side.
- [ ] Staff MFA (TOTP) required for `admin`, `finance`, `operations`.
**Accept:** forged/expired/alg-none tokens rejected; suspended user loses access ≤ 30 s; staff login requires MFA; no token in localStorage.
*If Supabase Auth is declined (fallback, S–M):* move secret to env-only, ≥ 210k PBKDF2 or Argon2id (async), 15-min access + rotating refresh tokens stored hashed in DB, `jti` revocation, `iss/aud`, constant-time compare, email verification + reset flow.

### WP-1.2 Rate limiting, CAPTCHA, CORS, headers (SEC-06, 09, 10) · M
- [ ] `@nestjs/throttler`: global 100/min/IP; login 5/15 min per IP+email; register 5/hour; contact/booking 5/10 min; claim-verify 5 attempts per booking then lock 1 h.
- [ ] Cloudflare Turnstile (or hCaptcha) on contact, booking, register, login-after-3-failures (server-verify token; config flag).
- [ ] `helmet()` in API; Next `headers()` with CSP (nonce-based; remove inline styles reliance), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'none'`.
- [ ] CORS: `origin` callback reading `ALLOWED_ORIGINS`; explicit headers; credentials only for those origins.
- [ ] Disable duplicate un-versioned routes (`/auth/login`, `/me`, …) — keep `/api/v1/*` only; set global prefix.
**Accept:** securityheaders.com grade ≥ A; k6 test shows 429s; cross-origin request from unlisted origin blocked.

### WP-1.3 Claim code & token hygiene (SEC-15) · S
- [ ] Use `crypto.randomInt`; store only hash; remove token from `email_outbox.payload` and subject (send as body only, mask in DB via encrypted column or delete payload after send).
- [ ] 10-min expiry, 5 attempts, per-booking lockout.

### WP-1.4 Capability-based authorisation (SEC-14) · M
- [ ] Introduce `@RequireCapability('finance:refund')` guard reading capabilities from `getCapabilitiesForRoles()` / DB table `role_capabilities`.
- [ ] Remove the `admin` short-circuit in `RolesGuard`; give admin an explicit capability list (excluding e.g. `finance:payout` unless MFA step-up in last 10 min).
- [ ] Step-up auth (re-enter password/TOTP) for refunds, payouts, role changes, bank details.
- [ ] Update `docs/permissions-matrix.md` with generated table.

### WP-1.5 Database security migration (SEC-08, 16, 20, 21) · M
New migration `2026XXXX_security_hardening.sql`:
- [ ] `ENABLE`+`FORCE ROW LEVEL SECURITY` on **all** public tables; deny-all for `anon`/`authenticated` (Nest uses privileged connection); explicit read policies only for `vehicles` (active) and `cms_pages` (published).
- [ ] `CREATE EXTENSION btree_gist;` add `EXCLUDE USING gist (resource_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (status IN ('held','committed'))` on `resource_reservations` (chauffeur and vehicle).
- [ ] `email_outbox`: add `locked_by`, `locked_until`; worker claims with `FOR UPDATE SKIP LOCKED`; encrypt/purge payload ≥ 90 days after sent.
- [ ] `submission_idempotency`: unique `(key_hash, endpoint)`; do the idempotency insert **inside** the business transaction.
- [ ] DB: `ssl: { ca: <supabase-ca>, rejectUnauthorized: true }`.
- [ ] Create `app_audit` triggers or ensure `audit_events` is insert-only for app role (no UPDATE/DELETE grants).
**Accept:** supabase advisors clean; concurrent reservation test (two parallel transactions) → exactly one succeeds; two API instances never double-send mail.

### WP-1.6 Secure document uploads (SEC-17) · M
- [ ] Private Supabase Storage bucket `compliance-docs`; API issues **signed upload URLs** (max 10 MB; pdf/jpg/png) per provider path `provider_id/doc_id`.
- [ ] After upload: server verifies size & magic bytes, queues ClamAV (or VirusTotal/Cloudmersive) scan; status `quarantined → clean → approved`; only `clean+approved` count toward eligibility.
- [ ] Download via 60-second signed URLs after ownership check + audit event.
**Accept:** executable renamed `.pdf` rejected; Provider A cannot fetch Provider B's path.

### WP-1.7 Logging, errors, config (SEC-19, 22) · M
- [ ] `nestjs-pino` with redaction (`authorization`, `password`, `token`, `message`, emails); `x-request-id` middleware and echo in error responses; filter no longer returns raw `request.url` with query strings.
- [ ] Config module with `zod` env schema; fail-fast in production.
- [ ] Sentry (API, web, mobile) with PII scrubbing.
- [ ] Remove `simulateOutage` from production build (feature flag only in test).

### WP-1.8 Fix remaining medium items · S
- [ ] Payment intent ownership: reject when `booking.customer_user_id` is null unless staff or valid guest-pay token (SEC-18).
- [ ] CSV export: whitelist `entity`; sanitize filename (SEC-26).
- [ ] `npm audit --omit=dev`, upgrade Next 14.2.x → latest patched 14.2 / 15 LTS, Nest patch; add Renovate/Dependabot (SEC-24).
- [ ] Mobile: enforce HTTPS in release (`app.json` → `android.usesCleartextTraffic:false`, iOS ATS), build-time check that `EXPO_PUBLIC_API_URL` starts with `https://` for non-dev profiles (SEC-23).

---

## Sprint 2 — Engineering foundation & quality gates · L

### WP-2.1 CI/CD · M
- [ ] GitHub Actions: install → typecheck → ESLint → unit tests → API integration (Postgres service container + migrations) → build web/api/mobile typecheck → `npm audit` → `gitleaks` → Playwright smoke.
- [ ] Environments: dev / staging / prod with separate Supabase projects; protected `main`; preview deploys (Vercel for web, Render/Fly/Railway for API + worker).
- [ ] Add `Dockerfile`s for api/worker; `docker-compose.yml` for local Postgres + Mailpit.

### WP-2.2 Tests · L
- [ ] ESLint configs (`next/core-web-vitals`, `@typescript-eslint`), Prettier.
- [ ] Convert `tests/*.js` into Jest/Vitest suites; add unit tests for pricing, time-zone/DST, state machines, capability guard.
- [ ] Supertest integration tests per module (negative authz tests: A cannot read B).
- [ ] Playwright E2E: booking (4 service types), contact, customer quote accept, admin issue quote, 360/390/768/1440 viewports; axe-core a11y checks.
- [ ] k6 load test for booking + dispatch assignment concurrency.

### WP-2.3 Worker & observability · M
- [ ] Move outbox to separate `worker` entrypoint (`node dist/worker`) using leases; health + metrics endpoints; alert on `exhausted` count > 0.
- [ ] Uptime monitor (BetterStack/UptimeRobot), log drain, dashboard for outbox/payment reconciliation.

### WP-2.4 Ops documentation · S
- [ ] README (setup, scripts, env matrix), `docs/runbook.md` (deploy, rollback, secrets rotation, incident), backup/PITR + quarterly restore drill, data-retention schedule.

---

## Sprint 3 — Website conversion & UI (see report §6) · L

Design tokens stay (`#D7B65D`, `#192026`, Taviraj/Mulish). Add accessible text-gold `#9C7C2B` for use on white; test contrast ≥ 4.5:1.

### WP-3.1 Header, footer, global CTAs · M
- [ ] Header: gold **Book Now** button, Services dropdown (Airport / Business / Weddings / Events / Hourly), login as icon; fix nav wrapping at 1024 px.
- [ ] Sticky mobile bottom bar (Call · WhatsApp · Book Now) < 768 px.
- [ ] Floating WhatsApp button (`https://wa.me/442036171118?text=…`, config in `BUSINESS_INFO`).
- [ ] Footer: 4 columns (Services, Fleet, Company, Legal), social icons (once accounts exist), newsletter (double opt-in), company no./VAT no./TfL operator licence no. (owner to supply), payment icons.
Files: `components/Header.tsx`, `Footer.tsx`, new `components/WhatsAppButton.tsx`, `MobileCtaBar.tsx`, `packages/contracts/src/constants.ts`.

### WP-3.2 Homepage restructure · L
Implement order in report §6.4:
- [ ] `QuickQuoteWidget` (service tabs: Airport / Point-to-Point / Hourly; pickup, drop-off, date, time) → navigates to `/book?…` (no PII in URL beyond addresses? **use `sessionStorage` handoff, not query string**, per spec).
- [ ] `ValueStrip` (Punctuality · Discretion · Safety · Immaculate vehicles) — only owner-approved wording.
- [ ] `WhyChooseUs` 4-block (dedicated support, vetted chauffeurs, fixed airport fares, comfort).
- [ ] `PriceGuide` cards built from `/api/v1/vehicles` (hourly, 10-hour day, LHR→Mayfair) with VAT/parking note.
- [ ] `AirportCoverage` section (LHR/LGW/STN/LTN, meet-and-greet).
- [ ] `FaqAccordion` (+ `FAQPage` JSON-LD) – 10 owner-approved Q&As.
- [ ] `ReviewsSection` behind `NEXT_PUBLIC_SHOW_REVIEWS` flag; source from Google Places API or Trustpilot widget.
- [ ] Compact CEO/standards band; gallery strip; final CTA band.
**Accept:** single H1; Lighthouse mobile ≥ 90 perf / 100 a11y / 100 SEO; CLS < 0.05; no horizontal scroll at 360 px.

### WP-3.3 Fleet pages · M
- [ ] Gallery carousel per vehicle (3–6 images incl. interior/boot) with `next/image`.
- [ ] Spec chips from **verified** fields only; "Best for" tags; comparison table; vehicle filter by passengers/luggage.
- [ ] "Larger group? Ask about MPV/minibus" CTA → `/book/comprehensive`.
- [ ] Resolve About-Us vs fleet mismatch (remove Rolls-Royce/Bentley/Lamborghini text or add vehicles).

### WP-3.4 Service & SEO landing pages · M
- [ ] New routes: `/services/hourly-hire`, `/services/corporate-roadshows`, `/services/tours`, `/airports/heathrow|gatwick|stansted|luton|london-city`, `/coverage`.
- [ ] Each: unique H1, copy, fixed-price table, FAQ, CTA, JSON-LD (`Service`, `FAQPage`), internal links; update `sitemap.ts`.
- [ ] `/blog` (MDX) with 6 launch articles.

### WP-3.5 Performance & accessibility · M
- [ ] `next/font` for Taviraj & Mulish (remove `@import` in `globals.css` and `<link>` in `layout.tsx`).
- [ ] Remove `images.unoptimized`; convert hero/gallery to AVIF/WebP with explicit dimensions; add hero poster + optional muted loop (reduced-motion off).
- [ ] Skip link, focus-visible styles, `autocomplete` attributes, `aria-live` error summary, 44 px targets; slider pause control.
- [ ] `not-found.tsx`, `error.tsx`, `global-error.tsx`, `loading.tsx` styled to brand.
- [ ] Move inline `style` objects into CSS modules/utility classes to allow strict CSP.

### WP-3.6 Booking UX upgrades · M
- [ ] Address autocomplete (Google Places or getAddress.io) with manual fallback.
- [ ] "Add return journey" toggle; saved addresses for logged-in users.
- [ ] Indicative price panel on review step (calls pricing endpoint; shows "indicative, subject to confirmation").
- [ ] Confirmation email with `.ics` attachment; success page "add to calendar".

### WP-3.7 Legal, privacy, consent · M (needs solicitor)
- [ ] Replace generic T&Cs with chauffeur-specific terms (cancellation windows, waiting time, fees, liability, lost property, payments).
- [ ] Privacy notice listing processors (Supabase, SMTP provider, Expo, Stripe), retention, rights; cookie/consent banner if analytics added; DSAR/deletion procedure + admin tool.

### WP-3.8 Analytics · S
- [ ] Privacy-friendly analytics (Plausible/GA4 consent-gated); events: quote-widget start, booking step N, booking submit, call click, WhatsApp click.

---

## Sprint 4 — Payments & finance go-live · L

### WP-4.1 Real PSP adapter · L
- [ ] Implement `StripePaymentAdapter` implementing the existing adapter interface; Payment Element (web) / Payment Sheet (mobile); Apple/Google Pay.
- [ ] Webhook: `stripe.webhooks.constructEvent(rawBody, sig, secret)`; persist event id; process async; reconcile job for stuck `processing` attempts.
- [ ] Refund flow = request → staff approve → Stripe refund → webhook confirmation updates state.
- [ ] Deposit/balance configuration in admin settings; receipts/invoices PDF (immutable) with company/VAT details from settings.
**Accept:** Stripe test-mode scenarios (success, failure, 3DS, dispute, partial refund, duplicate webhook, out-of-order) pass.

### WP-4.2 Payout & accounting · L (optional)
- [ ] Stripe Connect or bank-file export for supplier settlements; Xero/QuickBooks adapter with idempotent sync and reconciliation report.

---

## Sprint 5 — Mobile completion · XL

### WP-5.1 M1 clean-up · M
- [ ] Switch to Supabase Auth session (WP-1.1); secure refresh handling.
- [ ] Dedicated app icon (1024 px) and adaptive icon assets; add dark/light splash; `eas.json` (dev/preview/production); app-version gating endpoint; deep-link allow-list + `associatedDomains` / Android App Links.
- [ ] Biometric re-lock (`expo-local-authentication`) after 5 min background.
- [ ] Move booking draft & offline queue to encrypted storage (SecureStore for key + MMKV/SQLCipher).

### WP-5.2 M2 additions · M
- [ ] Payment sheet integration, receipts; saved addresses/passengers; "Book return"; trip share link; Wallet pass; calendar add.
- [ ] Event/multi-vehicle booking screens (against `/comprehensive-bookings`).

### WP-5.3 M4 Admin · L
- [ ] Quote builder, change/cancel queue, resource assignment with conflict reasons, enquiries (with resend), alerts, reports summary; capability-gated tabs.

### WP-5.4 M5 External chauffeur · L
- [ ] Application wizard + camera/document upload (signed URLs), offers list/detail with server-time countdown, accept/decline, accepted-jobs reuse of M3 components, invoices & earnings, vehicle profile.

### WP-5.5 M6 Push, tracking, release · L
- [ ] Notification categories, opaque payloads, in-app inbox as source of truth, preferences screen, receipt handling (Expo push receipts), token cleanup on logout.
- [ ] Optional live tracking (Phase 6G) with `expo-location` foreground→background consent flow; customer map view.
- [ ] Account deletion flow (re-auth + request), data export; privacy manifest; store listings, screenshots, reviewer accounts; TestFlight/Play internal testing; crash reporting (Sentry).
- [ ] Accessibility audit (VoiceOver/TalkBack, Dynamic Type); localisation scaffolding.

---

## Sprint 6 — Growth & differentiators · optional

- [ ] Corporate accounts (company profile, multiple bookers, monthly invoicing, cost centres).
- [ ] Flight tracking integration for airport pickups; auto-adjust pickup suggestion with dispatch approval.
- [ ] SMS/WhatsApp Business notifications ("chauffeur is 10 min away").
- [ ] Referral/promo codes, gift vouchers.
- [ ] Multi-language (EN/AR/ZH/FR) via `next-intl`.
- [ ] Customer ratings → internal quality dashboard; chauffeur performance reporting.
- [ ] Sustainability programme + page (only if backed by real fleet data).
- [ ] Professional photo/video shoot; 3D/360° interiors.

---

## Suggested timeline (1–2 developers)

| Week | Content |
|---|---|
| 1 | Sprint 0 + start Sprint 1 (WP-1.1, 1.2) |
| 2 | Finish Sprint 1 (1.3–1.8); security re-test |
| 3 | Sprint 2 (CI, tests, worker, docs) |
| 4–5 | Sprint 3 (website UI/SEO/legal) |
| 6–7 | Sprint 4 (Stripe live in test → production) |
| 8–12 | Sprint 5 (mobile completion, store submission) |
| 13+ | Sprint 6 backlog |

**Go-live gate checklist (website):** Sprint 0–2 done · WP-3.1/3.2/3.5/3.7 done · pen-test or at least OWASP ZAP baseline scan clean · backups verified · owner sign-off on all claims.
**Go-live gate checklist (mobile):** Sprint 0–1 done · WP-5.1, 5.2, 5.5 (push + account deletion) done · TestFlight/Play internal testing passed on ≥ 6 real devices.

---

## Verification matrix (how to prove each fix)

| Area | Test |
|---|---|
| Secrets | `gitleaks detect`, old creds revoked, startup fails without env |
| Webhook | POST forged event without valid HMAC → 400; replay valid event → idempotent |
| Refund | Customer request → `pending`; finance approve → provider call → webhook → `succeeded` |
| Auth | alg=none, wrong `iss`, expired, suspended user → 401/403; MFA enforced for staff |
| RLS | Using anon key: `select * from <each table>` → 0 rows/401 (script iterates `information_schema.tables`) |
| Authz | For each route: matrix of roles × (own/other record) automated |
| Rate limit | 6th login in 15 min → 429; claim code lock after 5 tries |
| Concurrency | 2 parallel reservations same chauffeur/time → one 409; 2 workers → single mail |
| Uploads | EICAR file quarantined; cross-provider path → 403 |
| UI | Lighthouse CI thresholds; axe-core 0 serious; viewport screenshots 360/390/768/1024/1440 |
| Mobile | Release build on iOS + Android: splash, login, booking, push, delete account, offline resume |

## Open questions for the owner
1. Is `Comfort_Chauffeurs_Development_Brief.docx` the same scope as the four .txt specs? (not readable in this review)
2. Which PSP (Stripe assumed) and VAT registration status?
3. Which verified facts can go on the site: years in business, journey counts, awards, TfL licence no., insurance, "24/7"?
4. WhatsApp Business number and social accounts to link?
5. Budget for professional photography/video and legal review?
6. Languages required? Are tracking and flight-monitoring wanted in v1?
