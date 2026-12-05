import { IsString, IsOptional, IsInt, Min, Max, IsIn, IsISO8601, MaxLength, IsBoolean } from 'class-validator';
import { CreateBookingDto } from '../bookings/dto/create-booking.dto';

/** A booking taken by staff for a customer who phoned, emailed or walked in. */
export class StaffCreateBookingDto extends CreateBookingDto {
  @IsIn(['phone', 'email', 'whatsapp', 'walk_in', 'other']) enquirySource!: string;
}

export class EditJobDto {
  @IsString() @MaxLength(500) reason!: string;
  @IsOptional() @IsString() @MaxLength(500) pickup_address?: string;
  @IsOptional() @IsString() @MaxLength(500) dropoff_address?: string;
  @IsOptional() @IsISO8601() pickup_at?: string;
  @IsOptional() @IsISO8601() requested_dropoff_at?: string;
  @IsOptional() @IsInt() @Min(1) @Max(60) passengers?: number;
  @IsOptional() @IsInt() @Min(0) @Max(60) large_suitcases?: number;
  @IsOptional() @IsInt() @Min(0) @Max(60) cabin_bags?: number;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsOptional() @IsInt() @Min(0) @Max(2) child_seats?: number;
  @IsOptional() @IsString() @MaxLength(100) vehicle_slug?: string;
  @IsOptional() @IsBoolean() airport_parking?: boolean;
}

export class AddVehicleDto {
  @IsString() @MaxLength(100) vehicle_slug!: string;
  @IsOptional() @IsInt() @Min(1) @Max(60) passengers?: number;
  @IsOptional() @IsInt() @Min(0) @Max(60) large_suitcases?: number;
  @IsOptional() @IsInt() @Min(0) @Max(60) cabin_bags?: number;
  @IsOptional() @IsInt() @Min(0) @Max(2) child_seats?: number;
  /** Work out the fare and show it, without adding anything. */
  @IsOptional() @IsBoolean() preview?: boolean;
  /** Email the customer a payment link for what is now owed. */
  @IsOptional() @IsBoolean() send_payment_link?: boolean;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class SendPaymentLinkDto {
  @IsOptional() @IsInt() @Min(1) amount_pence?: number;
}

export class CancelJobDto {
  @IsString() @MaxLength(500) reason!: string;
}

export class NoShowDecisionDto {
  @IsIn(['charge_full', 'reduce', 'waive']) decision!: string;
  /** For "reduce": the fee to charge in pence, more than nothing and less than the fare. */
  @IsOptional() @IsInt() @Min(1) @Max(10000000) fee_pence?: number;
  /** Needed to reduce or waive. Kept on the record. */
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
