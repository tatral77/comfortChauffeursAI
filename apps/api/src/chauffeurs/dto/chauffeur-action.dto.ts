import { IsString, IsNotEmpty, IsOptional, IsNumber, IsBoolean, IsIn, Matches } from 'class-validator';
import { ID_PATTERN } from '../../vehicles/id.pipe';

export class JobActionDto {
  @IsOptional()
  @IsString()
  occurred_at?: string;

  @IsOptional()
  @IsNumber()
  location_lat?: number;

  @IsOptional()
  @IsNumber()
  location_lng?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  /** Unique id made by the phone for this action. A repeat with the same id changes nothing. */
  @IsOptional()
  @Matches(ID_PATTERN, { message: 'client_event_id must be a UUID' })
  client_event_id?: string;

  /** Needed when finishing a ride that still has a waiting session open: end it now, or discard it (with a note). */
  @IsOptional()
  @IsIn(['end_now', 'discard'])
  waiting_resolution?: string;

  /** Sent with the completion: "entered" (every expense is logged) or "none" (there were none). Recorded only if it is true. */
  @IsOptional()
  @IsIn(['entered', 'none'])
  expenses_confirmation?: string;
}

export class VehicleCheckDto {
  @IsString()
  @IsNotEmpty()
  vehicle_id!: string;

  @IsBoolean()
  exterior_clean!: boolean;

  @IsBoolean()
  interior_clean!: boolean;

  @IsBoolean()
  fuel_battery_ok!: boolean;

  @IsBoolean()
  tires_condition_ok!: boolean;

  @IsBoolean()
  fluids_ok!: boolean;

  @IsBoolean()
  amenities_stocked!: boolean;

  @IsBoolean()
  first_aid_kit_present!: boolean;

  @IsOptional()
  @IsNumber()
  odometer_reading?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class DefectReportDto {
  @IsString()
  @IsNotEmpty()
  vehicle_id!: string;

  @IsString()
  @IsIn(['minor', 'major', 'critical'])
  severity!: 'minor' | 'major' | 'critical';

  @IsString()
  @IsNotEmpty()
  description!: string;
}

export class ExpenseDto {
  @IsString()
  @IsNotEmpty()
  job_id!: string;

  @IsString()
  @IsIn(['parking', 'toll', 'congestion_charge', 'airport_dropoff', 'other'])
  category!: 'parking' | 'toll' | 'congestion_charge' | 'airport_dropoff' | 'other';

  @IsNumber()
  amount_pence!: number;

  @IsOptional()
  @IsString()
  receipt_reference?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  /** The day the cost was incurred (YYYY-MM-DD). Defaults to today. */
  @IsOptional()
  @IsString()
  expense_date?: string;
}

export class CreateLeaveRequestDto {
  @IsString()
  @IsNotEmpty()
  start_date!: string;

  @IsString()
  @IsNotEmpty()
  end_date!: string;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}
