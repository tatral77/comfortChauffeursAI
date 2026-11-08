import { ServiceType } from './constants';

export interface CreateBookingRequestDto {
  vehicleSlug: string;
  serviceType: ServiceType;
  pickupAddress: string;
  dropoffAddress: string;
  pickupDateTime: string;
  requestedDropoffDateTime: string;
  passengers: number;
  largeSuitcases: number;
  cabinBags: number;
  specialBaggageNotes?: string;
  bookerName: string;
  bookerEmail: string;
  bookerPhone: string;
  isPassengerBooker: boolean;
  passengerName?: string;
  passengerPhone?: string;
  journeyNotes?: string;
  hourlyHours?: number;
  termsAccepted: boolean;

  // Airport details (conditional)
  arrivalAirport?: string;
  departureAirport?: string;
  terminal?: string;
  flightNumber?: string;
  airline?: string;
  flightDate?: string;
  scheduledFlightArrivalDateTime?: string;
  requestedChauffeurPickupDateTime?: string;
  meetAndGreetRequested?: boolean;
  /** Airport transfers only. */
  airportParkingRequested?: boolean;
  /** Child seats needed, 0 to 2, on any booking. */
  childSeats?: number;
  /** Guests choose a password with the booking; this creates their portal account (enabled once the email is confirmed). */
  password?: string;
  confirmPassword?: string;
  signboardName?: string;
  scheduledFlightDepartureDateTime?: string;
  desiredAirportArrivalDateTime?: string;
}

export interface BookingResponseDto {
  reference: string;
  status: 'requested';
  message: string;
  submittedAt: string;
  /** True when this booking created a portal account that is waiting for the customer to confirm their email. */
  accountPending?: boolean;
}
