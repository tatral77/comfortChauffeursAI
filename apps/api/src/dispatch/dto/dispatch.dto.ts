import { IsString, IsNotEmpty, IsOptional, IsNumber, IsInt, Min, IsIn, IsArray, MaxLength } from 'class-validator';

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

  @IsOptional()
  @IsString()
  @IsIn(['none', 'salaried', 'per_job', 'supplier_fee'])
  compensation_type?: string;

  /** Whole pence. */
  @IsOptional()
  @IsInt()
  @Min(0)
  compensation_pence?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  compensation_notes?: string;

  /** Administrators only: why a schedule or availability conflict is being overridden. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  override_reason?: string;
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

  @IsOptional()
  @IsString()
  @IsIn(['none', 'salaried', 'per_job', 'supplier_fee'])
  compensation_type?: string;

  /** Whole pence. */
  @IsOptional()
  @IsInt()
  @Min(0)
  compensation_pence?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  compensation_notes?: string;

  /** Administrators only: why a schedule or availability conflict is being overridden. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  override_reason?: string;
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

export class DeclineAssignmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class SetAvailabilityDto {
  @IsOptional()
  @IsString()
  @IsIn(['available', 'unavailable'])
  availability_status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  availability_note?: string;

  @IsOptional()
  @IsString()
  unavailable_until?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  service_areas?: string[];
}

export class DispatchSettingsDto {
  @IsOptional() @IsInt() @Min(1) acknowledgementMinutes?: number;
  @IsOptional() @IsInt() @Min(0) bufferBeforeMinutes?: number;
  @IsOptional() @IsInt() @Min(0) bufferAfterMinutes?: number;
  /** How long suppliers keep seeing the Assigned card after a job is awarded. */
  @IsOptional() @IsInt() @Min(0) awardedCardMinutes?: number;
}
