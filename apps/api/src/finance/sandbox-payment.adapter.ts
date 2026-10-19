import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';

export interface PaymentIntentResult {
  externalReference: string;
  clientSecret: string;
  status: 'requires_payment_method' | 'requires_confirmation' | 'succeeded';
}

export interface RefundResult {
  externalRefundId: string;
  status: 'succeeded' | 'pending' | 'failed';
}

export interface PayoutResult {
  externalPayoutId: string;
  status: 'submitted' | 'settled' | 'failed';
}

@Injectable()
export class SandboxPaymentAdapter {
  private static readonly TOLERANCE_SECONDS = 300;

  constructor() {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'SandboxPaymentAdapter must not run in production. Configure a real payment provider adapter.'
      );
    }
  }

  /** No default: an unset secret means every webhook is rejected. */
  private get webhookSecret(): string | undefined {
    return process.env.STRIPE_WEBHOOK_SECRET || undefined;
  }

  createPaymentIntent(amountPence: number, currency: string, metadata: Record<string, any> = {}): PaymentIntentResult {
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

  executeRefund(transactionReference: string, amountPence: number, reason: string): RefundResult {
    const externalRefundId = `re_test_${crypto.randomBytes(12).toString('hex')}`;
    // The sandbox can pretend the provider declined or is still working, so those paths can be tested.
    if (/\[sandbox:fail\]/.test(reason || '')) return { externalRefundId, status: 'failed' };
    if (/\[sandbox:pending\]/.test(reason || '')) return { externalRefundId, status: 'pending' };
    return {
      externalRefundId,
      status: 'succeeded'
    };
  }

  executePayout(providerId: string, amountPence: number, currency: string): PayoutResult {
    const externalPayoutId = `po_test_${crypto.randomBytes(12).toString('hex')}`;
    return {
      externalPayoutId,
      status: 'submitted'
    };
  }
}
