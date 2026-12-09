/**
 * Visit and booking-funnel analytics (Plausible, cookie-free) and error reporting.
 * Analytics only run after the visitor presses "Accept" in the cookie banner and only when NEXT_PUBLIC_ANALYTICS_DOMAIN is set
 * (see CookieConsent). Event names carry no personal details: never pass names, emails, phone numbers or addresses to track().
 */
type Props = Record<string, string | number | boolean>;

export function track(name: string, props?: Props) {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem('cc_cookie_consent') !== 'accepted') return;
    const w = window as unknown as { plausible?: (n: string, o?: unknown) => void };
    if (typeof w.plausible !== 'function') return; // script not loaded (no domain configured, or still loading)
    w.plausible(name, props ? { props } : undefined);
  } catch {
    /* analytics must never break the page */
  }
}

const sent = new Set<string>();

/**
 * Tells the API about a browser error so it shows in the server logs. Only the message, a short stack and the page address
 * without its query are sent, never page contents. Not tied to the cookie choice: it carries no identifier and is how we
 * find faults. At most five different errors per visit.
 */
export function reportClientError(kind: string, message: string, stack?: string) {
  if (typeof window === 'undefined') return;
  try {
    const key = `${kind}:${message}`.slice(0, 200);
    if (sent.has(key) || sent.size >= 5) return;
    sent.add(key);
    const body = JSON.stringify({ kind, message: String(message).slice(0, 300), stack: stack ? String(stack).slice(0, 800) : undefined, page: window.location.pathname });
    const url = '/api/proxy/api/v1/telemetry/client-errors';
    if (navigator.sendBeacon) navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
    else void fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true });
  } catch {
    /* never throw from the reporter */
  }
}
