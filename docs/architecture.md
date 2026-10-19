# Comfort Chauffeurs — Architecture Documentation

**Version:** 3.0 (Phase 3 Master Architecture: Company Chauffeurs & Dispatch)  
**Date:** 15 October 2026

---

## 1. Monorepo Structure

```
ComfortChauffeurs/
├── apps/
│   ├── api/                     # NestJS 10.x REST Application
│   │   ├── src/
│   │   │   ├── auth/            # JWT verification, Profile & Role Guards
│   │   │   ├── bookings/        # Booking creation, admin review, customer views
│   │   │   ├── claims/          # Guest booking claim token issuance & verification
│   │   │   ├── common/          # Idempotency, filters, interceptors, audit logger
│   │   │   ├── contact/         # Contact enquiries & honeypot filtering
│   │   │   ├── database/        # PostgreSQL connection pool & row-level locking
│   │   │   ├── outbox/          # Reliable email delivery worker with exponential backoff
│   │   │   ├── quotes/          # Versioned quotation engine (issue, accept, supersede)
│   │   │   ├── requests/        # Change and cancellation requests
│   │   │   ├── messages/        # Booking-linked messaging (internal/customer scopes)
│   │   │   ├── cms/             # CMS pages & content management
│   │   │   ├── audit/           # Audit trail service
│   │   │   ├── vehicles/        # Fleet vehicle catalogue
│   │   │   ├── resources/       # Physical vehicles, chauffeur records, leave, shifts
│   │   │   ├── dispatch/        # Concurrency-safe dispatching, holds, allocations, reassignment
│   │   │   ├── chauffeurs/      # Chauffeur portal API, job state machine, checks, defects
│   │   │   └── health/          # Unauthenticated health check
│   │   └── package.json
│   └── web/                     # Next.js 14 App Router Application
│       ├── src/
│       │   ├── app/             # App Router pages (Public, /customer, /chauffeur, /admin, /auth)
│       │   │   ├── chauffeur/   # Chauffeur mobile-first operational execution portal
│       │   │   └── admin/       # Dispatch console, timeline, fleet & chauffeur management
│       │   ├── components/      # Luxury UI components & design system
│       │   ├── lib/             # API client, auth session helper, cookies
│       │   └── hooks/           # Auth and form hooks
│       └── package.json
├── packages/
│   └── contracts/               # Shared TypeScript DTOs, Enums, Interfaces
├── db/
│   ├── migrations/              # Incremental SQL migrations (Phase 1, 2, 3)
│   └── seed.sql                 # Seed data (fleet, roles, test accounts)
├── docs/                        # Architecture, readiness, permissions, and state docs
└── tests/                       # Automated acceptance & integration test suites
```

---

## 2. Authentication & Authorization Architecture

- **Authentication Source:** Local PBKDF2-hashed passwords with signed JWT sessions (HttpOnly cookies for the website, bearer tokens for the mobile app).
- **Session Model:** HTTP-only secure cookies containing signed JWT or `Authorization: Bearer <token>` header.
- **Server Guard (`JwtAuthGuard` & `RolesGuard`):**
  1. Extracts token from `Authorization: Bearer <token>` or `auth_token` cookie.
  2. Verifies signature, expiry, and issuer.
  3. Loads active profile and roles from `profiles` and `role_memberships`.
  4. Inactive/suspended accounts are immediately blocked.
  5. Evaluates required capability permissions across personas:
     - `admin`: Superuser privileges.
     - `operations`: Resource management, dispatch allocations, reassignment, leave review, defect resolution.
     - `dispatcher`: Timeline monitoring, resource holds, job assignment, escalation handling.
     - `company_chauffeur`: Restricted mobile execution view; access restricted to allocated jobs only; customer financial prices, quotes, and internal staff notes strictly redacted.
     - `customer`: Multi-tenant customer booking views, claim workflows, quote acceptance.
     - `finance`: Billing, quotes review, approved expense audits.
     - `content_editor`: CMS pages and marketing content.

---

## 3. Data Flow & Transactional Guarantees

1. **Guest Booking Submission:**
   - Visitor fills `/book` -> `POST /api/v1/booking-requests` -> Database transaction creates `bookings`, `booking_jobs`, and `email_outbox` record atomically -> Reference returned.
2. **Account Linking & Claiming:**
   - Authenticated customer requests claim for guest booking -> Verification token generated (`booking_claim_tokens`) and emailed to original booking email -> User submits token -> Booking linked to `customer_user_id` without transferring away from existing owners.
3. **Quotation Workflow:**
   - Operations staff reviews booking -> Issues new quote version (`quote_versions`, `quote_lines`) with server-computed line amounts, taxes, and expiry -> Notification queued -> Customer reviews `/customer/quotes/[id]` -> Accepts or declines -> On accept: quote state updated, booking transitions to `awaiting_payment` or `confirmed` under commercial policy.
4. **Dispatching & Resource Reservation (Phase 3):**
   - Operations/Dispatcher selects confirmed job -> Views available active vehicles and licensed chauffeurs.
   - Dispatcher assigns vehicle and chauffeur -> Row-level lock (`SELECT ... FOR UPDATE`) prevents concurrent double allocations.
   - Pre-assignment validator verifies:
     - Verified passenger load <= vehicle seating capacity.
     - Vehicle operating status is `active` (not in `maintenance`).
     - Vehicle MOT, PHV vehicle licence, and insurance are valid through service end date.
     - Chauffeur employment status is `active`.
     - Chauffeur PHV licence, DVLA licence, DBS check, and medical certificate are valid through service end date.
     - Turnaround buffers (default 45-min pre and post) are calculated and checked for overlap against existing allocations, active resource holds, approved leave, and maintenance blocks.
   - Atomic transaction creates `assignments`, active `resource_reservations`, records `assignment_history`, and updates `booking_jobs.service_status` to `'planned'`.
5. **Reassignment Atomicity & Former Driver Access Withdrawal:**
   - Reassignment executes inside an atomic PostgreSQL transaction.
   - If validation of the replacement resource fails, the entire transaction rolls back, preserving the original assignment and driver access intact.
   - If validation succeeds, former reservations and assignments are deactivated (`status = 'superseded'`), the new assignment is persisted, and the former chauffeur's access is immediately revoked (`403 Forbidden`).
6. **Chauffeur Operational Execution:**
   - Chauffeur accesses `/chauffeur/jobs/[id]` on mobile viewport.
   - State machine enforces monotonic sequence:
     `planned` -> `acknowledged` -> `en_route` -> `arrived` -> `passenger_onboard` -> `in_progress` -> `completed`.
   - Illegal jumps (e.g. `planned` directly to `completed`) are rejected with `400 Bad Request`.
   - Duplicate events are handled idempotently.
   - Pre-service checks (`vehicle_checks`) and defect reports (`defect_reports`) record vehicle condition. Critical defects automatically transition the vehicle to `maintenance` and spawn an `operational_task` for dispatchers.
