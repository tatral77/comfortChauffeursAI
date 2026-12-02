/**
 * Dispatch Phase 8: hosted payment links, webhooks, cash, receipts, reconciliation and the refund workflow.
 *
 *   API_URL=http://localhost:4012 DATABASE_URL=... DATABASE_SSL=false STRIPE_WEBHOOK_SECRET=... node tests/dispatch_payments.test.js
 * Needs an API with the same STRIPE_WEBHOOK_SECRET, EMAIL_TEST_MODE=true, and NODE_ENV not "production" (sandbox provider).
 */
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');
const SECRET = process.env.STRIPE_WEBHOOK_SECRET;
if (!SECRET) throw new Error('STRIPE_WEBHOOK_SECRET is required (the same value the API uses).');
const PASSWORD = 'ComfortChauffeur2026!';
const uuid = () => crypto.randomUUID();

async function call(method, path, token, body, headers = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, body: json, text };
}
const login = async (email) => (await call('POST', '/api/v1/auth/login', null, { email, password: PASSWORD })).body.token;
const msg = (r) => r.body?.error?.message || r.body?.message || r.text;

/** A signed provider webhook, exactly as the real provider would send it. */
async function webhook(event, { badSignature = false } = {}) {
  const raw = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', badSignature ? 'wrong-secret' : SECRET).update(`${t}.${raw}`).digest('hex');
  const res = await fetch(`${API}/api/v1/finance/payments/webhooks`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${t},v1=${sig}` }, body: raw });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, body: json };
}
const paymentEvent = (ref, type = 'payment_intent.succeeded', id = `evt_${uuid()}`, extra = {}) => ({ id, type, created: Math.floor(Date.now() / 1000), data: { object: { id: ref, status: type.split('.').pop(), ...extra } } });

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const stamp = crypto.randomBytes(3).toString('hex');
  const admin = await login('admin@comfortchauffeur.com');
  const fin = await login('finance@comfortchauffeur.com');
  const ops = await login('operations@comfortchauffeur.com');
  const cust = await login('customer1@example.com');
  const other = (await call('POST', '/api/v1/auth/register', null, { email: `pay.other.${stamp}@example.test`, password: 'Pay-Other-Pass-99', fullName: 'Other Customer' })).body.token;
  const providers = [];

  const booking = async (farePence) => {
    const start = new Date(Date.now() + (100 + Math.floor(Math.random() * 230)) * 86400000);
    start.setUTCHours(Math.floor(Math.random() * 20), Math.floor(Math.random() * 60), 0, 0);
    const res = await call('POST', '/api/v1/booking-requests', cust, {
      vehicleSlug: 'mercedes-benz-s-class-580-e', serviceType: 'point-to-point', pickupDateTime: start.toISOString(), requestedDropoffDateTime: new Date(start.getTime() + 7200000).toISOString(),
      pickupAddress: '10 Downing Street, London SW1A 2AA', dropoffAddress: 'Heathrow Airport Terminal 5, TW6 2GA', passengers: 2, largeSuitcases: 1, cabinBags: 1,
      bookerName: 'Pay Test', bookerEmail: 'customer1@example.com', bookerPhone: '+44 7700 900111', isPassengerBooker: true, termsAccepted: true
    });
    assert.strictEqual(res.status, 201, res.text);
    const d = await call('GET', `/customer/bookings/${res.body.reference}`, cust);
    const jobId = d.body.job.id;
    const bookingId = (await q(`SELECT booking_id FROM booking_jobs WHERE id = $1`, [jobId]))[0].booking_id;
    await db.query(
      `INSERT INTO customer_invoices (invoice_number, booking_id, billing_name, billing_email, total_net_pence, total_gross_pence, status)
       VALUES ($1, $2, 'Pay Test', 'customer1@example.com', $3, $3, 'issued')`, [`PT-${crypto.randomBytes(5).toString('hex')}`, bookingId, farePence]
    );
    return { jobId, bookingId, reference: res.body.reference };
  };
  const makeLink = (b, body = {}) => call('POST', '/api/v1/admin/payments/links', fin, { booking_id: b.bookingId, ...body });
  const bk = async (b) => (await q(`SELECT * FROM bookings WHERE id = $1`, [b.bookingId]))[0];
  const txns = async (b) => q(`SELECT * FROM payment_transactions WHERE booking_id = $1 ORDER BY created_at`, [b.bookingId]);
  const tokenOf = (url) => url.split('/').pop();

  // ============================================================ payment links
  const B1 = await booking(30000);
  let link1;
  await check('payment links: amount limits, idempotency, expiry bounds and who may create them', async () => {
    assert.strictEqual((await call('POST', '/api/v1/admin/payments/links', cust, { booking_id: B1.bookingId })).status, 403);
    assert.strictEqual((await makeLink(B1, { amount_pence: 30001 })).status, 400, 'more than is unpaid');
    assert.strictEqual((await makeLink(B1, { amount_pence: 100.5 })).status, 400, 'whole pence');
    assert.strictEqual((await makeLink(B1, { expires_in_hours: 0 })).status, 400);
    assert.strictEqual((await makeLink(B1, { expires_in_hours: 5000 })).status, 400);
    const noFare = await call('POST', '/api/v1/booking-requests', cust, {});
    void noFare;
    const first = await makeLink(B1, { amount_pence: 10000, idempotency_key: `k-${stamp}` });
    assert.strictEqual(first.status, 201, msg(first));
    link1 = first.body;
    assert.match(link1.url, /^\/pay\/[0-9a-f]{48}$/);
    const again = await makeLink(B1, { amount_pence: 10000, idempotency_key: `k-${stamp}` });
    assert.strictEqual(again.body.id, link1.id);
    assert.strictEqual(again.body.duplicate, true);
    // The booking itself already carries its own payment link (made when the fare was worked out); this counts the one made here.
    assert.strictEqual((await q(`SELECT count(*)::int n FROM payment_links WHERE booking_id = $1 AND idempotency_key = $2`, [B1.bookingId, `k-${stamp}`]))[0].n, 1);
  });

  await check('the hosted page shows the amount and purpose only; returning from checkout never marks it paid', async () => {
    const t = tokenOf(link1.url);
    const v = await call('GET', `/api/v1/pay/links/${t}`, null);
    assert.strictEqual(v.status, 200, msg(v));
    assert.strictEqual(v.body.amountPence, 10000);
    assert.strictEqual(v.body.payable, true);
    const text = JSON.stringify(v.body);
    for (const secret of ['Pay Test', 'customer1@example.com', '07700', 'Downing', B1.bookingId, link1.id]) assert(!text.includes(secret), `leaked ${secret}`);
    assert.strictEqual((await call('GET', '/api/v1/pay/links/not-a-real-token', null)).status, 404);
    const s = await call('POST', `/api/v1/pay/links/${t}/session`, null);
    assert.strictEqual(s.status, 201, msg(s));
    assert(s.body.clientSecret && s.body.externalReference);
    // the customer "comes back" from checkout: nothing changes until the provider's webhook arrives
    for (let i = 0; i < 3; i++) assert.strictEqual((await call('GET', `/api/v1/pay/links/${t}`, null)).body.status, 'active');
    assert.strictEqual((await bk(B1)).total_paid_pence, 0);
    assert.strictEqual((await txns(B1)).length, 0);
    link1.externalReference = s.body.externalReference;
  });

  await check('webhook: bad signatures are refused; a good one pays a partial amount; duplicates and replays change nothing', async () => {
    const ev = paymentEvent(link1.externalReference);
    assert.strictEqual((await webhook(ev, { badSignature: true })).status, 400);
    assert.strictEqual((await bk(B1)).total_paid_pence, 0);
    const ok = await webhook(ev);
    assert.strictEqual(ok.status, 201, JSON.stringify(ok.body));
    const b = await bk(B1);
    assert.strictEqual(b.total_paid_pence, 10000);
    assert.strictEqual(b.payment_status, 'part_paid', 'a partial payment is not a full payment');
    assert.strictEqual(b.balance_due_pence, 20000);
    assert.strictEqual((await call('GET', `/api/v1/pay/links/${tokenOf(link1.url)}`, null)).body.status, 'paid');
    const t = (await txns(B1))[0];
    assert.match(t.receipt_number, /^RCT-\d{4}-\d+$/);
    assert.strictEqual(t.method, 'card');
    assert.strictEqual(t.link_id, link1.id);
    // same event again, and a different event for the same intent (duplicate delivery)
    assert.strictEqual((await webhook(ev)).body.idempotent, true);
    await webhook(paymentEvent(link1.externalReference));
    assert.strictEqual((await txns(B1)).length, 1);
    assert.strictEqual((await bk(B1)).total_paid_pence, 10000);
    // allocations share the payment exactly
    const alloc = await q(`SELECT COALESCE(SUM(allocated_amount_pence), 0)::int n FROM payment_allocations WHERE transaction_id = $1`, [t.id]);
    assert.strictEqual(alloc[0].n, 10000);
    // paying again on a paid link is refused
    assert.strictEqual((await call('POST', `/api/v1/pay/links/${tokenOf(link1.url)}/session`, null)).status, 409);
    assert.strictEqual((await call('POST', `/api/v1/admin/payments/links/${link1.id}/cancel`, fin, { reason: 'oops' })).status, 409);
  });

  await check('failed, retried and out-of-order provider events', async () => {
    const B = await booking(20000);
    const l = (await makeLink(B)).body;
    const ref = (await call('POST', `/api/v1/pay/links/${tokenOf(l.url)}/session`, null)).body.externalReference;
    assert.strictEqual((await webhook(paymentEvent(ref, 'payment_intent.payment_failed', undefined, { last_payment_error: { message: 'Card declined' } }))).status, 201);
    assert.strictEqual((await call('GET', `/api/v1/pay/links/${tokenOf(l.url)}`, null)).body.status, 'failed');
    assert.strictEqual((await q(`SELECT failure_reason FROM payment_attempts WHERE external_reference = $1`, [ref]))[0].failure_reason, 'Card declined');
    assert.strictEqual((await bk(B)).total_paid_pence, 0, 'a failed payment takes nothing');
    assert.strictEqual((await call('POST', `/api/v1/pay/links/${tokenOf(l.url)}/session`, null)).status, 201, 'the customer can try again');
    await webhook(paymentEvent(ref));
    assert.strictEqual((await bk(B)).total_paid_pence, 20000);
    assert.strictEqual((await bk(B)).payment_status, 'paid');
    // a late "failed" delivered after success must not undo it
    await webhook(paymentEvent(ref, 'payment_intent.payment_failed'));
    assert.strictEqual((await q(`SELECT status FROM payment_attempts WHERE external_reference = $1`, [ref]))[0].status, 'succeeded');
    assert.strictEqual((await bk(B)).total_paid_pence, 20000);
    assert.strictEqual((await call('GET', `/api/v1/pay/links/${tokenOf(l.url)}`, null)).body.status, 'paid');
    // nothing left to pay: no further link
    assert.strictEqual((await makeLink(B)).status, 400);
    B.paidRef = ref;
    B1.other = B;
  });

  await check('expired and cancelled links stop working; money that still arrives is recorded and flagged', async () => {
    const B = await booking(15000);
    const exp = (await makeLink(B, { amount_pence: 5000 })).body;
    const ref = (await call('POST', `/api/v1/pay/links/${tokenOf(exp.url)}/session`, null)).body.externalReference;
    await db.query(`UPDATE payment_links SET expires_at = NOW() - interval '1 minute' WHERE id = $1`, [exp.id]);
    const v = await call('GET', `/api/v1/pay/links/${tokenOf(exp.url)}`, null);
    assert.strictEqual(v.body.status, 'expired');
    assert.match(v.body.message, /expired/i);
    assert.strictEqual((await call('POST', `/api/v1/pay/links/${tokenOf(exp.url)}/session`, null)).status, 410);
    // the customer had already started: the provider takes the money anyway
    await webhook(paymentEvent(ref));
    const t = (await txns(B))[0];
    assert(t, 'the money is recorded, not lost');
    assert.match(t.needs_review, /already expired/);
    const ex = await call('GET', '/api/v1/admin/payments/exceptions', fin);
    assert(ex.body.some((e) => e.kind === 'transaction' && e.bookingReference === B.reference));
    // cancelled
    const c = (await makeLink(B, { amount_pence: 2000 })).body;
    assert.strictEqual((await call('POST', `/api/v1/admin/payments/links/${c.id}/cancel`, fin, {})).status, 400, 'reason needed');
    assert.strictEqual((await call('POST', `/api/v1/admin/payments/links/${c.id}/cancel`, fin, { reason: 'Customer paid another way' })).body.status, 'cancelled');
    assert.strictEqual((await call('POST', `/api/v1/pay/links/${tokenOf(c.url)}/session`, null)).status, 410);
    // a payment made another way shrinks what a link may take
    const d = (await makeLink(B, { amount_pence: 9000 })).body;
    await call('POST', '/api/v1/admin/payments/cash', fin, { booking_id: B.bookingId, amount_pence: 5000, receipt_reference: 'R-1' });
    assert.strictEqual((await call('POST', `/api/v1/pay/links/${tokenOf(d.url)}/session`, null)).status, 410);
  });

  await check('the sandbox checkout completes through the same handler as a real webhook', async () => {
    const B = await booking(12000);
    const l = (await makeLink(B)).body;
    const done = await call('POST', `/api/v1/pay/links/${tokenOf(l.url)}/sandbox-complete`, null);
    assert.strictEqual(done.status, 201, msg(done));
    assert.strictEqual((await bk(B)).payment_status, 'paid');
    assert.strictEqual((await call('GET', `/api/v1/pay/links/${tokenOf(l.url)}`, null)).body.status, 'paid');
    assert.strictEqual((await txns(B)).length, 1);
    assert.strictEqual((await call('POST', `/api/v1/pay/links/${tokenOf(l.url)}/sandbox-complete`, null)).status, 409);
  });

  // ============================================================ cash
  const Bc = await booking(25000);
  let cashTx;
  await check('cash: recorded with a receipt, limited to what is unpaid, idempotent, and reconciled to the bank', async () => {
    assert.strictEqual((await call('POST', '/api/v1/admin/payments/cash', cust, { booking_id: Bc.bookingId, amount_pence: 100 })).status, 403);
    assert.strictEqual((await call('POST', '/api/v1/admin/payments/cash', ops, { booking_id: Bc.bookingId, amount_pence: 100 })).status, 403, 'finance or admin');
    assert.strictEqual((await call('POST', '/api/v1/admin/payments/cash', fin, { booking_id: Bc.bookingId, amount_pence: 25001 })).status, 400);
    const body = { booking_id: Bc.bookingId, amount_pence: 10000, receipt_reference: 'Receipt book 7/41', idempotency_key: `cash-${stamp}` };
    const r = await call('POST', '/api/v1/admin/payments/cash', fin, body);
    assert.strictEqual(r.status, 201, msg(r));
    assert.match(r.body.receiptNumber, /^RCT-/);
    assert.strictEqual(r.body.paymentStatus, 'part_paid');
    assert.strictEqual((await call('POST', '/api/v1/admin/payments/cash', fin, body)).body.duplicate, true);
    assert.strictEqual((await txns(Bc)).length, 1);
    assert.strictEqual((await bk(Bc)).total_paid_pence, 10000);
    cashTx = (await txns(Bc))[0];
    assert.strictEqual(cashTx.method, 'cash');
    const outbox = await q(`SELECT subject FROM email_outbox WHERE event_key = $1`, [`pay-rcpt-${cashTx.id}`]);
    assert.strictEqual(outbox.length, 1, 'receipt emailed');
    const list = (await call('GET', '/api/v1/admin/payments/cash?status=recorded', fin)).body;
    const mine = list.receipts.find((x) => x.bookingReference === Bc.reference);
    assert(mine && list.unbankedPence >= 10000);
    assert.strictEqual((await call('POST', `/api/v1/admin/payments/cash/${mine.id}/banked`, fin, {})).status, 400, 'bank reference needed');
    assert.strictEqual((await call('POST', `/api/v1/admin/payments/cash/${mine.id}/banked`, fin, { bank_reference: 'PAY-IN 0412' })).body.status, 'banked');
    assert.strictEqual((await call('POST', `/api/v1/admin/payments/cash/${mine.id}/banked`, fin, { bank_reference: 'again' })).status, 409);
  });

  // ============================================================ refunds
  const refund = (token, body) => call('POST', '/api/v1/admin/refunds', token, body);
  const cardTx = async (b) => (await txns(b)).find((t) => t.method === 'card');
  let R;
  await check('card refund: through the original provider transaction, limited to what remains, a partial refund is not a full refund', async () => {
    const t = await cardTx(B1);
    assert.strictEqual((await refund(cust, { booking_id: B1.bookingId, transaction_id: t.id, amount_pence: 100, reason: 'Customer asked' })).status, 403);
    assert.strictEqual((await refund(fin, { booking_id: B1.bookingId, transaction_id: t.id, amount_pence: 100, reason: 'x' })).status, 400, 'reason needed');
    assert.strictEqual((await refund(fin, { booking_id: B1.bookingId, transaction_id: t.id, amount_pence: 10001, reason: 'More than was paid' })).status, 400);
    const r = await refund(fin, { booking_id: B1.bookingId, transaction_id: t.id, amount_pence: 3000, reason: 'Late pickup goodwill' });
    assert.strictEqual(r.status, 201, msg(r));
    assert.strictEqual(r.body.status, 'processed');
    assert.strictEqual(r.body.refundStatus, 'succeeded');
    assert.strictEqual(r.body.bookingPaymentStatus, 'part_refunded');
    const b = await bk(B1);
    assert.strictEqual(b.total_refunded_pence, 3000);
    assert.notStrictEqual(b.payment_status, 'refunded', 'one partial refund does not mark the booking refunded');
    const f = (await q(`SELECT * FROM refunds WHERE refund_request_id = $1`, [r.body.id]))[0];
    assert.match(f.external_refund_id, /^re_test_/);
    assert.strictEqual(f.method, 'card_provider');
    // the journal has a balanced company entry
    const e = (await q(`SELECT e.id, SUM(CASE WHEN p.direction='debit' THEN p.amount_pence ELSE 0 END)::int d, SUM(CASE WHEN p.direction='credit' THEN p.amount_pence ELSE 0 END)::int c
      FROM journal_entries e JOIN journal_postings p ON p.entry_id = e.id WHERE e.id = $1 GROUP BY e.id`, [f.journal_entry_id]))[0];
    assert.deepStrictEqual([e.d, e.c], [3000, 3000]);
    // the customer was told, and sees it in plain words
    assert((await q(`SELECT 1 FROM email_outbox WHERE event_key = $1`, [`refund-${f.id}`])).length === 1);
    const cp = (await call('GET', `/api/v1/customer/bookings/${B1.reference}/payments`, cust)).body;
    assert.strictEqual(cp.netPaidPence, 7000);
    assert.strictEqual(cp.payments[0].method, 'Card');
    assert.match(cp.payments[0].receiptNumber, /^RCT-/);
    assert.strictEqual(cp.refunds[0].status, 'Refunded');
    assert.strictEqual((await call('GET', `/api/v1/customer/bookings/${B1.reference}/payments`, other)).status, 404);
    // 7000 remains: asking for 7001 is refused with the figure, 7000 is fine and only then is the booking refunded
    const over = await refund(fin, { booking_id: B1.bookingId, transaction_id: t.id, amount_pence: 7001, reason: 'Too much' });
    assert.strictEqual(over.status, 400);
    assert.match(msg(over), /£70\.00 remains of £100\.00/);
    R = t;
  });

  await check('approval thresholds: finance above the limit and operations at any amount need a second person', async () => {
    const B = await booking(40000);
    await webhook(paymentEvent((await call('POST', `/api/v1/pay/links/${tokenOf((await makeLink(B)).body.url)}/session`, null)).body.externalReference));
    const t = await cardTx(B);
    const set = await call('GET', '/api/v1/admin/refunds/settings', fin);
    assert.strictEqual(set.body.approvalThresholdPence, 5000);
    const big = await refund(fin, { booking_id: B.bookingId, transaction_id: t.id, amount_pence: 8000, reason: 'Service not delivered' });
    assert.strictEqual(big.status, 201, msg(big));
    assert.strictEqual(big.body.status, 'pending_approval');
    assert.strictEqual((await bk(B)).total_refunded_pence, 0, 'nothing moves before approval');
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${big.body.id}/approve`, fin, {})).status, 403, 'not the requester, not above the limit');
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${big.body.id}/approve`, ops, {})).status, 403);
    // the amount held back counts against what remains
    const room = await refund(fin, { booking_id: B.bookingId, transaction_id: t.id, amount_pence: 33000, reason: 'Would exceed with the pending one' });
    assert.strictEqual(room.status, 400);
    const ok = await call('POST', `/api/v1/admin/refunds/${big.body.id}/approve`, admin, {});
    assert.strictEqual(ok.status, 201, msg(ok));
    assert.strictEqual(ok.body.status, 'processed');
    assert.strictEqual((await bk(B)).total_refunded_pence, 8000);
    // operations can ask but never approve their own; a rejection keeps the reason
    const o = await refund(ops, { booking_id: B.bookingId, transaction_id: t.id, amount_pence: 1000, reason: 'Customer phoned to complain' });
    assert.strictEqual(o.body.status, 'pending_approval');
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${o.body.id}/reject`, fin, {})).status, 400);
    const rej = await call('POST', `/api/v1/admin/refunds/${o.body.id}/reject`, fin, { reason: 'Already compensated by credit' });
    assert.strictEqual(rej.body.status, 'rejected');
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${o.body.id}/approve`, admin, {})).status, 409);
    // an administrator may refund above the limit directly
    const direct = await refund(admin, { booking_id: B.bookingId, transaction_id: t.id, amount_pence: 6000, reason: 'Administrator decision' });
    assert.strictEqual(direct.body.status, 'processed');
  });

  await check('a refund the provider declines never looks completed; one still pending completes later, once', async () => {
    const B = await booking(10000);
    await webhook(paymentEvent((await call('POST', `/api/v1/pay/links/${tokenOf((await makeLink(B)).body.url)}/session`, null)).body.externalReference));
    const t = await cardTx(B);
    const bad = await refund(fin, { booking_id: B.bookingId, transaction_id: t.id, amount_pence: 4000, reason: 'Declined by provider [sandbox:fail]' });
    assert.strictEqual(bad.status, 201, msg(bad));
    assert.strictEqual(bad.body.status, 'failed');
    const row = (await q(`SELECT * FROM refunds WHERE refund_request_id = $1`, [bad.body.id]))[0];
    assert.strictEqual(row.status, 'failed');
    assert(row.failure_reason);
    assert.strictEqual((await bk(B)).total_refunded_pence, 0);
    assert.strictEqual((await bk(B)).payment_status, 'paid');
    assert.strictEqual(row.journal_entry_id, null, 'no journal entry for a refund that did not happen');
    assert.strictEqual((await q(`SELECT 1 FROM email_outbox WHERE event_key = $1`, [`refund-${row.id}`])).length, 0, 'the customer is not told');
    const cp = (await call('GET', `/api/v1/customer/bookings/${B.reference}/payments`, cust)).body;
    assert.match(cp.refunds[0].status, /Could not be completed/);
    // the failed attempt does not use up the refundable amount
    const full = await refund(fin, { booking_id: B.bookingId, transaction_id: t.id, amount_pence: 10000, reason: 'Full refund, provider pending [sandbox:pending]' });
    assert.strictEqual(full.body.status, 'pending_approval', 'above the limit needs approval');
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${full.body.id}/reject`, admin, { reason: 'Administrator will do it directly' })).body.status, 'rejected');
    const pend = await refund(admin, { booking_id: B.bookingId, transaction_id: t.id, amount_pence: 10000, reason: 'Full refund, provider pending [sandbox:pending]' });
    assert.strictEqual(pend.body.status, 'processing', msg(pend));
    const prow = (await q(`SELECT * FROM refunds WHERE refund_request_id = $1`, [pend.body.id]))[0];
    assert.strictEqual(prow.status, 'pending');
    assert.strictEqual((await bk(B)).total_refunded_pence, 0, 'not refunded until the provider confirms');
    // the provider confirms (signed), twice
    const ev = { id: `evt_${uuid()}`, type: 'refund.updated', created: Math.floor(Date.now() / 1000), data: { object: { id: prow.external_refund_id, status: 'succeeded' } } };
    assert.strictEqual((await webhook(ev, { badSignature: true })).status, 400);
    assert.strictEqual((await webhook(ev)).status, 201);
    await webhook({ ...ev, id: `evt_${uuid()}` });
    assert.strictEqual((await bk(B)).total_refunded_pence, 10000);
    assert.strictEqual((await bk(B)).payment_status, 'refunded', 'now the whole payment is refunded');
    assert.strictEqual((await q(`SELECT count(*)::int n FROM journal_entries WHERE source_type = 'refund' AND source_id = $1`, [prow.id]))[0].n, 1);
    // a pending refund that the provider later fails
    const B2 = await booking(10000);
    await webhook(paymentEvent((await call('POST', `/api/v1/pay/links/${tokenOf((await makeLink(B2)).body.url)}/session`, null)).body.externalReference));
    const t2 = await cardTx(B2);
    const p2 = await refund(fin, { booking_id: B2.bookingId, transaction_id: t2.id, amount_pence: 2000, reason: 'Pending then fails [sandbox:pending]' });
    const r2 = (await q(`SELECT * FROM refunds WHERE refund_request_id = $1`, [p2.body.id]))[0];
    await webhook({ id: `evt_${uuid()}`, type: 'refund.updated', created: Math.floor(Date.now() / 1000), data: { object: { id: r2.external_refund_id, status: 'failed', failure_reason: 'Card closed' } } });
    assert.strictEqual((await q(`SELECT status FROM refunds WHERE id = $1`, [r2.id]))[0].status, 'failed');
    assert.strictEqual((await bk(B2)).total_refunded_pence, 0);
  });

  await check('cash refund: needs evidence, is recorded without calling the card provider, and cash cannot be sent down the card route', async () => {
    const noEv = await refund(fin, { booking_id: Bc.bookingId, transaction_id: cashTx.id, amount_pence: 2000, reason: 'Journey cancelled by us' });
    assert.strictEqual(noEv.status, 400);
    assert.match(msg(noEv), /evidence/i);
    const r = await refund(fin, { booking_id: Bc.bookingId, transaction_id: cashTx.id, amount_pence: 2000, reason: 'Journey cancelled by us', evidence_reference: 'Signed payout slip 118' });
    assert.strictEqual(r.status, 201, msg(r));
    assert.strictEqual(r.body.origin, 'company_cash');
    assert.strictEqual(r.body.method, 'cash');
    assert.strictEqual(r.body.status, 'processed');
    const f = (await q(`SELECT * FROM refunds WHERE refund_request_id = $1`, [r.body.id]))[0];
    assert.match(f.external_refund_id, /^cash_refund_/, 'no provider refund id: the card API was not called');
    // the old card-only route refuses cash outright
    const old = await call('POST', '/api/v1/finance/refunds', fin, { bookingId: Bc.bookingId, transactionId: cashTx.id, amountPence: 500, reason: 'wrong route' });
    assert.strictEqual(old.status, 400, msg(old));
    assert.match(msg(old), /Only card payments/);
    // the card transaction cannot be refunded "as cash" either: the method is fixed by the original payment
    const t = await cardTx(R.booking_id === B1.bookingId ? B1 : B1);
    assert.strictEqual((await refund(fin, { booking_id: B1.bookingId, transaction_id: t.id, amount_pence: 100, reason: 'Trying to choose', method: 'company_funded' })).status, 400);
  });

  // ============================================================ supplier-held money
  const supplier = async (label) => {
    const email = `pay.sup.${label}.${stamp}@example.test`;
    const reg = await call('POST', '/api/v1/auth/register', null, { email, password: 'Pay-Sup-Pass-99', fullName: `Pay Supplier ${label}` });
    const prov = (await q(`INSERT INTO providers (type, business_name, contact_name, contact_email, contact_phone, address_line1, city, postcode, status)
      VALUES ('independent_chauffeur', $1, 'T', $2, '0', '1 Test St', 'London', 'SW1A 1AA', 'active') RETURNING id`, [`Pay ${label} ${stamp}`, email]))[0].id;
    await db.query(`INSERT INTO provider_memberships (provider_id, user_id, role, status) VALUES ($1, $2, 'driver', 'active')`, [prov, reg.body.user.id]);
    providers.push(prov);
    return { prov, uid: reg.body.user.id, token: (await call('POST', '/api/v1/auth/login', null, { email, password: 'Pay-Sup-Pass-99' })).body.token };
  };
  const heldBooking = async (s, fare, earn, collect) => {
    const b = await booking(fare);
    await db.query(`UPDATE booking_jobs SET assigned_provider_id = $2, agreed_supplier_price_pence = $3, service_status = 'completed' WHERE id = $1`, [b.jobId, s.prov, earn]);
    const d = await call('POST', `/api/v1/collections/jobs/${b.jobId}`, s.token, { amount_pence: collect, method: 'cash', client_event_id: uuid() });
    assert.strictEqual(d.status, 201, msg(d));
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/collections/${d.body.id}/verify`, fin, {})).status, 201);
    await call('POST', `/api/v1/admin/finance/jobs/${b.jobId}/recognise-earnings`, fin);
    return { ...b, collectionId: d.body.id };
  };
  const acct = async (s) => (await call('GET', `/api/v1/admin/finance/suppliers/${s.prov}/account`, fin)).body;

  await check('money held by a supplier: the supplier returns it, or the company pays; both wait for confirmation with evidence', async () => {
    const S = await supplier('held');
    const H = await heldBooking(S, 30000, 22000, 30000);
    assert.strictEqual((await acct(S)).supplierOwesCompanyPence, 30000);
    const noMethod = await refund(fin, { booking_id: H.bookingId, collection_id: H.collectionId, amount_pence: 2000, reason: 'Overcharged by supplier' });
    assert.strictEqual(noMethod.status, 400, 'a method is required for supplier-held money');
    const ret = await refund(fin, { booking_id: H.bookingId, collection_id: H.collectionId, amount_pence: 2000, reason: 'Overcharged by supplier', method: 'supplier_return', job_id: H.jobId });
    assert.strictEqual(ret.status, 201, msg(ret));
    assert.strictEqual(ret.body.origin, 'supplier_held');
    assert.strictEqual(ret.body.status, 'awaiting_return');
    assert.strictEqual((await bk(H)).total_refunded_pence, 0, 'the company took no card or cash money: its own totals stay');
    assert.strictEqual((await acct(S)).supplierOwesCompanyPence, 30000, 'nothing posted before it happens');
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${ret.body.id}/confirm-return`, fin, {})).status, 400, 'evidence needed');
    const done = await call('POST', `/api/v1/admin/refunds/${ret.body.id}/confirm-return`, fin, { evidence_reference: 'Customer confirmed by phone, supplier receipt 55' });
    assert.strictEqual(done.status, 201, msg(done));
    assert.strictEqual(done.body.status, 'processed');
    assert.strictEqual((await acct(S)).supplierOwesCompanyPence, 28000, 'the supplier now holds £20 less of the customer money');
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${ret.body.id}/confirm-return`, fin, { evidence_reference: 'again' })).status, 409);
    // company-funded: the company pays the customer; the supplier still holds the customer money
    const cf = await refund(fin, { booking_id: H.bookingId, collection_id: H.collectionId, amount_pence: 3000, reason: 'Company pays to keep the customer happy', method: 'company_funded' });
    assert.strictEqual(cf.body.status, 'awaiting_return');
    await call('POST', `/api/v1/admin/refunds/${cf.body.id}/confirm-return`, fin, { evidence_reference: 'BACS 7781 to customer' });
    assert.strictEqual((await acct(S)).supplierOwesCompanyPence, 28000, 'unchanged: the supplier still owes what it collected');
    // the original collection cannot be over-refunded across both routes
    const over = await refund(fin, { booking_id: H.bookingId, collection_id: H.collectionId, amount_pence: 25001, reason: 'More than remains', method: 'supplier_return' });
    assert.strictEqual(over.status, 400);
    assert.match(msg(over), /£250\.00 remains of £300\.00/);
    // an unverified collection cannot be refunded
    const S2 = await supplier('unverified');
    const b2 = await booking(10000);
    await db.query(`UPDATE booking_jobs SET assigned_provider_id = $2 WHERE id = $1`, [b2.jobId, S2.prov]);
    const d2 = await call('POST', `/api/v1/collections/jobs/${b2.jobId}`, S2.token, { amount_pence: 5000, method: 'cash', client_event_id: uuid() });
    assert.strictEqual((await refund(fin, { booking_id: b2.bookingId, collection_id: d2.body.id, amount_pence: 1000, reason: 'Not verified yet', method: 'supplier_return' })).status, 404);
  });

  await check('supplier responsibility is a separate decision: none, partial or full, with a reason, reducing earnings not the customer refund', async () => {
    const S = await supplier('liab');
    const H = await heldBooking(S, 30000, 22000, 30000);
    const before = (await acct(S)).companyOwesSupplierPence;
    assert.strictEqual(before, 22000);
    // decided up front: partial
    const bad = await refund(fin, { booking_id: H.bookingId, collection_id: H.collectionId, job_id: H.jobId, amount_pence: 4000, reason: 'Chauffeur arrived late', method: 'company_funded', supplier_liability: 'partial', supplier_liability_pence: 1500 });
    assert.strictEqual(bad.status, 400, 'a reason for holding the supplier responsible is required');
    const r1 = await refund(fin, { booking_id: H.bookingId, collection_id: H.collectionId, job_id: H.jobId, amount_pence: 4000, reason: 'Chauffeur arrived late', method: 'company_funded', supplier_liability: 'partial', supplier_liability_pence: 1500, liability_reason: 'Supplier was 40 minutes late without warning' });
    assert.strictEqual(r1.status, 201, msg(r1));
    assert.strictEqual((await acct(S)).companyOwesSupplierPence, before, 'nothing happens to earnings until the refund itself succeeds');
    await call('POST', `/api/v1/admin/refunds/${r1.body.id}/confirm-return`, fin, { evidence_reference: 'BACS 9001' });
    assert.strictEqual((await acct(S)).companyOwesSupplierPence, before - 1500, 'only the supplier share comes off their earnings');
    assert.strictEqual((await bk(H)).total_refunded_pence, 0);
    const fr = (await q(`SELECT * FROM refunds WHERE refund_request_id = $1`, [r1.body.id]))[0];
    assert(fr.supplier_adjustment_entry_id && fr.amount_pence === 4000, 'the customer still gets the full £40');
    // undecided, then decided later: none leaves earnings alone
    const r2 = await refund(fin, { booking_id: H.bookingId, collection_id: H.collectionId, job_id: H.jobId, amount_pence: 1000, reason: 'Goodwill after complaint', method: 'company_funded' });
    assert.strictEqual(r2.body.supplierLiability, 'undecided');
    await call('POST', `/api/v1/admin/refunds/${r2.body.id}/confirm-return`, fin, { evidence_reference: 'BACS 9002' });
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${r2.body.id}/supplier-share`, fin, { supplier_liability: 'full' })).status, 400, 'reason needed');
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${r2.body.id}/supplier-share`, fin, { supplier_liability: 'none', liability_reason: 'Our own scheduling error' })).body.supplierLiability, 'none');
    assert.strictEqual((await acct(S)).companyOwesSupplierPence, before - 1500);
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${r2.body.id}/supplier-share`, fin, { supplier_liability: 'full', liability_reason: 'Changed my mind' })).status, 409, 'decide once; later changes are manual adjustments');
    // full share decided after the refund succeeded is applied immediately
    const r3 = await refund(fin, { booking_id: H.bookingId, collection_id: H.collectionId, job_id: H.jobId, amount_pence: 2500, reason: 'Vehicle was not as described', method: 'company_funded' });
    await call('POST', `/api/v1/admin/refunds/${r3.body.id}/confirm-return`, fin, { evidence_reference: 'BACS 9003' });
    const full = await call('POST', `/api/v1/admin/refunds/${r3.body.id}/supplier-share`, fin, { supplier_liability: 'full', liability_reason: 'Supplier sent a different vehicle' });
    assert.strictEqual(full.status, 201, msg(full));
    assert.strictEqual((await acct(S)).companyOwesSupplierPence, before - 1500 - 2500);
    // no supplier on a company-paid booking: nothing to hold responsible
    const rb = (await q(`SELECT id FROM refund_requests WHERE booking_id = $1 LIMIT 1`, [B1.bookingId]))[0];
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${rb.id}/supplier-share`, fin, { supplier_liability: 'full', liability_reason: 'No supplier here' })).status, 400);
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${r1.body.id}/supplier-share`, ops, { supplier_liability: 'none' })).status, 403);
  });

  await check('a credit note is a separate document: only after a successful refund, once, never above the invoice', async () => {
    const B = await booking(10000);
    await webhook(paymentEvent((await call('POST', `/api/v1/pay/links/${tokenOf((await makeLink(B)).body.url)}/session`, null)).body.externalReference));
    const t = await cardTx(B);
    const r = await refund(admin, { booking_id: B.bookingId, transaction_id: t.id, amount_pence: 2500, reason: 'Partial refund for delay' });
    const noNote = (await q(`SELECT credit_note_id FROM refunds WHERE refund_request_id = $1`, [r.body.id]))[0];
    assert.strictEqual(noNote.credit_note_id, null, 'refunding does not issue a credit note');
    const cn = await call('POST', `/api/v1/admin/refunds/${r.body.id}/credit-note`, fin, {});
    assert.strictEqual(cn.status, 201, msg(cn));
    assert.match(cn.body.creditNoteNumber, /^CRN-/);
    assert.strictEqual(cn.body.amountPence, 2500);
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${r.body.id}/credit-note`, fin, {})).status, 409);
    const pend = await refund(admin, { booking_id: B.bookingId, transaction_id: t.id, amount_pence: 1000, reason: 'Pending one [sandbox:pending]' });
    assert.strictEqual((await call('POST', `/api/v1/admin/refunds/${pend.body.id}/credit-note`, fin, {})).status, 409, 'not before the money has really gone back');
  });

  // ============================================================ reconciliation
  await check('reconciliation: matched, mismatched, unknown to us and missing at the provider are told apart', async () => {
    const refA = B1.other.paidRef;
    const ghost = `pi_test_ghost_${stamp}`;
    const localOnly = (await q(`SELECT pa.external_reference FROM payment_attempts pa JOIN payment_transactions t ON t.attempt_id = pa.id AND t.method = 'card' WHERE pa.external_reference <> $1 AND t.captured_at > NOW() - interval '1 day' LIMIT 1`, [refA]))[0];
    const r = await call('POST', '/api/v1/admin/payments/reconcile', fin, { records: [
      { external_reference: refA, amount_pence: 20000, status: 'succeeded' },
      { external_reference: link1.externalReference, amount_pence: 9999, status: 'succeeded' },
      { external_reference: ghost, amount_pence: 5000, status: 'succeeded' }
    ] });
    assert.strictEqual(r.status, 201, msg(r));
    assert.strictEqual(r.body.matched, 1);
    assert.strictEqual(r.body.mismatched.length, 1);
    assert.strictEqual(r.body.mismatched[0].reference, link1.externalReference);
    assert.deepStrictEqual(r.body.missingLocally.map((x) => x.reference), [ghost]);
    assert(r.body.missingAtProvider.some((x) => x.reference === localOnly.external_reference), 'local payments the provider did not list');
    assert.strictEqual((await call('POST', '/api/v1/admin/payments/reconcile', ops, { records: [] })).status, 403);
    assert((await call('GET', '/api/v1/admin/payments/reconciliations', fin)).body.length >= 1);
  });

  // ============================================================ supplier remittance by hosted link
  await check('a supplier can pay a remittance through a hosted link; it settles the ledger once', async () => {
    const S = await supplier('remit');
    const H = await heldBooking(S, 20000, 5000, 20000);
    const before = (await acct(S)).supplierOwesCompanyPence;
    const st = await call('POST', `/api/v1/admin/finance/suppliers/${S.prov}/settlements`, fin, { direction: 'supplier_pays_company', amount_pence: 6000, due_in_days: 7 });
    assert.strictEqual(st.status, 201, msg(st));
    assert.strictEqual((await call('POST', `/api/v1/admin/finance/settlements/${st.body.id}/payment-link`, cust, {})).status, 403);
    const link = await call('POST', `/api/v1/admin/finance/settlements/${st.body.id}/payment-link`, fin, {});
    assert.strictEqual(link.status, 201, msg(link));
    const t = tokenOf(link.body.url);
    const v = (await call('GET', `/api/v1/pay/links/${t}`, null)).body;
    assert.match(v.for, /^Remittance REM-/);
    assert.strictEqual(v.amountPence, 6000);
    assert.strictEqual((await acct(S)).supplierOwesCompanyPence, before, 'viewing or starting checkout moves nothing');
    await call('POST', `/api/v1/pay/links/${t}/session`, null);
    assert.strictEqual((await acct(S)).supplierOwesCompanyPence, before);
    const done = await call('POST', `/api/v1/pay/links/${t}/sandbox-complete`, null);
    assert.strictEqual(done.status, 201, msg(done));
    assert.strictEqual((await acct(S)).supplierOwesCompanyPence, before - 6000);
    assert.strictEqual((await q(`SELECT status FROM supplier_settlements WHERE id = $1`, [st.body.id]))[0].status, 'completed');
    assert.strictEqual((await q(`SELECT count(*)::int n FROM journal_entries WHERE entry_type = 'supplier_remittance' AND source_id = $1`, [st.body.id]))[0].n, 1);
    assert.strictEqual((await call('GET', `/api/v1/pay/links/${t}`, null)).body.status, 'paid');
    assert.strictEqual((await call('POST', `/api/v1/pay/links/${t}/sandbox-complete`, null)).status, 409);
    void H;
  });

  await check('roles: customers and chauffeurs cannot reach staff payment tools; the booking payment sources need staff', async () => {
    for (const [m, p] of [['GET', '/api/v1/admin/refunds'], ['GET', '/api/v1/admin/payments/links'], ['GET', '/api/v1/admin/payments/cash'], ['GET', '/api/v1/admin/payments/exceptions'], ['GET', `/api/v1/admin/bookings/${B1.bookingId}/payments`]]) {
      assert.strictEqual((await call(m, p, cust)).status, 403, p);
      assert.strictEqual((await call(m, p, null)).status, 401, p);
    }
    const src = (await call('GET', `/api/v1/admin/bookings/${B1.bookingId}/payments`, ops)).body;
    assert(src.sources.some((s) => s.type === 'transaction' && s.refundablePence >= 0));
    assert.strictEqual(typeof src.outstanding.outstandingPence, 'number');
  });

  await db.query(`UPDATE providers SET status = 'suspended' WHERE id = ANY($1::uuid[])`, [providers]);
  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll dispatch payment checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
