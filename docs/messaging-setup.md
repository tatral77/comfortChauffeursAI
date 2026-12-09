# Text and WhatsApp updates to customers

Customers get short messages about their booking: **booking confirmed**, **chauffeur assigned** (and again if it changes), and a **pickup reminder** one to three hours before the pickup. Each message is sent once per channel.

## What the customer chooses
On the booking form (website), under the phone number:
- **Text me updates** (ticked by default). Untick to receive none.
- **Also send these on WhatsApp** (unticked by default; WhatsApp needs the customer's own opt-in).
The choice is stored on the booking (`sms_updates`, `whatsapp_updates`). The number used is the booker's contact number; UK numbers such as 07700 900123 are converted to +447700900123. A number that cannot be a real mobile number is skipped and recorded.
The phone app does not have these two boxes yet: its bookings get texts (the default) and no WhatsApp.

## How it works
- Provider: Twilio (one account does both). The code is in `apps/api/src/messaging/`.
- Every message is recorded in the `message_outbox` table with its status: `sent`, `captured` (recorded only), `skipped`, `failed`. Failures that may pass (network, rate limit) are retried up to three times in six hours; a rejected number or an opted-out recipient is not retried.
- A background check runs every minute inside the API (`MESSAGING_SWEEPER=false` turns it off). It sends confirmations for bookings that became confirmed in the last two hours and the pickup reminders. Confirmed bookings from before the switch-on are not texted.
- Without Twilio settings the API only records messages (`captured`) outside production, and skips them in production. `/api/v1/health` shows `messagingMode`: `twilio`, `capture` or `off`.

## Settings on the API (never in chat or in the repository)
| Setting | Value |
|---|---|
| `TWILIO_ACCOUNT_SID` | starts `AC...` (use the TEST credentials while testing) |
| `TWILIO_AUTH_TOKEN` | the account's auth token |
| `TWILIO_SMS_FROM` | the sending number or sender name, or use `TWILIO_MESSAGING_SERVICE_SID` instead |
| `TWILIO_WHATSAPP_FROM` | for example `whatsapp:+14155238886` (the Twilio WhatsApp sandbox number) |
| `DISPATCH_PHONE` | optional; the number quoted in messages (default +44 20 3617 1118) |

Test credentials from Twilio accept the "magic" numbers and send nothing real. To try a real text, use a Twilio trial account (it can only text numbers you have verified).

## Before real customers
1. **UK sender.** UK texts work best from a registered alphanumeric sender name (for example `ComfortChf`, up to 11 characters) or a UK number; register it in Twilio.
2. **WhatsApp.** The sandbox only messages people who joined it. For real customers a WhatsApp Business sender must be approved by Meta, and messages sent outside a 24-hour customer conversation must use approved templates. The current messages are free text, so they will need to be turned into templates (the wording is in `messaging.service.ts`).
3. **Wording and consent.** These are service messages about a booking the customer made. Check the wording with your adviser and mention texts and WhatsApp in the Privacy Notice.
4. Check a booking in Twilio's message log after the first real test.

Test: `tests/customer_messaging.test.js`.
