/**
 * Sprint 0 security regression checks (no database writes).
 * Run against a running API:  API_URL=http://localhost:4000 node tests/sprint0_security.test.js
 */
const assert = require('assert');
const API = process.env.API_URL || 'http://localhost:4000';

async function call(method, path, { headers = {}, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return res.status;
}

const checks = [
  ['finance invoices need auth', () => call('GET', '/api/v1/finance/invoices'), 401],
  ['finance reports need auth', () => call('GET', '/api/v1/finance/reports/summary'), 401],
  ['finance export needs auth', () => call('GET', '/api/v1/finance/export?entity=payments&format=json'), 401],
  ['finance intents need auth', () => call('POST', '/api/v1/finance/payments/intents', { body: {} }), 401],
  ['finance refunds need auth', () => call('POST', '/api/v1/finance/refunds', { body: {} }), 401],
  ['refund approval needs auth', () => call('POST', '/api/v1/finance/refunds/00000000-0000-0000-0000-000000000000/approve'), 401],
  ['payout needs auth', () => call('POST', '/api/v1/finance/settlements/batches/x/payout', { body: {} }), 401],
  ['comprehensive details need auth', () => call('GET', '/api/v1/comprehensive-bookings/CC-BK-NONE'), 401],
  ['comprehensive accept needs auth', () => call('POST', '/api/v1/comprehensive-bookings/x/accept', { body: {} }), 401],
  ['forged token is rejected', () => call('GET', '/api/v1/finance/reports/summary', { headers: { Authorization: 'Bearer a.b.c' } }), 401],
  ['webhook: literal test signature rejected', () => call('POST', '/api/v1/finance/payments/webhooks', { headers: { 'stripe-signature': 'test_valid_signature' }, body: { id: 'evt_x', type: 'payment_intent.succeeded' } }), 400],
  ['webhook: mock signature rejected', () => call('POST', '/api/v1/finance/payments/webhooks', { headers: { 'stripe-signature': 'mock_signed_stripe_sig' }, body: { id: 'evt_x' } }), 400],
  ['webhook: missing signature rejected', () => call('POST', '/api/v1/finance/payments/webhooks', { body: { id: 'evt_x' } }), 400],
  ['pricing calculator stays public', async () => (await call('POST', '/api/v1/finance/pricing/calculate', { body: {} })) !== 401 ? 1 : 0, 1]
];

(async () => {
  let failed = 0;
  for (const [name, fn, expected] of checks) {
    const actual = await fn();
    const ok = actual === expected;
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} (expected ${expected}, got ${actual})`);
  }
  assert.strictEqual(failed, 0, `${failed} check(s) failed`);
  console.log('\nAll Sprint 0 checks passed.');
})().catch((e) => { console.error(e.message); process.exit(1); });
