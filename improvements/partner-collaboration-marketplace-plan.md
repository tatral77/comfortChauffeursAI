# Plan: partner collaboration marketplace, calendars, earnings and plans

Status: plan only. Nothing here is built yet.

## 1. What you asked for, and what already exists

| Need | Today | Gap |
|---|---|---|
| Jobs published to groups by vehicle type, single or multi-vehicle | Done. Dispatch groups per vehicle category and area, eligibility, auto-join, opportunities per vehicle (`opportunities`, `dispatch_groups`). A multi-vehicle booking already becomes one opportunity per vehicle. | Only **our staff** can publish. Partner companies cannot publish their own jobs. |
| Job details (pickup, drop-off, time, requirements, rate) | Done for our own jobs. | Needs the same form for a partner-published job, with a rate the publisher sets. |
| Customer details visible only after a chauffeur is chosen; customer told who is coming | Done (chauffeur name and vehicle shown and notified only after the chauffeur accepts). | Partner-to-partner jobs need a rule about whose customer it is (see 3.2). |
| Money: paid to company, paid to chauffeur, cash collected, share kept, remainder paid by hand/online or netted against a later job | Done between **us and each supplier**: collections, verification, settlements, adjustments, holds, running position (`ledger`, `supplier-accounts`). | Not between **two partners**, and not "adjust against next booking" as a one-click action. |
| Calendar for external chauffeurs, company chauffeurs and admin | Admin and company chauffeurs have booking lists and some date views; no real calendar for freelance partners or partner companies. | Build a shared calendar component (web + phone). |
| Earnings by day, week, month, year for a partner | Partners see earnings and a statement. | Period summaries, charts, export. |
| Free now, subscription plans later, with booking quotas | Nothing. | Plans, quotas, metering, billing. Build the metering now, switch billing on later. |

The big new idea is **partner-published jobs**. Everything else extends what is there.

## 2. Principles

1. One job model. A job published by us and a job published by a partner company are the same `booking_job` / `opportunity` with a `published_by_provider_id` (null = us). All dispatch, offers, messaging and reviews keep working.
2. The platform is the intermediary. Money between partners goes through the existing ledger with the platform as the third party, so every balance is explainable and auditable.
3. Quotas and fees are configuration, not code. Free now means every plan is "Free, unlimited" until we set limits.
4. Privacy by stage: a chauffeur sees only the area and time until selected, and the full customer details after selection (already the rule for our jobs).

## 3. Design

### 3.1 Publishing a job (partner company)

- New portal page **Publish a job** (web and phone) for partner companies: pickup, drop-off, date and time, passengers and luggage, requirements, one or more vehicle types (each with its own rate), and the group audience (default: all eligible groups for that vehicle type).
- On publish: a job is created with `published_by_provider_id`, one opportunity per vehicle type, and it is released automatically to the groups for that vehicle type (reuse `OpportunitiesService`). Our staff see every published job and can pause or withdraw it (moderation).
- Rate: the publisher states the fixed rate per vehicle. Responding chauffeurs can accept at that rate or quote a different one (existing quotation flow), and the publisher chooses.
- Selection: the publisher picks the chauffeur (or "first to accept"). On selection the chauffeur sees the customer and trip details, the customer is notified (email, notice, push) with the chauffeur and vehicle, and a conversation opens between the three parties through the platform (existing messages).
- Guard rails: a publisher can only publish if active, documents in date, and within plan quota (3.5). A partner cannot publish to a group it is a member of for the same job unless allowed (conflict rule, setting).

### 3.2 Whose customer and who is paid

