import {
  IsString,
  IsNotEmpty,
  IsEmail,
  IsInt,
  Min,
  Max,
  IsOptional,
  IsArray,
  ArrayMaxSize,
  IsBoolean,
  IsObject,
  IsIn,
  Matches,
  MaxLength,
  MinLength
} from 'class-validator';
import { ID_PATTERN } from '../../vehicles/id.pipe';
import { ServiceType, SERVICE_TYPES } from '@comfort-chauffeurs/contracts';

export class CreateBookingDto {
  @IsString()
  @IsNotEmpty({ message: 'Selected vehicle is required' })
  vehicleSlug: string;

  @IsString()
  @IsIn(
    [
      SERVICE_TYPES.POINT_TO_POINT,
      SERVICE_TYPES.AIRPORT_PICKUP,
      SERVICE_TYPES.AIRPORT_DROPOFF,
      SERVICE_TYPES.HOURLY_HIRE
    ],
    { message: 'Invalid service type' }
  )
  serviceType: ServiceType;

  @IsString()
  @IsNotEmpty({ message: 'Pickup address is required' })
  @MaxLength(500)
  pickupAddress: string;

  @IsString()
  @IsNotEmpty({ message: 'Drop-off address is required' })
  @MaxLength(500)
  dropoffAddress: string;

  @IsString()
  @IsNotEmpty({ message: 'Pickup date & time is required' })
  pickupDateTime: string;

  @IsString()
  @IsNotEmpty({ message: 'Requested drop-off date & time is required' })
  requestedDropoffDateTime: string;

  @IsInt({ message: 'Passenger count must be a whole number' })
  @Min(1, { message: 'At least 1 passenger is required' })
  @Max(16, { message: 'For groups larger than 16, please contact us directly' })
  passengers: number;

  @IsInt({ message: 'Large suitcase count must be a whole number' })
  @Min(0, { message: 'Luggage count cannot be negative' })
  @Max(20)
  largeSuitcases: number;

  @IsInt({ message: 'Cabin bag count must be a whole number' })
  @Min(0, { message: 'Cabin bag count cannot be negative' })
  @Max(20)
  cabinBags: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  specialBaggageNotes?: string;

  @IsString()
  @IsNotEmpty({ message: 'Booker name is required' })
  @MaxLength(120)
  bookerName: string;

  @IsEmail({}, { message: 'Valid booker email is required' })
  @MaxLength(255)
  bookerEmail: string;

  @IsString()
  @IsNotEmpty({ message: 'Booker phone number is required' })
  @Matches(/^\+?[0-9][0-9 ()-]{6,24}$/, { message: 'Enter a valid telephone number, for example +44 7700 900123' })
  @MaxLength(50)
  bookerPhone: string;

  /** Booking updates by text message (on unless the customer declines) and by WhatsApp (only when the customer asks for it). */
  @IsOptional()
  @IsBoolean()
  smsUpdates?: boolean;

  @IsOptional()
  @IsBoolean()
  whatsappUpdates?: boolean;

  @IsBoolean()
  isPassengerBooker: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  passengerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  passengerPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  journeyNotes?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(72)
  hourlyHours?: number;

  @IsBoolean({ message: 'Terms and Conditions must be accepted' })
  termsAccepted: boolean;

  // Airport Pickup Details
  @IsOptional()
  @IsString()
  @MaxLength(100)
  arrivalAirport?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  terminal?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  flightNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  airline?: string;

  @IsOptional()
  @IsString()
  flightDate?: string;

  @IsOptional()
  @IsString()
  scheduledFlightArrivalDateTime?: string;

  @IsOptional()
  @IsString()
  requestedChauffeurPickupDateTime?: string;

  @IsOptional()
  @IsBoolean()
  meetAndGreetRequested?: boolean;

  /** Airport transfers only: the customer wants airport parking arranged. */
  @IsOptional()
  @IsBoolean()
  airportParkingRequested?: boolean;

  /** A guest's chosen password: creates their portal account, which stays disabled until the email is confirmed. */
  @IsOptional()
  @IsString()
  @MinLength(10, { message: 'Password must be at least 10 characters' })
  @MaxLength(128)
  password?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  confirmPassword?: string;

  /** Child seats needed, 0 to 2, on any booking. */
  @IsOptional()
  @IsInt({ message: 'Child seats must be a whole number' })
  @Min(0)
  @Max(2, { message: 'You can request at most 2 child seats' })
  childSeats?: number;

  /** Return journey: the passenger travels back too. The return leg starts at the drop-off and ends at returnAddress (default: the pickup). */
  @IsOptional()
  @IsBoolean()
  returnJourney?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  returnAddress?: string;

  @IsOptional()
  @IsString()
  returnDateTime?: string;

  /** Optional services chosen (codes from the list the form shows), for example windsor_suite and meet_and_greet. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @Matches(/^[a-z][a-z0-9_]{1,38}$/, { each: true, message: 'Each service must be a service code' })
  services?: string[];

  /** How many of a service (for example porters), by service code. */
  @IsOptional()
  @IsObject()
  serviceQuantities?: Record<string, number>;

  /** Airport pickup: the arrivals point where the passenger is met. Airport drop-off: the departures point where they are dropped.
   *  It replaces the pickup (or drop-off) address, so the fare and the chauffeur's directions use the exact place. */
  @IsOptional()
  @Matches(ID_PATTERN, { message: 'airportPointId must be an id' })
  airportPointId?: string;

  /** Google place ids chosen from address suggestions, so the fare is worked out on the exact places. */
  @IsOptional() @IsString() @MaxLength(300) pickupPlaceId?: string;
  @IsOptional() @IsString() @MaxLength(300) dropoffPlaceId?: string;
  @IsOptional() @IsString() @MaxLength(300) returnPlaceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  signboardName?: string;

  // Airport Drop-off Details
  @IsOptional()
  @IsString()
  @MaxLength(100)
  departureAirport?: string;

  @IsOptional()
  @IsString()
  scheduledFlightDepartureDateTime?: string;

  @IsOptional()
  @IsString()
  desiredAirportArrivalDateTime?: string;
}
