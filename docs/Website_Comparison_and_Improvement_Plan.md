# Comfort Chauffeurs: live site vs new site, gaps and implementation plan

Compared on 19 Oct 2026: the live site https://comfortchauffeur.com/ (WordPress theme) against the new Next.js site (local build).
Live pages read: home, about-us, our-fleet, all four `/rental/*` vehicle pages, contactus, gallery, terms.

## 1. Summary

- **The new site is functionally well ahead** (online booking wizard, quotes, accounts, price guide, FAQ, service and airport pages, per-vehicle gallery and admin tools). The live site has no booking form at all: every call to action is a phone link or "Book Now" to the contact page.
- **Visually the new site is one long dark page.** The live site mixes white and charcoal: white page body, light-grey (#F5F5F5) card areas, charcoal (#192026) photo bands, and one gold (#D7B65D) statistics band. That rhythm is the main thing the new site is missing, and the `.section-light` style already exists in the code but is not used on any page.
- **Content missing from the new site** (all from the live homepage): customer testimonials, the "High comfort / Elegant journey" photo call-to-action band, the customer-satisfaction statistic band, the "Premium chauffeuring service" feature grid (partly covered), and the partner-logo strip.
- **Content on the live site not to copy as it stands** (inaccurate, unverifiable or leftover from the template): see section 5.
- **Pricing already matches**: hourly, daily, excess-hour, per-mile and the four airport rates in the new database equal the live vehicle pages for all four cars.

## 2. How the live site is built

| Element | Live site |
|---|---|
| Page body | White (#FFFFFF), body text charcoal #192026, font Mulish |
| Headings | Taviraj serif; gold H1 and white H2 on dark photo bands |
| Light areas | #F5F5F5 behind "Popular Vehicles" and the footer strip |
| Dark areas | #192026 with a photo overlay ("High comfort", "Premium chauffeuring"); hero is photo slides |
| Accent band | Solid gold #D7B65D for the "100% Customer Satisfaction" statistic |
| Buttons | Gold fill, charcoal Taviraj text |
| Header | Logo, six links, "Get a Quote" + phone number |

The new site already uses the same colours and fonts as tokens; only the light/dark section mix is missing.

## 3. Homepage, section by section

| # | Live section | New site | Status |
|---|---|---|---|
| 1 | Hero, 4 slides (Business, Airport, Events, Weddings) | Hero with 4 slides plus call/book buttons | Done (better) |
| 2 | Popular Vehicles: 4 cards, rate, 6-hour minimum, "Book Now" | Popular Vehicles with primary photos and rates | Done; needs light styling |
| 3 | "High comfort / Elegant journey" photo band with quote call-to-action | Present ("High comfort. Elegant journey." band with Book and Call buttons) | Done |
| 4 | Message from CEO (portrait) | Message from CEO | Done |
| 5 | Premium Chauffeuring Service: 6 features (safety, rates, professional chauffeurs, luxury fleet, 24/7, on-time) | "Why Comfort Chauffeurs" 4 points, "We care about your comfort & safety" | Partly; reworded on purpose (no 24/7 claim) |
| 6 | Testimonials: 6 reviews with avatars | None | **Missing** |
| 7 | "To the airport with maximum comfort" banner | Airport pages, airport section | Done (better) |
| 8 | Customer satisfaction "100%" gold band | None | **Missing** (needs real figures) |
| 9 | Our Benefits: fuel-efficient, insured, planned routes, maintained vehicles | "We care about your comfort & safety" | Done |
| 10 | Partner logos (6, unnamed) | None | Not required (owner decision) |
| - | Not on live site | Quick quote widget, value strip, price guide, FAQ, services section | New site is ahead |

## 4. Other pages

| Page | Live site | New site | Gap / improvement |
|---|---|---|---|
| About | Two-paragraph story, two photos, no team, no numbers; text repeated twice; mentions Rolls-Royce, Bentley, Lamborghini (not in the fleet) | About page with story | Add team/leadership, values, real figures (years, fleet, journeys), accreditation (licence details if held), light/dark rhythm |
| Our Fleet | 4 listings, "Order Car" button | Listing, price guide, side-by-side comparison, per-vehicle pages | Add filters (category, seats, bags, fuel/auto) as the live vehicle pages have |
| Vehicle page | One photo; price blocks; **six feature groups** (Interior, Technology, Safety, Performance, Exterior, Connectivity) with model-specific items; filter sidebar; "Book Now" to contact | Multi-photo gallery (admin managed), rate tables, flat feature list, related vehicles, "Book This Vehicle" to booking wizard | Add **grouped features** and a specs table (seats, bags, fuel, transmission); the live copy is the owner's own, so it can be migrated after confirmation |
| Contact | Details, hours (conflicting), "Send Message" form | Form, details | Add map/directions, WhatsApp, response-time promise; fix hours wording |
| Gallery | 3 category tiles (Airport Transfers, Vehicles, Chauffeurs) linking to category pages | Filterable single gallery | Add lightbox, more photos (owner to supply), optional per-category pages for SEO |
| Terms | Generic website terms only (no cancellation, waiting, payment) | Same baseline terms with a notice that commercial terms need written confirmation | Owner to supply real cancellation, waiting-time, payment and delay policy |
| Privacy | Not found on live site | Privacy notice | Done |
| Not on live site | - | Services (5 pages), airports, work-with-us, booking, accounts | New site is ahead |

## 5. Live-site content that should not be copied as it stands

| Item | Problem | Recommendation |
|---|---|---|
| "100% Customer Satisfaction" | Absolute claim with no source (advertising rules require evidence) | Replace with real, dated figures (e.g. Google rating and review count) |
| Six testimonials | Template-style names and avatars; provenance unknown | Reuse only if the owner confirms they are real and permitted; otherwise collect real reviews and link to Google reviews |
| Partner logos | Six unnamed images linking to "#" (typical theme placeholders) | Omit unless real partners are named |
| "24/7 service", "Mon-Sun 24 hours" | Contradicts "Monday to Sunday (advance bookings)" on the same pages | Use one confirmed statement of hours |
| About page vehicles (Rolls-Royce Phantom, Bentley, Lamborghini) | Not in the fleet | Remove or confirm |
| Typos | "Nurity", "Planed", "Stanstead" | Fix on migration |
| Footer "© 2024 ... themeforest.net/user/like-themes" | Template credit and stale year | Replace with "© Comfort Chauffeurs" and current year |
| Terms | No booking terms | Owner-written policy needed |

## 6. Mixed white / dark design proposal

Keep the dark header, hero, services band and footer for brand identity; use light sections where people read and compare.

| Homepage section | Background |
|---|---|
| Header, hero | Dark photo |
| Quick quote | Light grey card overlapping the hero |
| Value strip | White |
| Popular vehicles | Light grey (#F5F5F5) with white cards |
| Services | Charcoal photo band |
| Price guide | White |
| CEO message | White |
| Why us / benefits | Charcoal photo band |
| Testimonials | White or light grey |
| Statistics | Gold band (only with real numbers) |
| FAQ | White |
| Final call to action | Charcoal |
| Footer | Dark |

Accessibility rules for light sections: gold text on white fails contrast, so accent text uses the darker gold (#8A6D1C), buttons stay gold with charcoal text, and links stay underlined. The Playwright + axe checks already in CI will catch regressions.

## 7. Implementation plan

Effort is in working days for one developer, rough.

**Phase A: design system for mixed backgrounds (2-3 days) — DONE 19 Oct 2026** (see implementation-status.md)
- A `tone` option for sections (white, grey, charcoal, dark, gold) built on the existing tokens, including heading and link colours per tone.
- Restyle homepage, fleet, services, about, contact and legal pages to the mapping in section 6.
- Visual checks at desktop and phone widths; axe contrast run.

**Phase B: missing homepage sections (3-4 days) — DONE 19 Oct 2026** (the photo band already existed; see implementation-status.md)
- Testimonials component and admin-managed reviews (name, text, source, date, approved flag); schema markup only for genuine reviews.
- "High comfort / Elegant journey" photo band with quote call-to-action.
- Statistics band driven by real figures edited in the admin (years trading, journeys, rating).
- Partner strip: dropped from scope by the owner.

**Phase C: vehicle pages (3-4 days) — DONE 19 Oct 2026** (see implementation-status.md)
- Grouped features (six groups) editable in the admin listing editor, plus fuel, transmission and specs table; migrate the live copy after owner confirmation.
- Fleet filters (category, seats, bags, fuel/auto).
- Vehicle structured data and per-vehicle SEO fields (already in the admin).

**Phase D: content pages (3-4 days; depends on owner content) — BUILT 19 Oct 2026; content still needed, see Owner_Content_Needed.md**
- About: leadership/team, values, figures, accreditation.
- Gallery: lightbox, captions, optional category pages.
- Contact: map/directions, WhatsApp, single hours statement.
- Terms: booking terms from the owner's real policy.

**Phase E: SEO, analytics and performance (2 days)**
- LocalBusiness and Organization schema, sitemap, canonical URLs, redirects from every old URL (contactus and `/rental/*` already done; add `/terms/`, `/our-fleet/` trailing-slash variants).
- Cookie/analytics decision, Core Web Vitals pass (image sizes, font loading).

**Phase F: QA and launch (2 days)**
- Full regression (API suites, Playwright, axe), content proofreading, staging review by the owner, then cut-over checklist.

## 8. What the owner needs to provide

1. Confirmation (or replacement) of the six testimonials and permission to use names.
2. Real statistics: years trading, journeys completed, average rating and review count.
3. Real partner names and logos, if any.
4. One confirmed opening-hours statement and whether 24/7 support exists.
5. Team/leadership details and any licence or accreditation numbers.
6. Cancellation, waiting-time, payment and flight-delay policy for the terms.
7. More vehicle and chauffeur photos, with captions.
8. Per-model feature lists confirmed as accurate (the live lists are detailed, e.g. S-Class massage seats, dual 12.3-inch displays, Burmester sound).

## 9. Further improvement suggestions

- Add a Google reviews link and rating, and a short "how booking works" strip (request, quote, confirmation).
- Show the airport price table on the homepage as a compact list.
- A sticky "Get a quote" button on desktop as well as phones.
- Sample itinerary pages for popular routes (e.g. Heathrow to Mayfair) to capture search traffic.
- Newsletter or enquiry follow-up emails from the existing outbox.
- Keep the new site's own advantages visible: online booking, instant reference, secure account, published rates.
