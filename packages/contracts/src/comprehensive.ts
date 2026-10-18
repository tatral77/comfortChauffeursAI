export type EventType =
  | 'corporate_event'
  | 'wedding'
  | 'private_tour'
  | 'vip_delegation'
  | 'diplomatic'
  | 'sports_arts';

export type ComprehensiveJobType = 'transfer' | 'standby' | 'disposal' | 'tour_day';

export type ContinuityType = 'vehicle_and_chauffeur' | 'vehicle_only' | 'chauffeur_only';

export type LegType = 'transit' | 'standby' | 'scheduled_stop';

export interface EventDetailsDto {
  eventName: string;
  eventType: EventType;
  organiserName: string;
  organiserEmail: string;
  organiserPhone: string;
  billingParty?: string;
  startDate: string;
  endDate: string;
  planningPassengerTotal: number;
  specialInstructions?: string;
  onsiteCoordinatorName?: string;
  onsiteCoordinatorPhone?: string;
}

export interface OrderedStopDto {
  stopSequence: number;
  stopAddress: string;
  expectedArrival?: string;
  expectedDeparture?: string;
  waitingTimeMinutes?: number;
  stopPurpose?: string;
  notes?: string;
}

export interface LegLoadDto {
  groupIdentifier: string;
  passengerCount: number;
  luggageCount?: number;
  contactName?: string;
  contactPhone?: string;
}

export interface JourneyLegDto {
  legSequence: number;
  legTitle: string;
  legType: LegType;
  pickupAddress: string;
  pickupAt: string;
  dropoffAddress: string;
  dropoffAt: string;
  passengerCount: number;
  notes?: string;
  stops?: OrderedStopDto[];
  loads?: LegLoadDto[];
}

export interface ContinuityGroupDto {
  groupName: string;
  requiredContinuityType: ContinuityType;
  notes?: string;
}

export interface ComprehensiveJobDto {
  jobSequence: number;
  dayNumber: number;
  jobType: ComprehensiveJobType;
  vehicleSlug: string;
  serviceType: string;
  pickupAddress: string;
  pickupAt: string;
  dropoffAddress: string;
  dropoffAt: string;
  passengers: number;
  largeSuitcases: number;
  cabinBags: number;
  leadPassengerName?: string;
  leadPassengerPhone?: string;
  specialEquipment?: string[];
  standbyDurationHours?: number;
  continuityGroupName?: string;
  flightNumber?: string;
  airline?: string;
  notes?: string;
  legs?: JourneyLegDto[];
}

export interface CreateComprehensiveBookingDto {
  eventDetails: EventDetailsDto;
  continuityGroups?: ContinuityGroupDto[];
  jobs: ComprehensiveJobDto[];
  termsAccepted: boolean;
}

export interface ComprehensiveBookingResponseDto {
  bookingId: string;
  reference: string;
  itineraryVersion: number;
  totalJobs: number;
  status: string;
  message: string;
}

export interface SaveComprehensiveDraftDto {
  stepCompleted: number;
  draftPayload: Record<string, any>;
  guestRecoveryToken?: string;
}

export interface ComprehensiveDraftResponseDto {
  draftId: string;
  stepCompleted: number;
  guestRecoveryToken?: string;
  tokenExpiresAt?: string;
  updatedAt: string;
}

export interface ItineraryItemDto {
  id?: string;
  jobId?: string;
  itemType: string;
  description: string;
  quantity: number;
  unitPricePence: number;
  totalPricePence: number;
  allocatedDiscountPence?: number;
  finalPricePence?: number;
}

export interface CreateItineraryQuoteDto {
  revisionNumber?: number;
  items: ItineraryItemDto[];
  discountPence?: number;
  taxPence?: number;
  termsSnapshot?: Record<string, any>;
}

export interface ItineraryRevisionDto {
  id: string;
  bookingId: string;
  revisionNumber: number;
  status: string;
  totalNetPence: number;
  discountPence: number;
  taxPence: number;
  totalGrossPence: number;
  termsSnapshot: Record<string, any>;
  items: ItineraryItemDto[];
  issuedAt?: string;
  acceptedAt?: string;
  createdAt: string;
}

export interface AcceptItineraryRevisionDto {
  expectedRevisionNumber: number;
}

export interface SubmitVariationRequestDto {
  baseRevisionId: string;
  customerReason: string;
  diffSummary: {
    addedJobs?: any[];
    removedJobIds?: string[];
    timingChanges?: any[];
    capacityChanges?: any[];
    priceImpactPence?: number;
  };
}

export interface PartialCancellationDto {
  cancelledJobIds: string[];
  reason: string;
  cancellationFeePence?: number;
}

export interface PartialCancellationResponseDto {
  bookingId: string;
  cancelledJobIds: string[];
  originalTotalPence: number;
  cancellationFeePence: number;
  refundCreditPence: number;
  revisedTotalPence: number;
  parentStatus: string;
}
