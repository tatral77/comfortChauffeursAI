export interface PricingRule {
  id: string;
  versionCode: string;
  serviceType: string;
  vehicleCategory: string;
  baseFeePence: number;
  minimumHours: number;
  hourlyRatePence: number;
  perMilePence: number;
  perStopFeePence: number;
  waitingPerHourPence: number;
  airportPickupSurchargePence: number;
  nightSurchargePercent: number;
  isActive: boolean;
  effectiveFrom: string;
  effectiveTo?: string | null;
  rulesConfig?: Record<string, any>;
}

export interface PricingCalculationDto {
  serviceType: string;
  vehicleCategory: string;
  estimatedMiles?: number;
  durationHours?: number;
  stopCount?: number;
  waitingHours?: number;
  isAirportPickup?: boolean;
  isNightService?: boolean;
}

export interface PricingResultDto {
  ruleVersionCode: string;
  baseFeePence: number;
  mileageFeePence: number;
  durationFeePence: number;
  stopFeesPence: number;
  waitingFeePence: number;
  airportSurchargePence: number;
  nightSurchargePence: number;
  subtotalPence: number;
  estimatedTaxPence: number;
  totalPence: number;
  currency: string;
}

export type PaymentMethod = 'card' | 'deposit' | 'balance' | 'account';
export type PaymentType = 'full' | 'deposit' | 'balance';
export type PaymentStatus = 'unpaid' | 'part_paid' | 'paid' | 'part_refunded' | 'refunded' | 'disputed';

export interface CreatePaymentIntentDto {
  bookingId: string;
  revisionId?: string;
  paymentType?: PaymentType;
  paymentMethod?: PaymentMethod;
  idempotencyKey?: string;
  returnUrl?: string;
}

export interface PaymentIntentResponseDto {
  attemptId: string;
  bookingId: string;
  clientSecret: string;
  externalReference: string;
  amountPence: number;
  currency: string;
  paymentType: PaymentType;
  status: string;
  balanceDuePence: number;
  totalPaidPence: number;
}

export interface PaymentTransactionDto {
  id: string;
  attemptId: string;
  bookingId: string;
  transactionReference: string;
  amountPence: number;
  currency: string;
  status: string;
  cardBrand?: string;
  cardLast4?: string;
  capturedAt: string;
}

export interface PaymentAllocationDto {
  id: string;
  transactionId: string;
  bookingId: string;
  jobId?: string | null;
  allocatedAmountPence: number;
  allocationType: string;
  createdAt: string;
}

export interface InvoiceLineDto {
  id?: string;
  jobId?: string | null;
  itemType: string;
  description: string;
  quantity: number;
  unitPricePence: number;
  totalPricePence: number;
  taxRatePercent: number;
  taxAmountPence: number;
}

export interface CustomerInvoiceDto {
  id: string;
  invoiceNumber: string;
  bookingId: string;
  revisionId?: string | null;
  customerId?: string | null;
  billingName: string;
  billingEmail: string;
  billingAddress?: string | null;
  totalNetPence: number;
  discountPence: number;
  taxPence: number;
  totalGrossPence: number;
  paidAmountPence: number;
  currency: string;
  status: string;
  issuedAt: string;
  dueAt: string;
  paidAt?: string | null;
  pdfUrl?: string | null;
  lines?: InvoiceLineDto[];
}

export interface CreateInvoiceDto {
  bookingId: string;
  revisionId?: string;
  billingName?: string;
  billingEmail?: string;
  billingAddress?: string;
  dueInDays?: number;
}

export interface CreateCreditNoteDto {
  invoiceId: string;
  amountPence: number;
  reason: string;
}

export interface CreditNoteDto {
  id: string;
  creditNoteNumber: string;
  invoiceId: string;
  bookingId: string;
  amountPence: number;
  reason: string;
  status: string;
  issuedAt: string;
}

export interface RequestRefundDto {
  bookingId: string;
  transactionId: string;
  amountPence: number;
  reason: string;
}

export interface RefundDto {
  id: string;
  refundRequestId?: string | null;
  transactionId: string;
  bookingId: string;
  externalRefundId: string;
  amountPence: number;
  currency: string;
  status: string;
  processedAt: string;
}

export interface SettlementBatchDto {
  id: string;
  batchReference: string;
  totalAmountPence: number;
  currency: string;
  status: string;
  paymentMethod: string;
  manualSettlementNotes?: string | null;
  recordedBy?: string | null;
  recordedAt?: string | null;
  createdAt: string;
  itemCount?: number;
}

export interface CreateSettlementBatchDto {
  batchReference?: string;
  payableIds: string[];
  paymentMethod?: string;
  manualSettlementNotes?: string;
}

export interface FinancialReportsSummaryDto {
  conversionRatePercent: number;
  totalBookings: number;
  totalInvoicedPence: number;
  totalReceivedPence: number;
  totalRefundedPence: number;
  outstandingReceivablesPence: number;
  supplierLiabilitiesPence: number;
  supplierSettledPence: number;
  grossMarginPence: number;
  marginPercent: number;
  disputeCount: number;
}

export interface FinancialExportQueryDto {
  entity: 'invoices' | 'payments' | 'settlements' | 'payables';
  format?: 'csv' | 'json';
  startDate?: string;
  endDate?: string;
}
