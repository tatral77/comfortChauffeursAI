# Dispatch Phase 9: mobile booking management and communication

Migration `db/migrations/20261106000001_mobile_workspace.sql` (additive, re-runnable). Apply with
`node scripts/migrate-all.js --env=apps/api/.env --from=20261106000001 --no-seed`.
It adds `booking_messages.channel / job_id / sender_role`, a `message_reads` table, and a `messaging` business setting
(`driverChatClosesHoursAfterJob` 24, `maxMessageLength` 1000, `maxMessagesPerMinute` 20). Existing messages become channel `booking`, so the
customer booking thread is unchanged. Rollback: drop `message_reads` and the three columns (driver messages are lost; export first).

## Workspaces
| Workspace | Who | What |
|---|---|---|
| Admin | admin, operations, customer support, finance (per feature) | New booking, booking operations (edit, add vehicle, cancel, quotation, payment link, conversation), dispatch (Live, Chauffeurs, Offered), supplier groups, supplier accounts, refunds |
| Chauffeur | company chauffeurs | Jobs, conversation with customer and dispatch, earnings, ratings (anonymous), collections |
| External chauffeur | freelancers | Opportunities, own jobs, own account. **No company management.** |
| Partner company | company coordinators only | Opportunities and quotes, nominate driver and vehicle, substitute, job monitoring, statements |
| Customer | customers | Trip with conversation once a chauffeur is assigned |

Notification links are workspace-aware (`common/routes.ts`): the same supplier alert opens the freelancer or the partner-company screen. A test
checks that every route string in the API points to a screen that exists in the app.

## Conversations (`/conversations/jobs/:jobId`)
- Exist only after a chauffeur is assigned. Before that, customers get 409 and a supplier that only bid gets **404**, the same as a job that does not exist, so unsuccessful bidders never reach customer channels.
- Staff, the booking's customer and the assigned chauffeur only; everyone else 404. Unread counts per person (`GET /conversations/unread`), mark-read, rate limit, length limit, empty refused.
- No phone numbers or emails travel in the conversation; the customer always has the dispatch number. The chauffeur view carries no booking reference.
- Closed when the journey is cancelled (which also unassigns the chauffeur) or a configurable time after it ends. Attachments are not supported. No WhatsApp automation; call actions use the dispatch number.
- Notifications are best effort. A failing push provider never affects the message or booking state (a test covers it).

## Staff booking management
`POST admin/staff-bookings` (customer terms must be confirmed; recorded in internal notes), `PATCH admin/jobs/:id` (reason required, audited, refused once started),
`POST admin/bookings/:id/jobs` (multi-vehicle), `POST admin/jobs/:id/cancel` (reason, releases the chauffeur and reservations, withdraws open opportunities).
An edit re-validates the assigned chauffeur and vehicle and asks for reconfirmation if needed, withdraws stale opportunities, and notifies the chauffeur and supplier. **Customer and supplier quotations stay separate**: an edit never changes a quotation; the response reminds staff to issue a revised one.

## Company permissions
Allocation, substitution and nomination require the coordinator role (`requireCompanyCoordinator`); named drivers and vehicles must belong to the company and be approved. Freelancers cannot do either.

## Known gaps
- A provider coordinator can still link any chauffeur or vehicle record as approved themselves (documented earlier; the phase 4 tests rely on it). Approval by staff should be enforced before go-live.
- Screens are type-checked but not run on a device; real push needs an EAS project id and credentials.
- The web admin was not changed in this phase.

## Tests
`tests/dispatch_mobile.test.js` (13 checks) plus the full regression of 27 suites against the capture database.
