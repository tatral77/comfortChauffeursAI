#!/usr/bin/env node
/**
 * Runs the API acceptance suites in order and prints a summary.
 *
 *   DATABASE_URL=... DATABASE_SSL=false STRIPE_WEBHOOK_SECRET=... API_URL=http://localhost:4000 \
 *     node scripts/run-suites.js            # suites that need throttling OFF (API started with THROTTLE_DISABLED=true)
 *   ... API_URL=http://localhost:4011 node scripts/run-suites.js --throttled   # Sprint 1 suite against a FRESH throttled API
 *   ... WEB_URL=http://localhost:3000 node scripts/run-suites.js --web          # cookie-auth/gateway suite (needs the web app too)
 *
 * Every suite writes to the database, so DATABASE_URL must be a NON-production database.
 * The API must run with CAPTCHA_REQUIRED=false (the suites post the contact form without solving the image CAPTCHA).
 */
const { spawnSync } = require('child_process');
const path = require('path');

const mode = process.argv.includes('--throttled') ? 'throttled' : process.argv.includes('--web') ? 'web' : 'main';

const SUITES = {
  main: [
    'sprint0_security', 'acceptance', 'phase2_acceptance', 'phase3_acceptance', 'phase4_acceptance',
    'phase5_acceptance', 'phase6_acceptance', 'mobile_phase_m1_acceptance', 'mobile_phase_m2_acceptance',
    'mobile_phase_m3_acceptance', 'document_uploads', 'idempotency_concurrency', 'defect_dedupe', 'email_flows', 'fleet_admin', 'site_content', 'push_notifications', 'dispatch_foundation', 'money_rules', 'dispatch_assignment', 'dispatch_marketplace', 'dispatch_quotations', 'dispatch_ride', 'dispatch_reviews', 'dispatch_ledger', 'dispatch_payments', 'dispatch_mobile', 'dispatch_acceptance', 'dispatch_security', 'comprehensive_events', 'partner_links', 'quote_drafts', 'captcha', 'staff_notifications', 'partner_onboarding', 'password_reset', 'account_self_service', 'admin_settings', 'staff_web_flows', 'booking_extras', 'booking_account', 'walkin_payment', 'per_vehicle_fares', 'trip_charges', 'airports', 'airport_services', 'stripe_adapter', 'payment_choice', 'resend_email', 'admin_additions', 'extra_vehicle', 'guest_merge', 'external_driving', 'external_marketplace', 'live_tracking', 'no_show_fee', 'stripe_payouts'
  ],
  throttled: ['sprint1_security'],
  web: ['web_cookie_auth']
}[mode];

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required (use a NON-production database).');
  process.exit(2);
}

async function assertNoLiveEmail() {
  const api = process.env.API_URL || 'http://localhost:4000';
  try {
    const res = await fetch(`${api}/api/v1/health`);
    const body = await res.json();
    if (body.emailMode === 'live' && process.env.ALLOW_LIVE_EMAIL_IN_TESTS !== 'true') {
      console.error(
        `Refusing to run: the API at ${api} sends REAL email (EMAIL_TEST_MODE is not true).\n` +
        'The suites create hundreds of bookings and quotes. Start a capture-mode API instead, for example:\n' +
        '  ENV_FILE=.env.capture PORT=4012 node apps/api/dist/main   then   API_URL=http://localhost:4012\n' +
        '(or set ALLOW_LIVE_EMAIL_IN_TESTS=true if you really mean it).'
      );
      setTimeout(() => process.exit(2), 100);
      await new Promise(() => {});
    }
  } catch (e) {
    console.error(`Cannot reach the API at ${api}: ${e.message}`);
    setTimeout(() => process.exit(2), 100);
    await new Promise(() => {});
  }
}

const results = [];
(async () => {
await assertNoLiveEmail();
for (const name of SUITES) {
  const file = path.join(__dirname, '..', 'tests', `${name}.test.js`);
  console.log(`\n=== ${name}`);
  const r = spawnSync(process.execPath, [file], { stdio: 'inherit', env: process.env, timeout: 15 * 60 * 1000 });
  results.push({ name, ok: r.status === 0 });
}

console.log('\n=== SUMMARY');
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} suite(s) failed` : '\nAll suites passed.');
process.exit(failed ? 1 : 0);
})();
