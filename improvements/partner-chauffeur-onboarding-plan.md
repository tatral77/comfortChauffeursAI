# Plan: partner (freelance) chauffeur onboarding, admin management and supplier groups

Date: 2026-10-25. Status: plan only, nothing built yet.

## 1. The journey we want

1. A freelance chauffeur applies on the website (done: account + application + documents).
2. Staff review the application. On **approval** the chauffeur gets an **email and an in-app notice** saying they are accepted, with a **login link** to their console.
3. They sign in and **add their vehicle(s)**: type/category, make, model, year, colour, registration, seats and luggage, MOT, insurance and PHV expiry dates, with supporting documents.
4. Staff check the vehicle and approve it. Once a vehicle is approved and in date, the partner becomes **eligible for supplier groups** that fit that vehicle (and area).
5. Staff add the partner to one or more **supplier groups** (approve, mark preferred). The partner then receives job opportunities for those groups.
6. Staff can at any point **view and edit the partner's details, change their status** (active / suspended / inactive) and see what is missing.

## 2. What exists today (checked in the code)

| Area | Today |
|---|---|
| Application and approval | `partner_applications` plus `reviewApplication`. Approval creates a `providers` row (status `active`), a `provider_memberships` row (role `driver`) and grants the `external_chauffeur` role. Documents uploaded while applying are attached to the new provider. |
| Applicant told of the decision | **No.** No email and no notification on approve, reject or request-information. The applicant only sees the status if they open the page. |
| Admin view of partners | Staff Desk > Partners & Compliance has three tabs only: **Applications, Documents, Payables**. There is **no list of approved partners, no partner detail, no edit, no status change** and no group action. |
| Partner vehicles | **No screen or API for a partner to enter a vehicle.** `physical_vehicles` is only created by staff (fleet admin) and a company coordinator can only *link* existing vehicles. The independent chauffeur portal has: Dashboard, Available Jobs, Job Offers, Committed Jobs, Compliance Documents, Earnings & Bank, Invoices, My Account (statement). |
| Eligibility for a group | `providerEligibility()` requires: provider `active`, no account hold, no expired approved documents, at least one **approved** `provider_resource_links` vehicle that is `active` with MOT, insurance and PHV licence in date **and** fitting the group's category/make/model, and coverage of the group's service area when the group has one (`provider_coverage`, **no screen to enter it**). |
| Groups | Staff Desk > Supplier Marketplace: create groups, "Find eligible suppliers" (adds eligible suppliers as pending), approve, mark preferred. The API also has manual add (`POST admin/dispatch-groups/:id/members`) but the screen offers only the "find eligible" action. |
| Personal details | Licence numbers and expiries live only inside the application's JSON form data; an independent chauffeur has no record staff can edit. |

Conclusion: the break is between step 2 and step 6. There is no notification on acceptance, no way for the partner to supply vehicles, and no staff screen to manage partners or put them in groups.

## 3. Design decisions

1. **Reuse existing tables.** Vehicles stay in `physical_vehicles`, ownership and approval in `provider_resource_links` (statuses `pending_compliance` / `approved` / `suspended`, already used for company coordinators). Groups stay in the existing dispatch-group tables. Eligibility rules are **not** relaxed: nothing bypasses them.
2. **Staff approve vehicles.** A partner can add or edit a vehicle, but it only counts toward eligibility once staff approve it. Editing key fields (registration, make, model, category, expiry dates) on an approved vehicle sends it back to pending.
3. **Status lives on the provider.** `active` (can receive work), `suspended` (temporarily blocked, reason required), `inactive` (left). Eligibility already refuses non-active providers.
4. **Every staff change is audited** (who, what, before/after, reason) and the partner is told about status changes and vehicle decisions.
5. **One source for category.** Vehicle "type" is chosen from the same categories used by the site fleet (Executive Saloon, Luxury Saloon, Luxury MPV, ...), mapped to `marketing_vehicle_id`/category so the existing group matching works.

## 4. Implementation phases

### Phase 1: tell the applicant (small, do first)
- On approve, reject and request-information in `reviewApplication`, create an in-app notification and queue an **email** through the existing outbox (`event_key` unique per application and decision).
- Approval email: welcome, what happens next (add vehicles, upload any missing documents, we will add you to groups), and a **Log in to your console** button to `/auth/login?redirect=/external-chauffeur/dashboard` (company: `/partner-company/dashboard`).
- Rejection and information-request emails carry the reviewer's note and a link back to Work With Us.
- Staff notification already exists for submissions; add none here.
- Tests: outbox row per decision, no duplicate on a repeated review, wording, link target.

