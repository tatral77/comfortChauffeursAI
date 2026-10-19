import { IsString, IsOptional, IsInt, Min, Max, IsIn, IsBoolean, MaxLength, IsISO8601, Matches, IsNumber } from 'class-validator';
import { ID_PATTERN } from '../../vehicles/id.pipe';

export class StartWaitingDto {
  /** Unique id made by the phone for this tap. Repeating it never creates a second session. */
  @Matches(ID_PATTERN, { message: 'client_event_id must be a UUID' }) client_event_id!: string;
  @IsOptional() @IsISO8601() occurred_at?: string;
  @IsOptional() @IsString() @MaxLength(100) reason?: string;
  /** Intermediate stop or place, for example "Harrods" or "Stop 2". */
  @IsOptional() @IsString() @MaxLength(100) stop_reference?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @IsOptional() @IsNumber() location_lat?: number;
  @IsOptional() @IsNumber() location_lng?: number;
}

export class EndWaitingDto {
  @Matches(ID_PATTERN, { message: 'client_event_id must be a UUID' }) client_event_id!: string;
  @IsOptional() @IsISO8601() occurred_at?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class WaitingRuleDto {
  @IsOptional() @IsInt() @Min(0) @Max(1440) free_allowance_minutes?: number;
  @IsOptional() @IsIn(['per_job', 'per_session']) allowance_scope?: string;
  /** Whole pence per hour. */
  @IsOptional() @IsInt() @Min(0) customer_rate_pence_per_hour?: number;
  @IsOptional() @IsInt() @Min(0) supplier_rate_pence_per_hour?: number;
  @IsOptional() @IsInt() @Min(1) @Max(240) billing_increment_minutes?: number;
  @IsOptional() @IsIn(['up', 'nearest', 'down']) rounding?: string;
  /** Whole pence, or leave out for no maximum. */
  @IsOptional() @IsInt() @Min(0) max_customer_charge_pence?: number | null;
  @IsOptional() @IsBoolean() requires_approval?: boolean;
  @IsOptional() @IsBoolean() remove_maximum?: boolean;
}

export class AdjustWaitingDto {
  @IsString() @MaxLength(500) reason!: string;
  @IsOptional() @IsISO8601() started_at?: string;
  @IsOptional() @IsISO8601() ended_at?: string;
  /** Waive the whole session: no customer charge and no compensation. */
  @IsOptional() @IsBoolean() waive?: boolean;
}

export class ReasonDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class RideStatusCorrectionDto {
  @IsIn(['planned', 'acknowledged', 'en_route', 'arrived', 'passenger_onboard', 'in_progress', 'completed', 'no_show']) status!: string;
  @IsString() @MaxLength(500) reason!: string;
}
