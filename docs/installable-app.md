# Installable web app

The website can be added to a phone or computer home screen and opens full screen like an app, with its own icon. If the internet drops, a friendly "You appear to be offline" page with a Call us button shows instead of the browser's error page.

## How customers install it
- **iPhone/iPad (Safari):** Share, then Add to Home Screen.
- **Android (Chrome):** menu, then Install app (Chrome may offer it by itself).
- **Windows/Mac (Chrome or Edge):** the install icon at the right of the address bar.
Home-screen shortcuts: "Book a chauffeur" and "My bookings".

## What was added
- `apps/web/src/app/manifest.ts`: name, colours, icons and shortcuts.
- `apps/web/public/sw.js`: the service worker (registered by `ServiceWorkerRegister`, production only).
- `apps/web/public/offline.html`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` (made from `images/logo.png` on the dark background).

## Safety design
The worker never keeps pages, API answers, accounts, bookings or payments. It only keeps the offline page, logo, icons and fonts. So no private data is stored on the device and nobody sees a stale price or booking. To change the worker, raise `VERSION` in `sw.js`; old copies are cleared automatically.

## Not built
- **Web push notifications.** The text and WhatsApp updates already cover booking news; push on iPhone only works for installed apps and needs its own consent step and keys. Say if you want it.
- Offline viewing of bookings (deliberately not stored, see above).

## Check after deploy
Open the live site in Chrome, DevTools, Application tab: Manifest shows no errors and Service Workers shows `sw.js` activated. Test: tick Offline there and reload to see the offline page. Test: `tests/service_worker.test.js`.
