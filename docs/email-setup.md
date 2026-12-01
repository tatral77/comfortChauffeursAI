# Sending email

Real email goes out through one of two services, chosen by `EMAIL_PROVIDER` in the API settings:

| `EMAIL_PROVIDER` | How it sends | Settings used |
|---|---|---|
| `smtp` (default) | The mail server (GoDaddy `smtpout.secureserver.net`) | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` |
| `resend` | Resend's HTTPS API (needs no mail ports, so a blocked mail server does not matter) | `RESEND_API_KEY` |

Both use the same `EMAIL_FROM`, outbox, retries and templates. **To go back to the mail server, set `EMAIL_PROVIDER=smtp` and restart the API.** The SMTP settings are never removed, so switching is the only step. Emails already waiting or failed are sent by whichever provider is active when they are retried.

## Setting up Resend

1. Create an account at resend.com (the free plan allows roughly 3,000 emails a month; check their pricing page).
2. **Domains > Add domain**: `comfortchauffeur.com`. Resend shows DNS records (SPF, DKIM). Add them where the domain's DNS is managed, then press Verify. Until the domain is verified Resend refuses to send from `info@comfortchauffeur.com`.
3. **API Keys > Create** (sending access only). Put it in `apps/api/.env` yourself (never in chat or in code):
   ```
   EMAIL_PROVIDER=resend
   RESEND_API_KEY=re_...
   EMAIL_FROM=info@comfortchauffeur.com
   ```
4. Restart the API. The log says "Email provider: Resend". Make a test booking with a real address you own and check that it arrives (and not in spam).

On the live site set the same two values. In production the API refuses to start with `EMAIL_PROVIDER=resend` and no key.

## Notes

- Test addresses (example.com, .test and similar) are never sent, as before. `EMAIL_TEST_MODE=true` keeps all mail in memory.
- A refusal from Resend (for example an unverified domain) is stored on the outbox row as the error and retried with the usual back-off.
- Tests: `tests/resend_email.test.js` (Resend's server is faked; nothing is sent).
