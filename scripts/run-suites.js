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
 */
const { spawnSync } = require('child_process');
const path = require('path');

const mode = process.argv.includes('--throttled') ? 'throttled' : process.argv.includes('--web') ? 'web' : 'main';

const SUITES = {
  main: [
    'sprint0_security', 'acceptance', 'phase2_acceptance', 'phase3_acceptance', 'phase4_acceptance',
    'phase5_acceptance', 'phase6_acceptance', 'mobile_phase_m1_acceptance', 'mobile_phase_m2_acceptance',
    'mobile_phase_m3_acceptance', 'document_uploads', 'idempotency_concurrency', 'defect_dedupe', 'email_flows'
  ],
  throttled: ['sprint1_security'],
  web: ['web_cookie_auth']
}[mode];

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required (use a NON-production database).');
  process.exit(2);
}

const results = [];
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
