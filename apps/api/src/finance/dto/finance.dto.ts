import {
  IsString,
  IsNumber,
  IsOptional,
  IsEnum,
  IsArray,
  IsUUID,
  Min,
  Max,
  IsBoolean
} from 'class-validator';

export class PricingCalculationDto {
  @IsString()
  serviceType: string;

  @IsString()
  vehicleCategory: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  estimatedMiles?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  durationHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  stopCount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  waitingHours?: number;

  @IsOptional()
  @IsBoolean()
  isAirportPickup?: boolean;

  @IsOptional()
  @IsBoolean()
  isNightService?: boolean;
}

export class CreatePaymentIntentDto {
  @IsUUID()
  bookingId: string;

  @IsOptional()
  @IsUUID()
  revisionId?: string;

  @IsOptional()
  @IsEnum(['full', 'deposit', 'balance'])
  paymentType?: 'full' | 'deposit' | 'balance';

  @IsOptional()
  @IsEnum(['card', 'deposit', 'balance', 'account'])
  paymentMethod?: 'card' | 'deposit' | 'balance' | 'account';

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsOptional()
  @IsString()
  returnUrl?: string;
}

export class ProcessWebhookDto {
  @IsString()
  eventId: string;

  @IsString()
  eventType: string;

  @IsOptional()
  payload?: any;
}

export class CreateInvoiceDto {
  @IsUUID()
  bookingId: string;

  @IsOptional()
  @IsUUID()
  revisionId?: string;

  @IsOptional()
  @IsString()
  billingName?: string;

  @IsOptional()
  @IsString()
  billingEmail?: string;

  @IsOptional()
  @IsString()
  billingAddress?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  dueInDays?: number;
}

export class CreateCreditNoteDto {
  @IsUUID()
  invoiceId: string;

  @IsNumber()
  @Min(1)
  amountPence: number;

  @IsString()
  reason: string;
}

export class RequestRefundDto {
  @IsUUID()
  bookingId: string;

  @IsUUID()
  transactionId: string;

  @IsNumber()
  @Min(1)
  amountPence: number;

  @IsString()
  reason: string;
}

export class CreateSettlementBatchDto {
  @IsOptional()
  @IsString()
  batchReference?: string;

  @IsArray()
  @IsUUID('4', { each: true })
  payableIds: string[];

  @IsOptional()
  @IsString()
  paymentMethod?: string;

  @IsOptional()
  @IsString()
  manualSettlementNotes?: string;
}

export class ExecutePayoutDto {
  @IsUUID()
  batchId: string;

  @IsOptional()
  @IsString()
  payoutMethod?: string;
}

export class FinancialExportQueryDto {
  @IsEnum(['invoices', 'payments', 'settlements', 'payables'])
  entity: 'invoices' | 'payments' | 'settlements' | 'payables';

  @IsOptional()
  @IsEnum(['csv', 'json'])
  format?: 'csv' | 'json';

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;
}
