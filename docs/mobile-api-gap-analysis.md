# Comfort Chauffeurs — Mobile API Gap Analysis

**Document Date:** 16 October 2026  
**Audited Backend:** NestJS 10.x API (`apps/api`)  
**Current Phase:** Mobile Phase M3 Completed

---

## 1. Endpoints Implemented & Verified Across Mobile Phases M1, M2 & M3

| Endpoint | Method | Phase | Status | Notes |
|---|:---:|:---:|:---:|---|
| `/api/v1/auth/login` | `POST` | M1 | Verified | Authenticates credentials, returns signed JWT & user profile |
| `/api/v1/auth/register` | `POST` | M1 | Verified | Creates client profile, assigns `customer` role |
| `/api/v1/auth/refresh` | `POST` | M1 | Verified | Single-flight concurrent JWT refresh mutex |
| `/api/v1/me` | `GET` | M1 | Verified | Returns authenticated profile, roles, and verified capabilities |
| `/api/v1/auth/devices` | `POST` | M1 | Verified | Registers push device token (`user_devices` table) |
| `/api/v1/auth/devices/:token` | `DELETE` | M1 | Verified | Removes device token on user logout |
| `/api/v1/vehicles` | `GET` | M1 | Verified | Unauthenticated public fleet catalogue |
| `/api/v1/booking-requests` | `POST` | M2 | Verified | Client-side idempotent booking request creation (P2P, Airport, Hourly) |
| `/api/v1/customer/bookings` | `GET` | M2 | Verified | Lists customer's active and past bookings with tenant isolation |
| `/api/v1/customer/bookings/:id` | `GET` | M2 | Verified | Retrieves detailed booking info, assigned chauffeur, and quote reference |
| `/api/v1/quotes/:id` | `GET` | M2 | Verified | Retrieves itemized quote details, VAT, line items, and expiration |
| `/api/v1/quotes/:id/accept` | `POST` | M2 | Verified | Accepts active quote, updates booking state; 409 Conflict if superseded/expired |
| `/api/v1/quotes/:id/decline` | `POST` | M2 | Verified | Declines active quote with optional reason |
| `/api/v1/customer/bookings/:id/change-requests` | `POST` | M2 | Verified | Submits booking change request; preserves confirmed itinerary |
| `/api/v1/customer/bookings/:id/cancellation-requests` | `POST` | M2 | Verified | Submits cancellation request with policy acknowledgement |
| `/api/v1/customer/bookings/claim` | `POST` | M2 | Verified | Claims anonymous guest booking using 6-digit SHA-256 token |
| `/api/v1/messages` | `GET` | M2 | Verified | Fetches in-app concierge messages for a booking reference |
| `/api/v1/messages` | `POST` | M2 | Verified | Sends in-app concierge message linked to booking |
| `/api/v1/chauffeur/jobs` | `GET` | M3 | Verified | Lists assigned transfers with 100% price/margin redaction |
| `/api/v1/chauffeur/jobs/:id` | `GET` | M3 | Verified | Retrieves single job itinerary, passenger manifest, flight details & events |
| `/api/v1/chauffeur/jobs/:id/actions/:action` | `POST` | M3 | Verified | Milestone progression with sequential validation & duplicate idempotency |
| `/api/v1/chauffeur/vehicles` | `GET` | M3 | Verified | Returns physical vehicles catalogue for chauffeur inspection & defect logging |
| `/api/v1/chauffeur/vehicle-checks` | `POST` | M3 | Verified | Records 7-point pre-service check; alerts dispatch on failures |
| `/api/v1/chauffeur/defects` | `POST` | M3 | Verified | Records defects; critical defects auto-lock vehicle to maintenance |
| `/api/v1/chauffeur/expenses` | `POST` | M3 | Verified | Submits parking/toll/congestion disbursements for audit review |
| `/api/v1/chauffeur/availability` | `GET` | M3 | Verified | Retrieves weekly shift schedule & leave requests |
| `/api/v1/chauffeur/leave-requests` | `POST` | M3 | Verified | Submits time-off request for operational roster review |
| `/api/v1/chauffeur/profile` | `GET` | M3 | Verified | Retrieves callsign, licence number, and expiry credentials |

---

## 2. Upcoming Roadmap Across Mobile Phases M4–M6

| Feature Area | Mobile Phase | Shared Backend Dependency | Planned Readiness |
|---|:---:|---|---|
| **Mobile Dispatch Board & Operations** | M4 | `GET /api/v1/admin/dispatch/board`, assignments | Backend active (Phase 3) |
| **Mobile Dispatch Reassignment & Overrides** | M4 | `POST /api/v1/admin/assignments/:id/reassign` | Backend active (Phase 3) |
| **Operational Alerts & Incident Tasks** | M4 | `GET /api/v1/admin/tasks`, task resolution | Backend active (Phase 3) |
| **Affiliate Broadcast Offers** | M5 | `GET /api/v1/external-chauffeur/offers`, bid cascade | Backend active (Phase 4) |
| **Affiliate Supplier Payables & Manifests** | M5 | `GET /api/v1/external-chauffeur/earnings` | Backend active (Phase 4) |
| **Native In-App Payments & Invoicing** | M6 | Stripe PaymentSheet / PaymentIntent shared finance | Scheduled for Phase 6 |
