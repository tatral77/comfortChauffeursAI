/**
 * The payment provider behind the finance code. Today there are two: Stripe (real cards) and a sandbox that only pretends, for
 * development and tests. Which one runs is decided by configuration (see finance.module.ts): Stripe when STRIPE_SECRET_KEY is set.
 * The rest of the system only talks to this interface, so a provider can be replaced without touching bookings, links or refunds.
 */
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

/** What the provider tells us about the card that paid, when it is known. */
export interface CardDetails {
  brand: string | null;
  last4: string | null;
}

export interface ConnectStatus {
  accountId: string;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
}

export abstract class PaymentAdapter {
  abstract readonly provider: 'sandbox' | 'stripe' | 'disabled';
  /** The key the browser needs to show the card form (safe to publish). Null for the sandbox. */
  abstract readonly publishableKey: string | null;

  /** Starts a payment for an amount in pence. The idempotency key makes a repeat of the same request return the same payment. */
  abstract createPaymentIntent(amountPence: number, currency: string, metadata?: Record<string, any>, idempotencyKey?: string): Promise<PaymentIntentResult>;

  /** True only when the signature proves the event came from the provider and is recent. */
  abstract verifyWebhookSignature(rawPayload: string | Buffer, signatureHeader: string): boolean;

  /** Refunds (part of) a captured payment. transactionReference is the one stored with the payment transaction. */
  abstract executeRefund(transactionReference: string, amountPence: number, reason: string): Promise<RefundResult>;

  abstract executePayout(providerId: string, amountPence: number, currency: string): Promise<PayoutResult>;

  /** Creates the chauffeur's connected (payout) account at the provider and returns its id. */
  abstract createConnectAccount(email: string | null, metadata: Record<string, any>): Promise<string>;
  /** A short-lived link where the chauffeur enters identity and bank details with the provider (never with us). */
  abstract createOnboardingLink(accountId: string, returnUrl: string, refreshUrl: string): Promise<string>;
  /** A one-time link to the provider's own dashboard where the chauffeur manages bank and identity details. */
  abstract createDashboardLink(accountId: string): Promise<string>;
  abstract getConnectStatus(accountId: string): Promise<ConnectStatus>;
  /** Moves money from the platform balance to a connected account. The idempotency key stops a retry paying twice. */
  abstract createTransfer(accountId: string, amountPence: number, currency: string, idempotencyKey: string, metadata?: Record<string, any>): Promise<{ transferId: string }>;

  /** Brand and last four digits of the card behind a succeeded payment, when the provider can say. */
  abstract cardDetails(paymentIntentObject: any): Promise<CardDetails | null>;
}
