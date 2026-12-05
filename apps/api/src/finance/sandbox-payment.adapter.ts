import * as crypto from 'crypto';
import { CardDetails, ConnectStatus, PaymentAdapter, PaymentIntentResult, PayoutResult, RefundResult } from './payment-adapter';

export type { PaymentIntentResult, PayoutResult, RefundResult };

/** Pretends to take payments, for development and tests. Never runs in production. */
export class SandboxPaymentAdapter extends PaymentAdapter {
  readonly provider = 'sandbox' as const;
  readonly publishableKey = null;

  private static readonly TOLERANCE_SECONDS = 300;

  constructor() {
    super();
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'The sandbox payment provider must not run in production. Set STRIPE_SECRET_KEY (and STRIPE_PUBLISHABLE_KEY, STRIPE_WEBHOOK_SECRET) to take real card payments.'
      );
    }
  }

  /** No default: an unset secret means every webhook is rejected. */
  private get webhookSecret(): string | undefined {
    return process.env.STRIPE_WEBHOOK_SECRET || undefined;
  }

  async createPaymentIntent(amountPence: number, currency: string, metadata: Record<string, any> = {}): Promise<PaymentIntentResult> {
    const randomSuffix = crypto.randomBytes(12).toString('hex');
    const externalReference = `pi_test_${randomSuffix}`;
    const clientSecret = `${externalReference}_secret_${crypto.randomBytes(8).toString('hex')}`;

    return {
      externalReference,
      clientSecret,
      status: 'requires_confirmation'
    };
  }

  /** Stripe-style header `t=<unix>,v1=<hex hmac-sha256 of "t.rawBody">`. */
  verifyWebhookSignature(rawPayload: string | Buffer, signatureHeader: string): boolean {
    const secret = this.webhookSecret;
    if (!secret || !signatureHeader) {
      return false;
    }

    try {
      const parts = signatureHeader.split(',');
      const timestamp = parts.find((p) => p.startsWith('t='))?.split('=')[1];
      const expectedSig = parts.find((p) => p.startsWith('v1='))?.split('=')[1];
      if (!timestamp || !expectedSig) {
        return false;
      }

      const age = Math.abs(Date.now() / 1000 - Number(timestamp));
      if (!Number.isFinite(age) || age > SandboxPaymentAdapter.TOLERANCE_SECONDS) {
        return false;
      }

      const payloadString = typeof rawPayload === 'string' ? rawPayload : rawPayload.toString('utf8');
      const computedSig = crypto
        .createHmac('sha256', secret)
        .update(`${timestamp}.${payloadString}`)
        .digest('hex');

      const a = Buffer.from(computedSig);
      const b = Buffer.from(expectedSig);
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  }

  async executeRefund(transactionReference: string, amountPence: number, reason: string): Promise<RefundResult> {
    const externalRefundId = `re_test_${crypto.randomBytes(12).toString('hex')}`;
    // The sandbox can pretend the provider declined or is still working, so those paths can be tested.
    if (/\[sandbox:fail\]/.test(reason || '')) return { externalRefundId, status: 'failed' };
    if (/\[sandbox:pending\]/.test(reason || '')) return { externalRefundId, status: 'pending' };
    return {
      externalRefundId,
      status: 'succeeded'
    };
  }

  async cardDetails(): Promise<CardDetails | null> {
    return { brand: 'visa', last4: '4242' };
  }

  /** Sandbox accounts finish onboarding as soon as the link is opened (the link just carries the account id back). */
  private static readonly onboarded = new Set<string>();

  async createConnectAccount(): Promise<string> { return `acct_test_${crypto.randomBytes(8).toString('hex')}`; }

  async createOnboardingLink(accountId: string, returnUrl: string): Promise<string> {
    SandboxPaymentAdapter.onboarded.add(accountId);
    return `${returnUrl}${returnUrl.includes('?') ? '&' : '?'}sandbox_account=${accountId}`;
  }

  async createDashboardLink(accountId: string): Promise<string> { return `https://dashboard.stripe.com/test/express/${accountId}`; }

  async getConnectStatus(accountId: string): Promise<ConnectStatus> {
    const done = SandboxPaymentAdapter.onboarded.has(accountId) || /_ready/.test(accountId);
    return { accountId, payoutsEnabled: done, detailsSubmitted: done };
  }

  async createTransfer(accountId: string, amountPence: number, currency: string, idempotencyKey: string, metadata: Record<string, any> = {}): Promise<{ transferId: string }> {
    if (/_fail$/.test(accountId) || metadata.sandboxFail) throw new Error('The sandbox declined the transfer.');
    return { transferId: `tr_test_${crypto.createHash('sha1').update(idempotencyKey).digest('hex').slice(0, 20)}` };
  }

  async executePayout(providerId: string, amountPence: number, currency: string): Promise<PayoutResult> {
    const externalPayoutId = `po_test_${crypto.randomBytes(12).toString('hex')}`;
    return {
      externalPayoutId,
      status: 'submitted'
    };
  }
}