Add `customer_owner` on the job: `platform` (our customer) or `publisher` (the partner company's own customer). Money flows:

- **Platform job** (today): customer pays us or the chauffeur; the ledger records collections and settlements.
- **Partner-published job**: the publisher collects from their customer outside the platform (or through ours later). The platform records **what the publisher owes the chauffeur** (agreed rate less any platform fee) and what the chauffeur collected. Settlement is between publisher and chauffeur, tracked by the platform.

### 3.3 Accounts and settlement (extend the ledger)

- Generalise the account from "supplier vs company" to "account holder vs counterparty" (company, publisher partner or chauffeur). Each booking creates journal lines: amount due to chauffeur, cash collected by chauffeur, platform fee, and the net position between the two parties.
- Collections already model cash collected by a chauffeur. Add a **share calculation** screen: collected, chauffeur share kept, remainder due, with the result created as a settlement request.
- Settlement options (existing): hand over, online transfer with reference and proof, and a new **carry forward**: apply the remainder against the next booking between the same two parties (creates a netting entry, visible on both statements and reversible by staff).
- Disputes, holds and overdue reminders reuse the existing flows, now per counterparty pair.
- Each party sees a plain statement: "You owe X / X owes you", every line linked to a booking.

### 3.4 Calendars and earnings

- **Calendar** (one component, three roles): month, week and day views; jobs coloured by status (offered, accepted, in progress, completed, cancelled); click opens the job; conflicts flagged (two jobs overlapping for the same chauffeur or vehicle); availability blocks ("not available") that also stop the chauffeur appearing eligible for those slots. Admin sees all, company chauffeurs see theirs, freelance partners see theirs, partner companies see their chauffeurs and fleet. Phone gets agenda plus week view, and an "add to phone calendar" (ICS) link.
- **Earnings** for partners: today, this week, month, year and custom range; completed jobs, gross, platform fee, cash collected, net due; a trend chart; CSV export; tax-year summary. Same numbers as the ledger, so they always agree with statements.

### 3.5 Plans and quotas (built now, billed later)

- Tables: `plans` (code, name, monthly price, publish_quota, receive_quota, features), `provider_plans` (provider, plan, status, period start/end), `usage_events` (provider, kind = published | received, job id, month).
- Everyone starts on **Free (unlimited)**. Metering still records usage, so we know the real volumes before choosing prices.
- When we later set limits: publishing a job checks the publisher's remaining quota; accepting or being awarded a job checks the chauffeur's. Warn at 80 %, block at 100 % with an upgrade prompt. Staff can grant extra bookings or override per partner.
- Billing later: Stripe subscriptions (already integrated for payments), invoices, failed-payment grace and downgrade rules. Not in the first release.
- Admin screen: plans, who is on what, usage this month, overrides.

## 4. Phases

| Phase | Scope | Notes |
|---|---|---|
| 1 | Data model: `published_by_provider_id`, `customer_owner`, plans and usage tables, usage metering on publish/accept (no limits) | Small, safe, migrations only plus metering |
| 2 | Partner publish flow (API, web, phone), automatic release to groups, staff moderation, selection and customer notification | Biggest phase |
| 3 | Ledger generalised to partner-to-partner, share calculation, carry-forward netting, statements | Needs finance sign-off on rules |
| 4 | Calendars (web and phone) with conflicts and availability blocks | Independent of 2 and 3 |
| 5 | Earnings by period with charts and export | Reads from the ledger |
| 6 | Plans: admin screens, quota enforcement switch, then billing | Enforcement off until you decide limits |

Phases 4 and 5 can run in parallel with 2 and 3.

## 5. Decisions needed from you

1. **Customer ownership:** when a partner company publishes a job, do they collect from their customer themselves (assumed), or should customers pay through us?
2. **Platform fee** on partner-to-partner jobs: none for now, or a percentage we record from day one (even if not charged)?
3. **First to accept vs publisher chooses:** which is the default, and can the publisher choose per job?
4. **Can a partner company publish to groups it belongs to** (so two members trade jobs), or only to groups it is not in?
5. **Carry-forward netting:** may it cross different bookings of different customers between the same two parties (assumed yes, with both sides' consent shown on the statement)?
6. **Moderation:** do our staff approve each partner-published job before release, or only review after the fact?
7. **Plans:** names and the first quota numbers are not needed yet; confirm that quotas count *published* jobs for companies and *awarded* jobs for chauffeurs.

## 6. Risks and how we handle them

- **Disintermediation** (partners swap numbers and trade off-platform): customer details only after selection, in-app messaging, and the ledger as the place the money is tracked.
- **Double-booking** of a chauffeur or vehicle: conflict checks at acceptance, using the calendar's blocks.
- **Disputes over cash**: every collection needs a record, proof for transfers, and the existing verification and dispute workflow, now between two parties with staff as arbiter.
- **Quota surprises** when billing starts: meter from day one, warn at 80 %, notify before enforcement begins.

## 7. Testing

New suites in `scripts/run-suites.js`: partner publishing and release to groups; multi-vehicle partner job; selection reveals customer details only then; customer notification; partner ledger (collect, share, settle, carry forward, reverse); calendar conflicts; earnings equals ledger; quota metering and enforcement (on and off); privacy checks (non-selected chauffeurs never see customer details).
