# Mobile push notifications and admin app: status and setup

## What is built
- API: real Expo push sending (`apps/api/src/notifications/push.service.ts`): only real Expo tokens, per-user on/off, dead-token cleanup, `PUSH_DISABLED` / `EXPO_PUSH_URL` overrides. Staff are notified of new bookings, enquiries, change/cancellation requests, accepted quotes, defects, leave requests, no-shows, partner applications and documents; chauffeurs of assigned/reassigned/released jobs; staff of vehicle and chauffeur documents expiring within 14 days (`COMPLIANCE_ALERTS=false` disables).
- Mobile: registers a real Expo token, removes it on sign-out, opens the right screen when a notification is tapped, settings card (on/off, enable on this phone, send test) in admin More and all account screens.
- Admin area of the app now uses live data: Overview, Bookings (detail, notes, quotes, change/cancellation review, messages), Dispatch (assign, reassign, release, escalations), Fleet (vehicle status and MOT/insurance dates, chauffeur compliance, leave, defects), Enquiries, Customers, Partners and documents, Finance, Website reviews, Audit log. Menus follow the user's role.

## Needed before real push reaches a phone (cannot be done from this repository)
1. `npx eas init` to create an Expo project, then set `EXPO_PUBLIC_EAS_PROJECT_ID`.
2. Android: add Firebase (FCM v1) credentials in EAS. iOS: Apple push credentials (EAS manages them).
3. Use a development or production build (Expo Go cannot receive remote push on Android).
4. Optional `EXPO_ACCESS_TOKEN` on the API for Expo's enhanced security.

## Not yet verified
- The new admin screens were type-checked only; they were not run in the app or the web preview.
- Push delivery was tested against a mock Expo service, not a real phone.
