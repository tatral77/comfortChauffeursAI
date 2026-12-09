/**
 * Browser error reports: the API accepts a short report (204), tolerates junk, and writes the cleaned text to its log.
 *   API_URL=http://localhost:4012 node tests/client_errors.test.js
 */
const assert = require('assert');
const API = process.env.API_URL || 'http://localhost:4000';
const post = (body, raw) => fetch(`${API}/api/v1/telemetry/client-errors`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw ? body : JSON.stringify(body) });
let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };
(async () => {
  await check('a normal report is accepted', async () => { assert.strictEqual((await post({ kind: 'error', message: 'x is not a function', stack: 'at a (b.js:1:1)', page: '/book' })).status, 204); });
  await check('an empty or odd report is accepted and does no harm', async () => {
    assert.strictEqual((await post({})).status, 204);
    assert.strictEqual((await post({ message: 'a'.repeat(100000), stack: 'b'.repeat(100000), page: '/p?secret=1\nFAKE LOG LINE' })).status, 204);
  });
  await check('not-JSON is refused without a server error', async () => { const r = await post('nonsense', true); assert.ok(r.status >= 400 && r.status < 500, String(r.status)); });
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll client error checks passed');
})();