### Phase 2: partner directory and detail for staff
**API** (roles `admin`, `operations`; `finance` read-only):
- `GET admin/providers`: list with filters (type, status, search by name/email/plate), counts of vehicles, documents pending, groups.
- `GET admin/providers/:id`: full record: business and contact details, original application (read-only), users/memberships, vehicles with link status, documents with expiry, groups and membership state, account position and any hold, recent jobs, audit trail.
- `PATCH admin/providers/:id`: edit business/contact/address/licence fields (validated, audited).
- `POST admin/providers/:id/status`: `{ status: active|suspended|inactive, reason }`. Suspending also: removes them from new opportunities (already implied by eligibility), notifies the partner, and warns staff of any open committed jobs.
- Add `status_reason`, `status_changed_at`, `status_changed_by` columns (migration).

**Web** (`/admin/providers`): add a **Partners** tab to the existing page (Applications | **Partners** | Documents | Payables) with a table, then a **partner detail page** `/admin/providers/[id]` with sections: Details (editable), Status (with reason dialog), Vehicles, Documents, Groups, Account and jobs, History. Notification routes for partner items open this page.
**Mobile admin:** read-only partner list and detail with status change (Partners screen already exists for applications).

### Phase 3: partner adds and manages vehicles
**API** (role `external_chauffeur` or company coordinator, always scoped to their own provider):
- `GET supplier/vehicles`, `POST supplier/vehicles`, `PUT supplier/vehicles/:id`, `DELETE`/deactivate (blocked if on a committed job).
- Fields: category (from the fleet list), make, model, year, colour, registration plate, seats, large and cabin luggage, MOT expiry, insurance expiry, PHV licence number and expiry, optional notes.
- Validation: plate unique across the platform, dates must be in the future, seats within the category limits, make/model length. Creates the vehicle plus a `provider_resource_links` row as `pending_compliance`.
- Documents per vehicle: extend compliance documents with `vehicle_id` (column already exists): MOT certificate, insurance, V5C, PHV vehicle licence; reuse the existing secure upload and scanning.
- Editing key fields of an approved vehicle resets its link to pending and notifies staff.
- Staff queue: extend `admin/providers/resource-links` to show vehicle details and documents so the reviewer can approve or reject **with a reason**; notify the partner either way.

**Web** (external chauffeur portal): new **My Vehicles** page: list with status chips (Pending review / Approved / Needs attention / Expired), add/edit form, document upload per vehicle, a banner when MOT/insurance/PHV is within 30 days. Company portal reuses the same form for new vehicles (keeps its existing link action for fleet vehicles).
**Mobile:** My Vehicles screen for the external chauffeur workspace (list, add, upload from camera).

### Phase 4: eligibility visible, groups managed from the partner
- **Partner side:** on My Vehicles and the dashboard show *"You can receive work in: Group A, Group B"* and for groups they miss, the exact reason from `providerEligibility` ("MOT expired on a vehicle", "no vehicle in category X", "does not cover Heathrow").
- **Coverage areas:** simple form for the partner (and staff on the detail page) to set `provider_coverage` (area names/postcodes), because group service areas depend on it.
- **Staff side (partner detail > Groups):** list every group with that partner's state: *Eligible / Not eligible (reasons) / Pending / Approved / Preferred*. Actions: **Add to group** (adds as pending, only if eligible), **Approve**, **Mark preferred** (with rank), **Remove**. All reuse the existing dispatch-group member endpoints; add `GET admin/providers/:id/groups` to return the per-group view in one call.
- **Triggers:** when a vehicle is approved (or a document renewed), run eligibility for that partner and notify staff: *"<Partner> is now eligible for 2 groups"* with a link to the Groups panel. Optional setting (default **off**): auto-add as *pending* to eligible groups.
- The Marketplace "Find eligible suppliers" keeps working.

### Phase 5: onboarding checklist and polish
- Partner dashboard checklist with progress: Application approved, Documents approved, Vehicle added, Vehicle approved, Coverage set, Bank details added, In at least one group. Each item links to the page that completes it.
- Login redirect lands on the dashboard; first-login welcome panel.
- Staff notifications for each milestone that needs action (vehicle added, documents uploaded) already flow through the staff bell; add a **Partners** badge count on the Staff Desk menu.

