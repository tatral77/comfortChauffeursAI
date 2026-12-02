import {
  IsString,
  IsNotEmpty,
  IsEmail,
  IsInt,
  Min,
  Max,
  IsOptional,
  IsBoolean,
  IsArray,
  ValidateNested,
  IsIn,
  IsNumber
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  EventType,
  ComprehensiveJobType,
  ContinuityType,
  LegType
} from '@comfort-chauffeurs/contracts';

export class EventDetailsDto {
  @IsString()
  @IsNotEmpty()
  eventName: string;

  @IsString()
  @IsIn([
    'corporate_event',
    'wedding',
    'private_tour',
    'vip_delegation',
    'diplomatic',
    'sports_arts'
  ])
  eventType: EventType;

  @IsString()
  @IsNotEmpty()
  organiserName: string;

  @IsEmail()
  organiserEmail: string;

  @IsString()
  @IsNotEmpty()
  organiserPhone: string;

  @IsOptional()
  @IsString()
  billingParty?: string;

  @IsString()
  @IsNotEmpty()
  startDate: string;

  @IsString()
  @IsNotEmpty()
  endDate: string;

  @IsInt()
  @Min(1)
  planningPassengerTotal: number;

  @IsOptional()
  @IsString()
  specialInstructions?: string;

  @IsOptional()
  @IsString()
  onsiteCoordinatorName?: string;

  @IsOptional()
  @IsString()
  onsiteCoordinatorPhone?: string;
}

export class OrderedStopDto {
  @IsInt()
  @Min(1)
  stopSequence: number;

  @IsString()
  @IsNotEmpty()
  stopAddress: string;

  @IsOptional()
  @IsString()
  expectedArrival?: string;

  @IsOptional()
  @IsString()
  expectedDeparture?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  waitingTimeMinutes?: number;

  @IsOptional()
  @IsString()
  stopPurpose?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class LegLoadDto {
  @IsString()
  @IsNotEmpty()
  groupIdentifier: string;

  @IsInt()
  @Min(1)
  passengerCount: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  luggageCount?: number;

  @IsOptional()
  @IsString()
  contactName?: string;

  @IsOptional()
  @IsString()
  contactPhone?: string;
}

export class JourneyLegDto {
  @IsInt()
  @Min(1)
  legSequence: number;

  @IsString()
  @IsNotEmpty()
  legTitle: string;

  @IsString()
  @IsIn(['transit', 'standby', 'scheduled_stop'])
  legType: LegType;

  @IsString()
  @IsNotEmpty()
  pickupAddress: string;

  @IsString()
  @IsNotEmpty()
  pickupAt: string;

  @IsString()
  @IsNotEmpty()
  dropoffAddress: string;

  @IsString()
  @IsNotEmpty()
  dropoffAt: string;

  @IsInt()
  @Min(1)
  passengerCount: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderedStopDto)
  stops?: OrderedStopDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LegLoadDto)
  loads?: LegLoadDto[];
}

export class ContinuityGroupDto {
  @IsString()
  @IsNotEmpty()
  groupName: string;

  @IsString()
  @IsIn(['vehicle_and_chauffeur', 'vehicle_only', 'chauffeur_only'])
  requiredContinuityType: ContinuityType;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ComprehensiveJobDto {
  @IsInt()
  @Min(1)
  jobSequence: number;

  @IsInt()
  @Min(1)
  dayNumber: number;

  @IsString()
  @IsIn(['transfer', 'standby', 'disposal', 'tour_day'])
  jobType: ComprehensiveJobType;

  @IsString()
  @IsNotEmpty()
  vehicleSlug: string;

  @IsString()
  @IsNotEmpty()
  serviceType: string;

  @IsString()
  @IsNotEmpty()
  pickupAddress: string;

  @IsString()
  @IsNotEmpty()
  pickupAt: string;

  @IsString()
  @IsNotEmpty()
  dropoffAddress: string;

  @IsString()
  @IsNotEmpty()
  dropoffAt: string;

  @IsInt()
  @Min(1)
  passengers: number;

  @IsInt()
  @Min(0)
  largeSuitcases: number;

  @IsInt()
  @Min(0)
  cabinBags: number;

  @IsOptional()
  @IsString()
  leadPassengerName?: string;

  @IsOptional()
  @IsString()
  leadPassengerPhone?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  specialEquipment?: string[];

  /** Child seats needed in this vehicle, 0 to 2. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2)
  childSeats?: number;

  @IsOptional()
  @IsNumber()
  standbyDurationHours?: number;

  @IsOptional()
  @IsString()
  continuityGroupName?: string;

  @IsOptional()
  @IsString()
  flightNumber?: string;

  @IsOptional()
  @IsString()
  airline?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JourneyLegDto)
  legs?: JourneyLegDto[];
}

export class CreateComprehensiveBookingDto {
  @ValidateNested()
  @Type(() => EventDetailsDto)
  eventDetails: EventDetailsDto;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ContinuityGroupDto)
  continuityGroups?: ContinuityGroupDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ComprehensiveJobDto)
  jobs: ComprehensiveJobDto[];

  @IsBoolean()
  termsAccepted: boolean;
}

export class SaveComprehensiveDraftDto {
  @IsInt()
  @Min(1)
  stepCompleted: number;

  @IsNotEmpty()
  draftPayload: Record<string, any>;

  @IsOptional()
  @IsString()
  guestRecoveryToken?: string;
}

export class ItineraryItemDto {
  @IsOptional()
  @IsString()
  jobId?: string;

  @IsString()
  @IsNotEmpty()
  itemType: string;

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsInt()
  @Min(0)
  unitPricePence: number;

  @IsInt()
  @Min(0)
  totalPricePence: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  allocatedDiscountPence?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  finalPricePence?: number;
}

export class CreateItineraryQuoteDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  revisionNumber?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItineraryItemDto)
  items: ItineraryItemDto[];

  @IsOptional()
  @IsInt()
  @Min(0)
  discountPence?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  taxPence?: number;

  @IsOptional()
  termsSnapshot?: Record<string, any>;
}

export class AcceptItineraryRevisionDto {
  @IsInt()
  @Min(1)
  expectedRevisionNumber: number;
}

export class SubmitVariationRequestDto {
  @IsString()
  @IsNotEmpty()
  baseRevisionId: string;

  @IsString()
  @IsNotEmpty()
  customerReason: string;

  @IsNotEmpty()
  diffSummary: {
    addedJobs?: any[];
    removedJobIds?: string[];
    timingChanges?: any[];
    capacityChanges?: any[];
    priceImpactPence?: number;
  };
}

export class PartialCancellationDto {
  @IsArray()
  @IsString({ each: true })
  cancelledJobIds: string[];

  @IsString()
  @IsNotEmpty()
  reason: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  cancellationFeePence?: number;
}

export class DecideVariationDto {
  @IsString()
  @IsIn(['approved', 'rejected'])
  decision: 'approved' | 'rejected';

  @IsString()
  @IsNotEmpty()
  notes: string;
}
