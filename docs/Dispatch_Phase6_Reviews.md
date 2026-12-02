# Dispatch Phase 6: customer ratings and ride comments

Migration `db/migrations/20261103000001_ride_reviews.sql` (additive, re-runnable). Apply with
`node scripts/migrate-all.js --env=apps/api/.env --from=20261103000001 --no-seed`.

## Customer
After a journey is **completed**, the customer of that booking can give 1 to 5 stars, optional category stars (punctuality, professionalism, vehicle condition, comfort) and a comment of up to 2,000 characters (web: booking page "Rate your chauffeur"; mobile: trip screen).
- Only the booking's own customer, only for a completed (not cancelled, no-show or still running) job. Anyone else gets "not found".
- **One review per customer and job**; a multi-vehicle booking has a separate review for each vehicle's chauffeur.
- **Submission window** (default 14 days after completion) and **edit window** (default 24 hours after sending) are settings (`business_settings.reviews`, administrators change them at `PUT /admin/reviews/settings`). Each edit keeps the earlier version (`customer_review_revisions`).
- **Withdrawing** erases the comment everywhere (including earlier versions), hides the review so it no longer counts, and staff cannot restore it.
- **The right chauffeur.** The review is linked, once, at submission, to the chauffeur on the journey's *completed* event (and that job's supplier), not to whoever holds the job later. A test reassigns the job after completion and checks the review stays with the chauffeur who drove.

## Chauffeurs and suppliers
`GET /chauffeur/reviews` and `GET /supplier/reviews` return the average with review count and the reviews **without** customer name, booking reference or job. Hidden reviews are not shown. They can **report** a review (reason required): it stays visible but flagged until staff decide. The average also appears on the chauffeur's own profile (mobile account), the admin chauffeur view, `GET /admin/ratings/chauffeurs/:id`, `GET /admin/ratings/providers/:id` and in the Phase 4 supplier comparison. Company/supplier ratings are separate from the chauffeur's (a review carries both ids).

## Staff
Admin > Ride Reviews (`GET /admin/ride-reviews`): average, distribution, filters (status, low ratings, chauffeur, supplier), who wrote what. Actions with a mandatory reason: **hide**, **restore**, **dismiss report**. Every action is stored in `review_moderation_events` (append-only: a database rule blocks update and delete) and in the audit log.
**Staff cannot rewrite a rating or comment.** There is no endpoint for it, and a database trigger refuses any change to the stars, comment, chauffeur, supplier, job or customer unless it is the customer's own edit, even with direct SQL.
**Low ratings** (default 2 stars or below, configurable) notify administrators and operations with a link to the booking, also when an edit lowers a rating.

## Rollback
Drop `customer_review_revisions`, the added `customer_reviews` columns (`edit_count`, `edited_at`, `withdrawn_by_customer`, `reported_by_role`, `reported_reason`, `completed_at`), the triggers `trg_protect_customer_review` and `trg_review_moderation_append_only`, and `business_settings.reviews`. Review rows stay.

## Not in this phase / not verified
Rating-based automatic ranking or dispatch is not done (ratings inform the comparison; staff decide). Screens are type-checked only.
