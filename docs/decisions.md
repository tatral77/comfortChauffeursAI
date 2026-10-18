# Comfort Chauffeurs — Architecture Decision Records (ADR)

**Version:** 2.0  
**Phase:** Phase 2 (Admin and Customer Portals)

---

## ADR 1: Dual-Mode Authentication (JWT Session & Supabase Auth Bridge)
- **Status:** Approved
- **Context:** The application uses Supabase PostgreSQL as its persistent store and NestJS as the authoritative business API. Next.js App Router requires fast, SSR-compatible session evaluation.
- **Decision:** Implement a dual-mode Auth Service in NestJS. It validates standard cryptographic JWT tokens (HMAC SHA-256 / RSA) issued by Supabase Auth or the internal bootstrap auth issuer. Passwords are never stored in plaintext (PBKDF2/bcrypt hashing). Tokens are delivered via `Authorization: Bearer <token>` or secure HTTP-only cookies.

---

## ADR 2: Guest Booking Claiming via Ephemeral Hashed Tokens
- **Status:** Approved
- **Context:** Bookings can be made as a guest without an account. A user subsequently creating an account or signing in must be able to link past bookings without security vulnerabilities.
- **Decision:** Booking claiming requires a one-time cryptographic token (`booking_claim_tokens`) sent exclusively to the verified email address recorded on the booking. Stored tokens are SHA-256 hashed with an expiry (24 hours). A user cannot claim a booking simply by matching email addresses in the browser or guessing reference codes. Once claimed, the relationship cannot be overwritten by another user.

---

## ADR 3: Immutable Versioned Quotation Engine
- **Status:** Approved
- **Context:** Disagreements regarding chauffeuring fees, waiting times, or airport parking require an audit-proof quotation record.
- **Decision:** Quotes are strictly versioned (`version_number` integer). Once marked `issued`, a quote version cannot be edited. Modifying a quote creates a new version, automatically marking prior active versions as `superseded`. Acceptance captures the exact itinerary revision, terms version, and timestamp in an atomic database transaction.

---

## ADR 4: Separation of Itinerary State from Customer Change Requests
- **Status:** Approved
- **Context:** A customer requesting a schedule change or extra stop cannot unilaterally alter dispatch schedules.
- **Decision:** Customer change requests are stored in `change_requests`. The operational itinerary displayed to operations and the customer reflects the currently confirmed state until operations staff explicitly reviews, quotes, or approves the requested variation.
