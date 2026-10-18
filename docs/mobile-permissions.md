# Comfort Chauffeurs — Mobile Permissions & Capabilities Matrix

**Version:** 3.0 (Mobile Phase M3: Company Chauffeur Operations)  
**Security Model:** Server-Verified JWT Claims & Dynamic `/api/v1/me` Capabilities

---

## 1. Workspace Role Permissions

| Workspace Role | Allowed Server Roles | Capabilities Granted | Navigation Screens / Tabs |
|---|---|---|---|
| **Customer** | `customer` | `customer:book`, `customer:quotes`, `customer:trips`, `customer:claim` | Home, Book, Trips, Trip Details, Quotes Review, Receipt, Claim, Invoices/Documents, Inbox, Account |
| **Company Chauffeur** | `company_chauffeur` | `chauffeur:execute`, `chauffeur:vehicle_checks`, `chauffeur:defects`, `chauffeur:leave` | Today, Jobs, Job Details, Vehicle Inspections, Defects, Expenses, Availability, Inbox, Account |
| **Admin & Dispatch** | `admin`, `operations`, `dispatcher`, `finance`, `customer_support`, `content_editor` | `dispatch:manage`, `bookings:manage`, `quotes:manage`, `resources:manage`, `admin:all` | Overview, Bookings, Dispatch, More |
| **External Chauffeur** | `external_chauffeur` | `external_chauffeur:execute`, `external_chauffeur:offers`, `external_chauffeur:earnings` | Offers, Jobs, Earnings, Account |

---

## 2. Multi-Tenant & Operational Boundary Rules

1. **Row-Level Assignment Isolation:**
   - Every chauffeur query (`/api/v1/chauffeur/jobs/:id`) strictly requires an active assignment record linking the authenticated chauffeur ID to the job (`status IN ('assigned', 'acknowledged')`).
   - Cross-driver queries return strict `403 Forbidden`. Chauffeur A cannot access Chauffeur B's job manifests under any circumstances.
2. **Reassignment Access Invalidation:**
   - When operations reassigns a job, the former assignment record is marked `released`.
   - The former chauffeur is immediately denied access (403 Forbidden). Any stale offline mutation attempts fail upon reconnect and are presented for driver resolution without corrupting the new driver's work.
3. **100% Commercial Price Redaction:**
   - Customer selling prices, quote line items, profit margins, VAT calculations, and internal staff notes are 100% omitted from all chauffeur endpoints.
4. **State Machine Strictness:**
   - Milestones must be traversed sequentially: `planned` ➔ `acknowledged` ➔ `en_route` ➔ `arrived` ➔ `passenger_onboard` ➔ `in_progress` ➔ `completed`.
   - Out-of-order calls return `400 Bad Request`. Duplicate calls return idempotent 200/201 responses.
5. **Critical Defect Fleet Lock:**
   - Reporting a defect with severity `critical` automatically mutates the vehicle's `operating_status` to `maintenance` and generates an operational task for dispatch review.

---

## 3. Multi-Role Account Switching Rules

- **Server As Authority:** Client applications never self-assign roles. The workspaces available in `RoleSwitcher` are strictly mapped from the verified `user.roles` returned by `GET /api/v1/me`.
- **Cache Eviction on Switch:** When switching workspaces, private operational states, active job manifests, and sensitive data are cleared from memory.
- **Route Guard Protection:** If a user attempts to manually navigate to an unauthorized route (e.g. chauffeur opening `/(admin)` or customer opening `/(chauffeur)`), the route guard redirects immediately to the user's primary authorized workspace.
