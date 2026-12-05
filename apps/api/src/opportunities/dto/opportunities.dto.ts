import { IsString, IsNotEmpty, IsOptional, IsInt, Min, Max, IsIn, IsBoolean, MaxLength, IsISO8601, Matches, IsArray, ArrayMaxSize } from 'class-validator';
import { ID_PATTERN } from '../../vehicles/id.pipe';

export class CreateGroupDto {
  @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsString() @MaxLength(100) vehicle_category?: string;
  @IsOptional() @IsString() @MaxLength(100) vehicle_make?: string;
  @IsOptional() @IsString() @MaxLength(100) vehicle_model?: string;
  @IsOptional() @IsString() @MaxLength(120) service_area?: string;
  @IsOptional() @IsBoolean() auto_membership?: boolean;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class UpdateGroupDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsString() @MaxLength(100) vehicle_category?: string;
  @IsOptional() @IsString() @MaxLength(100) vehicle_make?: string;
  @IsOptional() @IsString() @MaxLength(100) vehicle_model?: string;
  @IsOptional() @IsString() @MaxLength(120) service_area?: string;
  @IsOptional() @IsBoolean() auto_membership?: boolean;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class AddMemberDto {
  @Matches(ID_PATTERN, { message: 'must be an id' }) provider_id!: string;
}

export class UpdateMemberDto {
  @IsOptional() @IsIn(['pending', 'approved', 'suspended', 'removed']) status?: string;
  @IsOptional() @IsBoolean() is_preferred?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(999) preference_rank?: number;
  /** Staff only. Never shown to suppliers. */
  @IsOptional() @IsString() @MaxLength(1000) private_notes?: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class PreferredChauffeurDto {
  @Matches(ID_PATTERN, { message: 'must be an id' }) chauffeur_id!: string;
  @IsOptional() @IsInt() @Min(1) @Max(999) preference_rank?: number;
  @IsOptional() @IsString() @MaxLength(1000) private_notes?: string;
}

export class PublishOpportunityDto {
  @IsIn(['fixed_rate', 'request_for_quotation', 'target_price']) mode!: string;
  @IsOptional() @Matches(ID_PATTERN, { message: 'must be an id' }) group_id?: string;
  /** Publish to several model groups at once. A chauffeur in more than one of them still sees the job once. */
  @IsOptional() @IsArray() @ArrayMaxSize(10) @Matches(ID_PATTERN, { each: true, message: 'each group must be an id' }) group_ids?: string[];
  /** What the published rate already covers: the chauffeur is not paid these on top. */
  @IsOptional() @IsBoolean() include_congestion_charge?: boolean;
  @IsOptional() @IsBoolean() include_parking?: boolean;
  @IsOptional() @IsBoolean() include_tolls?: boolean;
  /** Whole pence the supplier is paid (fixed rate). */
  @IsOptional() @IsInt() @Min(1) @Max(10000000) offered_supplier_price_pence?: number;
  /** Whole pence shown as a target (target-price quotations). */
  @IsOptional() @IsInt() @Min(1) @Max(10000000) target_price_pence?: number;
  @IsOptional() @IsISO8601() quotation_deadline?: string;
  /** Minutes preferred suppliers get to themselves before the job opens to everyone eligible. 0 = no head start. */
  @IsOptional() @IsInt() @Min(0) @Max(1440) preferred_invite_minutes?: number;
  @IsOptional() @IsIn(['admin_approval', 'first_accept']) acceptance_method?: string;
  @IsOptional() @IsIn(['company', 'supplier', 'mixed', 'to_be_confirmed']) customer_payment_collector?: string;
  /** Instructions suppliers may see before award. Written by staff; the booking notes are never copied. */
  @IsOptional() @IsString() @MaxLength(1000) instructions?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1440) estimated_duration_minutes?: number;
}

export class DecisionDto {
  @IsOptional() @Matches(ID_PATTERN, { message: 'must be an id' }) quotation_id?: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
  /** The rate the administrator confirms, in whole pence. Leave out to agree the application's own rate. */
  @IsOptional() @IsInt() @Min(1) @Max(10000000) agreed_rate_pence?: number;
}

export class AcceptOpportunityDto {
  /** The vehicle the chauffeur will drive. */
  @IsOptional() @Matches(ID_PATTERN, { message: 'must be an id' }) vehicle_id?: string;
}

export class FavouriteDto {
  @IsBoolean() favourite!: boolean;
}

export class SubmitQuotationDto {
  /** Whole pence, before VAT. */
  @IsInt() @Min(1) @Max(10000000) net_price_pence!: number;
  /** registered: VAT at the standard rate is added to the net price. not_registered: no VAT. */
  @IsIn(['registered', 'not_registered']) vat_status!: string;
  @IsOptional() @Matches(ID_PATTERN, { message: 'must be an id' }) proposed_vehicle_id?: string;
  @IsOptional() @Matches(ID_PATTERN, { message: 'must be an id' }) proposed_chauffeur_id?: string;
  @IsBoolean() availability_confirmed!: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(1440) included_waiting_minutes?: number;
  @IsOptional() @IsString() @MaxLength(300) included_distance_or_hours?: string;
  @IsOptional() @IsString() @MaxLength(1000) additional_charge_conditions?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  /** How long the supplier holds this price. */
  @IsOptional() @IsISO8601() expires_at?: string;
}
