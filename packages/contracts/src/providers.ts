export type ProviderType = 'independent_chauffeur' | 'company';
export type ProviderStatus = 'applicant' | 'active' | 'suspended' | 'inactive';
export type ProviderMembershipRole = 'coordinator' | 'driver' | 'finance';
export type ProviderMembershipStatus = 'active' | 'suspended' | 'revoked';

export type ApplicationStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'information_required'
  | 'resubmitted'
  | 'approved'
  | 'rejected';

export type ComplianceDocumentType =
  | 'tfl_operator_licence'
  | 'phv_driver_licence'
  | 'dvla_licence'
  | 'hire_and_reward_insurance'
  | 'mot_certificate'
  | 'v5c_logbook'
  | 'public_liability_insurance'
  | 'dbs_certificate';

export type DocumentStatus =
  | 'quarantined'
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'expired';

export type OfferStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'withdrawn'
  | 'expired';

export type InvoiceStatus =
  | 'draft'
  | 'pending_review'
  | 'approved'
  | 'on_hold'
  | 'settled'
  | 'disputed';

export type PayableStatus =
  | 'pending_review'
  | 'approved'
  | 'on_hold'
  | 'settled';

export type DisputeStatus =
  | 'open'
  | 'under_investigation'
  | 'resolved'
  | 'closed';

export interface ProviderBankDetails {
  accountName: string;
  bankName: string;
  sortCode: string;
  accountNumberMasked: string;
  lastVerifiedAt?: string;
}

export interface Provider {
  id: string;
  type: ProviderType;
  businessName: string;
  tradingName?: string;
  companyNumber?: string;
  vatNumber?: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  postcode: string;
  tflOperatorLicenceNumber?: string;
  tflOperatorLicenceExpiry?: string;
  status: ProviderStatus;
  bankDetails?: ProviderBankDetails;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderMembership {
  id: string;
  providerId: string;
  userId: string;
  role: ProviderMembershipRole;
  status: ProviderMembershipStatus;
  chauffeurId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerApplication {
  id: string;
  userId: string;
  providerId?: string;
  applicantType: ProviderType;
  status: ApplicationStatus;
  formData: {
    businessName?: string;
    tradingName?: string;
    companyNumber?: string;
    vatNumber?: string;
    contactName?: string;
    contactEmail?: string;
    contactPhone?: string;
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    postcode?: string;
    serviceAreas?: string[];
    experienceYears?: number;
    fleetSize?: number;
    capabilities?: string[];
    tflOperatorLicenceNumber?: string;
    tflOperatorLicenceExpiry?: string;
    phvDriverLicenceNumber?: string;
    phvDriverLicenceExpiry?: string;
    vehicles?: Array<{
      registration: string;
      make: string;
      model: string;
      year: number;
    }>;
  };
  informationRequestNotes?: string;
  rejectionReason?: string;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationReview {
  id: string;
  applicationId: string;
  reviewerId: string;
  previousStatus: ApplicationStatus;
  newStatus: ApplicationStatus;
  decisionNotes?: string;
  createdAt: string;
}

export interface ComplianceDocument {
  id: string;
  providerId?: string;
  chauffeurId?: string;
  vehicleId?: string;
  documentType: ComplianceDocumentType;
  documentName: string;
  fileUrl: string;
  fileSizeBytes: number;
  mimeType: string;
  status: DocumentStatus;
  expiryDate?: string;
  rejectionReason?: string;
  uploadedBy: string;
  verifiedBy?: string;
  verifiedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentReview {
  id: string;
  documentId: string;
  reviewerId: string;
  action: 'approved' | 'rejected' | 'flagged';
  notes?: string;
  createdAt: string;
}

export interface SupplierOffer {
  id: string;
  jobId: string;
  providerId: string;
  supplierFeePence: number;
  currency: string;
  status: OfferStatus;
  declineReason?: string;
  expiresAt: string;
  acceptedAt?: string;
  acceptedBy?: string;
  termsSnapshot: {
    serviceType: string;
    pickupAddress: string;
    dropoffAddress: string;
    pickupAt: string;
    requestedDropoffAt: string;
    passengers: number;
    vehicleCategory?: string;
    vehicleName?: string;
    hourlyHours?: number;
    specialInstructions?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface SupplierInvoice {
  id: string;
  invoiceNumber: string;
  providerId: string;
  totalAmountPence: number;
  currency: string;
  status: InvoiceStatus;
  completionEvidenceUrl?: string;
  notes?: string;
  submittedAt: string;
  approvedAt?: string;
  approvedBy?: string;
  lines?: InvoiceLine[];
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceLine {
  id: string;
  invoiceId: string;
  jobId?: string;
  description: string;
  lineType: 'job_fee' | 'parking' | 'toll' | 'waiting_time' | 'adjustment';
  amountPence: number;
  createdAt: string;
}

export interface PayableAllocation {
  id: string;
  providerId: string;
  jobId: string;
  invoiceId?: string;
  amountPence: number;
  status: PayableStatus;
  holdReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Dispute {
  id: string;
  payableId?: string;
  jobId?: string;
  providerId: string;
  raisedBy: string;
  reason: string;
  status: DisputeStatus;
  resolutionNotes?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SettlementBatch {
  id: string;
  batchReference: string;
  totalAmountPence: number;
  currency: string;
  status: 'draft' | 'ready' | 'recorded_manually';
  manualSettlementNotes?: string;
  recordedBy?: string;
  recordedAt?: string;
  createdAt: string;
}
