import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsArray,
  IsIn,
  IsInt,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min
} from 'class-validator';

export class ApplyPartnerDto {
  @IsString()
  @IsNotEmpty()
  applicantType!: 'independent_chauffeur' | 'company';

  @IsOptional()
  @IsString()
  businessName?: string;

  @IsOptional()
  @IsString()
  tradingName?: string;

  @IsOptional()
  @IsString()
  companyNumber?: string;

  @IsOptional()
  @IsString()
  vatNumber?: string;

  @IsString()
  @IsNotEmpty()
  contactName!: string;

  @IsString()
  @IsNotEmpty()
  contactEmail!: string;

  @IsString()
  @IsNotEmpty()
  contactPhone!: string;

  @IsString()
  @IsNotEmpty()
  addressLine1!: string;

  @IsOptional()
  @IsString()
  addressLine2?: string;

  @IsString()
  @IsNotEmpty()
  city!: string;

  @IsString()
  @IsNotEmpty()
  postcode!: string;

  @IsOptional()
  @IsArray()
  serviceAreas?: string[];

  @IsOptional()
  @IsNumber()
  experienceYears?: number;

  @IsOptional()
  @IsNumber()
  fleetSize?: number;

  @IsOptional()
  @IsArray()
  capabilities?: string[];

  @IsOptional()
  @IsString()
  tflOperatorLicenceNumber?: string;

  @IsOptional()
  @IsString()
  tflOperatorLicenceExpiry?: string;

  @IsOptional()
  @IsString()
  phvDriverLicenceNumber?: string;

  @IsOptional()
  @IsString()
  phvDriverLicenceExpiry?: string;

  @IsOptional()
  @IsArray()
  vehicles?: Array<{
    registration: string;
    make: string;
    model: string;
    year: number;
  }>;

  @IsOptional()
  @IsBoolean()
  isDraft?: boolean;
}

export class ReviewApplicationDto {
  @IsString()
  @IsNotEmpty()
  action!: 'approve' | 'reject' | 'request_information';

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  rejectionReason?: string;
}

export const DOCUMENT_TYPES = [
  'tfl_operator_licence',
  'phv_driver_licence',
  'dvla_licence',
  'hire_and_reward_insurance',
  'mot_certificate',
  'v5c_logbook',
  'phv_vehicle_licence',
  'public_liability_insurance',
  'dbs_certificate',
  'change_proof'
] as const;

/** Step 1 of a secure upload: metadata only. The file itself is sent to the returned upload path. */
export class InitiateDocumentUploadDto {
  @IsIn(DOCUMENT_TYPES as unknown as string[])
  documentType!: (typeof DOCUMENT_TYPES)[number];

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  documentName!: string;

  @IsIn(['application/pdf', 'image/jpeg', 'image/png'])
  mimeType!: 'application/pdf' | 'image/jpeg' | 'image/png';

  @IsInt()
  @Min(8)
  @Max(10 * 1024 * 1024)
  sizeBytes!: number;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'expiryDate must be YYYY-MM-DD' })
  expiryDate?: string;

  @IsOptional()
  @IsUUID()
  chauffeurId?: string;

  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  @IsOptional()
  @IsUUID()
  applicationId?: string;
}

export class ReviewDocumentDto {
  @IsString()
  @IsNotEmpty()
  action!: 'approved' | 'rejected' | 'flagged';

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateOfferDto {
  @IsArray()
  @IsNotEmpty()
  providerIds!: string[];

  @IsNumber()
  @IsNotEmpty()
  supplierFeePence!: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsNumber()
  expiresInMinutes?: number;

  @IsOptional()
  termsSnapshot?: Record<string, any>;
}

export class DeclineOfferDto {
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class AllocateResourcesDto {
  @IsString()
  @IsNotEmpty()
  chauffeurId!: string;

  @IsString()
  @IsNotEmpty()
  vehicleId!: string;
}

export class SubstituteResourcesDto {
  @IsString()
  @IsNotEmpty()
  newChauffeurId!: string;

  @IsString()
  @IsNotEmpty()
  newVehicleId!: string;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class SubmitInvoiceDto {
  @IsString()
  @IsNotEmpty()
  invoiceNumber!: string;

  @IsNumber()
  @IsNotEmpty()
  totalAmountPence!: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  completionEvidenceUrl?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray()
  @IsNotEmpty()
  lines!: Array<{
    jobId?: string;
    description: string;
    lineType: 'job_fee' | 'parking' | 'toll' | 'waiting_time' | 'adjustment';
    amountPence: number;
  }>;
}

export class ReviewPayableDto {
  @IsString()
  @IsNotEmpty()
  action!: 'approve' | 'hold';

  @IsOptional()
  @IsString()
  holdReason?: string;
}

export class RecordSettlementDto {
  @IsString()
  @IsNotEmpty()
  batchReference!: string;

  @IsArray()
  @IsNotEmpty()
  payableIds!: string[];

  @IsOptional()
  @IsString()
  currency?: string;

  @IsString()
  @IsNotEmpty()
  manualSettlementNotes!: string;
}

export class UpdateBankDetailsDto {
  @IsString()
  @IsNotEmpty()
  accountName!: string;

  @IsString()
  @IsNotEmpty()
  bankName!: string;

  @IsString()
  @IsNotEmpty()
  sortCode!: string;

  @IsString()
  @IsNotEmpty()
  accountNumber!: string;
}
