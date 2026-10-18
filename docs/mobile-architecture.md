# Comfort Chauffeurs — Mobile Architecture Documentation

**Version:** 3.0 (Mobile Phase M3: Company Chauffeur Operations)  
**Date:** 16 October 2026  
**Technology Stack:** React Native 0.86.3 • Expo SDK 57 • TypeScript 5.4 • Expo Router • NestJS 10.x API • Supabase PostgreSQL

---

## 1. High-Level Architecture Overview

Comfort Chauffeurs Mobile is built as a single universal mobile client (`apps/mobile`) in the monorepo, targeting both iOS and Android. It reuses the shared NestJS backend (`apps/api`), Supabase database, and typed contract package (`packages/contracts`).

```
ComfortChauffeurs/
├── apps/
│   ├── api/                     # Shared NestJS Backend API (Port 4000)
│   ├── web/                     # Next.js 14 Web Portal (Port 3000)
│   └── mobile/                  # Expo SDK 57 Mobile Client (Expo Router)
│       ├── app/                 # File-based navigation
│       │   ├── _layout.tsx      # Root provider, Safe Area, Branded Reveal Splash
│       │   ├── index.tsx        # Auth & Role-based workspace redirector
│       │   ├── (public)/        # Welcome, Fleet catalogue, 24/7 Concierge
│       │   ├── (auth)/          # Sign In, Registration, Password Recovery, Role Switcher
│       │   ├── (customer)/      # Client portal & booking engine (M2)
│       │   ├── (chauffeur)/     # Company Chauffeur Cockpit (M3)
│       │   │   ├── _layout.tsx  # Chauffeur tab bar with hidden subroutes
│       │   │   ├── index.tsx    # Today's Cockpit & next stationary action
│       │   │   ├── jobs.tsx     # Assigned transfers manifest & filters
│       │   │   ├── job/[id].tsx # Detailed transfer view, navigation & actions
│       │   │   ├── vehicle-check.tsx # 7-point pre-service inspection
│       │   │   ├── defects.tsx  # Defect & maintenance incident reporting
│       │   │   ├── expenses.tsx # Transfer disbursements & receipts
│       │   │   ├── availability.tsx # Weekly shift roster & leave requests
│       │   │   ├── inbox.tsx    # Operations dispatch channel
│       │   │   └── account.tsx  # Chauffeur profile, credentials & compliance
│       │   ├── (admin)/         # Dispatch operations (Overview, Bookings, Dispatch, More)
│       │   ├── (external-chauffeur)/ # Partner network (Offers, Jobs, Earnings, Account)
│       │   └── dev-gallery.tsx  # Restricted development design system showcase
│       └── src/
│           ├── api/client.ts    # Single-flight JWT refresh API client
│           ├── auth/            # SecureStore token storage & AuthContext
│           ├── components/      # Luxury UI components (48dp touch targets)
│           ├── storage/
│           │   ├── bookingDraft.ts     # Customer draft autosave & persistence
│           │   └── chauffeurOffline.ts # Chauffeur offline cache & event queue
│           └── theme/tokens.ts  # Brand tokens (#D7B65D Gold, #192026 Charcoal)
```

---

## 2. Company Chauffeur Cockpit Architecture (Phase M3)

### 2.1 Ergonomic Stationary-Use Controls
- Chauffeur mobile interfaces feature prominent, high-contrast, stationary-use controls (minimum 52dp height, large sans-serif typography) designed strictly for stationary operation.
- Interactive distraction while driving is eliminated; actions represent discrete lifecycle milestone transitions with one-tap execution.

### 2.2 Operational Milestone State Machine
Milestone transitions are enforced sequentially on the server:
```
PLANNED ➔ ACKNOWLEDGED ➔ EN ROUTE ➔ ARRIVED ➔ PASSENGER ONBOARD ➔ IN PROGRESS ➔ COMPLETED
   │            │           │         │               │              │
   └────────────┴───────────┴─────────┴───────────────┴──────────────┴───► NO-SHOW (Supervisor Review)
```
- **Idempotency:** Re-transmitting an identical event returns a graceful success without duplicate event logs or state corruption.
- **Out-of-Order Prevention:** Illegal skipping (e.g. `planned` directly to `completed`) is strictly rejected with `400 Bad Request`.
- **Resource Reservation Release:** Upon transitioning to `completed`, all committed vehicle and chauffeur resource blocks/reservations are automatically updated to `released`.

### 2.3 Meeting Instructions & External Navigation Handoff
- Transfer details display validated pickup/dropoff addresses with explicit London timezone context (`Europe/London`).
- Airport arrival jobs display flight number, arrival terminal, meet & greet signboard text, and landing buffer minutes.
- External navigation handoff buttons deep-link directly into installed mapping applications:
  - Google Maps: `https://www.google.com/maps/dir/?api=1&destination=...`
  - Apple Maps: `maps:0,0?q=...`
  - Waze: `https://waze.com/ul?q=...`
  - Manual address fallback is always displayed for vehicle infotainment input.

### 2.4 Pre-Service Vehicle Checklist & Defect Escalation
- 7-Point Mandatory Checklist: Exterior clean, interior sanitized, fuel/battery >= 70%, tyres condition (>3mm), engine fluids & screenwash, luxury amenities stocked, first aid kit & umbrella present.
- Critical Defect Protocol: Reporting a critical defect automatically locks the vehicle operating status to `maintenance`, alerts operations dispatch via an open task, and prevents any further customer allocation until certified by fleet maintenance.

### 2.5 Complete Commercial Privacy & Redaction
- Chauffeurs are strictly isolated from all commercial pricing data.
- Payload filters ensure customer selling prices, quotes, profit margins, VAT calculations, and internal staff notes are 100% absent from all chauffeur queries.

---

## 3. Chauffeur Offline Safeguards Submodule (`src/storage/chauffeurOffline.ts`)

Conforms with Sections 126 & 133 of the specification:
1. **Time-Limited Cache:** Minimal assigned itinerary cached locally in SecureStore with a `lastSyncTime` timestamp.
2. **Client Event Queuing:** Operational events recorded offline generate a client UUID (`evt_...`), capturing `occurredAt`, `jobId`, `action`, and notes.
3. **Strict Separation:** Authoritative online state is cleanly segregated from local "pending sync" status.
4. **Stale Assignment Detection & Rejection:**
   - On reconnect, events are replayed in strict FIFO order against `/api/v1/chauffeur/jobs/:id/actions/:action`.
   - If a job was reassigned, cancelled, or altered by operations while the device was disconnected (returning `403 Forbidden` or `400 Illegal transition`), the event is marked `rejected` and moved to `rejectedEvents` with the server error reason.
   - Rejected events are displayed in a prominent alert banner in the cockpit for visible resolution rather than being silently retried or executed against replacement assignments.
5. **Mutation Safeguard:** Offline queue explicitly forbids financial mutations, quote acceptances, payments, and dispatch allocations.
