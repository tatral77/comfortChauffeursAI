export type QuoteStatus =
  | 'draft'
  | 'issued'
  | 'accepted'
  | 'declined'
  | 'expired'
  | 'superseded';

export interface QuoteLineDto {
  id?: string;
  lineType: 'base_rate' | 'excess_hours' | 'airport_parking' | 'dropoff_fee' | 'extra_stop' | 'airport_service' | 'discount' | 'other';
  description: string;
  unitPricePence: number;
  quantity: number;
  totalPricePence: number;
  /** Airport services only. */
  serviceCode?: string | null;
  /** Staff only (never sent to the customer): what the company providing the service charges us, per unit, and who it is. */
  unitCostPence?: number | null;
  supplierName?: string | null;
  /** Staff only: customer price minus our cost for the whole line. */
  marginPence?: number | null;
}

export interface QuoteVersionDto {
  id: string;
  bookingId: string;
  versionNumber: number;
  status: QuoteStatus;
  currency: string;
  subtotalPence: number;
  vatPence: number;
  extrasPence: number;
  discountPence: number;
  totalPence: number;
  inclusions: string[];
  exclusions: string[];
  termsAndConditions?: string;
  itinerarySnapshot: Record<string, any>;
  lines: QuoteLineDto[];
  expiresAt?: string;
  issuedAt?: string;
  createdAt: string;
}

export interface CreateQuoteDraftDto {
  bookingId: string;
  currency?: string;
  lines: Array<{
    lineType: 'base_rate' | 'excess_hours' | 'airport_parking' | 'dropoff_fee' | 'extra_stop' | 'airport_service' | 'discount' | 'other';
    description: string;
    unitPricePence: number;
    quantity: number;
    serviceCode?: string;
    unitCostPence?: number;
    supplierName?: string;
  }>;
  vatPence?: number;
  discountPence?: number;
  inclusions?: string[];
  exclusions?: string[];
  termsAndConditions?: string;
  expiresInHours?: number;
}

export type CreateDraftQuoteDto = CreateQuoteDraftDto;

export interface AcceptQuoteDto {
  termsAccepted: boolean;
}
