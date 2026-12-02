# Comfort Chauffeurs: System Inventory

Prepared for the writer of the non-technical user guide. **Brought fully up to date on 2026-10-25**, after the password reset, account, settings, staff web, partner and phone work described in section 6. Every item has its source file in square brackets, relative to the repository root `E:\ComfortChauffeurs`. Nothing here was changed in the code. No passwords, keys or customer data are included.

How to read this document:
- "Web" means the Next.js website in `apps/web`. "Mobile" means the Expo phone app in `apps/mobile`. "API" means the NestJS back end in `apps/api`.
- Money is in pounds sterling. The system stores amounts in pence internally.
- Where something looks unfinished, switched off, or different between web and mobile, it is marked **GAP** and collected again in section 6.
- Where I could not confirm something from the code, it is marked **UNCLEAR**.

---

## 1. SYSTEM OVERVIEW

### 1.1 What the system does

Comfort Chauffeurs is a London luxury chauffeur business. The system lets the public browse the fleet and services, request a booking (single vehicle, or an event with many vehicles), receive a written quotation, accept it, and follow the journey. The company's staff take and quote bookings, assign their own salaried chauffeurs, or offer jobs to outside partners (freelance chauffeurs and chauffeuring companies) through groups and a quotation marketplace. Chauffeurs run the journey from a phone. Staff manage money owed between the company and suppliers, refunds, documents and website content. [README.md, apps/api/src/app.module.ts]

An important point for the guide: a customer **requests** a booking and then **accepts a quotation written by staff**. There is no instant online price or instant confirmation for a normal booking (see 3.1 and 3.3). [apps/api/src/bookings/bookings.service.ts, apps/api/src/quotes/quotes.service.ts]

### 1.2 Apps involved

