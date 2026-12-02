/**
 * The contact-form CAPTCHA: image challenge with a signed, single-use, expiring token.
 *   node tests/captcha.test.js        (needs apps/api/dist built; no API or database required)
 */
const assert = require('assert');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(40);
delete process.env.CAPTCHA_REQUIRED;
const { CaptchaService } = require('../apps/api/dist/contact/captcha.service');

let failed = 0;
const check = (name, fn) => { try { fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

const svc = new CaptchaService();

check('a challenge has an SVG image and a token, and never carries the answer in the clear', () => {
  const c = svc.create();
  assert(c.svg.startsWith('<svg') && c.svg.includes('<path'), 'draws characters');
  assert(!c.svg.includes('<text'), 'characters are outlines, not readable text');
  assert(!c.svg.toUpperCase().includes(c.answer.split('').join('')) , 'the answer is not in the markup');
  assert.strictEqual(c.answer.length, 5);
  assert(!c.token.includes(c.answer), 'token does not contain the answer');
  assert(!JSON.stringify(svc.issue()).includes('"answer"'), 'issue() hides the answer');
});

check('the right characters pass, in any case and with spaces', () => {
  const c = svc.create();
  assert.strictEqual(svc.verify(c.token, ` ${c.answer.toLowerCase().slice(0, 2)} ${c.answer.slice(2)} `), true);
});

check('wrong characters fail', () => {
  const c = svc.create();
  assert.strictEqual(svc.verify(c.token, 'AAAAA' === c.answer ? 'BBBBB' : 'AAAAA'), false);
});

check('a token works once only, even for the right answer', () => {
  const c = svc.create();
  assert.strictEqual(svc.verify(c.token, c.answer), true);
  assert.strictEqual(svc.verify(c.token, c.answer), false);
});

check('a wrong guess spends the token too (no guessing the same image)', () => {
  const c = svc.create();
  assert.strictEqual(svc.verify(c.token, 'ZZZZZ'), false);
  assert.strictEqual(svc.verify(c.token, c.answer), false);
});

check('tampered, truncated and empty tokens fail', () => {
  const c = svc.create();
  const [p, s] = c.token.split('.');
  assert.strictEqual(svc.verify(`${p}.${s.slice(0, -2)}xx`, c.answer), false);
  assert.strictEqual(svc.verify(`${Buffer.from('{"n":"a","e":9999999999999,"h":"x"}').toString('base64url')}.${s}`, c.answer), false);
  assert.strictEqual(svc.verify(p, c.answer), false);
  assert.strictEqual(svc.verify('', c.answer), false);
  assert.strictEqual(svc.verify(undefined, undefined), false);
});

check('an expired token fails', () => {
  const c = svc.create();
  const real = Date.now;
  Date.now = () => real() + 11 * 60 * 1000;
  try { assert.strictEqual(svc.verify(c.token, c.answer), false); } finally { Date.now = real; }
});

check('a token from another server secret fails', () => {
  const other = new CaptchaService();
  other.secret = 'different-secret-' + 'y'.repeat(30);
  const c = other.create();
  assert.strictEqual(svc.verify(c.token, c.answer), false);
});

check('the check can be switched off for automated tests only', () => {
  process.env.CAPTCHA_REQUIRED = 'false';
  assert.strictEqual(svc.required, false);
  delete process.env.CAPTCHA_REQUIRED;
  assert.strictEqual(svc.required, true);
});

console.log(failed ? `\n${failed} check(s) failed` : '\nAll captcha checks passed.');
process.exit(failed ? 1 : 0);
