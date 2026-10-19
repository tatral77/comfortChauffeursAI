# Comfort Chauffeurs — London Luxury Chauffeuring Website & Operational API

This repository contains the operational public website and backend API for **Comfort Chauffeurs** (London, UK), built in accordance with the specifications in `docs/Comfort_Chauffeurs_AI_Coding_Prompt.txt` and `docs/Comfort_Chauffeurs_Content_and_Design.txt`.

---

## Architecture Overview

A modular monorepo structured with native npm workspaces:
- **`apps/web`**: Next.js App Router (React 18, TypeScript) with server-rendered public content and interactive client components. Features bespoke luxury design tokens, Google Fonts (*Taviraj* & *Mulish*), verified London chauffeuring copy, responsive design (360px–1440px), and keyboard accessibility.
- **`apps/api`**: NestJS application (TypeScript) providing versioned REST APIs (`/api/v1/`), strict DTO validation, idempotency guard, and a transactional email outbox worker.
- **`packages/contracts`**: Shared TypeScript contracts, DTO types, price schedules, and verified fleet models.
- **`db/migrations` & `db/seed.sql`**: PostgreSQL schema with Row Level Security (RLS) policies and verified seed data for the 4 Mercedes fleet models.
- **`tests/acceptance.test.js`**: Acceptance test suite validating all 10 acceptance criteria.

---

## Public Routes & Features

| Route | Description |
|---|---|
| `/` | Luxury home page with photographic hero, fleet showcase, services, CEO message, and benefits. |
| `/about-us` | Company story, standards, and London chauffeuring heritage. |
| `/services` | Comprehensive overview of chauffeuring services. |
| `/services/airport-transfers` | Airport transfers to Heathrow (LHR), Gatwick, Stansted, and Luton with reference pricing. |
| `/services/business-travel` | Corporate travel, financial roadshows, and onboard executive amenities. |
| `/services/weddings` | Wedding bridal car and bridal party group coordination. |
| `/services/events` | VIP galas, summits, sporting fixtures, and multi-vehicle standby. |
| `/our-fleet` | Fleet listing of Mercedes-Benz S-Class 580 E, E-Class, S 350, and V-Class. |
| `/our-fleet/[slug]` | Dedicated vehicle pages with published 10-hour day rates, excess hours, and airport rates. |
| `/gallery` | Accessible photo gallery with category filtering (Airport Transfers, Vehicles, Chauffeurs). |
| `/book` | 4-step single-vehicle booking request wizard with Europe/London timezone validation. |
| `/contact-us` | Contact form with abuse/honeypot protection and full published office details. |
| `/terms` | Preserved Terms and Conditions. |
| `/privacy` | Privacy Notice explaining booking data processing under UK GDPR. |
| `/sitemap.xml` & `/robots.txt` | Fully dynamic XML sitemap and search engine crawler instructions. |

### Legacy URL Redirects Configured
The following redirects are active in `apps/web/next.config.mjs`:
- `/contactus` & `/contactus/` &rarr; `/contact-us`
- `/rental/mercedes-benz-s-class-580-e` &rarr; `/our-fleet/mercedes-benz-s-class-580-e`
- `/rental/mercedes-benz-e-class` &rarr; `/our-fleet/mercedes-benz-e-class`
- `/rental/mercedes-benz-s-class-350` &rarr; `/our-fleet/mercedes-benz-s-class-350`
- `/rental/mercedes-benz-v-class` &rarr; `/our-fleet/mercedes-benz-v-class`

---

## Getting Started & Local Development

### Prerequisites
- Node.js `v20+` or `v24+`
- npm `v10+`

### 1. Install Dependencies
```bash
npm install
```

### 2. Build Contracts
```bash
npx tsc -p packages/contracts
```

### 3. Database Migration & Seed
The app uses a local PostgreSQL server. Put its connection string in `apps/api/.env` (`DATABASE_URL`, `DATABASE_SSL=false`), then apply the schema and seed data:
```bash
node scripts/migrate-all.js --env=apps/api/.env              # everything, from scratch
node scripts/migrate-all.js --env=apps/api/.env --check      # list migrations not yet applied
node scripts/migrate-all.js --env=apps/api/.env --from=20261023000001 --no-seed   # only newer migrations
```

### 4. Run Both Services Locally
To run both the NestJS API (port 4000) and Next.js Frontend (port 3000):
```bash
# Terminal 1: Start NestJS API
npm run dev --workspace=apps/api

# Terminal 2: Start Next.js Web
npm run dev --workspace=apps/web
```
- Frontend: `http://localhost:3000`
- Backend API Health: `http://localhost:4000/api/v1/health`

---

## Acceptance Test Suite

Run the acceptance suite covering Criteria 1 through 10:
```bash
node tests/acceptance.test.js
```
Expected result: **38 PASSED, 0 FAILED**.

---

## Email Outbox Worker

- **Pattern**: Transactional Outbox. Every enquiry and booking request writes atomically to `email_outbox` in the same database transaction.
- **Worker**: A background poll in `apps/api/src/outbox/email-outbox.service.ts` processes pending records, attempts delivery via Nodemailer, records provider message IDs, and applies exponential backoff on transient errors.
- **Safe Test Mode**: By default, `EMAIL_TEST_MODE=true` captures emails in memory/logs so no unauthorized client emails are sent during development.
