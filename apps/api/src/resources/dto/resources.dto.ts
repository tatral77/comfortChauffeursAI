import { IsString, IsNotEmpty, IsOptional, IsNumber, IsArray } from 'class-validator';

export class CreatePhysicalVehicleDto {
  @IsOptional()
  @IsString()
  marketing_vehicle_id?: string;

  @IsString()
  @IsNotEmpty()
  registration_plate!: string;

  @IsString()
  @IsNotEmpty()
  make!: string;

  @IsString()
  @IsNotEmpty()
  model!: string;

  @IsNumber()
  year!: number;

  @IsString()
  @IsNotEmpty()
  colour!: string;

  @IsNumber()
  seating_capacity!: number;

  @IsOptional()
  @IsNumber()
  large_luggage_capacity?: number;

  @IsOptional()
  @IsNumber()
  cabin_luggage_capacity?: number;

  @IsOptional()
  @IsString()
  operating_status?: string;

  @IsOptional()
  @IsString()
  ownership_type?: string;

  @IsOptional()
  @IsArray()
  amenities?: string[];

  @IsString()
  @IsNotEmpty()
  mot_expiry_date!: string;

  @IsString()
  @IsNotEmpty()
  insurance_expiry_date!: string;

  @IsString()
  @IsNotEmpty()
  phv_licence_expiry_date!: string;

  @IsString()
  @IsNotEmpty()
  phv_licence_number!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdatePhysicalVehicleDto {
  @IsOptional()
  @IsString()
  operating_status?: string;

  @IsOptional()
  @IsString()
  mot_expiry_date?: string;

  @IsOptional()
  @IsString()
  insurance_expiry_date?: string;

  @IsOptional()
  @IsString()
  phv_licence_expiry_date?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateChauffeurDto {
  @IsString()
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  full_name!: string;

  @IsString()
  @IsNotEmpty()
  phone!: string;

  @IsString()
  @IsNotEmpty()
  callsign!: string;

  @IsString()
  @IsNotEmpty()
  phv_driver_licence_number!: string;

  @IsString()
  @IsNotEmpty()
  phv_driver_licence_expiry!: string;

  @IsString()
  @IsNotEmpty()
  dvla_driving_licence_number!: string;

  @IsString()
  @IsNotEmpty()
  dvla_driving_licence_expiry!: string;

  @IsString()
  @IsNotEmpty()
  dbs_check_expiry!: string;

  @IsString()
  @IsNotEmpty()
  medical_check_expiry!: string;

  @IsOptional()
  @IsArray()
  capabilities?: string[];

  @IsOptional()
  @IsString()
  employment_status?: string;
}

export class CreateResourceBlockDto {
  @IsString()
  @IsNotEmpty()
  resource_type!: 'vehicle' | 'chauffeur';

  @IsString()
  @IsNotEmpty()
  resource_id!: string;

  @IsString()
  @IsNotEmpty()
  start_time!: string;

  @IsString()
  @IsNotEmpty()
  end_time!: string;

  @IsString()
  @IsNotEmpty()
  block_type!: string;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class ReviewLeaveRequestDto {
  @IsString()
  @IsNotEmpty()
  status!: 'approved' | 'rejected';

  @IsOptional()
  @IsString()
  notes?: string;
}
