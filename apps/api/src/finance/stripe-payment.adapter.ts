import { Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import type Stripe from 'stripe';
import * as StripeModule from 'stripe';

// The package exports the constructor itself (CommonJS), with no .default, so the runtime value is read in a way that works either way.
const StripeCtor: new (key: string, config?: Stripe.StripeConfig) => Stripe = (StripeModule as any).default || (StripeModule as any);
import { CardDetails, ConnectStatus, PaymentAdapter, PaymentIntentResult, PayoutResult, RefundResult } from './payment-adapter';

/** Stripe metadata values must be short strings. */
function stringMeta(m: Record<string, any>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(m || {})) if (v !== undefined && v !== null) out[k.slice(0, 40)] = String(v).slice(0, 400);
  return out;
}

/**
 * Real card payments through Stripe. Card numbers never reach our servers: the browser sends them straight to Stripe and we only
 * hold the PaymentIntent id. A payment is marked paid only when Stripe's signed webhook says it succeeded.
 */
export class StripePaymentAdapter extends PaymentAdapter {
  readonly provider = 'stripe' as const;
  private readonly logger = new Logger(StripePaymentAdapter.name);

  constructor(private readonly stripe: Stripe, private readonly webhookSecret: string | undefined, readonly publishableKey: string | null) {
    super();
  }

  /** Built from the environment: STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, STRIPE_WEBHOOK_SECRET. */
  static fromEnv(): StripePaymentAdapter {
    const key = process.env.STRIPE_SECRET_KEY || '';
    if (!/^(sk|rk)_(test|live)_/.test(key)) throw new Error('STRIPE_SECRET_KEY must be a Stripe secret key (sk_test_... or sk_live_...).');
    const production = process.env.NODE_ENV === 'production';
    if (production && key.includes('_test_') && process.env.ALLOW_STRIPE_TEST_KEYS_IN_PRODUCTION !== 'true') {
      throw new Error('A Stripe TEST key is set in production. Use the live key (sk_live_...), or set ALLOW_STRIPE_TEST_KEYS_IN_PRODUCTION=true to try the live site with test cards.');
    }
    const pk = process.env.STRIPE_PUBLISHABLE_KEY || null;
    if (pk && !/^pk_(test|live)_/.test(pk)) throw new Error('STRIPE_PUBLISHABLE_KEY must be a Stripe publishable key (pk_test_... or pk_live_...).');
    if (pk && key.includes('_test_') !== pk.includes('_test_')) throw new Error('STRIPE_SECRET_KEY and STRIPE_PUBLISHABLE_KEY must both be test keys or both be live keys.');
    const secret = process.env.STRIPE_WEBHOOK_SECRET || undefined;
    if (production && !secret) throw new Error('STRIPE_WEBHOOK_SECRET is required in production: without it no payment can be confirmed.');
    return new StripePaymentAdapter(new StripeCtor(key, { maxNetworkRetries: 2, timeout: 20_000, appInfo: { name: 'Comfort Chauffeurs' } }), secret, pk);
  }

  async createPaymentIntent(amountPence: number, currency: string, metadata: Record<string, any> = {}, idempotencyKey?: string): Promise<PaymentIntentResult> {
    const pi = await this.stripe.paymentIntents.create(
      {
        amount: amountPence,
        currency: currency.toLowerCase(),
        // Cards (Visa, Mastercard, debit) and wallets such as Apple Pay and Google Pay, as switched on in the Stripe dashboard.
        automatic_payment_methods: { enabled: true },
        description: metadata.reference ? `Comfort Chauffeurs booking ${metadata.reference}` : 'Comfort Chauffeurs',
        metadata: stringMeta(metadata)
      },
      idempotencyKey ? { idempotencyKey: idempotencyKey.slice(0, 200) } : undefined
    );
    if (!pi.client_secret) throw new Error('Stripe did not return a client secret for the payment.');
    const status = pi.status === 'succeeded' ? 'succeeded' : pi.status === 'requires_confirmation' ? 'requires_confirmation' : 'requires_payment_method';
    return { externalReference: pi.id, clientSecret: pi.client_secret, status };
  }

  verifyWebhookSignature(rawPayload: string | Buffer, signatureHeader: string): boolean {
    if (!this.webhookSecret || !signatureHeader) return false;
    try {
      this.stripe.webhooks.constructEvent(rawPayload, signatureHeader, this.webhookSecret, 300);
      return true;
    } catch {
      return false;
    }
  }

  async executeRefund(transactionReference: string, amountPence: number, reason: string): Promise<RefundResult> {
    // The payment transaction reference is "txn_<payment intent id>".
    const paymentIntent = transactionReference.replace(/^txn_/, '');
    try {
      const r = await this.stripe.refunds.create({ payment_intent: paymentIntent, amount: amountPence, reason: 'requested_by_customer', metadata: stringMeta({ note: reason }) });
      const status: RefundResult['status'] = r.status === 'succeeded' ? 'succeeded' : r.status === 'pending' || r.status === 'requires_action' ? 'pending' : 'failed';
      return { externalRefundId: r.id, status };
    } catch (e: any) {
      this.logger.warn(`Stripe refund failed for ${paymentIntent}: ${e?.message || e}`);
      return { externalRefundId: `re_failed_${crypto.randomBytes(8).toString('hex')}`, status: 'failed' };
    }
  }

  /** Supplier payouts are made by bank transfer and recorded by the office; Stripe is only used to take customers' card payments. */
  async executePayout(): Promise<PayoutResult> {
    return { externalPayoutId: `manual_${crypto.randomBytes(12).toString('hex')}`, status: 'submitted' };
  }

  async createConnectAccount(email: string | null, metadata: Record<string, any>): Promise<string> {
    const a = await this.stripe.accounts.create({
      type: 'express',
      country: 'GB',
      email: email || undefined,
      capabilities: { transfers: { requested: true } },
      business_type: 'individual',
      metadata: stringMeta(metadata)
    });
    return a.id;
  }

  async createOnboardingLink(accountId: string, returnUrl: string, refreshUrl: string): Promise<string> {
    const l = await this.stripe.accountLinks.create({ account: accountId, type: 'account_onboarding', return_url: returnUrl, refresh_url: refreshUrl });
    return l.url;
  }

  async createDashboardLink(accountId: string): Promise<string> {
    const l = await this.stripe.accounts.createLoginLink(accountId);
    return l.url;
  }

  async getConnectStatus(accountId: string): Promise<ConnectStatus> {
    const a = await this.stripe.accounts.retrieve(accountId);
    return { accountId, payoutsEnabled: !!a.payouts_enabled, detailsSubmitted: !!a.details_submitted };
  }

  async createTransfer(accountId: string, amountPence: number, currency: string, idempotencyKey: string, metadata: Record<string, any> = {}): Promise<{ transferId: string }> {
    const t = await this.stripe.transfers.create(
      { amount: amountPence, currency: currency.toLowerCase(), destination: accountId, metadata: stringMeta(metadata) },
      { idempotencyKey: idempotencyKey.slice(0, 200) }
    );
    return { transferId: t.id };
  }

  async cardDetails(paymentIntentObject: any): Promise<CardDetails | null> {
    const charge = paymentIntentObject?.latest_charge;
    if (!charge) return null;
    try {
      const c = typeof charge === 'string' ? await this.stripe.charges.retrieve(charge) : charge;
      const card = c?.payment_method_details?.card;
      return card ? { brand: card.brand || null, last4: card.last4 || null } : { brand: null, last4: null };
    } catch (e: any) {
      this.logger.warn(`Could not read the card details from Stripe: ${e?.message || e}`);
      return null;
    }
  }
}