### Phase 6: tests, audit, rollout
- API suites: approval email/notification; partner CRUD scoping (one partner can never see or edit another's vehicles); duplicate plate; key-field edit resets approval; staff approve/reject with reason; status change blocks eligibility and group opportunities; group add refused when ineligible; audit rows for every staff change.
- Playwright: apply, approve, log in, add vehicle, staff approve, staff adds to a group, partner sees the opportunity.
- Rollout behind the existing feature-flag mechanism; migration is additive and backfills `status_reason` as null.

## 5. Order and size

| Phase | Size | Notes |
|---|---|---|
| 1 Acceptance email and notice | S | Quick win, no schema change. |
| 2 Partner directory, detail, edit, status | M-L | Needed so staff can see the registered chauffeur at all. |
| 3 Partner vehicles + staff approval | L | The core gap. |
| 4 Eligibility view, coverage, group management | M | Depends on 2 and 3. |
| 5 Checklist and polish | S-M | |
| 6 Tests and rollout | M | Built alongside each phase. |

Suggested sequence: **1, then 2, then 3, then 4, then 5**. After phases 1 and 2 staff can already see and manage the partner who registered; after 3 and 4 the full journey works.

## 6. Decisions needed from you
1. Should an approved vehicle be allowed to **self-edit** details like MOT date, or must staff re-approve every edit? (Plan: dates update the record but go back to pending until a new document is uploaded.)
2. Which **documents are mandatory per vehicle** (MOT, insurance, V5C, PHV vehicle licence)? (Plan: all four.)
3. Should staff be able to **add a partner to a group before the vehicle is approved**? (Plan: no; eligibility is never bypassed.)
4. Should eligible partners be **auto-added as pending** to matching groups? (Plan: setting, default off.)
5. Who may **suspend** a partner: admin only, or operations too? (Plan: both, reason required.)
6. Sender name and address for the acceptance email, and any wording you want in it.
7. Can the partner **edit their own business/contact details** after approval, or only staff? (Plan: staff only, partner requests changes.)

## 6b. Decisions taken (2026-10-25)
1. **Staff re-approve every vehicle edit.** Any change to an approved vehicle's details sends it back to pending until staff approve it again.
2. **Documents are mandatory** for both the vehicle (MOT, insurance, V5C, PHV vehicle licence) and the chauffeur (PHV driver licence, DVLA driving licence). A vehicle cannot be approved, and a partner cannot join a group, until they are approved and in date.
3. **Auto-join is a setting, controlled by admins** (default off): when on, a partner whose vehicle has just been approved is added as *pending* to every group they are eligible for.
4. **A partner cannot be added to any group until a vehicle of theirs is approved** (the API refuses, not just the screen).
5. Still open (defaults used): who may suspend (admin and operations, reason required), sender of the acceptance email (the standard company sender), partner edits to their own business details (staff only).

## 7. Risks and edge cases
- A suspended partner with committed jobs: staff see a warning listing them; jobs are not silently dropped.
- Duplicate registration plates between partners or with company fleet vehicles: reject with a clear message.
- A vehicle's category must match the group's definition; mis-categorised vehicles are the likeliest reason a partner appears "not eligible", so the reason text must be explicit.
- Document expiry: the daily alerts already warn staff; also warn the partner by notification and email 30 and 7 days before.
- Rejected applicants who re-apply: reuse the account, start a new application.
- Data protection: partner documents and vehicle records are covered by the retention rules; add them to the deletion/export procedure.

---

## 8. Build status (2026-10-25)

| Phase | Status |
|---|---|
| 1 Acceptance, rejection and "more information" email and notice | Done |
| 2 Partner directory, detail, edit, status (API, web, mobile admin list and status) | Done |
| 3 Partner vehicles: add and edit (web, mobile), mandatory documents, staff approval gate, re-approval on every edit | Done. Vehicle document upload is on the web console; the phone app shows what is missing but does not yet upload (needs an image/document picker package). |
| 4 Eligibility, groups from the partner page, auto-join setting (off / pending / approved), areas covered | Done (web); phone shows the partner's group view |
| 5 Getting-started checklist on the partner dashboard | Done (web). Not done: a Partners badge count in the Staff Desk menu (the staff bell already announces new items). |
| 6 Tests | `tests/partner_onboarding.test.js` (35+ checks) is part of the suite runner |

---

## 9. Partner change requests and portal routing (2026-10-25)

- **Partners cannot edit their approved details.** My Details (web, freelance chauffeur and company) shows them read-only. To change something the partner ticks the detail, types the new value, gives a reason and attaches proof (PDF/JPEG/PNG, scanned like every other document). Only one request can wait at a time; a waiting request can be withdrawn.
- **Staff review** sits at the top of the partner page: each request shows old and new values, the reason and the proof (opened by a short-lived signed link). Approve applies the change (audited with before and after) and tells the partner by notice and email; Reject needs a reason. Proof documents are closed with the decision.
- **Sender name** on every partner email is Comfort Chauffeurs; **suspend / reactivate / deactivate** by staff was already in Phase 2.
- **Login routing:** freelance partners now land on the Partner portal and company coordinators on the company portal (previously everyone who was not staff or a company chauffeur landed on the Customer portal).
- Not done: the same request form in the phone app, and a count badge for waiting change requests in the Staff Desk menu (the staff bell already announces them).
