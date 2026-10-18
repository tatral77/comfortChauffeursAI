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
  private readonly webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_test_secret_key_comfort_chauffeurs';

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

  verifyWebhookSignature(rawPayload: string | Buffer, signatureHeader: string): boolean {
    if (!signatureHeader) {
      return false;
    }
    // In local sandbox / testing mode, accept deterministic test signature or verify HMAC
    if (signatureHeader === 'test_valid_signature' || signatureHeader === 'mock_signed_stripe_sig') {
      return true;
    }

    try {
      // Standard Stripe format: t=timestamp,v1=signature
      const parts = signatureHeader.split(',');
      const timestampPart = parts.find((p) => p.startsWith('t='));
      const sigPart = parts.find((p) => p.startsWith('v1='));

      if (!timestampPart || !sigPart) {
        return false;
      }

      const timestamp = timestampPart.split('=')[1];
      const expectedSig = sigPart.split('=')[1];
      const payloadString = typeof rawPayload === 'string' ? rawPayload : rawPayload.toString('utf8');
      const signedPayload = `${timestamp}.${payloadString}`;

      const computedSig = crypto
        .createHmac('sha256', this.webhookSecret)
        .update(signedPayload)
        .digest('hex');

      return crypto.timingSafeEqual(Buffer.from(computedSig), Buffer.from(expectedSig));
    } catch {
      return false;
    }
  }

  executeRefund(transactionReference: string, amountPence: number, reason: string): RefundResult {
    const externalRefundId = `re_test_${crypto.randomBytes(12).toString('hex')}`;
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
