import { ServiceUnavailableException } from '@nestjs/common';
import { CardDetails, ConnectStatus, PaymentAdapter, PaymentIntentResult, PayoutResult, RefundResult } from './payment-adapter';

/**
 * Used when PAYMENTS_DISABLED=true: the system runs without a payment provider (no Stripe keys yet). Bookings, quotes and cash/later
 * payment choices work; anything that would take or return card money says so instead of pretending.
 */
export class DisabledPaymentAdapter extends PaymentAdapter {
  readonly provider = 'disabled' as const;
  readonly publishableKey = null;

  private unavailable(): never {
    throw new ServiceUnavailableException('Card payments are not available yet. Please pay by cash or bank transfer, or contact us.');
  }

  async createPaymentIntent(): Promise<PaymentIntentResult> { return this.unavailable(); }
  verifyWebhookSignature(): boolean { return false; }
  async executeRefund(): Promise<RefundResult> { return this.unavailable(); }
  async executePayout(): Promise<PayoutResult> { return this.unavailable(); }
  async createConnectAccount(): Promise<string> { return this.unavailable(); }
  async createOnboardingLink(): Promise<string> { return this.unavailable(); }
  async createDashboardLink(): Promise<string> { return this.unavailable(); }
  async getConnectStatus(): Promise<ConnectStatus> { return this.unavailable(); }
  async createTransfer(): Promise<{ transferId: string }> { return this.unavailable(); }
  async cardDetails(): Promise<CardDetails | null> { return null; }
}
