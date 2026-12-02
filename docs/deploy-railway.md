# Deploying to Railway

One Railway project, three services: **Postgres**, **api** (NestJS) and **web** (Next.js). Both apps build from the repo root because they share `packages/contracts`.

## 1. Before you start
- Commit and push this branch to GitHub (`tatral77/comfortChauffeursAI`). Railway deploys from GitHub.
- Have ready: the GoDaddy SMTP password, a new `JWT_SECRET` (random, 32+ characters), the Stripe webhook secret if you use Stripe.

## 2. Create the project
1. railway.com > New Project > **Deploy PostgreSQL**.
2. In the same project: **New > GitHub Repo** twice (once for `api`, once for `web`), same repo and branch.

## 3. Database (first time only)
Migrations are not tracked, so run them once by hand from your PC against Railway's **public** database URL (Postgres service > Variables > `DATABASE_PUBLIC_URL`):

```bash
DATABASE_URL="<DATABASE_PUBLIC_URL>" node scripts/migrate-all.js
```

For later releases apply only the new files: `... node scripts/migrate-all.js --from=<first new migration prefix> --no-seed`.

## 4. api service
Settings:
- Root Directory: leave empty (repo root).
- Config file path: `/apps/api/railway.json` (sets the build and start commands and the `/api/v1/health` check).
- Networking > **Generate Domain** (or add `api.comfortchauffeur.com`).
- Volumes > add a volume mounted at `/data` (uploaded documents and vehicle photos are files on disk; without a volume they are lost on every deploy).

Variables:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (private network URL) |
| `JWT_SECRET` | new random 32+ character secret |
| `ALLOWED_ORIGINS` | the web address, e.g. `https://comfortchauffeur.com` (comma-separate more) |
| `WEB_BASE_URL` | same web address (used in email links) |
| `TRUST_PROXY` | `true` |
| `LOCAL_STORAGE_DIR` | `/data/storage` |
| `SMTP_HOST` `SMTP_PORT` `SMTP_SECURE` `SMTP_USER` `SMTP_PASSWORD` | GoDaddy values (`smtpout.secureserver.net`, `465`, `true`) |
| `EMAIL_FROM` `CONTACT_TO_EMAIL` `BOOKING_TO_EMAIL` | `info@comfortchauffeur.com` |
| `EMAIL_TEST_MODE` | `false` |
| `ALLOW_DATA_RESET` | leave unset in production. Set `true` only to let an admin wipe all bookings and customers from the dashboard (go-live clean-up), then remove it. |
| `SCAN_ALLOW_BUILTIN_ONLY` | `true` (no ClamAV on Railway; without this every upload stays quarantined in production) |
| `PAYMENTS_DISABLED` | `true` to run without Stripe keys for now (card payments say they are unavailable; remove it once the three Stripe variables below are set) |
| `STRIPE_SECRET_KEY` | Stripe secret key, `sk_live_...` (or `sk_test_...` while testing). Required for real card payments; see `docs/stripe-setup.md` |
| `STRIPE_PUBLISHABLE_KEY` | Stripe publishable key (`pk_live_...` / `pk_test_...`), same mode as the secret key |
| `STRIPE_WEBHOOK_SECRET` | signing secret (`whsec_...`) of the webhook pointing at `/api/v1/finance/payments/webhooks` |
| `CAPTCHA_SECRET` / `CAPTCHA_REQUIRED` | as in your current `.env` |

Do **not** set `THROTTLE_DISABLED`. If the database needs `DATABASE_SSL=false` on the private network, do not set it in production: the API refuses it. Leave SSL on.

## 5. web service
- Config file path: `/apps/web/railway.json`.
- Networking > Generate Domain (or add `comfortchauffeur.com`).

Variables:

| Variable | Value |
|---|---|
| `API_BASE_URL` | `https://<api domain>` or the private address `http://api.railway.internal:<PORT>` |
| `NEXT_PUBLIC_API_URL` | same as `API_BASE_URL` (public one) |

`NEXT_PUBLIC_*` values are baked in at build time, so redeploy the web service after changing them.

## 6. Phone app
Build it with `EXPO_PUBLIC_API_URL=https://<api domain>` (EAS build env), then `eas build`.

## 7. Check
1. `https://<api domain>/api/v1/health` returns OK.
2. Web home page loads; log in as admin.
3. Make a test booking: email arrives, document upload survives a redeploy (volume).
4. Point the Stripe webhook at `https://<api domain>/api/v1/finance/payments/webhooks` if payments are on.

## Known to watch
- Email from Railway can use port 465 normally; the connection resets seen on the office PC are a local network issue.
- ClamAV is not part of this setup. Uploads use the built-in check only, which is why `SCAN_ALLOW_BUILTIN_ONLY=true` is set. Add a ClamAV service later and set `CLAMAV_HOST` / `CLAMAV_PORT` if you want full scanning.
