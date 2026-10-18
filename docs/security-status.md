# Security Status — after Sprint 0 and Sprint 1

Verified on a local PostgreSQL test database (never production). Suites: Sprint 0 (14), Sprint 1 (18), web cookie auth (16), plus phases 1–6 and mobile M1–M3, all passing.

## Done
| Area | Change |
|---|---|
| Payments (SEC-02/03/18) | Webhook signature mandatory: HMAC over raw body, 5-minute timestamp tolerance, no default secret, sandbox adapter refuses to start in production. Customer refunds stay `pending`; `finance:refund` staff approve via `POST /api/v1/finance/refunds/:id/approve`. Guest bookings cannot be paid for by arbitrary users. |
| Route guards (SEC-05) | Finance and comprehensive controllers use `JwtAuthGuard` (roles from DB, not token). `@Public()` / `@OptionalAuth()` mark intentional exceptions. |
| Guest-booking takeover (SEC-07) | Removed all three email-match auto-link paths. Ownership transfers only through the one-time claim code. |
| Tokens (SEC-04/13) | No default secret; `JWT_SECRET` ≥ 32 chars required. HS256 only, `iss`/`aud`/`jti`/`tv` checked, constant-time compare. Access token 30 min (`JWT_ACCESS_TTL_SECONDS`). Single-use rotating refresh tokens (hashed, 30 days) with reuse detection. `POST /auth/logout` revokes all sessions instantly via `token_version`. |
| Passwords (SEC-11) | scrypt (N=32768), async; legacy hashes verified then upgraded on login. Request bodies for login/register now actually validated (before, interface DTOs were not validated). Min 10 characters. Lock for 15 min after 5 failures. |
| Account flows | Email verification and password reset (hashed single-use tokens through the outbox). Reset revokes all sessions. |
| Claim codes (SEC-15) | `crypto.randomInt`, 15-minute expiry, 5-attempt lockout, code removed from subject, stripped from the stored outbox payload after sending. |
| Perimeter (SEC-06/09/10) | `@nestjs/throttler` (global 120/min, login 10/15 min, register 5/h, contact 5/10 min, booking 10/10 min, reset 5/h). Helmet + CSP for the API, security headers + CSP for Next.js. CORS allow-list from `ALLOWED_ORIGINS`. |
| Database (SEC-08/16/20/21) | Migration `20261020000001`: RLS enabled on every public table, all grants revoked from `anon`/`authenticated` (only published vehicles/CMS readable), default privileges revoked. `btree_gist` exclusion constraint on committed `resource_reservations`. Outbox leases with `FOR UPDATE SKIP LOCKED`. |
| Capabilities (SEC-14, partial) | `@RequireCapability()` + `CapabilitiesGuard` on invoices, credit notes, refund approval, settlements, payouts and exports. |
| Observability (SEC-19) | `X-Request-Id` on every response/error, errors never leak internals, request log omits query strings, startup `validateEnv()` fails fast. |

## Done: web sessions in HttpOnly cookies (SEC-12)
- Tokens never reach browser JavaScript. The Next.js server sets `cc_at` (access) and `cc_rt` (refresh) as `HttpOnly; SameSite=Lax; Secure` (Secure in production or `WEB_COOKIE_SECURE=true`).
- `POST /api/auth/login|register|logout`, `GET /api/auth/session|restore` (apps/web/src/app/api/auth). Login/register responses contain the user only.
- `/api/proxy/[...path]` is the same-origin gateway: adds the Bearer header from the cookie, rotates expired tokens (single-flight, so parallel requests do not trip refresh-reuse detection), blocks auth/webhook paths, and rejects cross-site state-changing requests (Fetch Metadata / Origin check).
- `middleware.ts` protects `/admin`, `/customer`, `/chauffeur`, `/external-chauffeur`, `/partner-company` on the server by verifying the session and roles against the API (`/me`); fails closed with 503 if the API is down; marks portal pages `no-store` + `noindex`.
- localStorage keeps only the non-sensitive profile (UX hint). Legacy tokens are purged on load.
- Browser can no longer fake a payment: the demo checkout used to POST a webhook with a forged signature from the browser. It now calls `POST /finance/payments/sandbox/confirm`, which settles only the caller's own pending attempt and is disabled when `NODE_ENV=production`.
- Demo login shortcuts (which exposed the seeded admin/ops password) are removed from production web builds and from release mobile builds (`__DEV__` only). Delete or re-password the seeded demo accounts in any shared database.
- Tests: `tests/web_cookie_auth.test.js` (16 checks) + extra Sprint 1 checks (18 total).

