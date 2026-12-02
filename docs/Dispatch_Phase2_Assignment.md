# Dispatch Phase 2: availability and direct assignment

Migration `db/migrations/20261030000001_dispatch_assignment.sql` (additive, safe to run twice). Run it with
`node scripts/migrate-all.js --env=apps/api/.env --from=20261030000001 --no-seed`.

## What changed

**Availability.** Chauffeurs have `availability_status` (available / unavailable), a note, an optional "unavailable until" time and service areas. A chauffeur can change their own status (mobile: Availability and Leave > Available for new jobs) and dispatch can change anyone's (web: Dispatch > Chauffeur availability). Being signed in never makes someone available: the eligible list also checks leave, blocks, existing jobs with travel buffers, documents and vehicle capacity. Working hours (shifts) are shown as a warning only.

**Eligible chauffeurs.** `GET /api/v1/admin/dispatch/jobs/:jobId/eligible` returns every chauffeur and vehicle with the exact reasons they cannot take the job, preferred chauffeurs first, then other free chauffeurs, then those with an overridable conflict, then the rest. A suggested vehicle comes with each chauffeur (their linked vehicle if free).

**Direct assignment** (`POST /admin/assignments`, `POST /admin/assignments/:jobId/reassign`):
- A job that already has a live assignment cannot be assigned again (409). Two administrators racing for the same job: one wins, the other gets 409. A database rule (one live assignment per job) backs this up.
- Rules that can never be overridden: vehicle not active, passenger or large-bag capacity, expired vehicle or chauffeur documents (MOT, insurance, PHV, DVLA, DBS, medical), inactive chauffeur, inactive or missing supplier account.
- Conflicts an administrator may override, with a written reason of at least 5 characters: chauffeur marked unavailable, chauffeur or vehicle block, approved leave, chauffeur or vehicle already booked in the window. Operations staff get 403. The override is stored on the assignment (`override_reason`, `override_by`) and in `audit_events` (`job.assigned_with_override`). An overridden clash is stored as a reservation with status `overridden` because the database refuses two overlapping `committed` reservations; later checks treat `overridden` as busy.
- Compensation is per assignment: `none`, `salaried`, `per_job` (whole pence) or `supplier_fee` (whole pence). A chauffeur's `engagement` is `company` or `supplier`; a company chauffeur can never get a supplier fee, and a supplier chauffeur cannot be given salaried or per-job pay. Existing chauffeurs default to `company`; users with the external chauffeur role were set to `supplier`.
- Buffers and the acknowledgement period come from `business_settings` key `dispatch` (defaults 45 / 45 minutes and 30 minutes; read `GET /admin/dispatch/settings`, change `PUT` as administrator).

**Acknowledgement.** Each assignment gets `acknowledgement_due_at` (never later than the pickup). The notification text says when to reply and opens the job. Acknowledging clears the deadline. Declining (`POST /chauffeur/jobs/:id/decline`, mobile "I cannot take this transfer") or missing the deadline (checked every minute by `AcknowledgementSweeperService`, or `POST /admin/dispatch/acknowledgement-sweep`) gives: assignment `declined` / `timed_out`, reservations released, job `dispatch_state = reassignment_required`, an assignment-history row, an open operational task, an audit event and a notification to admin and operations that opens the booking. Nothing is offered to anyone else automatically. Earlier assignments are kept with their reasons (`GET /admin/dispatch/jobs/:jobId/assignments`).

**Dispatch board.** `GET /admin/dispatch/board` returns jobs once each in six groups (unassigned, offered externally, assigned, in progress, completed, cancelled) with filters: date range, booking type, pickup and destination area, vehicle type/make/model, chauffeur, supplier, dispatch status, ride status, availability and preferred.

## Bug fixed on the way
`assignments` had `UNIQUE (job_id, status)`, so a job could only ever have one released or declined row; a second decline or a reassignment after a release would have failed. It is replaced by "one live assignment per job".
The chauffeur screens Availability, Account, Defects, Expenses and Vehicle check called `http://localhost:4000` directly, so they could not work on a phone; they now use the app's configured API address.

## Screens
Web: **Admin > Dispatch** rewritten (filters, six groups, awaiting-acknowledgement and overdue badges, chauffeur picker with reasons, compensation, override box for administrators, availability panel). Mobile admin: **Dispatch** uses the eligible list, shows conflicts and the override box, and flags jobs that need reassignment. Mobile chauffeur: availability switch and decline button.

## Rollback
Drop the new `assignments` columns (`compensation_*`), `chauffeurs.availability_*`, `service_areas`, `engagement`, the index `uq_assignments_one_live_per_job`, and the `business_settings` row `dispatch`. Re-adding `UNIQUE (job_id, status)` would fail once a job has two declined rows. Set `ACK_SWEEPER=false` to stop the minute-by-minute check without a deploy.

## Not verified here
The web and mobile screens are type-checked only (no browser or phone run in this environment). Real push delivery still needs the Expo project id and credentials.
