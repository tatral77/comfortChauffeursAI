# Speed notes (checked 2026-12-09)

Measured on a production build of the home page (local, so network time is not included): server reply 29 ms, main picture is the largest item and is preloaded and resized by Next (hero photo about 9 KB on a phone), logo about 6 KB, about 161 KB transferred in total, about 120 KB of shared script. Prefetching of linked pages and the page fade already exist (Next prefetches links in view; `PageTransition`).

## Changed
- Fonts, photos and icons in `/public` were re-checked with the server on every visit (`max-age=0`). Now: fonts kept 30 days; photos and icons 1 day, then shown from the device while a fresh copy loads quietly, so a replaced photo appears within a day (`next.config.mjs`).
- The offline page and the app worker used the 193 KB full logo; they now use `images/logo-small.png` (48 KB). Worker version bumped to `cc-v2` so phones pick this up.

## Left as it is on purpose
- **Home, fleet, booking and some service pages are built on each visit, not stored.** Their fleet fetch is `cache: 'no-store'` (`lib/api.ts`) because a cached copy once showed old vehicle photos after an admin change. Reply time is fast (29 ms locally), so the gain from storing them is small compared with the risk of stale photos and prices. Revisit only if live timings (Plausible `web-vital` events, see `docs/analytics-setup.md`) show slow first byte.
- **Smooth page-to-page animation** (View Transitions API) is not added: Next's in-site navigation does not use it yet, and the existing fade already covers it.

## How to keep checking
Plausible receives LCP, CLS and INP from real visitors. In Chrome, DevTools, Lighthouse on the live home page gives a lab score; fix anything it marks "poor" first. The booking page (`/book`, 150 KB) is the heaviest public page.
