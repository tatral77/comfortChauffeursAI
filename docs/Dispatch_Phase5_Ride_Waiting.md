# Dispatch Phase 5: ride execution and waiting sessions

Migration `db/migrations/20261102000001_ride_execution.sql` (additive). Apply with
`node scripts/migrate-all.js --env=apps/api/.env --from=20261102000001 --no-seed`.

## Ride workflow
Acknowledge, en route, arrived, passenger onboard, in progress, completed (and no-show) already existed; this phase hardens them.
- Every transition lands in `ride_status_history` with the job, **assignment**, previous and new status, acting user, time, optional location and the note/reason, plus the phone's event id.
- A repeated `client_event_id` changes nothing. The status check and change now happen together with the job row locked, so two taps cannot both apply.
- The server validates the reported time: not in the future (more than 5 minutes), and an event reported earlier than the previous one, or arriving more than 10 minutes after it happened, is accepted but **flagged** (`service_events.review_flag`) for review.
- External-supplier chauffeurs with a named driver account can use the same actions. Administrators can correct a status with a reason (`POST /admin/jobs/:jobId/ride-status`, admin only); the history keeps it as an `admin_correction`.
- Multi-stop journeys: a vehicle's stops happen inside "in progress"; waits are tied to a stop with `stop_reference`. Different legs or days are separate jobs.

## Waiting
- **Start / End waiting** (`POST /chauffeur/jobs/:id/waiting/start|end`) once the chauffeur has arrived (arrived, passenger onboard, in progress), including at intermediate stops. A job can have **many** sessions but only **one active** at a time (database rule plus row lock). Different vehicles in one booking are separate jobs and wait independently.
- Waiting is an overlay. It never changes the ride status and never completes or cancels the ride.
- **Duplicate protection.** Start and end each carry a unique event id; repeating one returns the same session. A second tap with a new id while already waiting gets 409. Overlapping times, an end before the start and future times are refused. Unusually long (over 8 hours), late-synced or out-of-stage events are accepted and flagged.
- **Completing with a wait open** is refused (409 `waiting_open`) until the chauffeur chooses `end_now` or `discard` (discard needs a note and is recorded as waived, flagged `discarded_at_completion`).
- Each session stores start/end, duration, reason, stop, notes, the **rule version and a snapshot of the rule**, allowance applied, billable minutes, customer charge, supplier compensation, status (active, ended, approved, disputed, adjusted) and flags.

## Charges (Admin > Booking > Waiting time; or `PUT /admin/jobs/:jobId/waiting-rule`)
Per vehicle/job: free minutes, allowance **per job or per wait**, **separate hourly rates** for the customer and for the chauffeur/supplier, billing step, rounding (up/nearest/down), optional customer maximum, approval required or automatic. A job without a rule gets the default in `business_settings.waiting` (zero rates: nothing is charged until set). All arithmetic is whole seconds, minutes and pence. Ended sessions keep the rule they were calculated with; **Recalculate** (admin or finance, with a reason) applies the current rule and is audited with before/after.
Staff can **approve**, **dispute** or **correct** (times or waive; reason of at least 5 characters, overlap checks, before/after in `audit_events`). Booking-level totals add all vehicles: waited time, billable minutes, customer charge confirmed / awaiting approval / disputed, and supplier compensation.

## Who sees what
Customers (`GET /customer/bookings/:reference/waiting`, shown on their booking): each wait, free time, charged time, the charge, status and how it is calculated; never supplier compensation, chauffeur notes or internals. Chauffeurs see durations and their own compensation, not the customer charge. Nothing charges a stored card: waiting charges are added to the invoice only after staff confirm them.

## Offline (mobile)
Start/end waiting and all ride actions queue on the phone with their event id and the real time, show "N updates waiting to send", and replay in order when back online; the server validates order and duration and flags oddities. A bug that dropped queued events after the first failed send during replay is fixed. Finishing a ride with an open wait needs a connection.

## Rollback
Drop the new `service_events` and `waiting_sessions` columns and indexes, restore the previous `record_ride_status_history()` and delete `business_settings.waiting`. Ride history rows stay.

## Not verified here
Screens are type-checked only (no device run). Multi-stop journeys use one job per leg; there is no separate stop-by-stop status.
