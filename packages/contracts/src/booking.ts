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
  /** Booking updates by text message (on unless declined) and by WhatsApp (only when asked for). */
  smsUpdates?: boolean;
  whatsappUpdates?: boolean;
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
  /** The passenger travels back too: charged at the full per-mile rate both ways. */
  returnJourney?: boolean;
  /** Where the return leg ends; defaults to the pickup address. */
  returnAddress?: string;
  returnDateTime?: string;
  /** Airport pickup: the arrivals point; airport drop-off: the departures point. Replaces the pickup or drop-off address. */
  airportPointId?: string;
  /** Optional services chosen, by code (for example windsor_suite, meet_and_greet). */
  services?: string[];
  /** How many of a service (for example porters), by service code. */
  serviceQuantities?: Record<string, number>;
  pickupPlaceId?: string;
  dropoffPlaceId?: string;
  returnPlaceId?: string;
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
  /** The email already belongs to a customer account: the guest is asked to sign in. */
  existingAccount?: boolean;
  /** The fare worked out from the vehicle's rates, with VAT on its own line (pence). Absent when it could not be worked out. */
  fare?: BookingFareDto;
  /** Token of a payment link for the fare: the customer can pay straight away on /pay/<token>. */
  paymentToken?: string;
}

export interface BookingFareDto {
  netPence: number;
  vatPence: number;
  totalPence: number;
  vatRatePercent: number;
  lines: { label: string; amountPence: number; kind: string; mandatory?: boolean }[];
  /** Services chosen, charged after the journey, with their price (VAT included in the total, shown apart when it is added on top). */
  services?: { code: string; name: string; description?: string; netPence: number; vatPence: number; totalPence: number; vatIncluded: boolean }[];
  servicesTotalPence?: number;
  /** The fare plus the services chosen. Only the fare is due now. */
  grandTotalPence?: number;
}
