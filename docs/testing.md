# Testing and CI

All tests that write data must run against a **non-production** database. Never point `DATABASE_URL` at a database holding real customer data.

## What exists

| Layer | Where | Command |
|---|---|---|
| Lint (ESLint 9) | `apps/api`, `apps/web` | `npm run lint --workspace=apps/api` / `apps/web` |
| Typecheck | api, web, mobile | `npm run typecheck` |
| API acceptance suites (phases 1-6, mobile M1-M3, document uploads, idempotency, Sprint 0) | `tests/*.test.js` | `npm run test:suites` (API on :4000 with `THROTTLE_DISABLED=true`) |
| Sprint 1 security suite (rate limits, headers, RLS, reservations) | `tests/sprint1_security.test.js` | `npm run test:suites:throttled` (**fresh** API on :4011, throttling on) |
| Web cookie-auth and gateway suite | `tests/web_cookie_auth.test.js` | `npm run test:suites:web` (API and web running) |
| Browser E2E, mobile layout, accessibility (axe, WCAG 2.1 A/AA) | `apps/web/e2e/*.spec.ts` | `E2E_ALLOW_WRITES=true npm run e2e` |

Playwright runs two projects, `desktop` (Chrome) and `mobile` (Pixel 7). Specs that submit forms or sign in are skipped unless `E2E_ALLOW_WRITES=true`. Locally Playwright uses the installed Chrome (`E2E_CHANNEL`); CI installs Chromium.

## Local run

```bash
export DATABASE_URL=postgresql://postgres:PASSWORD@localhost:5432/comfort_test DATABASE_SSL=false \
       STRIPE_WEBHOOK_SECRET=local_test_secret
node scripts/migrate-all.js && node scripts/seed_phase2.js && node scripts/seed_phase3.js
npm run build --workspace=apps/api && node apps/api/dist/main &          # needs apps/api/.env.local (JWT_SECRET, THROTTLE_DISABLED=true, STORAGE_DRIVER=local)
npm run build --workspace=apps/web && API_BASE_URL=http://localhost:4000 npm run start --workspace=apps/web &
API_URL=http://localhost:4000 WEB_URL=http://localhost:3000 npm run test:suites
API_URL=http://localhost:4000 WEB_URL=http://localhost:3000 npm run test:suites:web
E2E_ALLOW_WRITES=true npm run e2e
```

## GitHub Actions (`.github/workflows/ci.yml`)

Runs on pushes to `main` and on pull requests. The workflow only takes effect once the code is in a GitHub repository (this folder is not a git repository yet).

1. **static**: build contracts, lint, typecheck (api, web, mobile), gitleaks secret scan.
2. **audit**: `npm audit --omit=dev --audit-level=critical` (fails only on critical advisories; the rest are tracked in `docs/security-status.md`).
3. **integration**: Postgres 16 service, migrate and seed from scratch, run all API suites (throttling off), then the Sprint 1 suite on a fresh throttled instance.
4. **e2e**: Postgres, API, web build and start, cookie-auth suite, Playwright on desktop and mobile; the HTML report is uploaded as an artifact.

CI uses disposable credentials defined in the workflow `env` block. Nothing from your real `.env` is needed.

## Quality gates and ratchets

- ESLint: 0 errors required. Warning caps (`--max-warnings`) are set just above today's counts (API 30, web 340). Lower them as warnings are fixed.
- Accessibility: serious and critical axe findings fail the build on 11 key pages. Fixes made while adding it: contrast on step labels and notes, underlined in-text links, labelled login and register fields, wrapping portal navigation on phones.
- Mobile reflow: no sideways scrolling on 9 public pages and the signed-in customer dashboard.

## Known gaps

- E2E covers the public site, booking and contact submission, and the customer login flow. Admin, chauffeur and partner portals have API-level suites but no browser E2E yet.
- Axe checks cannot prove full WCAG conformance. A manual screen-reader and keyboard pass is still needed.
- The workflow was validated for syntax and every command was run locally, but it has not run on GitHub yet.
- Mobile (Expo) has only typechecking and the API-level suites; there are no device or component tests.

## Notes added 18 Oct 2026
- Every suite now reads the API address from `API_URL` (older suites ignored it and silently used `http://localhost:4000`). If another API is already running on port 4000, tests would hit that server and its database. Run the tests against a port you started yourself: `PORT=4012 node apps/api/dist/main` then `API_URL=http://localhost:4012`.
- The acceptance suites create data (bookings, defects, escalations). After a run the dispatch desk of the database they used shows test leftovers. The defect suites now resolve what they create, and repeated identical critical defect reports raise a single open dispatch task.
- To clear leftovers in a test database: /admin/dispatch → "Clear / Resolve All", then set vehicles back to active in /admin/resources (or `UPDATE operational_tasks SET status='resolved', resolved_at=NOW() WHERE status<>'resolved'; UPDATE physical_vehicles SET operating_status='active' WHERE operating_status='maintenance';`).
- **Test settings live in `apps/api/.env.test`, not `.env.local`.** A `.env.local` takes precedence over `.env` whenever the API is started from `apps/api`, so test settings there (local database, `EMAIL_TEST_MODE=true`) silently replaced the real configuration and stopped real emails being sent. Start a test API explicitly: `ENV_FILE=.env.test PORT=4012 node dist/main`. A normally started API reads `.env` only.

## Real email and test safety (19 Oct 2026)
- The dev API (`npm run api:local`, or any API started from `apps/api`) reads `apps/api/.env`: the local database `comfort_test` with **real** SMTP (`EMAIL_TEST_MODE=false`). It prints the active database and email mode at start-up, and `/api/v1/health` reports `emailMode: "live"` or `"capture"`.
- Automated suites must NOT run against that API: they create hundreds of bookings and quotes. `scripts/run-suites.js` now refuses when `/health` says `live` (override only with `ALLOW_LIVE_EMAIL_IN_TESTS=true`). Use the capture setup: `ENV_FILE=.env.capture PORT=4012 node apps/api/dist/main` then `API_URL=http://localhost:4012`. `apps/api/.env.capture` uses the separate database `comfort_ci` and never sends mail. (`.env.test` is obsolete.)
- While real email is on, the outbox worker skips recipients on reserved or test domains (`example.com/.net/.org`, `*.test`, `*.invalid`, `*.example`, `localhost`): the row is marked `suppressed` and nothing is sent. Set `EMAIL_ALLOW_RESERVED_DOMAINS=true` to disable. Fake-but-real-looking domains (for example `mayfairlimos.com`) are NOT caught, which is another reason to keep suites off the live-email API.