Deployment notes: set `API_BASE_URL` (server-only) on the web app, `TRUST_PROXY=true` on the API so rate limits see real client IPs forwarded by the gateway, and keep the web app and API on the same site. Refresh single-flight is per web instance; with several web instances behind a load balancer use sticky sessions or move the cache to Redis.

## Done: secure compliance document uploads (WP-1.6 / SEC-17)
- Old stub (`POST /providers/documents` with a client-chosen `fileUrl`) removed. New flow: `POST /api/v1/providers/documents/uploads` (metadata only, strict allow-lists, server-generated storage key) then `PUT /api/v1/providers/documents/:id/content` (raw bytes, single use, 30-minute window, 10 MB cap).
- Validation before anything is stored: declared type vs `Content-Type` header, declared size vs actual size, magic bytes (PDF/JPEG/PNG only; SVG/HTML/executables refused), SHA-256 recorded.
- Scanning (`ScannerService`): built-in EICAR and PDF active-content checks always run; ClamAV (clamd INSTREAM) runs when `CLAMAV_HOST` is set. Infected or mismatching files are never persisted. In production a file is only "clean" if ClamAV scanned it; otherwise it is stored in quarantine and cannot be approved or downloaded by the provider until `POST /admin/providers/documents/:id/rescan` clears it.
- Storage: private bucket (created with a MIME allow-list and size limit) via Supabase Storage REST using the server-only service key; `STORAGE_DRIVER=local` for dev/test (refuses to run in production).
- Downloads: 60-second signed URLs issued only after an ownership check (provider membership, uploader, or staff), only for scanned-clean files (staff may fetch quarantined files for review), each issuance written to `audit_events`.
- Review rules: approval requires `scan_status = clean` and `pending_review`; "flagged" no longer turns into "rejected"; legacy metadata-only rows are marked `legacy_unverified` and cannot be approved or downloaded.
- Applicants can upload to their own open application; documents move to the provider when the application is approved. Chauffeur/vehicle documents must belong to the uploader's provider.
- Web: pages use a real file picker through the cookie gateway. Test suite: `tests/document_uploads.test.js` (20 checks).
- Env: `STORAGE_DRIVER` (supabase|local), `SUPABASE_DOCUMENTS_BUCKET` (default compliance-documents), `CLAMAV_HOST`, `CLAMAV_PORT` (3310), `SCAN_ALLOW_BUILTIN_ONLY` (not recommended in production), `LOCAL_STORAGE_DIR`.
- NOT verified: the Supabase Storage adapter against a real project and the ClamAV client against a real clamd (only the local driver and built-in scanner were exercised). Test both in staging before relying on them.

## Done: remaining Sprint 1 items
- **SEC-20 atomic idempotency**: the `Idempotency-Key` is claimed with an atomic INSERT *before* the work runs (`IdempotencyService.run`). 12 parallel duplicates create exactly one enquiry; changed payload or endpoint reuse is 409; failed operations release the key; stale claims (>2 min) and expired keys can be re-claimed. Test: `tests/idempotency_concurrency.test.js`.
- **SEC-16 database TLS**: set `DATABASE_SSL_CA` (PEM or file path; Supabase > Database > SSL) for full certificate verification. Without it production logs a warning that the certificate is not verified.
- **SEC-23 mobile**: release builds refuse any non-`https://` API URL.
- **SEC-24 dependencies**: `nodemailer` upgraded to 10.1.2 (fixes the SMTP-injection advisories). `npm audit fix` cannot resolve the rest without major upgrades, see below.

