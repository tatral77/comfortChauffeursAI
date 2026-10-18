import { IsString, IsNotEmpty, IsOptional, IsNumber } from 'class-validator';

export class AssignJobDto {
  @IsString()
  @IsNotEmpty()
  job_id!: string;

  @IsString()
  @IsNotEmpty()
  vehicle_id!: string;

  @IsString()
  @IsNotEmpty()
  chauffeur_id!: string;

  @IsOptional()
  @IsNumber()
  buffer_before_minutes?: number;

  @IsOptional()
  @IsNumber()
  buffer_after_minutes?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ReassignJobDto {
  @IsString()
  @IsNotEmpty()
  new_vehicle_id!: string;

  @IsString()
  @IsNotEmpty()
  new_chauffeur_id!: string;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class ReleaseAssignmentDto {
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class CreateHoldDto {
  @IsString()
  @IsNotEmpty()
  resource_type!: 'vehicle' | 'chauffeur';

  @IsString()
  @IsNotEmpty()
  resource_id!: string;

  @IsString()
  @IsNotEmpty()
  job_id!: string;

  @IsString()
  @IsNotEmpty()
  start_time!: string;

  @IsString()
  @IsNotEmpty()
  end_time!: string;

  @IsOptional()
  @IsNumber()
  duration_minutes?: number;
}
