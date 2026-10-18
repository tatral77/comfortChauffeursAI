import { IsString, IsNotEmpty, IsOptional, IsNumber, IsBoolean, IsIn } from 'class-validator';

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