### Dependency advisories still open (`npm audit --omit=dev`: 0 critical, 20 high, 19 moderate after the Next 15 upgrade)
| Package | Why it remains | Real exposure here | Fix |
|---|---|---|---|
| `next` (now 15.5.28) | **Critical advisories cleared** (RCE in the image optimiser and on Windows hosts, fixed in 15.5.24+). npm still lists `next` only because of its bundled `postcss` dependency (high) | `postcss` advisories concern attacker-controlled source maps at build time, not request handling | Move to Next 16.4.x when convenient |
| `@nestjs/*` 10, `multer`, `body-parser`, `lodash` (via `@nestjs/config`) | Fixed only in Nest 11+/12 | `multer` is not used (no multipart endpoints); body size limits are set explicitly | Upgrade Nest to 11+ |
| Expo / React Native / Metro / `braces` / `node-forge` / `postcss` | Build-time tooling inside the Expo toolchain | Not shipped in the API or web runtime; the app bundle does not include them | Follow Expo SDK upgrades |
Do not run `npm audit fix --force`: it proposes downgrades (e.g. `expo@44`).

## Done: Next.js 15 upgrade
- Web upgraded 14.2.35 → **15.5.28** (patched for the critical image-optimiser RCE, which mattered because image optimisation is now on), **React 19.2.3**, `lucide-react` 1.x, `@types/react` 19.2.
- Code changes needed: route/page `params` are now Promises (`/api/proxy`, `/our-fleet/[slug]`, `/airports/[airport]`), and a `styled-jsx` typing shim (`src/styled-jsx.d.ts`).
- The monorepo now has ONE React (`overrides` in the root `package.json` plus exact root `react`/`react-dom` 19.2.3). Previously the web app used React 18 and the Expo packages silently resolved a second copy (npm reported 60 invalid peer ranges); that is now 0.
- Verified: web build, typechecks (api, web, mobile), all acceptance suites, cookie-auth, document uploads, idempotency, and a browser pass of home/book/login/vehicle pages (all assets 200, fonts and images load).

## Not done yet (still open)
- **Secrets**: you are rotating them. Also delete `apps/api/api.zip`, `users.txt`, `docs/DBConnectionString.txt`. Hard-coded fallbacks were removed from code, tests and scripts.
- **WP-1.1 Supabase Auth**: kept the custom JWT (hardened) instead. Staff MFA/step-up is not implemented.
- **SEC-14**: `RolesGuard` still lets `admin` pass every `@Roles()` check; only finance actions are capability-gated.
- Mobile (M5) has no document upload screens yet; use the same two-step API.
- Production DB TLS: supply `DATABASE_SSL_CA` (see above).
- Next.js / NestJS major-version upgrades (table above).
- The Next.js CSP still allows `'unsafe-inline'` (needs nonces / CSS modules).

## Running the tests
```bash
export DATABASE_URL=postgresql://USER:PASS@localhost:5432/comfort_test DATABASE_SSL=false STRIPE_WEBHOOK_SECRET=local_test_secret
node scripts/migrate-all.js && node scripts/seed_phase2.js && node scripts/seed_phase3.js
# API for the phase suites (throttling off): apps/api/.env.local has THROTTLE_DISABLED=true
npm run build --workspace=apps/api && node apps/api/dist/main
API_URL=http://localhost:4000 node tests/phase2_acceptance.test.js   # etc.
# Sprint 1 suite needs a FRESH instance with throttling on (counters are in memory):
PORT=4011 THROTTLE_DISABLED=false node apps/api/dist/main
API_URL=http://localhost:4011 node tests/sprint1_security.test.js
```
Production must set: `NODE_ENV=production`, `JWT_SECRET`, `DATABASE_URL`, `ALLOWED_ORIGINS`, `STRIPE_WEBHOOK_SECRET` (with a real provider adapter), `SMTP_*`, `TRUST_PROXY` behind a proxy, and must not set `THROTTLE_DISABLED` or `EMAIL_TEST_MODE`.

Cookie-auth suite: `npm run build --workspace=apps/web`, then `API_BASE_URL=http://localhost:4000 npx next start -p 3000 --prefix apps/web` and
`API_URL=http://localhost:4000 WEB_URL=http://localhost:3000 node tests/web_cookie_auth.test.js`.
