# Email sign-in links (passwordless)

Customers can sign in without a password: "Email me a sign-in link instead" on the sign-in page (`/auth/magic-link`). They get an email with a one-time link (`/auth/magic?token=...`) that signs them in and opens their portal.

## Rules
- Customer accounts only. Staff, chauffeur, partner and admin accounts (any account with another role) never get a link and keep using passwords; a link in a mailbox must not be a way into the admin side.
- The link works once and lasts 15 minutes. Asking for a new one cancels the old one. Only one email per minute per account.
- The answer on screen is the same whether or not the account exists, so addresses cannot be probed.
- Email scanners that only open a link do not use it up: the sign-in happens when the page's script runs, not when the link is fetched.
- Using the link also confirms the email address, switches on an account that was waiting for confirmation, and attaches earlier guest bookings made with that address (same as the confirmation link).
- Suspended accounts get nothing. Sign-in links are limited to 5 requests an hour per visitor.
- No database change was needed (it reuses `auth_one_time_tokens` with purpose `magic_link`). It needs the normal email sending to be working.

## Files
API: `auth.service.ts` (`requestMagicLink`, `verifyMagicLink`), `auth.controller.ts`. Web: `app/auth/magic-link`, `app/auth/magic`, `app/api/auth/magic-verify`, `lib/auth.ts`, `lib/authRecovery.ts`, link added to `app/auth/login`. Test: `tests/magic_link.test.js`.

## Not built (need decisions or accounts)
- **Passkeys (Face ID / fingerprint):** needs a WebAuthn library, a table for each person's keys and a "register this device" step in the profile page. Worth doing next as a separate piece.
- **Sign in with Google / Apple:** needs a Google Cloud OAuth client and an Apple Developer Services ID (Apple costs the yearly developer fee); then each button maps to the same customer account by verified email.
