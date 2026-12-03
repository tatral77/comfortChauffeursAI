import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested
} from 'class-validator';
import { VEHICLE_FUEL_TYPES, VEHICLE_TRANSMISSIONS } from '@comfort-chauffeurs/contracts';
import { ID_PATTERN } from '../id.pipe';

class FeatureGroupDto {
  @IsString() @MaxLength(80) title!: string;

  @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(200, { each: true })
  items!: string[];
}

class AirportRatesDto {
  @IsInt() @Min(0) @Max(10_000_000) lhrPence!: number;
  @IsInt() @Min(0) @Max(10_000_000) gatwickPence!: number;
  @IsInt() @Min(0) @Max(10_000_000) stanstedPence!: number;
  @IsInt() @Min(0) @Max(10_000_000) lutonPence!: number;
}

class PriceScheduleDto {
  @IsInt() @Min(0) @Max(10_000_000) tenHourDayPence!: number;
  @IsInt() @Min(0) @Max(10_000_000) excessHourPence!: number;
  @IsInt() @Min(0) @Max(10_000_000) outsideLondonPerMilePence!: number;

  @IsObject()
  @ValidateNested()
  @Type(() => AirportRatesDto)
  airportTransfersToMayfair!: AirportRatesDto;
}

/** Every field of a website listing (what visitors see on /our-fleet and /our-fleet/<slug>). All optional so it serves create and update; create requires the core fields. */
export class VehicleListingDto {
  @IsOptional() @IsString() @MaxLength(100)
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, { message: 'slug may contain lower-case letters, numbers and single hyphens only' })
  slug?: string;

  @IsOptional() @IsString() @MaxLength(255) displayName?: string;
  @IsOptional() @IsString() @MaxLength(100) category?: string;
  @IsOptional() @IsString() @MaxLength(500) shortDescription?: string;
  @IsOptional() @IsString() @MaxLength(5000) fullDescription?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(200, { each: true })
  features?: string[];

  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(80, { each: true })
  bestFor?: string[];

  @IsOptional() @IsArray() @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => FeatureGroupDto)
  featureGroups?: FeatureGroupDto[];

  @IsOptional() @IsIn([...VEHICLE_FUEL_TYPES]) fuelType?: string | null;
  @IsOptional() @IsIn([...VEHICLE_TRANSMISSIONS]) transmission?: string | null;

  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) publishedHourlyRatePence?: number;
  @IsOptional() @IsIn(['GBP']) currency?: string;
  @IsOptional() @IsInt() @Min(1) @Max(24) publishedMinHours?: number;
  @IsOptional() @IsString() @MaxLength(50) publishedSeatLabel?: string;
  @IsOptional() @IsString() @MaxLength(50) publishedBagLabel?: string;
  @IsOptional() @IsInt() @Min(0) @Max(60) verifiedPassengerCapacity?: number | null;
  @IsOptional() @IsString() @MaxLength(1000) verifiedLuggageRules?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(50) maxLargeSuitcases?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(50) maxCabinBags?: number | null;
  @IsOptional() @IsBoolean() operationalReviewRequired?: boolean;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(10_000) displayOrder?: number;
  @IsOptional() @IsString() @MaxLength(255) seoTitle?: string | null;
  @IsOptional() @IsString() @MaxLength(500) seoDescription?: string | null;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => PriceScheduleDto)
  priceSchedule?: PriceScheduleDto;
}

export class UpdateImageDto {
  @IsString() @MaxLength(255) altText!: string;
}

export class ReorderImagesDto {
  @IsArray() @ArrayMaxSize(60) @Matches(ID_PATTERN, { each: true, message: 'each imageId must be an id' }) imageIds!: string[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dateMsg = { message: 'must be a date in YYYY-MM-DD format' };

/** Full set of physical-vehicle (admin-only) fields. Create requires the core ones; update takes any subset. null clears an optional value. */
export class PhysicalVehicleDto {
  @IsOptional() @Matches(ID_PATTERN, { message: 'marketing_vehicle_id must be an id' }) marketing_vehicle_id?: string | null;
  @IsOptional() @IsString() @MaxLength(20) registration_plate?: string;
  @IsOptional() @IsString() @MaxLength(100) make?: string;
  @IsOptional() @IsString() @MaxLength(100) model?: string;
  @IsOptional() @IsInt() @Min(1990) @Max(2100) year?: number;
  @IsOptional() @IsString() @MaxLength(50) colour?: string;
  @IsOptional() @IsInt() @Min(1) @Max(60) seating_capacity?: number;
  @IsOptional() @IsInt() @Min(0) @Max(30) large_luggage_capacity?: number;
  @IsOptional() @IsInt() @Min(0) @Max(30) cabin_luggage_capacity?: number;
  @IsOptional() @IsIn(['active', 'maintenance', 'inactive', 'decommissioned']) operating_status?: string;
  @IsOptional() @IsIn(['owned', 'leased', 'financed']) ownership_type?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) amenities?: string[];

  @IsOptional() @Matches(DATE, dateMsg) mot_expiry_date?: string;
  @IsOptional() @Matches(DATE, dateMsg) insurance_expiry_date?: string;
  @IsOptional() @Matches(DATE, dateMsg) phv_licence_expiry_date?: string;
  @IsOptional() @IsString() @MaxLength(100) phv_licence_number?: string;
  @IsOptional() @IsString() @MaxLength(5000) notes?: string | null;

  @IsOptional() @IsString() @MaxLength(30) vin?: string | null;
  @IsOptional() @IsIn(['petrol', 'diesel', 'hybrid', 'plug_in_hybrid', 'electric']) fuel_type?: string | null;
  @IsOptional() @IsIn(['automatic', 'manual']) transmission?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(2_000_000) odometer_miles?: number | null;
  @IsOptional() @IsBoolean() ulez_compliant?: boolean | null;
  @IsOptional() @Matches(DATE, dateMsg) mot_last_test_date?: string | null;
  @IsOptional() @IsString() @MaxLength(50) mot_certificate_number?: string | null;
  @IsOptional() @Matches(DATE, dateMsg) road_tax_expiry_date?: string | null;
  @IsOptional() @IsString() @MaxLength(120) insurance_provider?: string | null;
  @IsOptional() @IsString() @MaxLength(80) insurance_policy_number?: string | null;
  @IsOptional() @Matches(DATE, dateMsg) last_service_date?: string | null;
  @IsOptional() @Matches(DATE, dateMsg) next_service_due_date?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(2_000_000) next_service_due_miles?: number | null;
  @IsOptional() @Matches(DATE, dateMsg) purchase_date?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100_000_000) purchase_price_pence?: number | null;
  @IsOptional() @IsString() @MaxLength(120) finance_provider?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) finance_monthly_pence?: number | null;
  @IsOptional() @Matches(DATE, dateMsg) finance_end_date?: string | null;
}