| App | Runs on | Who uses it | Source |
|---|---|---|---|
| Public website (home, services, fleet, gallery, journal, about, contact, legal pages, booking forms, "Work with us") | Web (also mirrored in a lighter form in the phone app) | Anyone | `apps/web/src/app` |
| Customer portal | Web and Mobile | Customers | `apps/web/src/app/customer`, `apps/mobile/app/(customer)` |
| Staff desk ("Staff Desk" on web, "Staff & Operations" on mobile) | Web and Mobile (the phone app has a smaller set of areas) | Admin, operations, finance, customer support, content editor, dispatcher | `apps/web/src/app/admin`, `apps/mobile/app/(admin)` |
| Company chauffeur portal (the company's own salaried chauffeurs) | Web and Mobile (mobile is the main tool) | `company_chauffeur` | `apps/web/src/app/chauffeur`, `apps/mobile/app/(chauffeur)` |
| Freelance partner chauffeur portal ("Independent Partner") | Web and Mobile | `external_chauffeur` | `apps/web/src/app/external-chauffeur`, `apps/mobile/app/(external-chauffeur)` |
| Partner company portal | Web and Mobile (the phone app has a Company tab with chauffeurs, fleet, invoices, settlements, documents, bank details and My details) | `partner_company_coordinator` (and `partner_company_finance`, `partner_company_driver`, see GAPS) | `apps/web/src/app/partner-company`, `apps/mobile/app/(partner-company)` |
| Payment link page | Web only | Anyone holding a link | `apps/web/src/app/pay/[token]` |
| API / back end | Server | All of the above | `apps/api/src` |
| Database | PostgreSQL, 30 migration files | n/a | `db/migrations` |

The phone app is one app that switches "workspace" according to the person's roles. A person with several roles gets a workspace chooser. [apps/mobile/src/auth/AuthContext.tsx, apps/mobile/app/(auth)/role-select.tsx, apps/mobile/src/components/RoleSwitcher.tsx]

### 1.3 User types (roles) and what each may do

The roles are defined in [packages/contracts/src/auth.ts]. What each may do is enforced by the API ("roles" columns in section 7) and by the menu filters. Summary:

| Role | Where they work | What they can do |
|---|---|---|
| `customer` | Customer portal (web, mobile) | Book (single vehicle, and event or multi-vehicle on web and phone), view their own bookings, accept or decline quotations, request changes or cancellation, message the chauffeur or office, pay, review a completed journey, claim a guest booking, edit their name and phone, change their password, download their data and ask to close their account. Sees only their own data. [apps/api/src/auth/auth.service.ts getCapabilitiesForRoles] |
| `admin` | Staff Desk | Everything, including the Settings screen and feature switches, audit log, groups, the opening balance, and completing customer account closures. |
| `operations` | Staff Desk | Bookings, quotes, dispatch, fleet and chauffeurs, partners and compliance, marketplace, refunds, reports. Cannot see the audit log, the finance console, settings or feature switches (administrator only). |
| `dispatcher` | **GAP**: has a few dispatch permissions in the API, but no web menu entry. On the phone it opens the Staff workspace but `canAccess` has no `dispatcher` entry, so most areas are hidden. [apps/mobile/src/admin/adminApi.ts] |
| `finance` | Staff Desk | Dashboard, Event Bookings, Quotes, Partners (read), Payments & Refunds, Supplier Accounts, Finance Console, Reports (money reports). |
| `customer_support` | Staff Desk | Dashboard, Bookings, Event Bookings, Ride Reviews, Enquiries, Customers; can create a booking for a customer and resend enquiry emails; sees account closure requests (an administrator decides). |
| `content_editor` | Staff Desk | CMS Content and Site Content only. |
| `company_chauffeur` | Company chauffeur portal | See assigned jobs, update ride status, vehicle checks, defects, expenses, availability and leave, ratings. |
| `external_chauffeur` | Partner portal | Application, documents, vehicles, available jobs (accept at a fixed rate or send a quotation), awarded jobs, collections, account statement, change requests. |
| `partner_company_coordinator` | Partner company portal | Same marketplace actions for the company; names the chauffeur and vehicle for a job; manages the company's linked chauffeurs and vehicles. |
| `partner_company_finance`, `partner_company_driver` | **GAP**: roles exist in the type list; no screens or menus are dedicated to them. |
| `partner_applicant` | Role exists in the type list; **UNCLEAR** whether any code assigns it. A new work-with-us applicant has the `customer` role until approved. |

A new person registering gets the `customer` role. [apps/api/src/auth/auth.service.ts line ~119]

Staff menus are filtered by role in this order: Dashboard, Dispatch Console, Supplier Marketplace, Fleet & Chauffeurs, Partners & Compliance, Bookings, Event Bookings, Quotes, Ride Reviews, Payments & Refunds, Supplier Accounts, **Finance Console**, **Reports**, Enquiries, Customers, Audit Log, **Settings**, CMS Content, Site Content. [apps/web/src/app/admin/layout.tsx]

### 1.4 Countries, currencies, languages

- Country and area: United Kingdom, London and major UK airports. Time zone `Europe/London`. [packages/contracts/src/constants.ts]
- Currency: pounds sterling (GBP, £) only. VAT is 20 % in quotes (see 3.3).
- Airports offered in the booking forms: Heathrow (LHR), Gatwick (LGW), Stansted (STN), Luton (LTN), London City (LCY), "Other airport". [packages/contracts/src/constants.ts]
- Language: English only. No language switcher or translation files were found.
- Office details shown across the system (phone, email, address, hours): from `BUSINESS_INFO`. [packages/contracts/src/constants.ts]

---

## 2. ONE CHAPTER PER USER PORTAL

Conventions: `*` means required. "Web" and "Mobile" differences are given at the end of each chapter.

### 2.1 Public website and public phone screens

#### Sign-up, log-in, password reset (applies to every portal)

- **Create an account** (customers): web `/auth/register` and mobile "Create Private Account". Fields: full name (2 to 120 characters)*, email*, phone (optional; the web labels it optional, mobile labels it "telephone (mobile)"), password* (the **API requires 10 to 128 characters**; length is the only rule). The web form now also says 10 and checks it before sending (fixed 2026-10-25). On success the person is signed in as a customer. [apps/web/src/app/auth/register/page.tsx, apps/mobile/app/(auth)/register.tsx, apps/api/src/auth/dto/auth.dto.ts]
- **Log in**: web `/auth/login`, mobile "Sign in to portal". Email and password. After five wrong passwords the account is locked for 15 minutes. A suspended account is refused with a message to contact the office. Signing in sends a person to the right place by role: staff to `/admin/dashboard`, company chauffeur to `/chauffeur/dashboard`, freelance partner to `/external-chauffeur/dashboard`, partner company coordinator to `/partner-company/dashboard`, everyone else to `/customer/dashboard`. [apps/api/src/auth/auth.service.ts, apps/web/src/app/auth/login/page.tsx, apps/web/src/lib/portals.ts]
  - The sign-in screens contain "Quick Demo Access" (web) and "Quick Demo Personas" (phone) shortcuts. They are shown only in development builds (web: not in production and only when `NEXT_PUBLIC_SHOW_DEMO_LOGINS=true`; phone: development builds only), so they must **not** be described in the guide. [apps/web/src/app/auth/login/page.tsx, apps/mobile/app/(auth)/login.tsx]
- **Return address**: the web login page returns a person to the page named in `?next=` or `?redirect=` (both are now honoured). [apps/web/src/app/auth/login/page.tsx, apps/web/src/app/work-with-us/WorkWithUsClient.tsx, apps/web/src/app/external-chauffeur/layout.tsx]
- **Stay signed in**: access tokens are short-lived and refreshed automatically; refresh tokens last 30 days and rotate; reuse of an old refresh token signs the person out everywhere. [apps/api/src/auth/auth.service.ts, apps/web/src/components/AuthKeepAlive.tsx]
- **Forgot password** (fixed 2026-10-25): on the web, "Forgot password?" on sign-in opens `/auth/forgot-password` (email only; the reply is always the same so nobody can tell whether an account exists). The emailed link (valid 1 hour, one use, replaced by any newer request) opens `/auth/reset-password`: new password typed twice, at least 10 characters; on success the person is signed out everywhere and goes to sign in. The email-verification link (valid 24 hours) opens `/auth/verify-email`. On the phone, "Forgot password?" opens "Reset Password": enter email, "Send reset link"; the email link opens the same web page in the phone's browser, and the person then signs in in the app. The phone has no in-app new-password screen (by design). [apps/web/src/app/auth/*, apps/web/src/lib/authRecovery.ts, apps/mobile/app/(auth)/recover.tsx, apps/api/src/auth/auth.service.ts]
- **Staff, chauffeur and partner accounts**: no self-service sign-up. Staff and company chauffeurs are created by an administrator (company chauffeurs through Staff Desk, Fleet & Chauffeurs, "Add Company Chauffeur"). Freelance partners and partner companies apply through "Work with us" (see 2.5). There is no invitation-by-email flow for staff. **UNCLEAR** how new staff accounts and their roles are first created (no staff-creation screen was found; the seed data and `users.txt` hint it is done outside the app). [apps/web/src/app/admin/resources/page.tsx, db/seed.sql]
- **Log out**: "Log out"/"Sign out" in the account bar or side panel. The API also invalidates the refresh tokens. [apps/web/src/components/AccountBar.tsx, apps/web/src/components/PortalShell.tsx]
- **Cookie notice**: a "Privacy Notice, Reject / Accept" bar. [apps/web/src/components/CookieConsent.tsx]

#### Web navigation (top bar, in order)

Phone and email bar; logo; **Home**, **About Us**, **Services** (drop-down: Airport Transfers, Hourly Hire, Business Travel, Weddings, Events, Airport Meet & Greet, Executive Chauffeur, Corporate Accounts, Event & Multi-Vehicle Booking, All Services), **Our Fleet**, **Gallery**, **Journal**, **Contact Us**; client-portal sign-in icon; **Book Now** button. On a phone-sized web screen the same links appear in a menu, plus a bottom bar with Call, WhatsApp, Book now. [apps/web/src/components/Header.tsx, MobileCtaBar.tsx, TopContactBar.tsx]

Footer: Insured vehicles note, service links, About Us, Our Fleet, Gallery, Journal, Book a Journey, Event & Multi-Vehicle Booking, Work With Us, Contact Us, Terms & Conditions, Privacy Notice, "Get the Comfort Chauffeurs app" badges, social links. [apps/web/src/components/Footer.tsx, AppBadges.tsx]

#### Public pages

| Page | Address | What it shows / does | Source |
|---|---|---|---|
| Home | `/` | Hero slider with a quick-quote form (journey type, pickup, drop-off, date and time), popular vehicles, services, reference price table ("Central London price guide": hourly, 10-hour day, Heathrow to Mayfair), reasons to choose, FAQ, reviews, headline figures, message from the CEO, journal teaser, call-to-action. | `app/page.tsx`, `components/Hero.tsx`, `QuickQuote.tsx`, `HomeSections.tsx` |
| About Us | `/about-us` | Story, values, team (content edited in Site Content). | `app/about-us/page.tsx` |
| Services | `/services`, `/services/[slug]`, `/services/airport-transfers`, `/hourly-hire`, `/business-travel`, `/weddings`, `/events` | Description, benefits, FAQ, related vehicles, price tables for airport transfers to Mayfair by vehicle. `[slug]` pages (Airport Meet & Greet, Executive Chauffeur, Corporate Accounts) are generated from stored page content. | `app/services/**` |
| Airports | `/airports`, `/airports/[airport]` | Airport chauffeur transfer pages. Not in the main menu. **UNCLEAR** how the airport list is filled. | `app/airports/**` |
| Our Fleet | `/our-fleet` | Filterable list: type, seats, fuel, transmission, sort by recommended / hourly rate low to high or high to low / most seats; "Compare" table. | `components/FleetBrowser.tsx`, `FleetCompare.tsx` |
| Vehicle page | `/our-fleet/[slug]` | Photos, capacity, luggage, hourly minimum, specifications, features, rates (hourly, 10-hour day, excess hour, outside London per mile, Heathrow/Gatwick/Stansted/Luton to Mayfair), "Book online" and "Request a quote" buttons. | `app/our-fleet/[slug]/page.tsx` |
| Gallery | `/gallery` | Photo grid by category with a viewer. | `components/GalleryView.tsx` |
| Journal | `/blog`, `/blog/[slug]` | Articles. | `app/blog/**` |
| Contact Us | `/contact-us` | Phone, email, address, hours, WhatsApp link, map, enquiry form (see below). | `app/contact-us/page.tsx`, `components/ContactForm.tsx` |
| Terms, Privacy | `/terms`, `/privacy` | Legal text. The terms page says commercial cancellation windows, waiting fees and flight delay allowances are "subject to final written confirmation". | `app/terms/page.tsx`, `app/privacy/page.tsx` |
| Work with us | `/work-with-us` | Partner application (see 2.5). | `app/work-with-us/**` |
| Pay by link | `/pay/[token]` | Hosted "Secure payment" page for a payment link sent by staff (see 3.4). | `app/pay/[token]/page.tsx` |
| Search and robots | `/sitemap.xml`, `/robots.txt` | Generated. | `app/sitemap.ts`, `app/robots.ts` |

**Contact form** (web): name*, email*, telephone (optional), service of interest (optional drop-down), subject (optional), message*, a hidden "leave blank" trap field, and a "type the characters" image check (letters, not case sensitive; a new set can be requested). "Send Message". The office is emailed and the sender receives an acknowledgement; staff see it under Enquiries. The image check can be switched off by setting `CAPTCHA_REQUIRED=false`. [apps/web/src/components/ContactForm.tsx, apps/api/src/contact/*]

**Single-vehicle booking form** (web `/book`, 4 steps; mobile "Reserve Transfer" has the same steps): [apps/web/src/components/BookingWizard.tsx, apps/mobile/app/(customer)/book.tsx]
1. **Service and route**: service type: Point-to-point transfer, Airport pickup (inbound landing), Airport drop-off (outbound departure), Hourly hire (minimum 6 hours). Pickup address*, drop-off address*, pickup date and time* (London time). Hourly hire adds a duration (minimum 6 hours). Airport pickup adds arrival airport*, terminal, flight number (a missing flight number only flags the request for staff review), airline, signboard name for meet-and-greet. Airport drop-off adds departure airport*, outbound flight number, desired airport arrival time. Point-to-point has no drop-off time (a drop-off time is set 2 hours after pickup if missing).
2. **Vehicle and load**: choose a vehicle card; passengers (at least 1), large suitcases, cabin bags, special baggage notes (golf clubs), **child seats** (none, 1 or 2; any booking) and, for airport transfers only, **airport parking** and **terminal meet and greet** (both off unless chosen; the quotation form adds a line for each only when chosen). The number of passengers cannot exceed the vehicle's passenger seats (set per vehicle in Fleet > Vehicle listings as "Number of passenger seats"); the booking is refused with a message if it does.
3. **Contact details**: booker full name*, email*, phone*; "I am the lead passenger" switch (off asks for passenger name and mobile); special requests.
4. **Review and submit**: summary and an "Important notice" (subject to availability and written confirmation; prices subject to VAT, car park and airport fees); tick to accept the Terms and Privacy Notice*.

Rules the system applies on submission: pickup cannot be in the past (5 minutes of grace); hourly hire needs at least 6 hours; airport pickup needs an arrival airport; airport drop-off needs a departure airport; the vehicle must be active. A progress draft is kept on the device. Hero quick-quote values (booking type, pickup, drop-off, date and time) carry into this form. [apps/api/src/bookings/bookings.service.ts, apps/web/src/components/QuickQuote.tsx]

**Event and multi-vehicle booking** (web `/book/comprehensive`): see 3.2. [apps/web/src/components/ComprehensiveBookingForm.tsx]

**Phone public area** (no sign-in): Home ("The Fleet", "Journeys we arrange", sign-in or register buttons, Call / Email / Message), Fleet (specs, capacity, published rates), Contact. [apps/mobile/app/(public)/*]

**Web and mobile differences (public):** the phone app has no Gallery, Journal, About, Services, Terms or Privacy pages. It does have the "Work with us" application (see 2.5). The phone app's contact screen only opens the phone dialler and email app; it has no enquiry form. [apps/mobile/app/(public)/contact.tsx]

---

### 2.2 Customer portal (web and mobile)

**Menus.**
- Web side menu: **Dashboard**, **My Bookings**, **Profile**. [apps/web/src/app/customer/layout.tsx]
- Mobile tabs: **Home**, **Book**, **Trips**, **Chats**, **Account**. Hidden screens reached from buttons: trip details, quotation, receipt, claim guest transfer, documents & billing, inbox, **My Details & Security**, **event booking** (plan and view). [apps/mobile/app/(customer)/_layout.tsx]

**Web pages**

| Page | Address | What it shows and does |
|---|---|---|
| Dashboard | `/customer/dashboard` | "Book Luxury Vehicle" and "Plan an event booking" buttons; recent bookings with status; a **claim a guest booking** box: booking reference + 6-digit code (see 3.7). |
| My Bookings | `/customer/bookings` | List with reference, pickup, route, vehicle, status; event bookings are labelled "Event booking". |
| Booking detail | `/customer/bookings/[reference]` | Journey details, quotation (version, price, expiry), accept / decline; **Request Change** (choose: pickup time, address/route, vehicle upgrade/change, passengers or luggage, flight details; free-text details); **Cancel Journey** (reason); a **Your Chauffeur** block: until the chauffeur accepts it says the chauffeur, vehicle and registration will be confirmed here and by email; once accepted it shows the chauffeur's **first name**, vehicle description, **registration** and **phone number** (tap to call); message thread with the **office** only (the three-way journey chat exists on the phone, not on the web); waiting-time charges; review panel after a completed journey (see 3.10); payments and receipts list. |
| Quotation | `/customer/quotes/[id]` | Itemised quotation (description, quantity, unit price, total, subtotal, VAT 20 %, total, payment and commercial terms), expiry; **Accept** and **Decline** (optional reason). Accepting confirms the booking. **Declining keeps the booking open** (status goes back to "requested"); staff are told with the reason and can send a revised quotation. To cancel the journey the customer uses Cancel Journey. |
| Event booking detail | `/customer/comprehensive/[reference]` | Event details, each vehicle's journey with status, quotation lines and terms, **Accept** the whole itinerary, **Request a change** (free text), **Cancel** some journeys (with reason), messages, payments link. |
| Pay | `/customer/payments/[bookingId]` | "Secure Checkout & Payment": choose **Full balance** or **25 % deposit**; card name, number, expiry, CVC. **GAP**: this runs against a test-only payment adapter (see 3.4). |
| Invoices & receipts | `/customer/invoices` | Table: invoice number, booking, date issued, total, paid, status. |
| Profile | `/customer/profile` | Email, status and member-since shown. **Edit** full name (2 to 120 characters) and phone (optional); the email address cannot be changed here (contact the office). **Change password**: current password, new password twice (at least 10 characters); afterwards the person is signed out on every device and signs in again. **Your data**: "Download my data" saves a file with their details, bookings, quotations, requests, messages sent and ratings (no internal notes, no credentials). **Close my account** (customer-only accounts): optional reason; refused while a booking is unfinished; staff complete it (see 3.15). Can be withdrawn while waiting. [app/customer/profile/page.tsx, apps/api/src/auth/account.*.ts] |

**Booking forms**: `/book` and `/book/comprehensive` as in 2.1.

**Mobile screens** [apps/mobile/app/(customer)/*]
- **Home**: "Reserve Your Chauffeur", My Journeys, Claim Transfer, Documents (invoices and quotes), The Fleet, an "Active & Scheduled Itinerary" list.
- **Book**: the same 4 steps as the web, with extras: "use my current location" for pickup, a location permission request, a "VIP specification" panel per vehicle. After sending: "Request recorded" screen with a four-step "What happens next".
- **Trips**: active transfers, quotations and history. **Trip details**: commercial state, service status, finance/settlement state, assigned chauffeur block (first name, phone, vehicle and registration once the chauffeur has accepted; before that "Assignment in Progress"), meeting instructions, change and cancellation requests (with category and details), chat with chauffeur and dispatch, "Repeat booking (new draft)".
- **Quotation review**: accept (with a confirm box) or decline with a reason.
- **Documents & Billing**: quotations, confirmations and invoices list. **Receipt**: booking confirmation. **Claim**: reference + 6-digit code.
- **Chats / Inbox**: conversations per journey.
- **Event booking** (Trips → "Plan an event or multi-vehicle booking"): event name*, type, first and last day*, passengers in total*, organiser name, email and phone*, company to invoice, notes; then "Add a vehicle" for each journey: vehicle, transfer or standby/hire, pickup address*, date* and time* (London), drop-off address*, drop-off time*, passengers*, notes; accept the Terms; "Send my request". Event bookings show in My Journeys as "EVENT BOOKING" and open an **event screen**: status, dates, organiser, the quotation (lines, VAT, total, payment and cancellation terms) with **Accept and confirm**, each vehicle's journey with a status (being arranged / chauffeur confirmed / cancelled), **Cancel some** journeys (reason), **Request a change**, and replies from the team. [app/(customer)/event-new.tsx, event/[reference].tsx]
- **My Details & Security**: edit name and phone, change password, "Download my data" (shares a copy), close or withdraw closing the account. [app/(customer)/profile.tsx]
- **Work With Us** (Account menu): the partner application (see 2.5).
- **Account**: profile card, My Details & Security, Work With Us, Claim Guest Transfer, Documents & Billing, Fleet Specifications, Contact Our Team, notification settings card, sign out. Footer reads "Comfort Chauffeurs, London, Version 2.0.0".

**Statuses a customer sees**
- Booking: `requested` (we have your request), `awaiting_acceptance` (a quotation is waiting for you), `confirmed` (quotation accepted), `in_progress`, `completed`, `cancelled`. [apps/api/src/quotes/quotes.service.ts, apps/web/src/app/admin/bookings/page.tsx]
- Quotation: `issued`, `accepted`, `declined`, `expired`, `superseded` (a newer version replaced it). Quotations expire 72 hours after issue by default. [packages/contracts/src/quotes.ts, apps/api/src/quotes/quotes.service.ts]
- Change and cancellation requests: `pending`, `approved`, `rejected`. [packages/contracts/src/requests.ts]
- Journey (service) status: planned, acknowledged, en route, arrived, passenger on board, in progress, completed, cancelled, no-show. Customers see a simplified view. [packages/contracts/src/dispatch.ts]
- Payment: see 3.4.

**Notifications a customer receives** (email unless stated) [apps/api/src/*]
- Booking request received (acknowledgement with reference and details). [bookings.service.ts]
- Event booking request received. [comprehensive.service.ts]
- Quotation issued ("Official Quotation", with an in-app notice "New Quotation Ready"); quotation accepted (confirmation). [quotes.service.ts]
- Your chauffeur has been assigned: name, vehicle, sent only once the chauffeur has accepted; in-app, push and email; repeated if changed. [notifications.service.ts notifyCustomerChauffeurAssigned]
- New message from your chauffeur or the office (in-app and push; no email). [conversations.service.ts]
- Event quotation ready (in-app). [comprehensive.service.ts]
- Payment link, payment receipt, cash receipt, refund issued (email, plus in-app for refunds). [payment-links.service.ts, finance.service.ts, refunds.service.ts]
- Booking claim verification code (email, valid 15 minutes). [claims.service.ts]
- Password reset and email verification emails (the links open the web pages described in 2.1). [auth.service.ts]
- Account closure: an email confirming the closure, or giving the reason it stays open. [account.service.ts]
- **GAP (still open)**: no notification is sent when staff approve or reject a change request or a cancellation request, or when a booking is cancelled by staff. [apps/api/src/requests/requests.service.ts]
- **No SMS is sent anywhere.** The code contains no SMS service (searched for SMS, Twilio). Push notifications reach the phone app only.

**Settings and profile (mobile)**: a "Push notifications" card with one on/off switch, "register this phone", and "send a test notification". There are no per-category choices. [apps/mobile/src/components/NotificationSettingsCard.tsx, apps/api/src/notifications/notifications.controller.ts]

**Web and mobile differences (customer)**: the phone app adds location-based pickup, push notifications, "repeat booking", offline draft saving and the three-way journey chat; the web adds the invoices and receipts table, the card payment page and the full four-step event form (the phone event form is a single scrolling form with the same information, without "copy to all vehicles", suitcase counts or flight numbers per vehicle). Both can create and manage event bookings, edit the profile, change the password, download data and close the account. The phone has no Gallery, Journal, About, Terms, Privacy or contact form.



---

### 2.3 Staff portal ("Staff Desk" on web, "Staff & Operations" on the phone)

**Who**: admin, operations, finance, customer_support, content_editor (and dispatcher, with the gaps noted in 1.3). Sign-in is the normal sign-in; staff accounts are not created in any screen (see 2.1). [apps/web/src/app/admin/layout.tsx]

**Web menu (in order, role-filtered):** see 1.3 (now including Finance Console, Reports and Settings). Top of the side panel shows the person's name, role and **Sign out**, plus a **notification bell** (tabs: messages, expiry reminders, partners, bookings, other; "Mark all read"). [apps/web/src/components/PortalShell.tsx, StaffNotificationBell.tsx]

**Phone tabs:** Overview, Bookings, Dispatch, Chats, Fleet, More (visible tabs depend on role). "More" lists: Enquiries, Customers, Partners & Compliance, Finance, New booking, Supplier groups, Supplier accounts, Refunds, Website reviews, Reports, Audit log, notification centre, "Check expiring documents now". [apps/mobile/app/(admin)/_layout.tsx, more.tsx, src/admin/adminApi.ts]

#### Web pages

**Dashboard** `/admin/dashboard`: summary tiles and a table of recent bookings (reference, booker, vehicle, pickup time, status, action). Shown to admin, operations, finance, customer support. [app/admin/dashboard/page.tsx, api GET admin/dashboard]

**Bookings** `/admin/bookings`: search (reference, name, email), status filter (Requested, Confirmed, In Progress, Completed, Cancelled), table (reference, booker, vehicle, route, pickup time, status, action). Event bookings are marked. **Booking detail** `/admin/bookings/[id]`: all journey and passenger details, flight details, an **Internal Staff Note** (saved to the audit ledger, not visible to the customer), the message thread with the customer (with a switch to make a message an internal note), a waiting-time panel (rule, sessions, approve/dispute/waive, recalculate), and the button **Issue Official Quote**. Above the details: **Customer requests**: each change request (type and text) and cancellation request (reason) with **Approve / Decline** (note required to decline; approving a cancellation asks for any **cancellation fee in £** and cancels the booking); and **Journey**: **Change this journey** (new pickup date and time in London time, addresses, passengers, notes, a reason of at least 5 characters; the chauffeur is told and must confirm again if the time moved) and **Cancel journey** (reason; the chauffeur and any supplier are told and the car is freed). Approving a change request only records the decision; staff then make the change with "Change this journey". The bookings list has **+ New booking**: how the customer contacted us (phone, email, WhatsApp, walk-in, other), service, vehicle, pickup date and time, addresses, passengers and luggage, customer name, email and phone, whether the customer is the passenger; the customer gets the usual acknowledgement. [app/admin/bookings/**, components/admin/BookingRequestsPanel.tsx, app/admin/bookings/new/page.tsx]

**Event Bookings** `/admin/comprehensive`, `/admin/comprehensive/[id]`: list (reference, event, dates, organiser, vehicles, quotation state "Needs quotation", status). Detail: event and organiser, each vehicle's journey (vehicle, pickup, drop-off, passengers, chauffeur, status), tick journeys to **cancel** them (reason required, optional cancellation fee), **Quotation builder** ("Create quotation" / "Revise and reissue"): lines (description, quantity, price each), discount, VAT (automatic 20 % of the total after discount, none, or a custom amount), payment terms and cancellation terms shown to the customer (default cancellation text: "Cancellations within 48 hours of a journey may incur 50% of that vehicle fee."); history of versions; customer change requests with **Approve / Decline**; messages and payments. Quotation is separate from supplier prices; customers never see supplier prices. [app/admin/comprehensive/**]

**Quotes** `/admin/quotes`, `/admin/quotes/[id]`: table (reference, client, version, total, status, created, actions); **New Quotation**: choose a booking, add line items (description, quantity, price), see Subtotal, VAT (20 %), Calculated total; **Save draft**, **Issue** (emails the customer; booking becomes "awaiting acceptance"), **Re-send email**, **Preview** (as the client sees it), **Delete draft** (red bin; only drafts). [app/admin/quotes/**, api quotes.controller.ts]

**Dispatch Console** `/admin/dispatch`: board of journeys grouped Unassigned, Offered externally, Assigned, In progress, Completed, Cancelled. Filters: from/to date, booking type (point to point, hourly, multi-day), pickup area, destination area, vehicle type/make/model, dispatch status (Unassigned, Offered externally, Assigned, Needs reassignment), ride status (Planned, Acknowledged, En route, Completed, No-show), availability (no chauffeur yet, chauffeur marked unavailable), preferred chauffeurs only. Per journey: **Assign / Reassign / Release**, **Publish to suppliers**, **View responses**, overdue flag, preferred star, chauffeur availability toggle, open escalation tasks with **Resolve** and **Resolve all**. Assignment form: choose chauffeur (preferred first, then available, then others), choose vehicle, chauffeur compensation (Not set yet, Salaried, Fixed pay for this job, Supplier fee payable) with amount in pounds, instructions for the chauffeur, reason when reassigning, and an **administrator override** with a written reason when there is a schedule or availability conflict (recorded in the audit log). Publish form: how suppliers respond (Fixed rate, Request for quotations, Target price), dispatch group, preferred suppliers first for N minutes, who gets the job (an administrator approves, or first eligible to accept), who collects payment from the customer (Comfort Chauffeurs, the supplier, part each, to be confirmed), instructions suppliers may see (no customer details). [app/admin/dispatch/page.tsx, api dispatch.controller.ts, opportunities.controller.ts]

**Supplier Marketplace** `/admin/marketplace` (two tabs): **Opportunities**: filter All / Open / Awarded / Expired / Withdrawn; select one to see the comparison of responses (VAT-inclusive totals, driver named or to be named, calendar clash), **Award**, **Reject**, **Approve** (for accepted fixed-rate offers), **Withdraw opportunity** (reason). **Groups**: create a group (name, vehicle type, make, model, service area), **Find eligible suppliers**, add or approve a supplier, **Make preferred / Not preferred** and order, note, **Suspend**. [app/admin/marketplace/page.tsx]

**Fleet & Chauffeurs** `/admin/resources` (three tabs) and pages: **Fleet (n)**: physical vehicles table (registration, make and model, website listing, status, MOT expiry, insurance expiry, next service) with **Edit**; **Website listings** table (photo, name, category, hourly rate, photos, cars, website visibility); **Chauffeurs (n)**: roster (callsign, name, contact, PHV licence expiry, DVLA expiry, DBS expiry) and **Add Company Chauffeur** (full name*, callsign, email*, phone, PHV driver licence, PHV expiry date); **Leave & Defects (n)**: leave requests to approve or reject, open defect reports to resolve. Vehicle record `/admin/resources/vehicles/[id]` (fuel type, transmission, ULEZ compliant, operating status Active / In maintenance / Inactive / Decommissioned, ownership Owned / Leased / Financed, MOT/tax, insurance, servicing, purchase and finance, amenities, internal notes, link to a website listing). Listing editor `/admin/resources/listings/[id]`: display name*, page address (slug)*, category*, short and full description*, key features, fuel, transmission, feature groups, hourly rate*, minimum hours*, seats and bags labels*, daily hire (10 hours)*, excess hour*, outside-London per-mile*, Heathrow / Gatwick / Stansted / Luton to Mayfair prices*, verified passenger capacity and luggage rules, "operations must review capacity before confirming", display order, search title and description, "Published on the website"; photos (add, reorder, describe, set primary, delete). Deleting a listing is administrator only. [app/admin/resources/**, components/admin/ListingEditor.tsx, api fleet-admin.controller.ts, resources.controller.ts]

**Partners & Compliance** `/admin/providers` (four tabs; `?tab=partners|documents|payables`): **Applications**: list and review work-with-us applications (decisions: approve, reject, ask for more information, with reviewer notes). **Partners**: auto-join setting (Off / add as pending / join straight away; changeable by administrators only), filters (type: freelance chauffeurs or companies; status active, suspended, inactive; search by name, email, phone, registration), table (partner, type, status, vehicles approved and to review, documents to review, groups, joined). Partner detail `/admin/providers/[id]`: **Change requests** with proof (approve applies the change; reject needs a reason), details (editable by staff), people with access, application, vehicles (approve or send back with reason), documents, supplier groups (add, approve, remove), areas covered, recent jobs, history; buttons **Suspend**, **Deactivate**, **Reactivate** (each needs a reason, partner emailed). **Documents**: compliance documents awaiting review (open, approve, reject, flag, with notes) and quarantined files. **Payables**: payable allocations from suppliers (approve, hold) and **Create settlement batch** (reference, bank verification notes), recorded manually: "Zero fake live payments". [app/admin/providers/**, components/admin/PartnersTab.tsx, PartnerGroupsPanel.tsx, PartnerChangeReview.tsx]

**Finance Console** `/admin/finance` (menu item for administrators and finance): tiles (Total Cash Received, Total Invoiced, Outstanding Receivables, Supplier Liabilities), "Create Supplier Settlement Batch" (reference, payable allocation ids one per line), "Execute Batch Payout" (batch id), recent customer invoices table (invoice number, booking, client, gross, paid, status, date). It uses an older approach (typing record ids) alongside the newer Payments and Supplier Accounts pages. [app/admin/finance/page.tsx]

**Payments & Refunds** `/admin/payments`: **New refund** (find booking, choose original payment, route "the company pays the customer" or "the supplier returns it to the customer", amount, reason, evidence such as a signed slip or payout reference); refunds list with **Approve, Reject, Confirm it happened, Credit note, Supplier share**; **Payment link** (booking reference, amount, valid for hours) and its list; **Cash received** (amount, receipt book reference) with **Mark banked**; **Reconcile** (paste the payment provider's payment list as JSON to compare) and "Needs attention" exceptions. Settings (read-only on screen): refunds need approval above £50; cash refunds need evidence. [app/admin/payments/page.tsx, api payments.controller.ts, refunds.service.ts]

**Supplier Accounts** `/admin/supplier-accounts`: list of suppliers with balances, collections to verify, holds; **Check overdue accounts**; select a supplier: **Put on hold / release**, **Collections by the supplier** (Verify, Reject, Dispute, Reverse), **Settlements** (Ask supplier to send money, Record money received, Record payment to supplier; amount, method, reference), **Manual adjustment** (effect: supplier owes less/more, company owes more/less; reason required, audited), **Opening balance** (once; administrator only; supplier owes company or company owes supplier, as-of date), **Statement**. [app/admin/supplier-accounts/page.tsx, api ledger.controller.ts]

**Ride Reviews** `/admin/ride-reviews`: customer ratings of completed journeys; average; filter status (Published, Reported, Hidden), rating (2 or below, 3 or below); **Hide, Restore, Dismiss report**, **History**. Staff cannot edit the customer's stars or words. [app/admin/ride-reviews/page.tsx]

**Enquiries** `/admin/enquiries`: website contact messages (reference, sender, subject, preview, date); **View Full**, **Resend Email**, **Resend Outbox Email**. [app/admin/enquiries/page.tsx]

**Customers** `/admin/customers`: **search** (name, email, phone) and status filter; list (name, email, phone, bookings count, status, joined); **Account closure requests** at the top when any are waiting (customer, email, date, bookings, reason): an administrator chooses **Close account** (removes name, phone and sign-in, keeps booking and payment records, emails the customer; refused while a booking is unfinished) or **Keep open** (reason emailed). There is still no way to suspend or edit a customer here. [app/admin/customers/page.tsx]

**Reports** `/admin/reports`: choose one of the 12 reports (operations see operational ones, finance sees money ones, administrators see all), choose a period (7, 30, 90 days, 12 months, all time), see the explanation of how it is calculated, totals and a table (first 500 rows), and **Export CSV** (recorded in the audit log). [app/admin/reports/page.tsx]

**Settings** `/admin/settings` (administrators): grouped, validated and audited. **Dispatch** (accept within 30 minutes, buffers 45 minutes before and after, "assigned" card 5 minutes); **Waiting time defaults** (free minutes, per job or each wait, customer and chauffeur hourly rates, step, rounding, customer maximum, staff approval); **Customer ratings** (rate within 14 days, edit within 24 hours, low rating at or below 2 stars); **Refunds** (administrator approval above £50, evidence for cash); **Payment links** (valid 72 hours, longest 336); **Supplier accounts** (overdue after 14 days, hold limit £500, automatic hold off, money due within 7 days); **Messaging** (chat closes 24 hours after, 1000 characters, 20 a minute); **Privacy** (location data kept 30 days). Each field shows its unit and limits; money is entered in pounds. **Feature switches**: the nine rollout switches with On/Off and a reason recorded; a banner says whether switches are being enforced on this server. [app/admin/settings/page.tsx, apps/api/src/admin/settings-schema.ts]

**Audit Log** `/admin/audit` (administrator only): timestamp, actor, role, entity, action, metadata. [app/admin/audit/page.tsx]

**CMS Content** `/admin/content`: edit page text for pages (list of pages; status Published or Draft; simple markup: `## Heading`, `### Sub-heading`, `- list`, `**bold**`, `[link](url)`). [app/admin/content/page.tsx, api cms.controller.ts]

**Site Content** `/admin/site-content`: customer **reviews** (reviewer name*, detail, rating, source, link, text*, "I confirm this review is genuine and the customer agreed", show on website, order), **headline figures** (value*, label*, small print, order), **team members** (name*, role, short biography, photo JPEG/PNG/WebP up to 8 MB, order, show on About page), **values** (title*, description*, order). [app/admin/site-content/page.tsx, components/admin/SiteContentTabs.tsx, api site-content.controller.ts]

**Settings**: all of the above business settings now have the Settings screen. Two groups are managed elsewhere: the partner auto-join setting (Partners & Compliance → Partners) and the feature switches (shown on the Settings screen). [apps/api/src/admin/admin.service.ts, feature-flags.controller.ts]

#### Phone differences (staff)

The phone workspace (unchanged in this round) covers: Overview (needs-attention counts), Bookings (search, detail with quotations, change and cancellation approve/reject, messages, internal notes), Dispatch (assign, reassign, release, publish to suppliers, award, withdraw, resolve tasks, chauffeur availability), Chats, Fleet and chauffeurs (vehicle status and dates, leave approve/reject, defect resolve), New booking, Partners (applications approve / ask for info / reject, partners suspend/reactivate/deactivate, documents open/approve/reject/flag), Supplier groups, Supplier accounts, Refunds, Finance (supplier payables approve/hold), Website reviews, Reports (12 reports, filter by period, export CSV), Audit log, Enquiries, Customers. It still lacks: event bookings, site and page content editing, fleet listings, partner detail editing and change-request review, payment links, cash, reconciliation, settings and feature switches, account closure requests. (The web now also has new booking, journey change and cancel, request review and Reports.) [apps/mobile/app/(admin)/*]

**Staff notifications** (in-app and push; the bell on the web): new booking request; new event booking request; change request; cancellation request; quotation accepted; new website enquiry; client or chauffeur message; passenger no-show; leave request; new partner application and resubmission; compliance document to review; partner vehicle added or edited; partner change request; partner eligible for groups; supplier accepted an offer; job awarded to a supplier; supplier has not named a driver; opportunity closed with no award; collection to verify; supplier accounts need attention; refund needs approval; refund failed; payment reconciliation differences; review reported; expiring documents (daily check). [apps/api/src/**/ notifyRoles calls]

---

### 2.4 Company chauffeur portal (the company's own chauffeurs)

**Role**: `company_chauffeur`. Accounts are created by staff (Add Company Chauffeur). The phone app is the main tool; the web has a lighter version. [apps/web/src/app/chauffeur/**, apps/mobile/app/(chauffeur)/*]

**Web menu:** Dashboard, My Jobs, Vehicle Checks & Defects, Shifts & Leave, Licences & Profile. **Phone tabs:** Today, Jobs, Chats, Account; hidden screens: job details, my ratings, pre-service vehicle check, report vehicle defect, log expense, availability and leave. [apps/web/src/app/chauffeur/layout.tsx, apps/mobile/app/(chauffeur)/_layout.tsx]

**Web pages**
- **Dashboard** `/chauffeur/dashboard`: counts (assigned upcoming, active in-flight, completed, weekly shift days), the current service with pickup location and time, destination, passenger contact, assigned vehicle, operations hotline. [app/chauffeur/dashboard/page.tsx]
- **My Jobs** `/chauffeur/jobs`, **job** `/chauffeur/jobs/[id]`: passenger name, direct contact number, passengers and luggage, assigned physical vehicle, flight details, customer notes, a "next operational step" button, standing reminders (arrive 15 minutes before; dress code black suit, white shirt, dark tie; water and Wi-Fi refreshed; flight delays over 45 minutes: tell Dispatch), progression events. **Record Incurred Expense**: category (Parking Fee, Road/Bridge Toll, London Congestion Charge, Airport Dropoff Charge, Other), amount (£), receipt reference. **Report Service Exception**: Passenger No-Show (past grace period), Severe Traffic Delay, Mechanical / Vehicle Breakdown, with notes. [app/chauffeur/jobs/**]
- **Vehicle Checks & Defects** `/chauffeur/vehicle-checks`: choose vehicle; odometer; observations; defect form (vehicle, severity, description). [app/chauffeur/vehicle-checks/page.tsx]
- **Shifts & Leave** `/chauffeur/availability`: scheduled rest days, request leave (start date, end date, reason), history. [app/chauffeur/availability/page.tsx]
- **Licences & Profile** `/chauffeur/profile`: callsign, name, email, phone, employment status, licence details (read-only). [app/chauffeur/profile/page.tsx]

**Phone screens (richer)**
- **Today**: "Sync now", rejected-action warning, allocated fleet vehicle, pre-service checklist and report-defect shortcuts, today's transfers with pickup, destination, airport arrival details, passenger, buttons to move the journey on, "Transfer finished", "Full details", "Log expense", "No-show" (with waiting notes). Works **offline**: actions are queued on the phone and sent later; the server may reject them if the job was reassigned. [app/(chauffeur)/index.tsx, src/storage/chauffeurOffline.ts]
- **Job details**: operational status, **waiting** start/stop (only once arrived; with reason and place; a session can be discarded with a reason), navigation hand-off (Google Maps, Apple Maps, Waze), itinerary timeline, pickup and destination, meet-and-greet instructions (flight, terminal, name board), passenger manifest (name, capacity, phone), dispatch notes, call passenger, call dispatch, assigned vehicle, log parking/toll expense, mark no-show, recorded milestones, **"I cannot take this transfer"** (decline with a reason), chat with customer and dispatch. [app/(chauffeur)/job/[id].tsx]
- **Account**: credentials (PHV licence and expiry, medical expiry, email), My ratings, pre-service checklist, report defect, log expense, availability and shifts, dispatch channel. [app/(chauffeur)/account.tsx]
- **Pre-service vehicle check**: 7 points: exterior clean; interior sanitised and vacuumed; fuel or battery at least 70 %; tyres (tread over 3 mm, no cuts); fluids and screenwash; amenities stocked (water, mints, sanitiser, tissues); first aid kit and umbrella. A fail raises an alert to dispatch. [app/(chauffeur)/vehicle-check.tsx]
- **Report defect**: vehicle, severity, description. A **critical** defect automatically puts the vehicle in maintenance and blocks new assignments. [app/(chauffeur)/defects.tsx]
- **Log expense**: link to an assigned transfer, category, amount (£), receipt reference. [app/(chauffeur)/expenses.tsx]
- **Availability & leave**: "Available for new jobs" switch, weekly roster (managed by dispatch), leave requests (start date, end date, reason). [app/(chauffeur)/availability.tsx]
- **My ratings**: customer ratings and comments; "Report this review" with a reason. [app/(chauffeur)/reviews.tsx]

**Journey statuses the chauffeur moves through (API rules)**: planned → acknowledged → en route → arrived → passenger on board → in progress → completed. "No-show" is allowed from any step. Skipping steps is refused. Accepting ("acknowledged") tells the customer who is driving. Completing records the supplier's earnings (for suppliers), frees the vehicle, and writes an audit entry. A no-show opens a review task for dispatch and notifies staff. [apps/api/src/chauffeurs/chauffeurs.service.ts]

**Notifications**: job assigned and reassigned/released/changed/cancelled (in-app and push); expiring licence and documents (in-app and push); new chat message (in-app and push); defect/leave results. **UNCLEAR**: the push wording for "job assigned". [apps/api/src/dispatch/dispatch.service.ts, staff-bookings.service.ts, compliance-alerts.service.ts]

**Web and mobile differences**: the web version has no waiting sessions, no offline mode, no navigation hand-off, no chat and no ratings page (not found in the web files); the phone app has all of these. Licences and profile are read-only on both. **UNCLEAR**: whether the web vehicle-check page uses the same 7-point list as the phone (the web page shows only vehicle, odometer, notes and a defect form).



---

### 2.5 Freelance partner chauffeur portal ("Independent Partner")

**Role**: `external_chauffeur`. A freelance partner is a self-employed chauffeur with their own vehicle who applies to work with the company. [apps/web/src/app/external-chauffeur/**, apps/mobile/app/(external-chauffeur)/*]

#### How a partner joins

1. **Apply**: web `/work-with-us` (the phone app has the same application: public home → "Work with us", or Account → Work With Us). Choose "Independent Chauffeur" or "Chauffeuring Company / Fleet". Fields for an independent chauffeur: TfL PHV driver licence number* and expiry date*, full name*, email*, phone*, address line 1*, city*, postcode*; a new person also chooses a **password (minimum 10 characters) and retypes it**, which creates their account (customer role) at the same time. Company applications add: registered business name*, trading name, Companies House number, VAT number, TfL private hire operator licence number and expiry. Buttons: **Save Draft** (account is created, can return later) and **Submit Application**. After submitting, a "Thank you" panel shows the reference and five next steps (received, upload documents, review, decision, start receiving work) and a "Log in to your console" button. [app/work-with-us/WorkWithUsClient.tsx]
2. **Upload documents** on the same page or later: document type (PHV driver licence, DVLA licence, hire and reward insurance, MOT, V5C, public liability insurance, TfL operator licence), label, file (PDF, JPEG or PNG, up to 10 MB), expiry date. Files are checked (type, size, content, virus scan) before they are accepted; a PDF containing JavaScript is refused. [app/work-with-us/WorkWithUsClient.tsx, apps/api/src/providers/documents.service.ts, storage/scanner.service.ts]
3. **Staff review** (Staff Desk, Partners & Compliance, Applications): approve, reject, or ask for more information. The applicant receives an **email** with the decision: approved (with a login link and next steps), more information (with the reviewer's note and a link back), or rejected (with the reason). They also get an in-app notice. Statuses: draft, submitted, under review, information required, resubmitted, approved, rejected. [apps/api/src/providers/providers.service.ts, packages/contracts/src/providers.ts]
4. After approval the person's partner account (status `active`) is created with the partner role. They sign in and see the partner portal.
5. **Getting started checklist** on the dashboard (shows until 100 %): application approved; your licences approved; add a vehicle; vehicle approved by our team; areas you cover (optional); bank details; in at least one supplier group. [apps/web/src/components/OnboardingChecklist.tsx, apps/api/src/providers/partner-vehicles.service.ts]
6. **Joining groups**: a partner can join a group only when an approved, in-date vehicle of theirs fits the group and (if the group names an area) they cover it. Staff add them, or the administrator's auto-join setting does it (off / pending / approved). [apps/api/src/providers/partner-groups.service.ts, opportunities.service.ts]

#### Web menu (in order) [apps/web/src/app/external-chauffeur/layout.tsx]

Dashboard, Available Jobs, Job Offers, Committed Jobs, My Vehicles, Compliance Documents, Earnings & Bank, Invoices, My Details, My Account.

#### Web pages

| Page | Address | What it shows and does |
|---|---|---|
| Dashboard | `/external-chauffeur/dashboard` | Getting-started checklist; tiles: Available Offers, Active Assignments, Approved Earnings, Pending Audit Docs; list of pending direct offers. |
| Available Jobs | `/external-chauffeur/opportunities` | Live list (refreshes itself) of jobs offered to the partner's groups. Shows area, time, vehicle needed, how to respond. **Fixed rate**: accept (waits for administrator approval unless the job is "first to accept"). **Request for quotation / Target price**: **Send quotation**: your price before VAT (£)*, VAT status (not registered, or registered with 20 % added; total including VAT is shown), vehicle, driver (or "to be named later"), waiting time included (minutes), miles or hours included, extra charges that could apply, notes, price valid until, tick "I confirm I am available for this job". Quotations can be changed until awarded; **Withdraw**. After award the card says "Assigned" for a few minutes (set at 5 minutes), then moves to Committed Jobs. Full address and passenger details are hidden until the job is won. [components/SupplierOpportunities.tsx, api opportunities.controller.ts] |
| Job Offers | `/external-chauffeur/offers` | Direct offers sent by staff (older flow): guaranteed supplier net fee, pickup, destination, capacity and class; **Accept** or **Decline** with a reason. [app/external-chauffeur/offers/page.tsx] |
| Committed Jobs | `/external-chauffeur/jobs` | Awarded jobs with agreed supplier fee, pickup and time, destination, passenger manifest. |
| My Vehicles | `/external-chauffeur/vehicles` | Add a vehicle: type*, make*, model*, year*, colour*, registration*, passenger seats*, large suitcases, cabin bags, MOT expiry*, insurance expiry*, PHV vehicle licence number* and expiry*, notes. For each vehicle, upload the four required documents (MOT, hire-and-reward insurance, V5C logbook, PHV vehicle licence) with the expiry date shown on each. Status per vehicle (to review, approved, sent back with reason, suspended). **Any edit sends the vehicle back to staff for approval.** Remove a vehicle (not allowed while on a job). Shows supplier groups (in the group / waiting for approval / you qualify: our team will add you / not yet, with reasons) and "Areas you cover" (area name plus postcode starts, for example Heathrow Airport: TW6, TW14). [components/PartnerVehicles.tsx] |
| Compliance Documents | `/external-chauffeur/documents` | Upload and list personal documents with their status (PHV driver licence and DVLA licence are required). |
| Earnings & Bank | `/external-chauffeur/earnings` | Tiles: Pending Review, Approved for Settlement, On Hold / Compliance Block, Settled; payable records table; bank details form (account beneficiary name*, bank name*, sort code*, account number*). |
| Invoices | `/external-chauffeur/invoices` | Submit an invoice: reference*, total (£)*, service description, link to PDF or receipt; list with status (draft, pending review, approved, on hold, settled, disputed). |
| My Details | `/external-chauffeur/details` | Business and contact details are **locked after approval**. **Request a change**: tick the detail, type the new value, give a reason (at least 10 characters), attach proof (PDF, JPEG, PNG, up to 10 MB, at least one). One request at a time; can be withdrawn. Staff approve (details change) or reject (with reason); the partner is told by notice and email. [components/PartnerChangeRequests.tsx, apps/api/src/providers/partner-changes.service.ts] |
| My Account | `/external-chauffeur/account` | Money position between the company and the partner (see 3.13): who owes whom, hold warning, overdue warning, requests to send money, statement. [components/SupplierAccountView.tsx] |

**Account status.** Staff can set a partner **Active, Suspended or Inactive** with a reason. The partner is told by notice and email (sent from "Comfort Chauffeurs"). A suspended or inactive partner is not offered jobs. [apps/api/src/providers/partners-admin.service.ts]

**Notifications a partner receives**: application decision email; vehicle approved / needs attention / suspended; document expiring (14 days) or expired; job available (in-app and push: "New job available"); quotation not selected; job awarded to you; name your driver now (company); request to send money; account on hold; change request decision; account status change; "You can now receive jobs" after joining a group. [apps/api/src/opportunities/opportunities.service.ts, providers/*.ts, ledger/supplier-accounts.service.ts]

#### Phone screens (partner) [apps/mobile/app/(external-chauffeur)/*]

Tabs: **Available** (live jobs; accept fixed rate or send quotation: price before VAT, vehicle, waiting minutes included, extra charges, notes, availability tick), **My jobs** (awarded jobs with full details and a **"Customer paid me directly"** button that records a collection: amount received, receipt number; "Comfort Chauffeurs will check this; it is counted once verified"), **Chats**, **Earnings** ("My Account": earned and owed to you, customer money you hold, under dispute, statement), **Account** (partner credentials and buttons: **My vehicles and groups**, **My documents**, **Bank details**, **Invoices**, **My details (request a change)**). Screens reached from there: **My vehicles**: add, edit and remove a vehicle; for each of its four required documents the status (approved with expiry, waiting for review, or what is missing) and **Upload / Replace**; supplier groups. **My documents**: the documents we require (PHV driver licence, DVLA licence), their status and rejection reasons, **Upload / Replace**, and optional extra documents. **Bank details**: account name*, bank name*, sort code* (6 digits), account number* (8 digits; shown masked after saving). **Invoices**: send an invoice (reference*, total*, description, PDF link) and see its status. **My details**: details locked after approval; **Request a change** with reason and proof attached from the phone (up to 5 files), see past requests, withdraw a waiting one. Uploads use the phone's file picker (PDF, JPEG or PNG up to 10 MB), with the expiry date asked for licences, MOT and insurance. [apps/mobile/app/(external-chauffeur)/*, src/components/DocumentUploadCard.tsx, PartnerDocuments.tsx, PartnerDetails.tsx, PartnerBank.tsx, PartnerInvoices.tsx, src/uploads.ts]

---

### 2.6 Partner company portal

**Role**: `partner_company_coordinator`. A partner company is a licensed chauffeuring company with several drivers and vehicles. Joins the same way as a freelance partner (application type "Chauffeuring Company / Fleet"; documents: TfL private hire operator licence, public liability insurance, fleet motor and hire-and-reward policy). [apps/web/src/app/partner-company/**, apps/mobile/app/(partner-company)/*]

**Web menu (in order):** Dashboard, Available Jobs, Job Offers, Company Jobs, Chauffeurs, Fleet, Documents, Invoices, Settlements, My Details, My Account. [apps/web/src/app/partner-company/layout.tsx]

| Page | What it shows and does |
|---|---|
| Dashboard `/partner-company/dashboard` | Tiles: Broadcast Offers, Awaiting Named Allocation, Approved Chauffeur Fleet, Approved Physical Fleet. |
| Available Jobs, Job Offers | Same as the freelance partner. Only the company coordinator may accept jobs or send quotations on the company's behalf. |
| Company Jobs `/partner-company/jobs` | For each awarded job: **Select Approved Chauffeur*** and **Select Physical Vehicle*** to allocate; **substitute** a replacement chauffeur and vehicle with a mandatory reason (logged in audit history); shows guaranteed company fee, pickup, destination, passenger contact. The customer is told about the chauffeur only when that chauffeur accepts. |
| Chauffeurs `/partner-company/chauffeurs` | The company's drivers (name and callsign, contact, PHV licence number, PHV expiry, status). **Link a chauffeur** by record reference; staff must approve each link (a coordinator cannot approve their own link). |
| Fleet `/partner-company/vehicles` | The company's vehicles (plate, make and model, capacity, MOT expiry, PHV licence expiry, status). **Link a vehicle** by record reference; staff approve. **GAP**: unlike a freelance partner, a company cannot add and document vehicles from this page (the "My Vehicles" form is used only by freelancers). |
| Documents | Upload company documents (TfL operator licence, public liability insurance, fleet motor and hire-and-reward policy). Label, file, expiry date. |
| Invoices | Submit company invoice: reference*, total (£)*, description, PDF link. |
| Settlements | Total verified disbursements, approved awaiting next batch, settled allocations (allocation id, job reference, amount, settled date, status). |
| My Details | As freelance (locked details, request a change with proof). |
| My Account | As freelance. |

**Phone**: tabs **Available** (same screen as the freelance partner), **Jobs** (choose a driver and a vehicle for each job), **Chats**, **Account** (the freelance partner's money screen, reused) and **Company**. The Company tab lists: **Chauffeurs** (the company's drivers with PHV licence dates; link another by record reference, staff approve), **Fleet** (vehicles with MOT and licence dates; link by reference), **Invoices** (send and follow), **Settlements** (paid and waiting), **Documents** (status, upload and replace from the phone), **Bank details** (as for freelancers) and **My details** (request a change with proof). Not on the phone: adding and documenting a vehicle from scratch (also not on the company web page). [apps/mobile/app/(partner-company)/*]

---

### 2.7 Other roles and special access

- **Payment link payer (no account)**: opens `/pay/[token]`, sees "Secure payment", the amount and booking, and is sent to the card provider's own page. The page says "This test version has no real provider connected yet" and, when card payment is not enabled, "Online card payment is not switched on yet". **GAP** (see 3.4). [apps/web/src/app/pay/[token]/page.tsx]
- **Guest (no account) booker**: can submit a booking and a contact enquiry. To manage the booking later they must claim it (3.7). A booking made with an email that matches an existing account is linked to that account automatically. [apps/api/src/bookings/bookings.service.ts]
- **Dispatcher**: see 1.3.


---

## 3. END-TO-END PROCESSES

### 3.1 Getting a quote and making a booking (single vehicle)

| Step | Who | Where | What happens | Status after |
|---|---|---|---|---|
| 1 | Customer or guest | Web `/book`, hero quick-quote, vehicle page; phone "Book" | Fills the 4-step form (2.1). Hero quick-quote carries over the journey type, pickup, drop-off, date and time. | none yet |
| 2 | System | API | Checks rules (3.2). Creates the booking and one journey. Creates a reference like `CC-BK-20261025-AB12`. Emails the office and sends the customer an acknowledgement. Notifies staff (in-app and push). Links the booking to an existing account if the email matches. | Booking `requested` |
| 3 | Staff (operations, admin) | Web Bookings → booking → "Issue Official Quote", or Quotes → New Quotation; phone booking detail | Writes the quotation: lines (base rate, excess hours, airport parking, drop-off fee, extra stop, discount, other), subtotal, VAT 20 % (can be overridden), total. Saves as a **draft**, then **issues**. Issuing emails the customer and a copy to the office, sets the quotation to `issued` (valid 72 hours), and the booking to `awaiting_acceptance`. Any older issued version becomes `superseded`. | Quote `issued`; booking `awaiting_acceptance` |
| 4 | Customer | Web quotation page, phone "Quotation review", or the email | **Accepts**: quote `accepted`, booking `confirmed`, confirmation email to the customer, notice to staff. **Declines** (reason optional): quote `declined`, the booking returns to `requested` (it is **not** cancelled) and staff are notified with the reason so they can send a revised quotation. If the quote has expired when opened it is marked `expired` and cannot be accepted; staff must re-quote. | `confirmed`, or `requested` again after a decline |
| 5 | Staff | Dispatch (3.5) | Assign a company chauffeur and vehicle, or offer the job to suppliers. | job assigned |
| 6 | Chauffeur | Phone | Accepts the job; the customer is told who is driving (3.5). | `acknowledged` |
| 7 | Trip happens | Phone | 3.8 | `completed` |

A staff member can also take a booking by phone on behalf of a customer: **phone app** "New booking" (pickup, drop-off, flight, date, time, passengers, suitcases, cabin bags, name, email, phone); the customer receives an acknowledgement, and staff then create and send the quotation. The web has the same (Bookings → + New booking). [apps/mobile/app/(admin)/new-booking.tsx, apps/web/src/app/admin/bookings/new/page.tsx, apps/api/src/staff-bookings/*]

**Multi-vehicle and event bookings** [apps/web/src/components/ComprehensiveBookingForm.tsx, apps/api/src/comprehensive/*, packages/contracts/src/comprehensive.ts]:
1. The customer fills a 4-step web form (or the single phone form described in 2.2): (1) About your event: event or delegation name, type of event (corporate event, wedding, private tour, VIP delegation, diplomatic, sports or arts), first day, last day, passengers in total (approximate), company to invoice if different, organiser name, email and phone, on-the-day contact (optional), anything else; (2) Choose your vehicles with + and - (each vehicle becomes its own journey); (3) Movements: for each vehicle the kind of movement (transfer, standby, disposal, tour day), event day, pickup address and time, drop-off, passengers, suitcases, cabin bags, lead passenger, flight number, notes; "Copy to all vehicles"; extra movements; (4) Review, accept Terms and Privacy. Drafts are kept on the device and can be restored.
2. The system creates one booking with many journeys; the customer is told "Nothing is confirmed or charged until you accept it". Staff are notified.
3. Staff build one **itinerary quotation** (lines, discount, VAT, payment terms, cancellation terms). Issuing it notifies the customer in-app ("Your event quotation is ready").
4. The customer **accepts the whole itinerary** (booking `confirmed`) or **requests a change** (free text; staff approve or decline and may revise and re-issue a new version). Accepting again after a revision is required.
5. The customer or staff may **cancel some journeys** (reason; staff may add a cancellation fee; the system shows original total, fee, refund credit and revised total). Statuses: pending, quoted, confirmed, partially cancelled, cancelled.
6. Each journey is then dispatched like a single booking.
Event bookings can be created and managed on the web and on the phone.

### 3.2 Booking rules enforced by the system

- Terms and privacy must be accepted. Vehicle must be active. [bookings.service.ts]
- Pickup cannot be more than 5 minutes in the past. Drop-off must be after pickup for hourly hire; otherwise it is set to 2 hours after pickup. Hourly hire minimum is 6 hours. Airport pickup needs an arrival airport; airport drop-off needs a departure airport. [bookings.service.ts]
- Review flags (do not block): missing flight number on airport pickup. Passengers above the vehicle's seats are refused, not flagged. [bookings.service.ts]
- Booking types in the data: `single` and event/multi-vehicle. Journey service types: `point-to-point`, `airport-pickup`, `airport-dropoff`, `hourly-hire`; event job types: transfer, standby, disposal, tour day. [packages/contracts/src/constants.ts, comprehensive.ts]
- Return journeys: there is **no "return trip" option**. A customer who wants a return books a second journey, or asks the office (or uses an event booking). **GAP/UNCLEAR**.
- Promo codes: none found anywhere in the code.

### 3.3 Pricing: how fares are calculated

**From 30 November 2026 every vehicle has its own rates, set by an administrator under Admin > Pricing, and the fare is worked out automatically when a booking is made.** Rates are stored before VAT; VAT (a company rate, default 20 %) is added on top and shown on its own line.

1. **What the customer pays at booking** is the journey fare only (plus any optional extras they chose):
   - **By distance** (point to point, airport pickup, airport drop-off): driving miles (from Google Maps) x the vehicle's per-mile rate, **plus the empty drive back at half that rate** (the share is a setting, default 50 %). **Return journey** (a tick-box on the booking form; the return drop-off is filled in with the pickup address and can be changed): every mile, both ways, at the full rate, with no empty-return charge.
   - **By hour** (hourly hire, any pickup place, minimum 3 hours): booked hours x the hourly rate. Each booked hour includes 10 miles (setting).
   - The review step shows the fare, **VAT as its own line** and the total, and a notice listing what is charged after the journey, with the rates. The customer can pay straight away (the success screen has **Pay now**, a hosted payment link valid 72 hours) or later from the customer portal or app.
   - The same calculation runs again on the server when the booking is created, so the figure cannot be altered in the browser. If the distance cannot be worked out (for example the map service is off) the booking is still taken and the office prices it.
2. **Charged after the journey** (itemised, with VAT where it applies; parking and tolls are passed on at cost with no VAT unless the administrator ticks them):
   - **Extra time** on an hourly booking: time beyond the booked hours, per started 15 minutes at the hourly rate. **Extra miles**: miles beyond the allowance (10 for each hour actually billed) at the per-mile rate. Example: 3 hours booked, 5 hours driven, 48 miles = 2 extra hours; 60 miles = 2 extra hours plus 10 extra miles.
   - **Waiting** on a distance booking: the first 45 minutes free, then each started 15 minutes at the vehicle's waiting rate (£50 an hour = £12.50 per step on the guide's S-Class). It uses the existing waiting sessions (3.8); the vehicle's terms set the default rule for each new job.
   - **Parking and tolls** the chauffeur paid, as entered on the trip log.
   - Distance bookings are charged on the quoted miles; the chauffeur's mileage is kept and a large difference is flagged for the office.
3. **Chauffeur trip log** (phone job screen and web job page): the chauffeur enters the **start mileage** before starting the journey and the **end mileage** before completing it (the buttons ask for them), plus parking and tolls. Start and end times are recorded. The office can correct the figures with a reason (audited).
4. **Office review**: booking detail > **Trip mileage and charges after the trip**: draft charges worked out from the log and approved waiting; **Change** an amount, **Waive** (reason), **Add a charge**, **Work out charges again**, **Approve and notify customer** (in-app notice, push and email; the booking balance goes up), **Create payment link for the balance**.
5. **Customer**: the booking page (web) and trip screen (phone) show **Fare and payments**: booking fare, each later charge with its VAT, what is paid and what is still to pay, with a **Pay** button (hosted payment page). Paying everything marks the charges paid.
6. **Child seats and airport services** (Admin > Pricing). Child seats are added to the fare at booking (before VAT). **Airport services** are priced **per airport** and **charged after the journey**: the customer is told so when booking ("charged after your journey" notice with each chosen service, its net price, VAT and total), they are not in the fare, and the office approves them as charges once the trip is recorded. A service is offered at an airport only when it has a price there (Pricing > Airport services: add an airport price, change it, schedule a new one from a date, or mark it not offered; earlier prices are kept and a booking keeps the price it was given). Each price uses one model: one price per booking (Buggy), a price for each one chosen (Porter, the customer chooses how many, up to a maximum), a price per passenger, a base price for the first N passengers then an amount for each extra (Meet and greet at Heathrow: £150 for up to 3, then £35 each, before VAT), or one group price by group size (Windsor Suite at Heathrow: £4,060.21 for 1-3, £5,166.96 for 4-6, £6,273.70 for 7-9, £7,380.45 for 10-12, **VAT included**, so the total is exactly the price and VAT is split out). Each price table says whether its figures include VAT; otherwise VAT is added on top. Services can also be created. Windsor Suite for groups outside 1 to 12 is not offered. Meet and greet, buggy and porter have Heathrow prices only until others are added. Airport parking is no longer an option at booking (charged after the trip at cost). The fare appears on the vehicle step, after the vehicle and services are chosen, not on the journey step.
7. **The real price can still be written by staff** as a quotation (3.1 step 3); an accepted quotation replaces the fare worked out at booking. [apps/api/src/places/fare-calculator.ts, pricing.service.ts, apps/api/src/trips/*, apps/api/src/finance/payment-links.service.ts (what is owed), db/migrations/20261130000001_per_vehicle_rates_and_trip_charges.sql]
8. **Admin > Pricing** (administrators change, operations and finance view): per vehicle the per-mile rate, hourly rate, waiting rate per hour and minimum hours, with "more terms" (free waiting minutes, waiting step, included miles per hour, empty-return share), a start date (earlier rates are kept as history; quotations already issued never change) and a live check against the guide's examples; the VAT rate and which kinds of charge carry VAT; optional extras. [apps/web/src/app/admin/pricing/page.tsx]
9. The older pricing-rules table and `POST /finance/pricing/calculate` are still in the API and are **not** used for customer fares.
10. **Older quotation extras**: airport drop-off fees, parking, congestion charge and tolls are entered by staff as quotation lines. Chauffeurs log expenses (3.8) for staff to review.
11. **Discounts**: a single "discount" amount on a quotation; no promo or voucher codes.
7. **Taxes**: UK VAT at 20 %. Suppliers can be VAT registered or not; the supplier quotation adds 20 % when registered and compares all quotations on the VAT-inclusive total. [apps/api/src/opportunities/opportunities.service.ts]

### 3.4 Payment

What the code supports, in plain words:
- **Methods**: card, cash, bank transfer (recorded). A customer can pay a **full balance** or a **deposit** of 25 % of the accepted total (never less than £50, never more than what is still due). Payment needs an **accepted quotation** (or an accepted event revision). [apps/api/src/finance/finance.service.ts createPaymentIntent, payments migration]
- **When payment is taken**: there is no automatic charge at booking or acceptance. Payment happens when the customer chooses to pay (web `/customer/payments/[bookingId]`, the event booking "Payments and receipts" link), when staff send a **payment link** (valid 72 hours by default, up to 14 days), or when money is collected in person (a supplier declares it, or staff record cash). [finance/payment-links.service.ts]
- **Payment links**: staff enter booking reference, amount (blank = everything unpaid) and validity hours; the customer receives an email with a link to `/pay/[token]`. Suppliers can also be sent a link to send money back to the company. Staff can cancel an active link. [finance/payments.controller.ts]
- **Cash**: staff record cash received with a receipt-book reference, then "Mark banked". A cash receipt email is sent. [payments.controller.ts, payment-links.service.ts]
- **Receipts and invoices**: a receipt email on each payment; invoices and credit notes can be created by finance (API), listed to customers in Invoices & Receipts. **UNCLEAR**: no screen was found for finance to create an invoice by hand. [finance.controller.ts]
- **Failed payments**: payment attempts are recorded with idempotency keys; failed card events are processed from the provider's signed webhook. No dunning or retry email exists. **UNCLEAR** what the customer sees on failure.
- **Reconciliation**: finance can paste the provider's payment list and see mismatches ("Needs attention").
- **Refunds**: see 3.6.
- **IMPORTANT GAP**: the only card-payment adapter in the code is a **sandbox (test) adapter that refuses to start when the system is set to production**; it creates fake payment references, and the web payment page confirms the payment itself in test mode. The hosted page `/pay/[token]` says "This test version has no real provider connected yet". The web environment notes mention Stripe-style signed webhooks, but no real Stripe or other provider is connected. So **real online card payment does not work yet**. Cash, bank transfer and "customer paid the chauffeur" can be recorded. [apps/api/src/finance/sandbox-payment.adapter.ts, apps/web/src/app/pay/[token]/page.tsx]
- Customers have no "Pay now" button on a normal (single) booking's detail page on the web; only event bookings link to payments. **GAP**. [apps/web/src/app/customer/bookings/[reference]/page.tsx, comprehensive/[reference]/page.tsx]

### 3.4a Booking wizard payment step, status timeline, quotation airport services, airport map locations

- **Payment step.** The website booking form has five steps: Journey, Vehicle & Load, Contact, Review, Payment. Review needs the terms ticked and goes on to Payment; the request is only sent from Payment. The customer picks card now (opens the secure card page straight after sending), emailed payment link, cash, or pay later. Nothing is charged by choosing.
- **Departure flights** ask for the airline as well as the flight number (website and phone app).
- **Status timeline.** Admin > booking detail shows a timeline, oldest first: request received, assigned (chauffeur and vehicle), acknowledged, declined or released, then every status the chauffeur sets (on the way, arrived, passenger on board, completed, no-show, incident) with date and time (London time).
- **Quotation airport services.** In Admin > Quotations, a booking at an airport offers that airport's services (Windsor Suite, meet and greet, buggy, porter). Each added line has the customer price (starting from our usual rate before VAT) and the company price, which is what the supplier charges us (and optionally the supplier's name). The company price is internal: it is never in the customer's quotation, the email or the customer's view; staff see the margin per line and in total. VAT is added on the customer prices.
- **Airport map location.** Admin > Airports: adding or editing an airport has a Map location box: search Google, paste a Google Maps link or type the latitude and longitude. The position is shown on an embedded Google map and stored with the address (`airports.latitude`, `airports.longitude`).
- Tests: `tests/admin_additions.test.js`.

### 3.5 Dispatch: groups, eligibility, auto-join, opportunities, offers, quotations

**Option A. Direct assignment to a company chauffeur** (Dispatch Console, or phone Dispatch). [apps/api/src/dispatch/dispatch.service.ts]
1. Staff open the unassigned journey, choose a chauffeur (preferred first, then available, then others) and a vehicle, set compensation (not set, salaried, fixed pay for this job, or a supplier fee payable), add instructions.
2. **Hard blocks that cannot be overridden**: vehicle not active; vehicle seats fewer than passengers; vehicle large-luggage capacity too small; vehicle MOT, insurance or PHV licence expired before the journey ends; chauffeur not active; chauffeur's PHV licence, DVLA licence, DBS check or medical check expired before the journey ends; a supplier-employed chauffeur without an active supplier account.
3. **Soft conflicts an administrator can override with a written reason (kept in the audit log)**: chauffeur marked unavailable; chauffeur or vehicle has a blocked period; chauffeur on approved leave; vehicle or chauffeur already reserved around the time (45-minute buffers before and after by default).
4. The chauffeur is notified (in-app and push) and must **acknowledge within 30 minutes** (default). If the deadline passes the journey returns to dispatch as timed out. The chauffeur can also **decline with a reason**, which returns it to dispatch and tells staff.
5. When the chauffeur acknowledges, the customer is told who is driving (name, vehicle) by in-app notice, push and email. If staff change the chauffeur the customer is told again. Reassigning notifies the previous chauffeur; releasing frees chauffeur and vehicle and returns the job to unassigned.

**Option B. Offer the job to outside suppliers** ("Publish to suppliers"). [apps/api/src/opportunities/opportunities.service.ts]
1. **Dispatch groups** are the audiences: seeded groups are Executive saloon, Luxury saloon, MPV, Mercedes E-Class, S-Class and V-Class. A group can be defined by vehicle type, make, model and an optional service area. Staff manage groups in Supplier Marketplace → Groups.
2. **Eligibility** (a supplier can be approved in a group only if): the supplier account is active; not on a finance hold; no expired compliance document; has at least one **approved, in-date vehicle that fits the group**; and, if the group names an area, covers it. [opportunities.service.ts lines ~60-105]
3. **Joining**: staff add or approve suppliers manually. The administrator's **auto-join** setting (Partners tab) can add eligible partners automatically as pending or approved when their vehicle is approved. A group can opt out of automatic joining. A removed partner is not re-added automatically. A partner cannot join before a vehicle is approved. [partner-groups.service.ts]
4. **Publish** a job: choose how suppliers respond: **Fixed rate** (supplier price shown), **Request for quotations** (suppliers send a price; a response deadline is required and must be before pickup), or **Target price** (show a target, allow other quotes). Choose the group (or the best match for the vehicle), the **preferred suppliers' head start** in minutes, who gets the job (**administrator approval**, or **first eligible to accept**; first-accept only for fixed rate), who collects payment from the customer (company, supplier, part each, to be confirmed), and instructions suppliers may see (no customer details). A job already assigned, cancelled or past pickup cannot be published. Only one live opportunity per job. Statuses: draft, open, awarded, expired, withdrawn.
5. **Suppliers see** the job (no customer name, phone or exact details until awarded), and respond: accept the fixed rate, or send a quotation (price before VAT, vehicle, driver or "to be named later", waiting minutes, miles/hours included, extra charges, notes, validity, availability confirmation). Quotation statuses: submitted, revised, withdrawn, accepted, rejected, expired. A company's quotation or acceptance needs its coordinator. In-app and push "New job available" go to eligible suppliers (preferred suppliers first).
6. **Staff compare** quotations on the VAT-inclusive total (and driver named, calendar clash) and **award** one (a reason of at least 5 characters is required), or **reject** responses with a reason, or **withdraw** the opportunity (reason). Awarding re-checks eligibility and vehicle. Other bidders get "Quotation not selected"; the winner gets "Job awarded to you". If a deadline passes with no award it expires and staff are told ("Opportunity closed with no award"). A background check runs every few minutes. [opportunities-sweeper.service.ts]
7. After award: a freelance partner uses their own vehicle. A company must **name a driver and vehicle**; staff are alerted if it has not ("Supplier has not named a driver") and the coordinator is reminded. The customer is told who is driving only once that chauffeur has accepted.

**Option C. Older direct "offers"** to a named supplier (admin API `POST admin/jobs/:jobId/offers`), answered on the partner "Job Offers" page: pending, accepted, declined, withdrawn, expired. **UNCLEAR** whether any staff screen still creates these (none was found on the web). [providers.controller.ts, app/external-chauffeur/offers/page.tsx]

### 3.6 Changes, cancellations and fees

- **Customer requests a change** (web and phone): type (pickup time, address or route, vehicle upgrade or change, passengers or luggage, flight details) plus free-text details. Status `pending`. Staff are notified and review (approve or reject with notes). **Approving a change request does not itself change the booking**: staff make the change separately with "Change this journey" (web booking page) or the phone. The customer is **not** notified of the decision. **GAP (still open)**. [requests.service.ts, staff-bookings.service.ts]
- **Customer requests cancellation** (reason). Status `pending`. Staff approve (booking becomes `cancelled`, fee in pence set by staff, notes) or reject. **There is no automatic cancellation fee schedule**; the fee is whatever staff type. The customer is not notified of the decision. The terms page says commercial cancellation windows are subject to written confirmation. In event bookings the default quotation cancellation text is "Cancellations within 48 hours of a journey may incur 50% of that vehicle fee" (editable per quotation). **GAP (still open)**: staff type the fee in pounds when approving; there is no schedule. Staff now do this on the web booking page as well as on the phone. [requests.service.ts, app/terms/page.tsx, app/admin/comprehensive/[id]/page.tsx]
- **Staff change or cancel a journey** (web booking page, phone, and API): change pickup time, addresses etc. with a reason; add another journey to a booking (multi-vehicle, phone and API); cancel one vehicle's journey (frees the chauffeur and the car, closes the chat; "Refunds and fees are handled separately"). Available on the web booking page ("Change this journey", "Cancel journey"), the phone app's booking detail (edit a journey, "Cancel vehicle") and in the API. The assigned chauffeur is notified ("Journey changed. Please confirm again." or "Journey cancelled"). A time change may require the chauffeur to reconfirm; the quotation is left unchanged. [apps/mobile/src/admin/BookingOps.tsx, apps/api/src/staff-bookings/staff-bookings.service.ts]
- **Customer declining a quote** does not cancel the booking (3.1); to cancel, the customer sends a cancellation request.
- **Chauffeur cancels / declines**: decline returns the job to dispatch (3.5).
- **Supplier cancels**: no dedicated flow found. **UNCLEAR**.
- **Refund of any fee or payment**: 3.6 (below).

#### Refunds

1. Finance, admin or operations create a refund request (web Payments & Refunds, phone Refunds): choose the booking and the **original payment** (a card/cash/transfer payment, or a verified supplier collection), amount (cannot exceed what is still refundable), reason, and, for cash or supplier-held money, **evidence** (signed slip or payout reference). Route: **the company pays the customer**, or **the supplier returns it to the customer**.
2. Approval (checked in `refunds.service.ts`): an **administrator's** refund is processed straight away. A **finance** user's refund **up to and including the threshold (default £50)** is also processed straight away. Anything **above** the threshold, or requested by any other staff role, waits for approval; the approver cannot be the requester, and a finance approver can only approve amounts up to the threshold, so refunds **above £50 need an administrator**. Statuses: pending, pending approval, approved, processing, awaiting return, processed, rejected, failed.
3. Staff **Approve** or **Reject** (reason). For supplier-held money the supplier returns it and staff **Confirm it happened** (reference/receipt). A **credit note** can be issued and the **supplier's share** can be set (none, partial, full, undecided).
4. The customer gets an in-app "Refund issued" notice (and the card provider's own refund where applicable). A failed card refund alerts staff: "Nothing has been refunded." [finance/refunds.service.ts]

### 3.7 Claiming a guest booking

A person who booked without an account (or with another email) can link the booking to their account: enter the booking reference; the system emails a **6-digit code** to the booking's email address (masked on screen); the code is valid **15 minutes** and allows **5 attempts**; then the booking appears in the account. Web: Customer Dashboard box. Phone: Account → Claim Guest Transfer. [apps/api/src/claims/claims.service.ts, apps/web/src/app/customer/dashboard/page.tsx, apps/mobile/app/(customer)/claim.tsx]

### 3.8 The trip itself

Statuses and who moves them: [apps/api/src/chauffeurs/chauffeurs.service.ts, packages/contracts/src/dispatch.ts]
- Assignment status: assigned → acknowledged (or declined / timed out → back to dispatch).
- Journey (service) status: **planned → acknowledged → en route → arrived → passenger on board → in progress → completed**. Allowed jumps: from passenger on board straight to completed; "no-show" from any step; nothing can skip backwards. Offline actions are queued and sent when the phone reconnects; each action keeps its original time; the server rejects any that no longer apply (reassigned or cancelled).
- **Waiting**: a chauffeur starts a wait once arrived and stops it later (several sessions per job; each can be discarded with a reason). Staff approve, dispute or waive the charge; customer and supplier amounts follow the rule in 3.3. Waiting never changes the journey status.
- **No-show**: chauffeur reports with notes; a review task opens for dispatch and staff are notified; "no financial consequence before a dispatcher reviews". The code does not charge a no-show fee automatically. **UNCLEAR** how a no-show is billed.
- **Completion**: frees the vehicle reservation; for a supplier's job, the supplier's earnings are posted to the ledger (3.13).
- **Expenses**: chauffeur logs parking, toll, congestion charge, airport drop-off charge or other (amount, receipt reference) tied to a transfer; staff see them. **UNCLEAR** where staff approve or reimburse expenses (no staff screen found). [chauffeurs.service.ts, app/(chauffeur)/expenses.tsx]
- **Vehicle checks and defects**: the daily pre-service checklist (7 points, phone) and defect reports; a failed check raises a dispatch alert; a critical defect puts the vehicle into maintenance. Staff resolve defects (and the vehicle returns to service if it was the last critical one). [chauffeurs.service.ts, resources.service.ts]
- **Live location**: the phone can send location points; they are deleted after 30 days (setting). **UNCLEAR** whether customers see a live map (none found). [reports/retention.service.ts]

### 3.9 Messaging

- **Booking messages** (customer ↔ office): web booking pages and phone trip details; staff can mark a message as an internal note not visible to the customer. [messages/messages.controller.ts]
- **Journey conversations** (customer, chauffeur and staff on one thread): open only after a chauffeur is assigned and, for the customer, only after that chauffeur has confirmed. Close **24 hours** after the journey ends (setting) or when the journey is cancelled. Limits: 1000 characters, 20 messages a minute. Others (including a supplier that only bid) cannot open it. Customer, chauffeur and staff notified in-app and by push. [messages/conversations.service.ts]
- **Chauffeur ↔ dispatch channel** on the phone ("Operations Dispatch"). [app/(chauffeur)/inbox.tsx]
- **Email**: contact-form enquiries and quotation emails use the email outbox (3.12). Replies to quotation emails go to the booker/office addresses.

### 3.10 Reviews and ratings

- **Customer rating of a journey** (web booking page and phone trip details): overall stars (1-5) plus optional punctuality, professionalism, vehicle condition and comfort (each 1-5), and a comment (up to 2000 characters). Allowed only for a **completed** journey with a recorded chauffeur, within **14 days**; editable for **24 hours**; the customer can withdraw. [reviews.service.ts]
- **Visibility**: the chauffeur and the supplier see the rating and comment **without the customer's name, booking or job**. Staff see who wrote it.
- **Chauffeur reports a review** (reason, at least 5 characters) → status `reported`; the review stays visible until staff decide. Staff **hide**, **restore** or **dismiss the report** with a reason; history is kept; the customer's words and stars cannot be edited by staff. A withdrawn review cannot be restored. Low ratings are those at or below 2 stars.
- **Website testimonials** are separate: entered by staff in Site Content with a "consent confirmed" tick; a published review needs that tick. [site-content]
- Reports: "Customer ratings" per chauffeur (count, average, 1-2 stars, with comment). [reports.service.ts]

### 3.11 Partner (chauffeur and supplier) onboarding: documents, verification, expiry

1. Application and documents: 2.5. Document types: TfL operator licence, PHV driver licence, DVLA licence, hire-and-reward insurance, MOT certificate, V5C logbook, PHV vehicle licence, public liability insurance, DBS certificate, and "change proof".
2. **Mandatory documents** (all must be approved and in date): freelance partner: PHV driver licence and DVLA licence; company: TfL operator licence; each vehicle: MOT, hire-and-reward insurance, V5C logbook, PHV vehicle licence. Documents with expiry (licences, MOT, insurance) must have an expiry date entered. [apps/api/src/providers/partner-requirements.ts]
3. **Upload safety**: PDF, JPEG or PNG only; up to 10 MB; the file type, size and content must match what was declared; files are scanned for viruses; an infected or suspicious file is refused and never stored; a file that cannot be scanned waits in **quarantine** for a re-scan. Each upload slot is single-use and expires after 30 minutes. A document statuses: upload pending, scanning, pending review, quarantined, rejected as unsafe, approved, rejected, expired. [documents.service.ts, storage/*]
4. **Verification**: staff open the document (a download link valid for 60 seconds, every issue is audited) and **approve**, **reject** (with notes) or **flag** (stays in review). Only an approved, clean document counts. Approving needs a clean scan.
5. **Vehicles**: staff approve a vehicle only when all four documents are approved and in date; **any edit by the partner sends the vehicle back for approval**. Approval, "sent back" (with reason) and suspension notify the partner. After approval, the partner is checked for eligibility and, depending on the auto-join setting, added to groups. [providers.service.ts reviewResourceLink]
6. **Expiry**: a check runs every 6 hours and alerts staff and the owner (once per item and date) when a chauffeur or vehicle document or licence expires within **14 days** or has expired, including partner documents. An expired document makes the partner ineligible for groups and blocks new jobs. A "Check expiring documents now" button runs it on demand. Disable with `COMPLIANCE_ALERTS=false`. [notifications/compliance-alerts.service.ts]
7. **Staff company chauffeurs** have licence expiry fields (PHV, DVLA, DBS, medical) checked at assignment (3.5).

### 3.12 Email and notifications mechanics

- All emails go through an **outbox** that retries and records delivery; sender display name "Comfort Chauffeurs" (some security mails say "Comfort Chauffeurs Security"). The office address, contact address and sender are set by `BOOKING_TO_EMAIL`, `CONTACT_TO_EMAIL`, `EMAIL_FROM`. A test mode redirects all mail to a test address. Mail to reserved test domains is skipped unless allowed. [outbox/email-outbox.service.ts, email-theme.ts]
- **Email templates** (all share one luxury layout): `booking_office_notification`, `booking_customer_acknowledgment`, `quote_issued`, `quote_accepted` (to office), `acceptance_confirmation`, `contact_office_notification`, `contact_acknowledgement` (and "resend" versions), `claim_verification`, `password_reset`, `email_verification`, `payment_link`, `card_payment_link`, `payment_receipt`, `cash_receipt`, `partner_decision` (application decisions, partner status, change-request decisions, account closure confirmations), `chauffeur_assigned` (your chauffeur is confirmed or has changed). [apps/api/src/*, outbox/email-outbox.service.ts]
- **Push**: Expo push service, with the phone's device token registered at sign-in; notification text matches the in-app notice and opens a given screen. Categories carried with each notice: message/chat, booking update, quote, dispatch, alert (used for grouping, not for user choice). A person can switch push on or off as a whole (phone Account). [notifications/push.service.ts, notifications.controller.ts]
- **SMS: not implemented.** **WhatsApp**: a click-to-chat button on the website only.

### 3.13 Money between the company and suppliers

Concepts [apps/api/src/ledger/*, supplier-accounts.service.ts]:
- A **journal**: every money event is an entry that is never edited; a mistake is fixed by a **reversal**. Each supplier has a running position shown as "Comfort Chauffeurs owes the supplier" or "Supplier owes Comfort Chauffeurs" (or settled), with a statement (date, booking, what, change, position after). Plus (+) means the company owes more; minus (-) means the supplier owes more.
- **Earnings**: when a supplier's journey is completed, the agreed supplier price is recognised as owed to the supplier (finance can also post it by hand).
- **Collections**: where the customer pays the supplier directly (cash, card terminal, bank transfer, other), the supplier records it (phone: "Customer paid me directly": amount, optional receipt number). Status **declared**; finance then **verifies**, **rejects** or marks **disputed**; a verified collection can be **reversed**. Only verified collections count; disputed money is shown separately.
- **Net position**: earnings owed to the supplier minus verified customer money the supplier holds. If the supplier holds more, they owe the company and can settle by paying the company or by **offset** against a future job (offset is API only).
- **Settlements**: finance records money received from the supplier, a payment to the supplier, or asks the supplier to send money (the supplier gets a notice and an optional payment link; due in **7 days** by default). Statuses: pending, completed, failed, cancelled.
- **Adjustments**: manual corrections with a required reason (administrators and finance); **opening balance** once per supplier (administrator).
- **Holds**: finance can put an account on hold, or the system places one automatically when overdue or over the limit (auto-hold is **off** by default; it only alerts finance). Overdue = customer money held more than **14 days**; hold limit **£500** by default. A held supplier cannot be offered new jobs (listed as ineligible). A daily check flags accounts.
- **Supplier-side view**: web "My Account" and phone "My Account": position, hold and overdue warnings, requests to send money, statement.
- **Supplier invoices and payouts (older flow)**: suppliers submit invoices (web Invoices page); finance reviews payable allocations (approve or hold) and records manual settlement batches (reference, bank verification notes). Payout needs validated bank details. No real bank payment is made: "Zero fake live payments". [apps/web/src/app/admin/providers/page.tsx, finance.service.ts]
- **Chauffeur compensation** on company-assigned jobs: salaried, fixed pay per job, or supplier fee (payable). **UNCLEAR** how fixed pay for company chauffeurs is paid (no payroll).

### 3.14 Reports and dashboards

- **Web Dashboard**: tiles and recent bookings. **Phone Overview**: needs-attention counts (jobs without a chauffeur, open escalations, vehicle documents expiring in 30 days) and recent requests.
- **Reports** (web Reports page and phone "Reports"; filter by period, **Export CSV**; API `/admin/reports/:name`): Unassigned and overdue assignments; Supplier quotation comparison; Chauffeur utilisation; Completion and cancellation rates; Waiting duration and revenue; Customer collections by holder and method; Supplier amounts receivable and payable; Overdue remittances; Settlement history; Refund history; Customer ratings; Gross customer revenue, supplier costs and margin. [apps/api/src/reports/reports.service.ts, apps/web/src/app/admin/reports/page.tsx, apps/mobile/app/(admin)/reports.tsx]
- **Finance export** (API): financial data export and a summary. **UNCLEAR** if any screen uses it. [finance.controller.ts]
- **Privacy retention**: a job removes old location data after 30 days. [reports/retention.service.ts]


### 3.15 Account self-service and closing an account

Applies to every signed-in person. [apps/api/src/auth/account.service.ts, account.controller.ts]
1. **Edit details**: full name (2 to 120 characters) and phone (optional, 6 to 30 digits, spaces and + ( ) - allowed). Email cannot be changed by the person; the office does it. Audited.
2. **Change password**: needs the current password; new password 10 to 128 characters and different from the current one; on success the person is signed out on every device (access and refresh tokens end) and signs in again. Audited.
3. **Forgot password / verify email**: see 2.1.
4. **Download my data**: one file with the person's details, bookings with their journeys, quotations (not drafts), change and cancellation requests, messages they sent that were visible to the customer, ratings they wrote, and their notifications. Internal staff notes, credentials and other people's data are left out. Audited.
5. **Close my account** (customer-only accounts; staff and partner accounts must contact the office): the customer asks, with an optional reason. Refused while any booking is `requested`, `awaiting_acceptance`, `confirmed` or `in_progress`. One waiting request at a time; it can be withdrawn. Staff (administrators and customer support) are notified.
6. **An administrator decides** (web Customers page): **Close account** replaces the email with an unusable placeholder, the name with "Closed account", removes the phone, makes the password unusable, suspends the profile, ends all sessions, and deletes device registrations and notifications; booking, quotation and payment records are kept for legal and accounting reasons; the customer is emailed at the address they used. **Keep open** needs a reason, which is emailed. Both are audited. Statuses of a request: pending, completed, rejected, withdrawn.

---

## 4. MANAGEMENT AREAS (staff)

"Web" and "Phone" show where the area exists. C = create, E = edit, A = approve/decide, D = delete, X = export.

| Area | Web | Phone | What staff can do | Source |
|---|---|---|---|---|
| Bookings | Yes | Yes | View, search, filter by status; internal note (E); message the customer; issue a quote; **web and phone**: take a booking for a customer (C), change a journey (E) and cancel it, decide change and cancellation requests (A, with a cancellation fee); phone also: add a vehicle to a booking. No export. No delete. | admin.controller.ts, staff-bookings.controller.ts, requests.controller.ts, BookingRequestsPanel.tsx |
| Event bookings | Yes | No | View; build and re-issue quotation (C, E); decide customer change requests (A); cancel journeys (with fee); messages; payments. | comprehensive.controller.ts |
| Quotes | Yes | In booking detail | Create draft (C), save (E), issue and email (A), re-send, preview, delete a draft (D). No export. | quotes.controller.ts |
| Customers | Yes (search, status filter) | Yes (read only) | List and search; **account closure requests** (administrator completes or refuses). No edit or suspend. | admin.controller.ts, account.controller.ts |
| Enquiries (website contact form) | Yes | Yes | View, resend email (to customer or office). Phone has "Reply by email" and call buttons. | admin.controller.ts |
| Company chauffeurs | Yes | View only | Add (C), roster, licence expiry columns. **GAP**: no screen to edit a chauffeur's licence dates or remove one (the API has no edit endpoint either; the phone says "To add a chauffeur or change licence details, use the website admin"). | resources.controller.ts, app/(admin)/fleet.tsx |
| Fleet vehicles (physical) | Yes | Yes (status and dates) | Add (C), edit (E): status, MOT, insurance, PHV, service, purchase and finance; link to a website listing. No delete (use "Decommissioned"). | resources.controller.ts, fleet-admin.controller.ts |
| Vehicle types / website listings | Yes | No | Add, edit (E), publish or hide, photos (add, reorder, describe, set primary, delete), delete a listing (D, administrator). | fleet-admin.controller.ts, ListingEditor.tsx |
| Leave requests, defects, scheduled blocks | Yes | Yes | Approve or reject leave (A); resolve defects (A); create resource blocks (C, API). | resources.controller.ts |
| Dispatch groups | Yes (Marketplace → Groups) | Yes (Supplier groups) | Create and edit groups (administrator), add suppliers, approve, suspend, make preferred and order, preferred company chauffeurs. | opportunities.controller.ts |
| Opportunities and quotations | Yes | Yes | Publish (C), compare, award or reject (A), withdraw. | opportunities.controller.ts |
| Partners (applications, directory, vehicles, documents, groups, coverage, change requests, status) | Yes | Partly | Review applications (A), edit details (E), suspend / deactivate / reactivate (A), approve vehicles (A), review documents (A), manage groups, edit areas covered, decide change requests (A), auto-join setting (administrator). | partners-admin.controller.ts, providers.controller.ts, partner-changes.controller.ts |
| Compliance documents | Yes | Yes | Open, approve, reject, flag, re-scan quarantined (A). | providers.controller.ts |
| Pricing (vehicle rates, VAT, optional extras) | **Yes (Admin > Pricing)** | No | Per-vehicle per-mile, hourly and waiting rates with history; VAT settings; optional extras. Charges after a trip are reviewed on the booking page. The old pricing-rules table has no screen and is not used for customer fares. | places/pricing.service.ts, trips/trips.service.ts |
| Airports, terminals and meeting points | **Yes (Admin > Airports)** | No | Every UK commercial airport (51) with its terminals (Heathrow 4, Gatwick 2, Manchester 3, others one) and an arrivals and a departures point for each; add, edit, hide or delete airports, terminals and points. Administrators change, operations view; changes are audited. Public list: `GET /api/v1/airports`. **Used by the booking forms** (web, admin new booking, phone): a searchable airport and terminal picker. For an airport pickup the arrivals point becomes the pickup and the customer gives the drop-off; for an airport drop-off the departures point becomes the drop-off and the customer gives the pickup. The server resolves the point (`airportPointId`), so the distance, fare and chauffeur job use the exact place; the chauffeur sees airport, terminal and point. | airports/*.ts, app/admin/airports/page.tsx, db/migrations/20261130000002_uk_airports.sql |
| Card payments (Stripe) | **Yes (server settings)** | No | Real Visa, Mastercard and debit card payments through Stripe (Payment Element on the hosted `/pay/<token>` page), switched on by setting `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` and `STRIPE_WEBHOOK_SECRET` (without them a pretend provider runs, never in production). After booking the customer chooses: card now, an emailed payment link, cash (office notified; staff record it when received) or later; the choice shows in the booking's payment panel. Every booking also gets a payment link email. A payment is marked paid only by Stripe's signed webhook. Setup steps: `docs/stripe-setup.md`. | finance/payment-adapter.ts, stripe-payment.adapter.ts, payment-links.service.ts (choose), app/pay/[token]/page.tsx, components/PaymentChoice.tsx |
| Payments (links, cash, reconciliation) | Yes | Share pay link only | Create and cancel links (C, A), record cash (C), mark banked (A), reconcile, list exceptions. | payments.controller.ts |
| Refunds | Yes | Yes | Create (C), approve or reject (A), confirm return, credit note, supplier share. | refunds.service.ts |
| Invoices and credit notes | Customer list only | Customer list only | API supports create and credit notes; no staff screen found. **GAP**. | finance.controller.ts |
| Supplier ledger and accounts | Yes | Yes | Balances, collections (verify, reject, dispute, reverse), settlements, adjustments (C), opening balance (administrator), holds. | ledger.controller.ts |
| Supplier payables and settlement batches | Yes (Partners → Payables, and Finance Console) | Yes (payables approve / hold) | Approve or hold payables, record a manual settlement batch. | finance.service.ts |
| Waiting time rules and sessions | Yes (booking detail) | Yes | Edit a job's rule, approve, dispute, waive, recalculate. | ride.controller.ts |
| Ride status override | No | No | API only (administrator): force a ride status. | ride.controller.ts |
| Ride reviews | Yes | No | Hide, restore, dismiss a report, view history. Windows are set on the Settings screen. | reviews.controller.ts |
| Website reviews, figures, team, values | Yes | Reviews only | Add, edit, publish, delete. | site-content.controller.ts |
| CMS pages (text pages) | Yes | No | Edit page text, publish or draft. No new-page or delete. | cms.controller.ts |
| Users and roles | **No screen** | No | No way to create staff, assign roles, suspend a user or reset a password for someone else. | (none found) |
| **Settings** | **Yes (administrator)** | No | Dispatch, waiting defaults, ratings, refunds, payment links, supplier accounts, messaging and privacy: validated, saved with before and after in the audit log. | admin.controller.ts, settings-schema.ts, app/admin/settings/page.tsx |
| **Feature switches** | **Yes (administrator, on the Settings screen)** | No | Nine rollout switches with a recorded reason; only applied when the server runs with enforcement on. | feature-flags.controller.ts, feature-flags.service.ts |
| Notifications and templates | Bell only | Notification centre | Staff can read and mark notices; **no screen to edit email, push or SMS wording**; wording is in the code. | notifications.controller.ts |
| **Reports** | **Yes** | Yes (12 reports, CSV) | View, filter by period, export CSV (X; recorded in the audit log). | reports.controller.ts |
| Audit log | Yes (administrator) | Yes (administrator) | View latest events (no export). | admin.controller.ts |
| Data retention and privacy | No | No | Daily job deletes location points older than 30 days (the number is on the Settings screen); API call to run it. Customers can download or close their own data (2.2, 3.15). | retention.service.ts, account.service.ts |

---

## 5. INTEGRATIONS

| Service | Used for | State | Source |
|---|---|---|---|
| Email (SMTP, any provider) | All emails via the outbox; test mode redirects mail | Configured by `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`; required in production | outbox/email-outbox.service.ts, config/env.validation.ts |
| Expo push notifications | Phone push for messages, jobs, alerts | Live service; `EXPO_ACCESS_TOKEN` optional; switch off with `PUSH_DISABLED` | notifications/push.service.ts |
| Card payments | Customer card payments, refunds, payouts | **Sandbox only.** The adapter is named `SandboxPaymentAdapter` and throws if the system runs in production. Webhooks are verified like Stripe's (`STRIPE_WEBHOOK_SECRET`), but no Stripe or other provider SDK or keys are connected | finance/sandbox-payment.adapter.ts |
| Google Maps | Office map on Contact page (opens only after the visitor presses "Show map"), "Get directions" link; phone hands over to Google Maps, Apple Maps or Waze for navigation | No API key, no address autocomplete, no distance or travel-time calculation anywhere | components/MapEmbed.tsx, app/(chauffeur)/job/[id].tsx |
| Phone location | "Use my current location" for pickup (customer); optional live location (chauffeur) | `expo-location` | app/(customer)/book.tsx |
| Phone file picker | Choosing a PDF, JPEG or PNG for documents and proof | `expo-document-picker` (added 2026-10-25); files are sent to the same secure upload as the website | apps/mobile/src/uploads.ts |
| Virus scanning | Uploaded documents | Built-in checks always; ClamAV used if `CLAMAV_HOST` is set (required in production unless `SCAN_ALLOW_BUILTIN_ONLY`) | storage/scanner.service.ts |
| File storage | Documents and photos | Local disk folder (`LOCAL_STORAGE_DIR`) with signed download links; no cloud storage adapter found | storage/local-storage.adapter.ts |
| WhatsApp | "Chat on WhatsApp" button (click-to-chat link only) | Number from site settings | lib/siteConfig.ts, WhatsAppButton.tsx |
| App Store / Google Play | Footer download badges | Shows "Coming soon" until `NEXT_PUBLIC_IOS_APP_URL` and `NEXT_PUBLIC_ANDROID_APP_URL` are set to real store addresses | lib/siteConfig.ts, AppBadges.tsx |
| Contact-form image check | Stops automated spam | Built in (no Google reCAPTCHA); secret `CAPTCHA_SECRET`; `CAPTCHA_REQUIRED` | contact/captcha.service.ts |
| Google Fonts | Page typography | Loaded by the website | app/layout.tsx |
| Flight data | Flight observations table exists in the database | **UNCLEAR**: no external flight-tracking service is called; the airport page promises "Flight Arrival Tracking" | db/migrations/20261019000001_phase6_schema.sql, app/services/airport-transfers/page.tsx |
| SMS | Not used | **Not implemented** | n/a |
| Accounting software, calendar sync, CRM | Not used | None found | n/a |

Operations settings (names only): `DATABASE_URL`, `DATABASE_SSL`, `JWT_SECRET`, `JWT_ACCESS_TTL_SECONDS`, `WEB_BASE_URL`, `API_BASE_URL`, `PORT`, `TRUST_PROXY`, `BOOKING_TO_EMAIL`, `CONTACT_TO_EMAIL`, the switches `COMPLIANCE_ALERTS`, `ACK_SWEEPER`, `OPPORTUNITY_SWEEPER`, `SUPPLIER_ACCOUNT_SWEEPER`, `RETENTION_SWEEPER`, `THROTTLE_DISABLED`, `EMAIL_TEST_MODE`, `FEATURE_FLAGS_ENFORCED`. [apps/api/src/**]

Route note for the technical reader: the staff booking, admin and request endpoints answer at `/admin/...` and `/requests/...` (some also at `/api/v1/...`); the website reaches every endpoint through its own gateway at `/api/proxy/...`. The checklist in section 7 shows the main path of each endpoint; several have a second `/api/v1/...` alias that is not repeated. [apps/api/src/*/*.controller.ts, apps/web/src/app/api/proxy]

---

## 6. GAPS AND INCONSISTENCIES

### 6.1 Fixed on 2026-10-25 (the guide should describe these as working)

| # | Was | Now |
|---|---|---|
| 1 | Web sign-up accepted 8 characters but the server needed 10 | The web form requires 10, like the server and the phone |
| 2 | Password reset could not be completed; the emailed pages did not exist | Web pages `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email` and a "Forgot password?" link on sign-in; the phone's recovery screen really sends the email and points to the web page |
| 3 | Login ignored `?redirect=` | Both `?next=` and `?redirect=` are honoured |
| 4 | Declining a quotation cancelled the whole booking | It keeps the booking open and tells staff |
| 5 | Customer pages never showed the chauffeur | Web and phone show first name, vehicle, registration and phone once the chauffeur has accepted |
| 6 | Customer profile was read-only | Edit details, change password, download data, ask to close the account (web and phone); staff complete closures |
| 7 | No administrator screen for business settings or feature switches | Settings screen (validated and audited) |
| 8 | Several staff screens were phone only or API only | Web now has new booking, change and cancel journey, change and cancellation request review, Reports; Finance Console, Reports and Settings are in the menu; customers can be searched |
| 9 | Event and multi-vehicle booking was web only | Also on the phone |
| 10 | Partner phone screens missing | Phone now has vehicle document upload, partner documents, bank details, invoices, My details with change requests and proof, and the Work with us application; partner companies have a Company tab (chauffeurs, fleet, invoices, settlements, documents, bank, details) |
| 11 | Phone showed development wording and a developer gallery | Version text cleaned; the gallery redirects away in release builds |
| 12 | A failed outbox check made one test fail in full runs | Wait made longer; the check on the email text always runs |

### 6.2 Still open: blocking or high impact

1. **Real card payments are not connected.** Only a test adapter exists; it refuses to run in production. Payment links say "no real provider connected yet". (3.4)
2. **There is no automatic pricing.** The calculator exists in the API but nothing uses it; every price is hand-typed by staff. Waiting-time rates default to £0. (3.3)
3. **No SMS** at all. (3.12)
4. **No way to create staff users or assign roles** in any screen. (4)
5. **Customers are not told** when staff decide a change or cancellation request, or cancel a booking; approving a change request does not change the booking by itself; cancellation fees have no schedule. (3.6)

### 6.3 Still open: smaller gaps

6. Phone: no Gallery, Journal, About, Terms, Privacy or contact form; the phone event form is shorter than the web one.
7. Phone staff app lacks event bookings, site and page content, fleet listings, partner detail and change-request review, payment links, cash, reconciliation, settings and feature switches, account closure requests.
8. Web: customers have no "Pay now" for a single booking (event bookings and staff-sent links only); the web journey chat with the chauffeur does not exist (phone only); company chauffeur web pages lack waiting, offline use, navigation and ratings.
9. Roles `dispatcher`, `partner_company_finance`, `partner_company_driver`, `partner_applicant` have no (or incomplete) screens.
10. Partner companies cannot add and document vehicles themselves on the web or phone (only link existing ones); the API allows it.
11. The partner "Job Offers" page serves an older flow that no screen was found to feed.
12. No return-journey booking option; "multi-day" exists only as a dispatch filter. **UNCLEAR**.
13. No staff screen creates invoices or credit notes (API only); no staff screen edits pricing rules; no screen edits a company chauffeur's licence dates.
14. No expense approval or reimbursement screen; no payroll for company chauffeurs' fixed pay. **UNCLEAR**.
15. Live location is collected (kept 30 days) but no customer-facing live tracking was found; no flight tracking despite the airport page promising it. **UNCLEAR**.
16. The Terms page says cancellation, waiting and flight-delay terms are "subject to final written confirmation"; no fee schedule exists in the system.
17. Supplier cancelling an awarded job has no dedicated flow; a no-show is not billed automatically.
18. Nine feature switches start off and are only applied when `FEATURE_FLAGS_ENFORCED=true`. In a live setup with enforcement on, the marketplace, waiting, ratings, supplier ledger, payment links and refunds are unavailable until an administrator switches them on (Settings screen). Check the live setting before describing these features as available.
19. The phone's new upload, event, profile and partner screens have been type-checked and the server side is tested, but they have **not been tried on a real phone**.
20. Background jobs (compliance checks every 6 hours, acknowledgement timeouts, opportunity expiry, supplier account checks daily, privacy retention) run inside the API process; if it is stopped they do not run. A database migration run is also needed on each new server.

---



---

## 7. CHECKLIST OF EVERYTHING FOUND

Tick each item off when the guide covers it. Paths are relative to the repository root. This list is generated from the files, so nothing found by the survey is missing from it; chapter numbers show where it is described.


### 7.1 Website pages (89)

- [ ] `/about-us` [apps/web/src/app/about-us/page.tsx]
- [ ] `/admin/audit` [apps/web/src/app/admin/audit/page.tsx]
- [ ] `/admin/bookings/[id]` [apps/web/src/app/admin/bookings/[id]/page.tsx]
- [ ] `/admin/bookings/new` [apps/web/src/app/admin/bookings/new/page.tsx]
- [ ] `/admin/bookings` [apps/web/src/app/admin/bookings/page.tsx]
- [ ] `/admin/comprehensive/[id]` [apps/web/src/app/admin/comprehensive/[id]/page.tsx]
- [ ] `/admin/comprehensive` [apps/web/src/app/admin/comprehensive/page.tsx]
- [ ] `/admin/content` [apps/web/src/app/admin/content/page.tsx]
- [ ] `/admin/customers` [apps/web/src/app/admin/customers/page.tsx]
- [ ] `/admin/dashboard` [apps/web/src/app/admin/dashboard/page.tsx]
- [ ] `/admin/dispatch` [apps/web/src/app/admin/dispatch/page.tsx]
- [ ] `/admin/enquiries` [apps/web/src/app/admin/enquiries/page.tsx]
- [ ] `/admin/finance` [apps/web/src/app/admin/finance/page.tsx]
- [ ] `/admin/marketplace` [apps/web/src/app/admin/marketplace/page.tsx]
- [ ] `/admin/payments` [apps/web/src/app/admin/payments/page.tsx]
- [ ] `/admin/providers/[id]` [apps/web/src/app/admin/providers/[id]/page.tsx]
- [ ] `/admin/providers` [apps/web/src/app/admin/providers/page.tsx]
- [ ] `/admin/quotes/[id]` [apps/web/src/app/admin/quotes/[id]/page.tsx]
- [ ] `/admin/quotes` [apps/web/src/app/admin/quotes/page.tsx]
- [ ] `/admin/reports` [apps/web/src/app/admin/reports/page.tsx]
- [ ] `/admin/resources/listings/[id]` [apps/web/src/app/admin/resources/listings/[id]/page.tsx]
- [ ] `/admin/resources` [apps/web/src/app/admin/resources/page.tsx]
- [ ] `/admin/resources/vehicles/[id]` [apps/web/src/app/admin/resources/vehicles/[id]/page.tsx]
- [ ] `/admin/ride-reviews` [apps/web/src/app/admin/ride-reviews/page.tsx]
- [ ] `/admin/settings` [apps/web/src/app/admin/settings/page.tsx]
- [ ] `/admin/site-content` [apps/web/src/app/admin/site-content/page.tsx]
- [ ] `/admin/supplier-accounts` [apps/web/src/app/admin/supplier-accounts/page.tsx]
- [ ] `/airports/[airport]` [apps/web/src/app/airports/[airport]/page.tsx]
- [ ] `/airports` [apps/web/src/app/airports/page.tsx]
- [ ] `/auth/forgot-password` [apps/web/src/app/auth/forgot-password/page.tsx]
- [ ] `/auth/login` [apps/web/src/app/auth/login/page.tsx]
- [ ] `/auth/register` [apps/web/src/app/auth/register/page.tsx]
- [ ] `/auth/reset-password` [apps/web/src/app/auth/reset-password/page.tsx]
- [ ] `/auth/verify-email` [apps/web/src/app/auth/verify-email/page.tsx]
- [ ] `/blog/[slug]` [apps/web/src/app/blog/[slug]/page.tsx]
- [ ] `/blog` [apps/web/src/app/blog/page.tsx]
- [ ] `/book/comprehensive` [apps/web/src/app/book/comprehensive/page.tsx]
- [ ] `/book` [apps/web/src/app/book/page.tsx]
- [ ] `/chauffeur/availability` [apps/web/src/app/chauffeur/availability/page.tsx]
- [ ] `/chauffeur/dashboard` [apps/web/src/app/chauffeur/dashboard/page.tsx]
- [ ] `/chauffeur/jobs/[id]` [apps/web/src/app/chauffeur/jobs/[id]/page.tsx]
- [ ] `/chauffeur/jobs` [apps/web/src/app/chauffeur/jobs/page.tsx]
- [ ] `/chauffeur/profile` [apps/web/src/app/chauffeur/profile/page.tsx]
- [ ] `/chauffeur/vehicle-checks` [apps/web/src/app/chauffeur/vehicle-checks/page.tsx]
- [ ] `/contact-us` [apps/web/src/app/contact-us/page.tsx]
- [ ] `/customer/bookings/[reference]` [apps/web/src/app/customer/bookings/[reference]/page.tsx]
- [ ] `/customer/bookings` [apps/web/src/app/customer/bookings/page.tsx]
- [ ] `/customer/comprehensive/[reference]` [apps/web/src/app/customer/comprehensive/[reference]/page.tsx]
- [ ] `/customer/dashboard` [apps/web/src/app/customer/dashboard/page.tsx]
- [ ] `/customer/invoices` [apps/web/src/app/customer/invoices/page.tsx]
- [ ] `/customer/payments/[bookingId]` [apps/web/src/app/customer/payments/[bookingId]/page.tsx]
- [ ] `/customer/profile` [apps/web/src/app/customer/profile/page.tsx]
- [ ] `/customer/quotes/[id]` [apps/web/src/app/customer/quotes/[id]/page.tsx]
- [ ] `/external-chauffeur/account` [apps/web/src/app/external-chauffeur/account/page.tsx]
- [ ] `/external-chauffeur/dashboard` [apps/web/src/app/external-chauffeur/dashboard/page.tsx]
- [ ] `/external-chauffeur/details` [apps/web/src/app/external-chauffeur/details/page.tsx]
- [ ] `/external-chauffeur/documents` [apps/web/src/app/external-chauffeur/documents/page.tsx]
- [ ] `/external-chauffeur/earnings` [apps/web/src/app/external-chauffeur/earnings/page.tsx]
- [ ] `/external-chauffeur/invoices` [apps/web/src/app/external-chauffeur/invoices/page.tsx]
- [ ] `/external-chauffeur/jobs` [apps/web/src/app/external-chauffeur/jobs/page.tsx]
- [ ] `/external-chauffeur/offers` [apps/web/src/app/external-chauffeur/offers/page.tsx]
- [ ] `/external-chauffeur/opportunities` [apps/web/src/app/external-chauffeur/opportunities/page.tsx]
- [ ] `/external-chauffeur/vehicles` [apps/web/src/app/external-chauffeur/vehicles/page.tsx]
- [ ] `/gallery` [apps/web/src/app/gallery/page.tsx]
- [ ] `/our-fleet/[slug]` [apps/web/src/app/our-fleet/[slug]/page.tsx]
- [ ] `/our-fleet` [apps/web/src/app/our-fleet/page.tsx]
- [ ] `/` [apps/web/src/app/page.tsx]
- [ ] `/partner-company/account` [apps/web/src/app/partner-company/account/page.tsx]
- [ ] `/partner-company/chauffeurs` [apps/web/src/app/partner-company/chauffeurs/page.tsx]
- [ ] `/partner-company/dashboard` [apps/web/src/app/partner-company/dashboard/page.tsx]
- [ ] `/partner-company/details` [apps/web/src/app/partner-company/details/page.tsx]
- [ ] `/partner-company/documents` [apps/web/src/app/partner-company/documents/page.tsx]
- [ ] `/partner-company/invoices` [apps/web/src/app/partner-company/invoices/page.tsx]
- [ ] `/partner-company/jobs` [apps/web/src/app/partner-company/jobs/page.tsx]
- [ ] `/partner-company/offers` [apps/web/src/app/partner-company/offers/page.tsx]
- [ ] `/partner-company/opportunities` [apps/web/src/app/partner-company/opportunities/page.tsx]
- [ ] `/partner-company/settlements` [apps/web/src/app/partner-company/settlements/page.tsx]
- [ ] `/partner-company/vehicles` [apps/web/src/app/partner-company/vehicles/page.tsx]
- [ ] `/pay/[token]` [apps/web/src/app/pay/[token]/page.tsx]
- [ ] `/privacy` [apps/web/src/app/privacy/page.tsx]
- [ ] `/services/[slug]` [apps/web/src/app/services/[slug]/page.tsx]
- [ ] `/services/airport-transfers` [apps/web/src/app/services/airport-transfers/page.tsx]
- [ ] `/services/business-travel` [apps/web/src/app/services/business-travel/page.tsx]
- [ ] `/services/events` [apps/web/src/app/services/events/page.tsx]
- [ ] `/services/hourly-hire` [apps/web/src/app/services/hourly-hire/page.tsx]
- [ ] `/services` [apps/web/src/app/services/page.tsx]
- [ ] `/services/weddings` [apps/web/src/app/services/weddings/page.tsx]
- [ ] `/terms` [apps/web/src/app/terms/page.tsx]
- [ ] `/work-with-us` [apps/web/src/app/work-with-us/page.tsx]

### 7.2 Website system routes and layouts

- [ ] `apps/web/src/app/admin/layout.tsx`
- [ ] `apps/web/src/app/api/auth/login/route.ts`
- [ ] `apps/web/src/app/api/auth/logout/route.ts`
- [ ] `apps/web/src/app/api/auth/register/route.ts`
- [ ] `apps/web/src/app/api/auth/restore/route.ts`
- [ ] `apps/web/src/app/api/auth/session/route.ts`
- [ ] `apps/web/src/app/api/proxy/[...path]/route.ts`
- [ ] `apps/web/src/app/chauffeur/layout.tsx`
- [ ] `apps/web/src/app/customer/layout.tsx`
- [ ] `apps/web/src/app/error.tsx`
- [ ] `apps/web/src/app/external-chauffeur/layout.tsx`
- [ ] `apps/web/src/app/layout.tsx`
- [ ] `apps/web/src/app/loading.tsx`
- [ ] `apps/web/src/app/not-found.tsx`
- [ ] `apps/web/src/app/partner-company/layout.tsx`
- [ ] `apps/web/src/app/pay/layout.tsx`
- [ ] `apps/web/src/app/robots.ts`
- [ ] `apps/web/src/app/sitemap.ts`

### 7.3 Website building blocks (53)

- [ ] `apps/web/src/components/AccountBar.tsx`
- [ ] `apps/web/src/components/AppBadges.tsx`
- [ ] `apps/web/src/components/AuthCard.tsx`
- [ ] `apps/web/src/components/AuthKeepAlive.tsx`
- [ ] `apps/web/src/components/BookingWizard.tsx`
- [ ] `apps/web/src/components/BrandSpinner.tsx`
- [ ] `apps/web/src/components/ComprehensiveBookingForm.tsx`
- [ ] `apps/web/src/components/ContactForm.tsx`
- [ ] `apps/web/src/components/CookieConsent.tsx`
- [ ] `apps/web/src/components/CoverageEditor.tsx`
- [ ] `apps/web/src/components/CustomerPayments.tsx`
- [ ] `apps/web/src/components/DialogProvider.tsx`
- [ ] `apps/web/src/components/ErrorSummary.tsx`
- [ ] `apps/web/src/components/EventUi.tsx`
- [ ] `apps/web/src/components/FleetBrowser.tsx`
- [ ] `apps/web/src/components/FleetCompare.tsx`
- [ ] `apps/web/src/components/Footer.tsx`
- [ ] `apps/web/src/components/FormField.tsx`
- [ ] `apps/web/src/components/GalleryView.tsx`
- [ ] `apps/web/src/components/Header.tsx`
- [ ] `apps/web/src/components/Hero.tsx`
- [ ] `apps/web/src/components/HomeSections.tsx`
- [ ] `apps/web/src/components/LandingPage.tsx`
- [ ] `apps/web/src/components/LoadingState.tsx`
- [ ] `apps/web/src/components/MapEmbed.tsx`
- [ ] `apps/web/src/components/MobileCtaBar.tsx`
- [ ] `apps/web/src/components/OnboardingChecklist.tsx`
- [ ] `apps/web/src/components/PartnerChangeRequests.tsx`
- [ ] `apps/web/src/components/PartnerVehicles.tsx`
- [ ] `apps/web/src/components/PasswordInput.tsx`
- [ ] `apps/web/src/components/PortalShell.tsx`
- [ ] `apps/web/src/components/QuickQuote.tsx`
- [ ] `apps/web/src/components/QuoteDocument.tsx`
- [ ] `apps/web/src/components/ReviewPanel.tsx`
- [ ] `apps/web/src/components/RichText.tsx`
- [ ] `apps/web/src/components/ScrollRevealFallback.tsx`
- [ ] `apps/web/src/components/ServiceCard.tsx`
- [ ] `apps/web/src/components/ServiceSections.tsx`
- [ ] `apps/web/src/components/StaffNotificationBell.tsx`
- [ ] `apps/web/src/components/SupplierAccountView.tsx`
- [ ] `apps/web/src/components/SupplierOpportunities.tsx`
- [ ] `apps/web/src/components/TopContactBar.tsx`
- [ ] `apps/web/src/components/VehicleCard.tsx`
- [ ] `apps/web/src/components/VehicleGallery.tsx`
- [ ] `apps/web/src/components/WaitingPanels.tsx`
- [ ] `apps/web/src/components/WhatsAppButton.tsx`
- [ ] `apps/web/src/components/admin/BookingRequestsPanel.tsx`
- [ ] `apps/web/src/components/admin/ListingEditor.tsx`
- [ ] `apps/web/src/components/admin/PartnerChangeReview.tsx`
- [ ] `apps/web/src/components/admin/PartnerGroupsPanel.tsx`
- [ ] `apps/web/src/components/admin/PartnersTab.tsx`
- [ ] `apps/web/src/components/admin/SiteContentTabs.tsx`
- [ ] `apps/web/src/components/admin/fleetForm.tsx`

### 7.4 Phone app screens (76; layouts excluded)

- [ ] `(admin)/audit` [apps/mobile/app/(admin)/audit.tsx]
- [ ] `(admin)/booking/[id]` [apps/mobile/app/(admin)/booking/[id].tsx]
- [ ] `(admin)/bookings` [apps/mobile/app/(admin)/bookings.tsx]
- [ ] `(admin)/chats` [apps/mobile/app/(admin)/chats.tsx]
- [ ] `(admin)/customers` [apps/mobile/app/(admin)/customers.tsx]
- [ ] `(admin)/dispatch` [apps/mobile/app/(admin)/dispatch.tsx]
- [ ] `(admin)/enquiries` [apps/mobile/app/(admin)/enquiries.tsx]
- [ ] `(admin)/finance` [apps/mobile/app/(admin)/finance.tsx]
- [ ] `(admin)/fleet` [apps/mobile/app/(admin)/fleet.tsx]
- [ ] `(admin)/index` [apps/mobile/app/(admin)/index.tsx]
- [ ] `(admin)/marketplace` [apps/mobile/app/(admin)/marketplace.tsx]
- [ ] `(admin)/more` [apps/mobile/app/(admin)/more.tsx]
- [ ] `(admin)/new-booking` [apps/mobile/app/(admin)/new-booking.tsx]
- [ ] `(admin)/partners` [apps/mobile/app/(admin)/partners.tsx]
- [ ] `(admin)/refunds` [apps/mobile/app/(admin)/refunds.tsx]
- [ ] `(admin)/reports` [apps/mobile/app/(admin)/reports.tsx]
- [ ] `(admin)/reviews` [apps/mobile/app/(admin)/reviews.tsx]
- [ ] `(admin)/supplier-accounts` [apps/mobile/app/(admin)/supplier-accounts.tsx]
- [ ] `(auth)/login` [apps/mobile/app/(auth)/login.tsx]
- [ ] `(auth)/recover` [apps/mobile/app/(auth)/recover.tsx]
- [ ] `(auth)/register` [apps/mobile/app/(auth)/register.tsx]
- [ ] `(auth)/role-select` [apps/mobile/app/(auth)/role-select.tsx]
- [ ] `(chauffeur)/account` [apps/mobile/app/(chauffeur)/account.tsx]
- [ ] `(chauffeur)/availability` [apps/mobile/app/(chauffeur)/availability.tsx]
- [ ] `(chauffeur)/chats` [apps/mobile/app/(chauffeur)/chats.tsx]
- [ ] `(chauffeur)/defects` [apps/mobile/app/(chauffeur)/defects.tsx]
- [ ] `(chauffeur)/expenses` [apps/mobile/app/(chauffeur)/expenses.tsx]
- [ ] `(chauffeur)/inbox` [apps/mobile/app/(chauffeur)/inbox.tsx]
- [ ] `(chauffeur)/index` [apps/mobile/app/(chauffeur)/index.tsx]
- [ ] `(chauffeur)/job/[id]` [apps/mobile/app/(chauffeur)/job/[id].tsx]
- [ ] `(chauffeur)/jobs` [apps/mobile/app/(chauffeur)/jobs.tsx]
- [ ] `(chauffeur)/reviews` [apps/mobile/app/(chauffeur)/reviews.tsx]
- [ ] `(chauffeur)/vehicle-check` [apps/mobile/app/(chauffeur)/vehicle-check.tsx]
- [ ] `(customer)/account` [apps/mobile/app/(customer)/account.tsx]
- [ ] `(customer)/book` [apps/mobile/app/(customer)/book.tsx]
- [ ] `(customer)/chats` [apps/mobile/app/(customer)/chats.tsx]
- [ ] `(customer)/claim` [apps/mobile/app/(customer)/claim.tsx]
- [ ] `(customer)/documents` [apps/mobile/app/(customer)/documents.tsx]
- [ ] `(customer)/event-new` [apps/mobile/app/(customer)/event-new.tsx]
- [ ] `(customer)/event/[reference]` [apps/mobile/app/(customer)/event/[reference].tsx]
- [ ] `(customer)/inbox` [apps/mobile/app/(customer)/inbox.tsx]
- [ ] `(customer)/index` [apps/mobile/app/(customer)/index.tsx]
- [ ] `(customer)/profile` [apps/mobile/app/(customer)/profile.tsx]
- [ ] `(customer)/quotes/[id]` [apps/mobile/app/(customer)/quotes/[id].tsx]
- [ ] `(customer)/receipt` [apps/mobile/app/(customer)/receipt.tsx]
- [ ] `(customer)/trip/[reference]` [apps/mobile/app/(customer)/trip/[reference].tsx]
- [ ] `(customer)/trips` [apps/mobile/app/(customer)/trips.tsx]
- [ ] `(external-chauffeur)/account` [apps/mobile/app/(external-chauffeur)/account.tsx]
- [ ] `(external-chauffeur)/bank` [apps/mobile/app/(external-chauffeur)/bank.tsx]
- [ ] `(external-chauffeur)/chats` [apps/mobile/app/(external-chauffeur)/chats.tsx]
- [ ] `(external-chauffeur)/details` [apps/mobile/app/(external-chauffeur)/details.tsx]
- [ ] `(external-chauffeur)/documents` [apps/mobile/app/(external-chauffeur)/documents.tsx]
- [ ] `(external-chauffeur)/earnings` [apps/mobile/app/(external-chauffeur)/earnings.tsx]
- [ ] `(external-chauffeur)/index` [apps/mobile/app/(external-chauffeur)/index.tsx]
- [ ] `(external-chauffeur)/invoices` [apps/mobile/app/(external-chauffeur)/invoices.tsx]
- [ ] `(external-chauffeur)/jobs` [apps/mobile/app/(external-chauffeur)/jobs.tsx]
- [ ] `(external-chauffeur)/vehicles` [apps/mobile/app/(external-chauffeur)/vehicles.tsx]
- [ ] `(partner-company)/chats` [apps/mobile/app/(partner-company)/chats.tsx]
- [ ] `(partner-company)/company-bank` [apps/mobile/app/(partner-company)/company-bank.tsx]
- [ ] `(partner-company)/company-chauffeurs` [apps/mobile/app/(partner-company)/company-chauffeurs.tsx]
- [ ] `(partner-company)/company-details` [apps/mobile/app/(partner-company)/company-details.tsx]
- [ ] `(partner-company)/company-documents` [apps/mobile/app/(partner-company)/company-documents.tsx]
- [ ] `(partner-company)/company-fleet` [apps/mobile/app/(partner-company)/company-fleet.tsx]
- [ ] `(partner-company)/company-invoices` [apps/mobile/app/(partner-company)/company-invoices.tsx]
- [ ] `(partner-company)/company-settlements` [apps/mobile/app/(partner-company)/company-settlements.tsx]
- [ ] `(partner-company)/company` [apps/mobile/app/(partner-company)/company.tsx]
- [ ] `(partner-company)/earnings` [apps/mobile/app/(partner-company)/earnings.tsx]
- [ ] `(partner-company)/index` [apps/mobile/app/(partner-company)/index.tsx]
- [ ] `(partner-company)/jobs` [apps/mobile/app/(partner-company)/jobs.tsx]
- [ ] `(public)/contact` [apps/mobile/app/(public)/contact.tsx]
- [ ] `(public)/fleet` [apps/mobile/app/(public)/fleet.tsx]
- [ ] `(public)/index` [apps/mobile/app/(public)/index.tsx]
- [ ] `(public)/work-with-us` [apps/mobile/app/(public)/work-with-us.tsx]
- [ ] `chat/[jobId]` [apps/mobile/app/chat/[jobId].tsx]
- [ ] `dev-gallery` [apps/mobile/app/dev-gallery.tsx]
- [ ] `index` [apps/mobile/app/index.tsx]

Phone layouts (tab bars and workspace routing):
- [ ] `apps/mobile/app/(admin)/_layout.tsx`
- [ ] `apps/mobile/app/(auth)/_layout.tsx`
- [ ] `apps/mobile/app/(chauffeur)/_layout.tsx`
- [ ] `apps/mobile/app/(customer)/_layout.tsx`
- [ ] `apps/mobile/app/(external-chauffeur)/_layout.tsx`
- [ ] `apps/mobile/app/(partner-company)/_layout.tsx`
- [ ] `apps/mobile/app/(public)/_layout.tsx`
- [ ] `apps/mobile/app/_layout.tsx`

### 7.5 API endpoints

"Roles" lists the role names the endpoint requires; "any signed-in user" means sign-in is needed but no particular role (the service itself checks ownership); "public" means no sign-in. Class-level role rules for a controller are noted on its heading.


**apps/api/src/admin/admin.controller.ts**

- [ ] `GET /admin/dashboard`: admin, operations, finance, customer_support
- [ ] `GET /admin/bookings`: admin, operations, customer_support
- [ ] `GET /admin/bookings/:id`: admin, operations, customer_support
- [ ] `PATCH /admin/bookings/:id/notes`: admin, operations
- [ ] `GET /admin/enquiries`: admin, operations, customer_support
- [ ] `POST /admin/enquiries/:id/resend`: admin, customer_support
- [ ] `GET /admin/quotes`: admin, operations, finance
- [ ] `GET /admin/customers`: admin, operations, customer_support
- [ ] `GET /admin/audit`: admin
- [ ] `GET /admin/settings`: admin, finance
- [ ] `GET /admin/settings/definitions`: admin, finance
- [ ] `POST /admin/settings/:key`: admin

**apps/api/src/auth/account.controller.ts**

- [ ] `PATCH /me/profile`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /me/password`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /me/export`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /me/deletion-request`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /me/deletion-request`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `DELETE /me/deletion-request`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /me`: admin, customer_support
- [ ] `POST /me/:id/decision`: admin

**apps/api/src/auth/auth.controller.ts**

- [ ] `POST /auth/register`: public (no sign-in)
- [ ] `POST /auth/login`: public (no sign-in)
- [ ] `GET /me`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /auth/refresh`: public (no sign-in)
- [ ] `POST /auth/logout`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /auth/password/forgot`: public (no sign-in)
- [ ] `POST /auth/password/reset`: public (no sign-in)
- [ ] `POST /auth/email/verify`: public (no sign-in)
- [ ] `POST /auth/email/resend`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /auth/devices`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `DELETE /auth/devices/:deviceToken`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/bookings/bookings.controller.ts**

- [ ] `POST /api/v1/booking-requests`: guest or signed-in

**apps/api/src/bookings/customer-bookings.controller.ts**

- [ ] `GET /customer/bookings`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /customer/bookings/:reference`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/chauffeurs/chauffeurs.controller.ts**

- [ ] `GET /chauffeur/jobs`: company_chauffeur
- [ ] `GET /chauffeur/jobs/:id`: company_chauffeur
- [ ] `POST /chauffeur/jobs/:id/actions/:action`: company_chauffeur, external_chauffeur
- [ ] `POST /chauffeur/vehicle-checks`: company_chauffeur
- [ ] `POST /chauffeur/defects`: company_chauffeur
- [ ] `POST /chauffeur/expenses`: company_chauffeur
- [ ] `GET /chauffeur/availability`: company_chauffeur
- [ ] `POST /chauffeur/leave-requests`: company_chauffeur
- [ ] `GET /chauffeur/profile`: company_chauffeur
- [ ] `GET /chauffeur/vehicles`: company_chauffeur

**apps/api/src/claims/claims.controller.ts**

- [ ] `POST /claims/request-token`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /claims/claim`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/cms/cms.controller.ts**

- [ ] `GET /cms/admin/pages`: admin, content_editor
- [ ] `PUT /cms/admin/pages/:slug`: admin, content_editor
- [ ] `GET /cms/:slug`: public (no sign-in)

**apps/api/src/comprehensive/comprehensive.controller.ts**

- [ ] `POST /comprehensive-bookings/drafts`: guest or signed-in
- [ ] `GET /comprehensive-bookings/drafts`: guest or signed-in
- [ ] `POST /comprehensive-bookings`: guest or signed-in
- [ ] `GET /comprehensive-bookings/mine`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /admin/comprehensive-bookings`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /comprehensive-bookings/:referenceOrId`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /comprehensive-bookings/:bookingId/accept`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /comprehensive-bookings/:bookingId/variations`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /comprehensive-bookings/:bookingId/cancel-partial`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /admin/comprehensive-bookings/:bookingId/variations/:variationId/decide`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/contact/contact.controller.ts**

- [ ] `GET /contact-enquiries/captcha`: public (no sign-in)
- [ ] `POST /api/v1/contact-enquiries`: public (no sign-in)

**apps/api/src/dispatch/dispatch.controller.ts**

- [ ] `GET /admin/dispatch`: admin, operations
- [ ] `POST /admin/assignments`: admin, operations
- [ ] `POST /admin/assignments/:jobId/reassign`: admin, operations
- [ ] `POST /admin/assignments/:jobId/release`: admin, operations
- [ ] `POST /admin/dispatch/holds`: admin, operations
- [ ] `POST /admin/dispatch/tasks/:taskId/resolve`: admin, operations
- [ ] `POST /admin/dispatch/tasks/resolve-all`: admin, operations
- [ ] `GET /admin/dispatch/board`: admin, operations
- [ ] `GET /admin/dispatch/jobs/:jobId/eligible`: admin, operations
- [ ] `GET /admin/dispatch/jobs/:jobId/assignments`: admin, operations
- [ ] `GET /admin/dispatch/settings`: admin, operations
- [ ] `PUT /admin/dispatch/settings`: admin
- [ ] `POST /admin/dispatch/acknowledgement-sweep`: admin
- [ ] `PUT /admin/resources/chauffeurs/:id/availability`: admin, operations
- [ ] `PUT /chauffeur/availability-status`: company_chauffeur, external_chauffeur
- [ ] `POST /chauffeur/jobs/:id/decline`: company_chauffeur, external_chauffeur

**apps/api/src/features/feature-flags.controller.ts**

- [ ] `GET /admin/feature-flags`: admin, operations
- [ ] `PUT /admin/feature-flags/:key`: admin

**apps/api/src/finance/finance.controller.ts**

- [ ] `POST /finance/pricing/calculate`: public (no sign-in)
- [ ] `POST /finance/payments/intents`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /finance/payments/webhooks`: public (no sign-in)
- [ ] `POST /finance/payments/sandbox/confirm`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /finance/invoices`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /finance/invoices`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /finance/credit-notes`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /finance/refunds`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /finance/refunds/:id/approve`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /finance/settlements/batches`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /finance/settlements/batches/:id/payout`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /finance/reports/summary`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /finance/export`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/finance/payments.controller.ts**

- [ ] `GET /pay/links/:token`: public (no sign-in)
- [ ] `POST /pay/links/:token/session`: public (no sign-in)
- [ ] `POST /pay/links/:token/sandbox-complete`: public (no sign-in)
- [ ] `POST /admin/payments/links`: admin, finance, operations, customer_support
- [ ] `GET /admin/payments/links`: admin, finance, operations, customer_support
- [ ] `POST /admin/payments/links/:id/cancel`: admin, finance
- [ ] `POST /admin/finance/settlements/:id/payment-link`: admin, finance
- [ ] `POST /admin/payments/cash`: admin, finance
- [ ] `GET /admin/payments/cash`: admin, finance
- [ ] `POST /admin/payments/cash/:id/banked`: admin, finance
- [ ] `POST /admin/payments/reconcile`: admin, finance
- [ ] `GET /admin/payments/reconciliations`: admin, finance
- [ ] `GET /admin/payments/exceptions`: admin, finance
- [ ] `GET /admin/bookings/:bookingId/payments`: admin, finance, operations, customer_support
- [ ] `POST /admin/refunds`: admin, finance, operations
- [ ] `GET /admin/refunds`: admin, finance, operations
- [ ] `GET /admin/refunds/settings`: admin, finance, operations
- [ ] `POST /admin/refunds/:id/approve`: admin, finance
- [ ] `POST /admin/refunds/:id/reject`: admin, finance
- [ ] `POST /admin/refunds/:id/confirm-return`: admin, finance
- [ ] `POST /admin/refunds/:id/supplier-share`: admin, finance
- [ ] `POST /admin/refunds/:id/credit-note`: admin, finance
- [ ] `GET /customer/bookings/:reference/payments`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/health/health.controller.ts**

- [ ] `GET /api/v1/health`: public (no sign-in)

**apps/api/src/ledger/ledger.controller.ts**

- [ ] `GET /collections/jobs/:jobId`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /collections/jobs/:jobId`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /supplier/account`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /admin/finance/suppliers`: admin, finance
- [ ] `GET /admin/finance/suppliers/:id/account`: admin, finance
- [ ] `GET /admin/finance/suppliers/:id/statement`: admin, finance
- [ ] `POST /admin/finance/suppliers/:id/opening-balance`: admin
- [ ] `POST /admin/finance/suppliers/:id/adjustments`: admin, finance
- [ ] `POST /admin/finance/journal/:entryId/reverse`: admin, finance
- [ ] `POST /admin/finance/jobs/:jobId/recognise-earnings`: admin, finance
- [ ] `GET /admin/finance/collections`: admin, finance
- [ ] `POST /admin/finance/collections/:id/verify`: admin, finance
- [ ] `POST /admin/finance/collections/:id/reject`: admin, finance
- [ ] `POST /admin/finance/collections/:id/dispute`: admin, finance
- [ ] `POST /admin/finance/collections/:id/reverse`: admin, finance
- [ ] `GET /admin/finance/suppliers/:id/settlements`: admin, finance
- [ ] `POST /admin/finance/suppliers/:id/settlements`: admin, finance
- [ ] `POST /admin/finance/settlements/:id/complete`: admin, finance
- [ ] `POST /admin/finance/settlements/:id/cancel`: admin, finance
- [ ] `PUT /admin/finance/suppliers/:id/offset-terms`: admin
- [ ] `POST /admin/finance/suppliers/:id/hold`: admin, finance
- [ ] `POST /admin/finance/suppliers/:id/release-hold`: admin, finance
- [ ] `POST /admin/finance/supplier-accounts/review-holds`: admin, finance
- [ ] `GET /admin/finance/supplier-accounts/settings`: admin, finance
- [ ] `PUT /admin/finance/supplier-accounts/settings`: admin

**apps/api/src/messages/conversations.controller.ts**

- [ ] `GET /conversations`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /conversations/unread`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /conversations/jobs/:jobId`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /conversations/jobs/:jobId`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /conversations/jobs/:jobId/read`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /conversations/bookings/:bookingId`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /conversations/bookings/:bookingId`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /conversations/bookings/:bookingId/read`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/messages/messages.controller.ts**

- [ ] `GET /messages/booking/:bookingId`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /messages/booking/:bookingId`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/notifications/notifications.controller.ts**

- [ ] `GET /notifications`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `PATCH /notifications/:id/read`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /notifications/preferences`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `PUT /notifications/preferences`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /notifications/test`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /notifications/compliance-check`: admin, operations
- [ ] `POST /notifications/mark-all-read`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/opportunities/opportunities.controller.ts**

- [ ] `GET /admin/dispatch-groups`: admin, operations
- [ ] `POST /admin/dispatch-groups`: admin
- [ ] `PUT /admin/dispatch-groups/:id`: admin
- [ ] `GET /admin/dispatch-groups/:id/members`: admin, operations
- [ ] `POST /admin/dispatch-groups/:id/sync-eligibility`: admin, operations
- [ ] `POST /admin/dispatch-groups/:id/members`: admin, operations
- [ ] `PUT /admin/dispatch-groups/:id/members/:providerId`: admin, operations
- [ ] `PUT /admin/dispatch-groups/:id/preferred-chauffeurs`: admin, operations
- [ ] `DELETE /admin/dispatch-groups/:id/preferred-chauffeurs/:chauffeurId`: admin, operations
- [ ] `POST /admin/jobs/:jobId/opportunities`: admin, operations
- [ ] `GET /admin/opportunities`: admin, operations
- [ ] `POST /admin/opportunities/sweep`: admin
- [ ] `GET /admin/opportunities/:id/comparison`: admin, operations
- [ ] `GET /admin/opportunities/:id`: admin, operations
- [ ] `POST /admin/opportunities/:id/approve`: admin, operations
- [ ] `POST /admin/opportunities/:id/reject`: admin, operations
- [ ] `POST /admin/opportunities/:id/withdraw`: admin, operations
- [ ] `GET /supplier/opportunities`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /supplier/opportunities/:id`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /supplier/opportunities/:id/options`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `PUT /supplier/opportunities/:id/quotation`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /supplier/opportunities/:id/accept`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /supplier/opportunities/:id/withdraw-response`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/providers/partner-changes.controller.ts** (all endpoints: external_chauffeur, partner_company_coordinator)

- [ ] `GET /supplier/changes`: external_chauffeur, partner_company_coordinator
- [ ] `POST /supplier/changes`: external_chauffeur, partner_company_coordinator
- [ ] `DELETE /supplier/changes/:id`: external_chauffeur, partner_company_coordinator
- [ ] `GET /supplier/changes`: admin, operations, finance, customer_support
- [ ] `POST /supplier/changes/:id/decision`: admin, operations

**apps/api/src/providers/partner-vehicles.controller.ts** (all endpoints: external_chauffeur, partner_company_coordinator)

- [ ] `GET /supplier/vehicles/checklist`: external_chauffeur, partner_company_coordinator
- [ ] `GET /supplier/vehicles/meta`: external_chauffeur, partner_company_coordinator
- [ ] `GET /supplier/vehicles/eligibility`: external_chauffeur, partner_company_coordinator
- [ ] `GET /supplier/vehicles/coverage`: external_chauffeur, partner_company_coordinator
- [ ] `PUT /supplier/vehicles/coverage`: external_chauffeur, partner_company_coordinator
- [ ] `GET /supplier/vehicles`: external_chauffeur, partner_company_coordinator
- [ ] `POST /supplier/vehicles`: external_chauffeur, partner_company_coordinator
- [ ] `PUT /supplier/vehicles/:id`: external_chauffeur, partner_company_coordinator
- [ ] `DELETE /supplier/vehicles/:id`: external_chauffeur, partner_company_coordinator

**apps/api/src/providers/partners-admin.controller.ts**

- [ ] `GET /admin/partners/settings`: admin, operations, finance, customer_support
- [ ] `PUT /admin/partners/settings`: admin
- [ ] `PUT /admin/partners/:id/coverage`: admin, operations
- [ ] `GET /admin/partners/:id/groups`: admin, operations, finance, customer_support
- [ ] `POST /admin/partners/:id/groups/check`: admin, operations
- [ ] `GET /admin/partners`: admin, operations, finance, customer_support
- [ ] `GET /admin/partners/:id`: admin, operations, finance, customer_support
- [ ] `PATCH /admin/partners/:id`: admin, operations
- [ ] `POST /admin/partners/:id/status`: admin, operations

**apps/api/src/providers/providers.controller.ts**

- [ ] `POST /work-with-us/apply`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /work-with-us/applications/mine`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /work-with-us/applications/:id/submit`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /admin/providers/applications`: admin, operations
- [ ] `GET /admin/providers/applications/:id`: admin, operations
- [ ] `POST /admin/providers/applications/:id/review`: admin, operations
- [ ] `POST /providers/documents/uploads`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `PUT /providers/documents/:id/content`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /providers/documents`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /providers/documents/:id/download`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /admin/providers/documents`: admin, operations
- [ ] `POST /admin/providers/documents/:id/review`: admin, operations
- [ ] `POST /admin/providers/documents/:id/rescan`: admin, operations
- [ ] `POST /admin/jobs/:jobId/offers`: admin, operations, dispatcher
- [ ] `POST /partner-company/jobs/:jobId/allocate`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /partner-company/jobs/:jobId/substitute`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /partner-company/chauffeurs`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /partner-company/chauffeurs/:chauffeurId/link`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /partner-company/vehicles`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /partner-company/vehicles/:vehicleId/link`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /admin/providers/resource-links`: admin, operations
- [ ] `POST /admin/providers/resource-links/:id/:decision`: admin, operations
- [ ] `GET /admin/finance/payables`: admin, finance
- [ ] `POST /admin/finance/payables/:id/review`: admin, finance
- [ ] `POST /admin/finance/settlements`: admin, finance
- [ ] `POST /providers/bank-details`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/quotes/quotes.controller.ts**

- [ ] `POST /quotes/draft`: admin, operations
- [ ] `DELETE /quotes/:id`: admin, operations
- [ ] `POST /quotes/:id/issue`: admin, operations
- [ ] `POST /quotes/:id/send-email`: admin, operations, finance
- [ ] `GET /admin/bookings/:id/quotes`: admin, operations, customer_support, finance
- [ ] `GET /quotes/:id`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /quotes/:id/accept`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /quotes/:id/decline`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/reports/reports.controller.ts**

- [ ] `GET /admin/reports`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /admin/reports/privacy/retention/run`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /admin/reports/:name`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/requests/requests.controller.ts**

- [ ] `POST /requests/change`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /requests/cancellation`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /requests/booking/:bookingId`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `PATCH /requests/change/:id/review`: admin, operations
- [ ] `PATCH /requests/cancellation/:id/review`: admin, operations

**apps/api/src/resources/resources.controller.ts**

- [ ] `GET /admin/resources/vehicles`: admin, operations
- [ ] `POST /admin/resources/vehicles`: admin, operations
- [ ] `GET /admin/resources/vehicles/:id`: admin, operations
- [ ] `PUT /admin/resources/vehicles/:id`: admin, operations
- [ ] `GET /admin/resources/chauffeurs`: admin, operations
- [ ] `POST /admin/resources/chauffeurs`: admin, operations
- [ ] `GET /admin/resources/chauffeurs/:id`: admin, operations
- [ ] `GET /admin/resources/leave-requests`: admin, operations
- [ ] `POST /admin/resources/leave-requests/:id/review`: admin, operations
- [ ] `GET /admin/resources/blocks`: admin, operations
- [ ] `POST /admin/resources/blocks`: admin, operations
- [ ] `GET /admin/resources/defects`: admin, operations
- [ ] `POST /admin/resources/defects/:id/resolve`: admin, operations

**apps/api/src/reviews/reviews.controller.ts**

- [ ] `GET /customer/bookings/:reference/reviews`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /customer/jobs/:jobId/review`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `PUT /customer/jobs/:jobId/review`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `DELETE /customer/jobs/:jobId/review`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /chauffeur/reviews`: company_chauffeur, external_chauffeur
- [ ] `POST /chauffeur/reviews/:id/report`: company_chauffeur, external_chauffeur
- [ ] `GET /supplier/reviews`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `POST /supplier/reviews/:id/report`: any signed-in user (ownership or staff role checked inside the service)
- [ ] `GET /admin/reviews/settings`: admin, operations
- [ ] `PUT /admin/reviews/settings`: admin
- [ ] `GET /admin/ride-reviews`: admin, operations, customer_support
- [ ] `GET /admin/ride-reviews/:id/history`: admin, operations, customer_support
- [ ] `POST /admin/ride-reviews/:id/hide`: admin, operations
- [ ] `POST /admin/ride-reviews/:id/restore`: admin, operations
- [ ] `POST /admin/ride-reviews/:id/dismiss`: admin, operations
- [ ] `GET /admin/ratings/chauffeurs/:id`: admin, operations
- [ ] `GET /admin/ratings/providers/:id`: admin, operations, finance

**apps/api/src/ride/ride.controller.ts**

- [ ] `POST /chauffeur/jobs/:id/waiting/start`: company_chauffeur, external_chauffeur
- [ ] `POST /chauffeur/jobs/:id/waiting/end`: company_chauffeur, external_chauffeur
- [ ] `GET /chauffeur/jobs/:id/waiting`: company_chauffeur, external_chauffeur
- [ ] `GET /admin/jobs/:jobId/waiting-rule`: admin, operations, finance
- [ ] `PUT /admin/jobs/:jobId/waiting-rule`: admin, operations, finance
- [ ] `GET /admin/bookings/:bookingId/waiting`: admin, operations, finance, customer_support
- [ ] `POST /admin/waiting-sessions/:id/approve`: admin, operations, finance
- [ ] `POST /admin/waiting-sessions/:id/dispute`: admin, operations, finance
- [ ] `POST /admin/waiting-sessions/:id/adjust`: admin, operations, finance
- [ ] `POST /admin/jobs/:jobId/waiting/recalculate`: admin, finance
- [ ] `POST /admin/jobs/:jobId/ride-status`: admin
- [ ] `GET /customer/bookings/:reference/waiting`: any signed-in user (ownership or staff role checked inside the service)

**apps/api/src/site-content/site-content.controller.ts** (all endpoints: admin, content_editor, operations)

- [ ] `GET /api/v1/testimonials`: admin, content_editor, operations
- [ ] `GET /api/v1/site-stats`: admin, content_editor, operations
- [ ] `GET /api/v1/team`: admin, content_editor, operations
- [ ] `GET /api/v1/site-values`: admin, content_editor, operations
- [ ] `GET /api/v1/team/:id/photo`: admin, content_editor, operations
- [ ] `GET /api/v1/admin/site/testimonials`: admin, content_editor, operations
- [ ] `POST /api/v1/admin/site/testimonials`: admin, content_editor, operations
- [ ] `PUT /api/v1/admin/site/testimonials/:id`: admin, content_editor, operations
- [ ] `DELETE /api/v1/admin/site/testimonials/:id`: admin, content_editor, operations
- [ ] `GET /api/v1/admin/site/stats`: admin, content_editor, operations
- [ ] `POST /api/v1/admin/site/stats`: admin, content_editor, operations
- [ ] `PUT /api/v1/admin/site/stats/:id`: admin, content_editor, operations
- [ ] `DELETE /api/v1/admin/site/stats/:id`: admin, content_editor, operations
- [ ] `GET /api/v1/admin/site/team`: admin, content_editor, operations
- [ ] `POST /api/v1/admin/site/team`: admin, content_editor, operations
- [ ] `PUT /api/v1/admin/site/team/:id`: admin, content_editor, operations
- [ ] `DELETE /api/v1/admin/site/team/:id`: admin, content_editor, operations
- [ ] `POST /api/v1/admin/site/team/:id/photo`: admin, content_editor, operations
- [ ] `DELETE /api/v1/admin/site/team/:id/photo`: admin, content_editor, operations
- [ ] `GET /api/v1/admin/site/values`: admin, content_editor, operations
- [ ] `POST /api/v1/admin/site/values`: admin, content_editor, operations
- [ ] `PUT /api/v1/admin/site/values/:id`: admin, content_editor, operations
- [ ] `DELETE /api/v1/admin/site/values/:id`: admin, content_editor, operations

**apps/api/src/staff-bookings/staff-bookings.controller.ts**

- [ ] `POST /admin/staff-bookings`: admin, operations, customer_support
- [ ] `PATCH /admin/jobs/:jobId`: admin, operations
- [ ] `POST /admin/bookings/:bookingId/jobs`: admin, operations
- [ ] `POST /admin/jobs/:jobId/cancel`: admin, operations

**apps/api/src/vehicles/fleet-admin.controller.ts**

- [ ] `GET /admin/fleet/listings`: admin, operations
- [ ] `POST /admin/fleet/listings`: admin, operations
- [ ] `GET /admin/fleet/listings/:id`: admin, operations
- [ ] `PUT /admin/fleet/listings/:id`: admin, operations
- [ ] `DELETE /admin/fleet/listings/:id`: admin
- [ ] `POST /admin/fleet/listings/:id/images`: admin, operations
- [ ] `PUT /admin/fleet/listings/:id/images-order`: admin, operations
- [ ] `PUT /admin/fleet/listings/:id/images/:imageId`: admin, operations
- [ ] `POST /admin/fleet/listings/:id/images/:imageId/primary`: admin, operations
- [ ] `DELETE /admin/fleet/listings/:id/images/:imageId`: admin, operations
- [ ] `POST /admin/fleet/vehicles`: admin, operations
- [ ] `GET /admin/fleet/vehicles/:id`: admin, operations
- [ ] `PUT /admin/fleet/vehicles/:id`: admin, operations
- [ ] `GET /:imageId`: public (no sign-in)

**apps/api/src/vehicles/vehicles.controller.ts**

- [ ] `GET /api/v1/vehicles`: public (no sign-in)
- [ ] `GET /vehicles/:slug`: public (no sign-in)

Total endpoints listed: 331. "Public", "guest or signed-in" and role lists are read from the route decorators (`@Public`, `@OptionalAuth`, `@Roles`). Where a route has none of these, any signed-in user may call it and the service decides by ownership or staff role (for example the staff-only comprehensive-booking routes, the supplier opportunity routes, and `GET /admin/reports`). Controllers with no sign-in guard at all (contact form, vehicles list, health, public CMS pages) are listed as public.


### 7.6 Database tables (112)

`vehicles`, `bookings`, `booking_jobs`, `contact_enquiries`, `email_outbox`, `submission_idempotency`, `profiles`, `role_memberships`, `booking_claim_tokens`, `quote_versions`, `quote_lines`, `quote_acceptances`, `change_requests`, `cancellation_requests`, `booking_messages`, `audit_events`, `cms_pages`, `business_settings`, `physical_vehicles`, `chauffeurs`, `shifts`, `leave_requests`, `resource_blocks`, `resource_reservations`, `assignments`, `assignment_history`, `vehicle_checks`, `defect_reports`, `service_events`, `incidents`, `approved_expenses`, `operational_tasks`, `user_devices`, `providers`, `provider_memberships`, `partner_applications`, `application_reviews`, `compliance_documents`, `document_reviews`, `provider_coverage`, `supplier_agreement_versions`, `offers`, `offer_events`, `provider_resource_links`, `supplier_invoices`, `invoice_lines`, `completion_reviews`, `payable_allocations`, `disputes`, `settlement_batches`, `event_details`, `continuity_groups`, `journey_legs`, `ordered_stops`, `leg_loads`, `itinerary_revisions`, `itinerary_items`, `variation_requests`, `partial_cancellations`, `charge_allocations`, `comprehensive_drafts`, `pricing_rule_versions`, `payment_attempts`, `payment_transactions`, `payment_allocations`, `payment_webhook_events`, `customer_invoices`, `customer_invoice_lines`, `credit_notes`, `financial_adjustments`, `refund_requests`, `refunds`, `settlement_items`, `payout_attempts`, `reconciliation_runs`, `flight_observations`, `refresh_tokens`, `auth_one_time_tokens`, `vehicle_images`, `user_notifications`, `testimonials`, `site_stats`, `team_members`, `site_values`, `notification_preferences`, `compliance_alerts_sent`, `ride_status_history`, `dispatch_groups`, `dispatch_group_members`, `preferred_chauffeurs`, `opportunities`, `opportunity_recipients`, `supplier_quotations`, `supplier_quotation_revisions`, `waiting_charge_rules`, `waiting_sessions`, `customer_reviews`, `review_moderation_events`, `collection_declarations`, `supplier_settlements`, `settlement_allocations`, `journal_entries`, `journal_postings`, `feature_flags`, `customer_review_revisions`, `supplier_account_holds`, `payment_links`, `cash_receipts`, `payment_reconciliations`, `message_reads`, `partner_change_requests`, `account_deletion_requests`

Source: `db/migrations/*.sql` (30 files) and `db/seed.sql` (four Mercedes vehicles); starting data in migrations: pricing rules, dispatch groups, feature switches, business settings, legal pages, headline testimonials, supplier agreement version.
