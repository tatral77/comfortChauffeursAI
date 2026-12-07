/**
 * One-off Stripe TEST-mode check of the payout path, using the same Express accounts the app creates. Refuses any live key.
 * Run it in your own terminal, in two steps:
 *   $env:STRIPE_SECRET_KEY = '<your sk_test_ key>'
 *   node scripts/stripe_connect_smoke.js            -> adds test funds, creates an Express account, prints a setup link
 *   (open the link, finish Stripe's form with its "Use test data" / skip option)
 *   node scripts/stripe_connect_smoke.js acct_XXXX  -> checks the account is ready and sends a 1.00 GBP transfer
 */
const Stripe = require('stripe');
const key = process.env.STRIPE_SECRET_KEY || '';
if (!/^(sk|rk)_test_/.test(key)) { console.error('Set STRIPE_SECRET_KEY to a TEST key (sk_test_...). Live keys are refused.'); process.exit(1); }
const stripe = new (Stripe.default || Stripe)(key);
const existing = process.argv[2];

async function addFunds() {
  console.log('- Adding 20.00 GBP of test funds to the platform balance (test card that credits the balance at once)');
  const pi = await stripe.paymentIntents.create({ amount: 2000, currency: 'gbp', payment_method: 'pm_card_bypassPending', confirm: true, automatic_payment_methods: { enabled: true, allow_redirects: 'never' } });
  console.log(`  payment ${pi.status}`);
}

(async () => {
  if (!existing) {
    await addFunds();
    console.log('- Creating an Express account, as the app does');
    const acct = await stripe.accounts.create({ type: 'express', country: 'GB', email: 'payout-smoke@example.test', capabilities: { transfers: { requested: true } }, business_type: 'individual' });
    const link = await stripe.accountLinks.create({ account: acct.id, type: 'account_onboarding', return_url: 'https://example.com/return', refresh_url: 'https://example.com/refresh' });
    console.log(`  account ${acct.id}`);
    console.log(`\nOpen this link, finish the form (use Stripe's test-data option), then run:\n  node scripts/stripe_connect_smoke.js ${acct.id}\n\n${link.url}`);
    return;
  }
  if (!/^acct_/.test(existing)) throw new Error('Pass the account id that starts with acct_');
  const a = await stripe.accounts.retrieve(existing);
  console.log(`- Account ${a.id}: details_submitted ${a.details_submitted}, payouts_enabled ${a.payouts_enabled}, transfers ${a.capabilities && a.capabilities.transfers}`);
  if (a.capabilities && a.capabilities.transfers !== 'active') throw new Error("The account cannot receive transfers yet. Finish Stripe's form, then run this again.");
  console.log('- Sending a 1.00 GBP transfer (the same call the app makes)');
  const t = await stripe.transfers.create({ amount: 100, currency: 'gbp', destination: a.id, metadata: { smoke: 'true' } }, { idempotencyKey: `smoke-${a.id}` });
  console.log(`  transfer ${t.id}, ${(t.amount / 100).toFixed(2)} GBP to ${t.destination}`);
  console.log('\nDone. See it in the dashboard (Test mode) under Connect, Transfers.');
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
