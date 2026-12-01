/**
 * The Stripe payment adapter, checked without calling Stripe: what it sends, how it reads the answers, and above all how it refuses
 * anything that is not a genuine, recent, untampered webhook. A fake Stripe client stands in for the network; the signature checks use
 * Stripe's own library. Needs apps/api/dist built (npx nest build).
 */
const assert = require('assert');
const Stripe = require('stripe');
const { StripePaymentAdapter } = require('../apps/api/dist/finance/stripe-payment.adapter');

let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

const SECRET = 'whsec_test_secret_for_unit_tests';
const real = new Stripe('sk_test_unit_test_key_not_used');
const calls = [];
const fake = {
  webhooks: real.webhooks,
  paymentIntents: { create: async (params, opts) => { calls.push({ kind: 'pi', params, opts }); return { id: 'pi_123', client_secret: 'pi_123_secret_abc', status: 'requires_payment_method' }; } },
  refunds: {
    create: async (params) => {
      calls.push({ kind: 'refund', params });
      if (params.amount === 999) throw new Error('charge already refunded');
      return { id: 're_1', status: params.amount === 100 ? 'pending' : 'succeeded' };
    }
  },
  charges: { retrieve: async (id) => ({ id, payment_method_details: { card: { brand: 'mastercard', last4: '4444' } } }) }
};
const adapter = new StripePaymentAdapter(fake, SECRET, 'pk_test_abc');

(async () => {
  await check('a payment is started in pence and pounds sterling, with every card type Stripe is set to accept', async () => {
    const r = await adapter.createPaymentIntent(10710, 'GBP', { bookingId: 'b-1', reference: 'CC-BK-1', link: true }, 'link_abc');
    assert.deepStrictEqual([r.externalReference, r.clientSecret, r.status], ['pi_123', 'pi_123_secret_abc', 'requires_payment_method']);
    const c = calls.find((x) => x.kind === 'pi');
    assert.strictEqual(c.params.amount, 10710);
    assert.strictEqual(c.params.currency, 'gbp');
    assert.deepStrictEqual(c.params.automatic_payment_methods, { enabled: true });
    assert.strictEqual(c.params.metadata.reference, 'CC-BK-1');
    assert.strictEqual(c.params.metadata.link, 'true', 'metadata values are strings');
    assert.strictEqual(c.opts.idempotencyKey, 'link_abc', 'a repeat of the same request returns the same payment');
    assert.ok(/CC-BK-1/.test(c.params.description));
  });

  const payload = JSON.stringify({ id: 'evt_1', type: 'payment_intent.succeeded', data: { object: { id: 'pi_123' } } });
  const header = (over = {}) => real.webhooks.generateTestHeaderString({ payload, secret: SECRET, ...over });

  await check('a genuine webhook is accepted', () => {
    assert.strictEqual(adapter.verifyWebhookSignature(payload, header()), true);
    assert.strictEqual(adapter.verifyWebhookSignature(Buffer.from(payload), header()), true);
  });

  await check('a webhook with the wrong secret, a changed body, a stale time or no signature is refused', () => {
    assert.strictEqual(adapter.verifyWebhookSignature(payload, header({ secret: 'whsec_somebody_else' })), false);
    assert.strictEqual(adapter.verifyWebhookSignature(payload.replace('pi_123', 'pi_999'), header()), false, 'tampered body');
    assert.strictEqual(adapter.verifyWebhookSignature(payload, header({ timestamp: Math.floor(Date.now() / 1000) - 3600 })), false, 'an hour old');
    assert.strictEqual(adapter.verifyWebhookSignature(payload, ''), false);
    assert.strictEqual(adapter.verifyWebhookSignature(payload, 'garbage'), false);
    assert.strictEqual(new StripePaymentAdapter(fake, undefined, null).verifyWebhookSignature(payload, header()), false, 'no secret configured: nothing is trusted');
  });

  await check('refunds go against the payment, in pence, and the answer is read faithfully', async () => {
    const ok = await adapter.executeRefund('txn_pi_123', 5000, 'Customer cancelled');
    assert.deepStrictEqual(ok, { externalRefundId: 're_1', status: 'succeeded' });
    const call = calls.filter((x) => x.kind === 'refund').pop();
    assert.strictEqual(call.params.payment_intent, 'pi_123', 'the txn_ prefix is ours, not Stripe\'s');
    assert.strictEqual(call.params.amount, 5000);
    assert.strictEqual((await adapter.executeRefund('txn_pi_123', 100, 'x')).status, 'pending');
    const failed = await adapter.executeRefund('txn_pi_123', 999, 'x');
    assert.strictEqual(failed.status, 'failed', 'a Stripe error never looks like a completed refund');
  });

  await check('the card behind a payment is read from Stripe (brand and last four digits), never guessed', async () => {
    assert.deepStrictEqual(await adapter.cardDetails({ latest_charge: 'ch_1' }), { brand: 'mastercard', last4: '4444' });
    assert.strictEqual(await adapter.cardDetails({}), null);
  });

  await check('supplier payouts are recorded for the office, not sent through Stripe', async () => {
    const p = await adapter.executePayout();
    assert.ok(p.externalPayoutId.startsWith('manual_'));
  });

  const saved = { ...process.env };
  const withEnv = (env, fn) => { Object.assign(process.env, env); try { return fn(); } finally { for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } } };

  await check('the configuration is checked: wrong key shapes, test keys in production, mixed keys, no webhook secret in production', () => {
    assert.throws(() => withEnv({ STRIPE_SECRET_KEY: 'not-a-key' }, () => StripePaymentAdapter.fromEnv()), /secret key/);
    assert.throws(() => withEnv({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PUBLISHABLE_KEY: 'pk_live_y', NODE_ENV: 'development' }, () => StripePaymentAdapter.fromEnv()), /both be test keys or both be live/);
    assert.throws(() => withEnv({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PUBLISHABLE_KEY: 'pk_test_y', STRIPE_WEBHOOK_SECRET: 'whsec_z', NODE_ENV: 'production', ALLOW_STRIPE_TEST_KEYS_IN_PRODUCTION: '' }, () => StripePaymentAdapter.fromEnv()), /TEST key is set in production/);
    assert.throws(() => withEnv({ STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_PUBLISHABLE_KEY: 'pk_live_y', STRIPE_WEBHOOK_SECRET: '', NODE_ENV: 'production' }, () => StripePaymentAdapter.fromEnv()), /STRIPE_WEBHOOK_SECRET is required/);
    const ok = withEnv({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PUBLISHABLE_KEY: 'pk_test_y', STRIPE_WEBHOOK_SECRET: 'whsec_z', NODE_ENV: 'development' }, () => StripePaymentAdapter.fromEnv());
    assert.strictEqual(ok.provider, 'stripe');
    assert.strictEqual(ok.publishableKey, 'pk_test_y');
  });

  await check('without Stripe keys the pretend provider refuses to run in production', () => {
    const { SandboxPaymentAdapter } = require('../apps/api/dist/finance/sandbox-payment.adapter');
    assert.throws(() => withEnv({ NODE_ENV: 'production' }, () => new SandboxPaymentAdapter()), /STRIPE_SECRET_KEY/);
  });

  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll Stripe adapter checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
