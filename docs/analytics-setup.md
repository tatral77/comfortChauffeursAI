# Visit analytics and error monitoring

## Visit analytics (Plausible, no cookies)
Switched on by setting these on the **website** (Railway web service), then redeploying:

| Setting | Value |
|---|---|
| `NEXT_PUBLIC_ANALYTICS_DOMAIN` | your site's domain as added in Plausible, for example `comfortchauffeur.com` |
| `NEXT_PUBLIC_ANALYTICS_SRC` | optional; the script address if you self-host Plausible (default `https://plausible.io/js/script.js`) |

Analytics load only after a visitor presses **Accept** in the cookie banner. The site's Content-Security-Policy allows the analytics address only when the domain setting exists. Plausible ignores visits from localhost, so you will not see local test traffic.

Events sent (no personal details in any of them):
`booking-step` (step number), `booking-submitted` (service and vehicle), `chat-opened`, `call-click`, `whatsapp-click`, `payment-submitted`, `payment-received`, and `web-vital` (LCP, CLS, INP with a rating).
In Plausible, add each name under Goals > Custom event so it appears in reports. `booking-step` then `booking-submitted` gives the booking funnel.

## Browser error reporting
A browser error (or a page that fails to render) sends its message, a short stack and the page path to the API, which writes a `ClientError` line to the server log. Search the API log on Railway for `ClientError`. No cookies, no page contents, at most five different errors per visit, rate limited.

## Not included
A full error tracker with alerts (Sentry) and uptime monitoring. Both need an account; add them when you choose a provider.
