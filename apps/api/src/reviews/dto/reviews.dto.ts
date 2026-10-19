import { IsInt, Min, Max, IsOptional, IsString, MaxLength, IsIn } from 'class-validator';

export class ReviewDto {
  @IsInt() @Min(1) @Max(5) rating!: number;
  @IsOptional() @IsInt() @Min(1) @Max(5) punctuality_rating?: number;
  @IsOptional() @IsInt() @Min(1) @Max(5) professionalism_rating?: number;
  @IsOptional() @IsInt() @Min(1) @Max(5) vehicle_condition_rating?: number;
  @IsOptional() @IsInt() @Min(1) @Max(5) comfort_rating?: number;
  @IsOptional() @IsString() @MaxLength(2000) comment?: string;
}

export class ReviewReasonDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class ReviewSettingsDto {
  @IsOptional() @IsInt() @Min(1) @Max(365) submissionWindowDays?: number;
  @IsOptional() @IsInt() @Min(0) @Max(720) editWindowHours?: number;
  @IsOptional() @IsInt() @Min(1) @Max(5) lowRatingThreshold?: number;
}

export class ReviewListQuery {
  @IsOptional() @IsIn(['published', 'hidden', 'reported']) status?: string;
}
