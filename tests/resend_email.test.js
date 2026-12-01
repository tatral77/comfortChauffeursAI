/**
 * Email through Resend (EMAIL_PROVIDER=resend) and the switch back to the mail server. Resend's API is replaced by a fake, so nothing is sent.
 * Needs apps/api/dist built (npx nest build).
 */
const assert = require('assert');
const { EmailOutboxService } = require('../apps/api/dist/outbox/email-outbox.service');

let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

const queries = [];
const db = { query: async (sql, params) => { queries.push({ sql, params }); return { rows: [] }; } };
const item = { id: 'e-1', recipient: 'customer@gmail.com', subject: 'Your payment link', template: 'payment_link', attempts: 0, max_attempts: 5, payload: { reference: 'CC-BK-1', plainText: 'Pay here', rawContent: 'Pay here' } };

const realFetch = global.fetch;
const sent = [];
let reply = { ok: true, status: 200, body: { id: 're_abc123' } };
global.fetch = async (url, opts) => { sent.push({ url, opts, body: JSON.parse(opts.body) }); return { ok: reply.ok, status: reply.status, json: async () => reply.body }; };

(async () => {
  Object.assign(process.env, { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_test_key', EMAIL_TEST_MODE: 'false', EMAIL_FROM: 'info@comfortchauffeur.com', EMAIL_ALLOW_RESERVED_DOMAINS: 'false' });
  const svc = new EmailOutboxService(db);

  await check('with EMAIL_PROVIDER=resend the email goes to Resend over HTTPS, with the key, sender, recipient and logo', async () => {
    assert.strictEqual(await svc.deliverItem(item), true);
    const s = sent[0];
    assert.strictEqual(s.url, 'https://api.resend.com/emails');
    assert.strictEqual(s.opts.headers.Authorization, 'Bearer re_test_key');
    assert.deepStrictEqual(s.body.to, ['customer@gmail.com']);
    assert.ok(/info@comfortchauffeur\.com/.test(s.body.from));
    assert.strictEqual(s.body.subject, 'Your payment link');
    assert.ok(s.body.html && s.body.text);
    assert.ok(!s.body.attachments || s.body.attachments[0].content_id, 'the logo, when present, is an inline image');
  });

  await check('a sent email is recorded as sent with Resend\'s message id', async () => {
    const q = queries.find((x) => /status = 'sent'/.test(x.sql));
    assert.ok(q, 'marked sent');
    assert.strictEqual(q.params[0], 're_abc123');
  });

  await check('a refusal from Resend is recorded as a failure to retry, not as sent', async () => {
    queries.length = 0;
    reply = { ok: false, status: 422, body: { message: 'The domain is not verified' } };
    assert.strictEqual(await svc.deliverItem(item), false);
    const q = queries.find((x) => /last_error/.test(x.sql) && !/status = 'sent'/.test(x.sql));
    assert.ok(q && /domain is not verified/.test(q.params[3]), JSON.stringify(q && q.params));
  });

  await check('without a key Resend mode fails clearly instead of sending nothing silently', async () => {
    queries.length = 0;
    delete process.env.RESEND_API_KEY;
    assert.strictEqual(await svc.deliverItem(item), false);
    assert.ok(queries.some((x) => /RESEND_API_KEY/.test(String(x.params))));
  });

  await check('with EMAIL_PROVIDER=smtp (the default) Resend is never called', async () => {
    sent.length = 0;
    process.env.EMAIL_PROVIDER = 'smtp';
    process.env.EMAIL_TEST_MODE = 'true'; // the in-memory transport, so no mail server is contacted
    const s2 = new EmailOutboxService(db);
    s2.onModuleInit = undefined;
    s2.setupTransporter();
    assert.strictEqual(await s2.deliverItem(item), true);
    assert.strictEqual(sent.length, 0);
  });

  global.fetch = realFetch;
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll Resend email checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
