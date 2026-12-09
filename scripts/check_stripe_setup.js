#!/usr/bin/env node
/**
 * Checks the Stripe side of card and Apple Pay / Google Pay payments, in one go. Read-only: it changes nothing in Stripe.
 * It never prints a key. Run it in your own terminal, where the keys are:
 *
 *   node scripts/check_stripe_setup.js --env apps/api/.env.stripe-local --web https://your-site --api https://your-api
 *
 *   --env  a settings file holding STRIPE_SECRET_KEY (or set STRIPE_SECRET_KEY in the terminal instead)
 *   --web  the public website address whose domain must be registered for Apple Pay (default: WEB_BASE_URL)
 *   --api  the public API address, to compare with the webhook address and read /health (default: API_BASE_URL)
 */
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : undefined; };

// Settings file: simple KEY=value lines.
const envFile = arg('env');
if (envFile) {
  for (const line of fs.readFileSync(path.resolve(envFile), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const secret = process.env.STRIPE_SECRET_KEY || '';
const publishable = process.env.STRIPE_PUBLISHABLE_KEY || '';
const web = (arg('web') || process.env.WEB_BASE_URL || '').replace(/\/+$/, '');
const api = (arg('api') || process.env.API_BASE_URL || '').replace(/\/+$/, '');
const REQUIRED_EVENTS = ['payment_intent.succeeded', 'payment_intent.payment_failed', 'payment_intent.canceled', 'charge.refund.updated'];

let bad = 0, warn = 0;
const ok = (m) => console.log(`  OK    ${m}`);
const fail = (m) => { bad++; console.log(`  FAIL  ${m}`); };
const note = (m) => { warn++; console.log(`  CHECK ${m}`); };
const head = (m) => console.log(`\n${m}`);

(async () => {
  head('1. Keys');
  if (!/^(sk|rk)_(test|live)_/.test(secret)) { fail('STRIPE_SECRET_KEY is missing or not a Stripe secret key. Set it in the terminal or pass --env <file>.'); return finish(); }
  const mode = secret.includes('_test_') ? 'test' : 'live';
  ok(`Secret key found (${mode} mode). It is not shown here.`);
  if (!publishable) note('STRIPE_PUBLISHABLE_KEY is not set here; the card form needs it on the API.');
  else if (!/^pk_(test|live)_/.test(publishable)) fail('STRIPE_PUBLISHABLE_KEY is not a publishable key (pk_...).');
  else if (publishable.includes('_test_') !== (mode === 'test')) fail('The secret and publishable keys are from different modes (one test, one live).');
  else ok('Publishable key matches the secret key mode.');
  if (!process.env.STRIPE_WEBHOOK_SECRET) note('STRIPE_WEBHOOK_SECRET is not set here; without it the API cannot confirm payments.'); else ok('Webhook signing secret is set.');

  let Stripe;
  try {
    const req = createRequire(path.join(__dirname, '..', 'apps', 'api', 'package.json'));
    const mod = req('stripe');
    Stripe = mod.default || mod;
  } catch { fail('The "stripe" package is not installed (run npm install).'); return finish(); }
  const stripe = new Stripe(secret, { maxNetworkRetries: 1, timeout: 20000 });
  const attempt = async (label, fn) => { try { return await fn(); } catch (e) { note(`${label}: ${e && e.message ? e.message : e}${/permission/i.test(String(e && e.message)) ? ' (this key may lack permission to read it; use the dashboard instead)' : ''}`); return null; } };

  head('2. Account');
  let authError = null;
  const acct = await (async () => { try { return await stripe.accounts.retrieve(); } catch (e) { authError = e; return null; } })();
  if (authError && /invalid api key|authentication|expired|revoked/i.test(String(authError.message))) { fail('Stripe rejected the secret key (wrong, expired or revoked). Copy it again from Developers > API keys.'); return finish(); }
  if (authError) note(`Could not read the account: ${authError.message} (a restricted key may lack permission)`);
  if (acct) {
    ok(`Account: ${acct.business_profile && acct.business_profile.name ? acct.business_profile.name : acct.id}, country ${acct.country}.`);
    acct.charges_enabled ? ok('Charges are enabled.') : (mode === 'live' ? fail('Charges are not enabled yet: finish activating the account.') : note('Charges are not enabled on this account (fine for test mode).'));
  }

  head('3. Apple Pay domain');
  if (!web) note('No website address given. Pass --web https://your-site (or set WEB_BASE_URL) to check its domain.');
  const domains = await attempt('Could not list Apple Pay domains', () => stripe.applePayDomains.list({ limit: 100 }));
  if (domains) {
    const names = domains.data.map((d) => d.domain_name);
    console.log(`        Registered: ${names.length ? names.join(', ') : '(none)'}`);
    if (web) {
      const host = new URL(web).hostname;
      names.includes(host) ? ok(`${host} is registered for Apple Pay.`) : fail(`${host} is NOT registered. In Stripe: Settings > Payment methods > Apple Pay > Add new domain (test mode and live mode are separate).`);
      if (/^(localhost|127\.)/.test(host)) note('Apple Pay needs a public https address; localhost will not show the Apple Pay button.');
    }
  }
  if (web) {
    try {
      const r = await fetch(`${web}/.well-known/apple-developer-merchantid-domain-association`);
      const t = r.ok ? await r.text() : '';
      r.ok && t.length > 100 ? ok('The Apple Pay verification file is served by the website.') : fail(`The verification file is not served at ${web}/.well-known/apple-developer-merchantid-domain-association (status ${r.status}).`);
    } catch (e) { note(`Could not reach ${web}: ${e.message}`); }
  }

  head('4. Payment methods switched on');
  const cfgs = await attempt('Could not read payment method settings', () => stripe.paymentMethodConfigurations.list({ limit: 10 }));
  if (cfgs && cfgs.data.length) {
    const c = cfgs.data.find((x) => x.is_default) || cfgs.data[0];
    for (const [key, label] of [['card', 'Cards'], ['apple_pay', 'Apple Pay'], ['google_pay', 'Google Pay']]) {
      const v = c[key];
      if (!v) { note(`${label}: not reported by Stripe.`); continue; }
      const on = v.display_preference && v.display_preference.value === 'on';
      on ? ok(`${label}: on.`) : (v.available ? note(`${label}: available but switched off. Switch it on in Settings > Payment methods.`) : fail(`${label}: not available on this account.`));
    }
  }

  head('5. Webhook');
  const hooks = await attempt('Could not list webhooks', () => stripe.webhookEndpoints.list({ limit: 100 }));
  if (hooks) {
    const want = api ? `${api}/api/v1/finance/payments/webhooks` : null;
    const mine = hooks.data.filter((h) => /\/api\/v1\/finance\/payments\/webhooks$/.test(h.url));
    if (!mine.length) fail('No webhook endpoint for /api/v1/finance/payments/webhooks. Add one in Developers > Webhooks.');
    for (const h of mine) {
      console.log(`        ${h.url} (${h.status})`);
      const events = h.enabled_events || [];
      const all = events.includes('*');
      const missing = REQUIRED_EVENTS.filter((e) => !all && !events.includes(e));
      h.status === 'enabled' ? ok('Endpoint is enabled.') : fail('Endpoint is disabled.');
      missing.length ? fail(`Missing events: ${missing.join(', ')}`) : ok('All needed events are sent.');
      if (want && h.url !== want) note(`The address differs from ${want}.`);
    }
    if (want && mine.length && !mine.some((h) => h.url === want)) fail(`No webhook points at this API: ${want}`);
  }

  if (api) {
    head('6. The API');
    try {
      const r = await fetch(`${api}/api/v1/health`);
      const j = await r.json();
      const expect = mode === 'test' ? 'stripe-test' : 'stripe-live';
      j.paymentProvider === expect ? ok(`API reports paymentProvider "${j.paymentProvider}".`) : fail(`API reports paymentProvider "${j.paymentProvider}", expected "${expect}". Check the keys set on the server and restart it.`);
    } catch (e) { note(`Could not read ${api}/api/v1/health: ${e.message}`); }
  }
  finish();
})().catch((e) => { console.log(`\nStopped: ${e && e.message ? e.message : e}`); process.exit(1); });

function finish() {
  console.log(`\n${bad ? `${bad} problem(s) to fix` : 'No failures'}${warn ? `, ${warn} item(s) to check by hand` : ''}.`);
  process.exit(bad ? 1 : 0);
}
