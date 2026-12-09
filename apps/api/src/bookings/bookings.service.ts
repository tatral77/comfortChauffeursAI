import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  Logger
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { VehiclesService } from '../vehicles/vehicles.service';
import { AuthService } from '../auth/auth.service';
import { PricingService } from '../places/pricing.service';
import { AirportsService } from '../airports/airports.service';
import { PaymentLinksService } from '../finance/payment-links.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { BookingResponseDto, SERVICE_TYPES, HOURLY_HIRE_MINIMUM_HOURS } from '@comfort-chauffeurs/contracts';

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly vehiclesService: VehiclesService,
    private readonly notifications: NotificationsService,
    private readonly auth: AuthService,
    private readonly pricing: PricingService,
    private readonly paymentLinks: PaymentLinksService,
    private readonly airports: AirportsService
  ) {}

  private generateReference(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `CC-BK-${y}${m}${d}-${rand}`;
  }

  async createBooking(dto: CreateBookingDto, customerUserId?: string): Promise<BookingResponseDto> {
    // 1. Verify terms acceptance
    if (!dto.termsAccepted) {
      throw new BadRequestException('You must accept the terms and privacy notice to proceed.');
    }

    // An airport transfer names an airport point: it becomes the pickup (arrivals) or the drop-off (departures), so the distance,
    // the fare and the chauffeur's directions use the exact place. The customer gives the other end of the journey.
    let airportPoint: Awaited<ReturnType<AirportsService['point']>> | null = null;
    if (dto.airportPointId) {
      if (dto.serviceType !== SERVICE_TYPES.AIRPORT_PICKUP && dto.serviceType !== SERVICE_TYPES.AIRPORT_DROPOFF) {
        throw new BadRequestException('An airport point can only be used for an airport pickup or drop-off.');
      }
      airportPoint = await this.airports.point(dto.airportPointId);
      if (dto.serviceType === SERVICE_TYPES.AIRPORT_PICKUP) {
        if (airportPoint.kind !== 'arrival_pickup') throw new BadRequestException('Choose an arrivals point for an airport pickup.');
        dto.pickupAddress = airportPoint.address;
        dto.pickupPlaceId = airportPoint.placeId || undefined;
        dto.arrivalAirport = airportPoint.airportCode;
      } else {
        if (airportPoint.kind !== 'departure_dropoff') throw new BadRequestException('Choose a departures point for an airport drop-off.');
        dto.dropoffAddress = airportPoint.address;
        dto.dropoffPlaceId = airportPoint.placeId || undefined;
        dto.departureAirport = airportPoint.airportCode;
      }
      dto.terminal = airportPoint.terminalName || dto.terminal;
    }

    // 2. Validate Vehicle
    const vehicle = await this.vehiclesService.findBySlug(dto.vehicleSlug).catch(() => null);
    if (!vehicle || !vehicle.active) {
      throw new BadRequestException(`Vehicle '${dto.vehicleSlug}' is invalid or inactive.`);
    }

    // 3. Validate Date & Time
    const pickupDate = new Date(dto.pickupDateTime);
    let dropoffDate = new Date(dto.requestedDropoffDateTime);

    if (isNaN(pickupDate.getTime())) {
      throw new BadRequestException('Invalid pickup date and time format.');
    }
    if (isNaN(dropoffDate.getTime())) {
      throw new BadRequestException('Invalid requested drop-off date and time format.');
    }

    // Check if pickup is in the past (allow 5-minute buffer for network latency)
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
    if (pickupDate < fiveMinutesAgo) {
      throw new BadRequestException('Pickup date and time cannot be in the past.');
    }

    if (dropoffDate <= pickupDate) {
      if (dto.serviceType === SERVICE_TYPES.HOURLY_HIRE) {
        throw new BadRequestException('Requested drop-off time must be strictly after the pickup time.');
      }
      // For point-to-point and airport transfers, safely adjust drop-off to 2 hours after pickup
      dropoffDate = new Date(pickupDate.getTime() + 2 * 60 * 60 * 1000);
    }

    // 4. Validate Hourly Hire minimum (strictly for hourly-hire service, NOT airport transfers)
    if (dto.serviceType === SERVICE_TYPES.HOURLY_HIRE) {
      const diffHours = (dropoffDate.getTime() - pickupDate.getTime()) / (1000 * 60 * 60);
      const specifiedHours = dto.hourlyHours || Math.round(diffHours);
      // The minimum set for this vehicle in Admin > Pricing; the shared default only if the vehicle has no rate yet.
      let minHours = HOURLY_HIRE_MINIMUM_HOURS;
      try {
        const rate = dto.vehicleSlug ? await this.pricing.rateForVehicle(dto.vehicleSlug) : null;
        if (rate && Number.isFinite(rate.minimumHours) && rate.minimumHours > 0) minHours = rate.minimumHours;
      } catch { /* keep the default */ }
      if (specifiedHours < minHours) {
        throw new BadRequestException(
          `Hourly hire requires a minimum of ${minHours} consecutive hours.`
        );
      }
    }

    // 5. Validate Airport Details if applicable
    const reviewFlags: string[] = [];
    if (dto.serviceType === SERVICE_TYPES.AIRPORT_PICKUP) {
      if (!dto.arrivalAirport) {
        throw new BadRequestException('Arrival airport is required for airport pickup requests.');
      }
      if (!dto.flightNumber) {
        reviewFlags.push('MISSING_FLIGHT_NUMBER');
      }
    } else if (dto.serviceType === SERVICE_TYPES.AIRPORT_DROPOFF) {
      if (!dto.departureAirport) {
        throw new BadRequestException('Departure airport is required for airport drop-off requests.');
      }
    }

    // A vehicle cannot carry more passengers than it has seats.
    if (vehicle.maxLargeSuitcases != null && dto.largeSuitcases > vehicle.maxLargeSuitcases) {
      throw new BadRequestException(`The ${vehicle.displayName} takes up to ${vehicle.maxLargeSuitcases} large suitcases. Choose a larger vehicle or fewer suitcases.`);
    }
    if (vehicle.maxCabinBags != null && dto.cabinBags > vehicle.maxCabinBags) {
      throw new BadRequestException(`The ${vehicle.displayName} takes up to ${vehicle.maxCabinBags} cabin bags. Choose a larger vehicle or fewer bags.`);
    }
    if (vehicle.verifiedPassengerCapacity && dto.passengers > vehicle.verifiedPassengerCapacity) {
      throw new BadRequestException(`The ${vehicle.displayName} seats up to ${vehicle.verifiedPassengerCapacity} passengers. Choose a larger vehicle or fewer passengers.`);
    }

    // Parking and meet and greet exist only for airport transfers; child seats are available on any booking.
    const isAirportService = dto.serviceType === SERVICE_TYPES.AIRPORT_PICKUP || dto.serviceType === SERVICE_TYPES.AIRPORT_DROPOFF;
    const airportParking = isAirportService && dto.airportParkingRequested === true;
    const childSeats = Math.max(0, Math.min(2, Math.trunc(dto.childSeats || 0)));

    // Optional services (Windsor Suite, meet and greet, ...): each must be on offer for this kind of booking and airport. The price
    // is kept with the choice, so a later price change does not alter this booking. Services charged after the journey are not in
    // the fare now; they are drafted for the office to approve once the trip is done.
    const requestedServices = Array.from(new Set<string>(dto.services || []));
    if (isAirportService && dto.meetAndGreetRequested === true && !requestedServices.includes('meet_and_greet')) requestedServices.push('meet_and_greet');
    const rawAirport = (airportPoint?.airportCode || dto.arrivalAirport || dto.departureAirport || '').toUpperCase();
    // Free text such as "Heathrow (LHR)" (typed by staff) is reduced to its code so the airport's rates are found.
    const airportCode = (rawAirport.match(/\(([A-Z]{3})\)/) || [])[1] || rawAirport;
    const chosenServices: Array<Record<string, any>> = [];
    if (requestedServices.length) {
      const rules = await this.pricing.activeCharges();
      const vatCfg = await this.pricing.vatConfig();
      for (const code of requestedServices) {
        // Airport services (Windsor Suite, meet and greet, buggy, porter) are priced from the rates set for this airport.
        if (await this.pricing.isAirportService(code)) {
          const label = rules.find((x) => x.code === code)?.name || code;
          const sp = await this.pricing.priceServices([code], dto.serviceType, airportCode, dto.passengers, dto.serviceQuantities || {}, vatCfg);
          if (sp.problems.length) throw new BadRequestException(sp.problems[0].message);
          const it = sp.items[0];
          if (!it) throw new BadRequestException(`${label} is not available${airportCode ? ` at ${airportCode}` : ' for this booking'}.`);
          chosenServices.push({
            code, name: it.name, chargedWhen: 'after_trip', perPassenger: false, unitLabel: it.unitLabel, model: it.model, vatIncluded: it.vatIncluded,
            quantity: it.quantity, netPence: it.netPence, vatPence: it.vatPence, totalPence: it.totalPence, description: it.description
          });
          continue;
        }
        const r = rules.find((x) => x.code === code && !x.mandatory && code !== 'child_seat' && code !== 'airport_parking');
        if (!r) throw new BadRequestException(`The service '${code}' is not available.`);
        if (r.serviceTypes.length && !r.serviceTypes.includes(dto.serviceType)) throw new BadRequestException(`${r.name} is not available for this kind of booking.`);
        if ((r.airportCodes || []).length && !(r.airportCodes || []).includes(airportCode)) throw new BadRequestException(`${r.name} is only available at ${(r.airportCodes || []).join(', ')}.`);
        const perPassenger = r.chargeType === 'per_passenger';
        chosenServices.push({ code: r.code, name: r.name, perPassenger, unitPence: r.amountPence, quantity: perPassenger ? Math.max(1, dto.passengers) : 1, chargedWhen: r.chargedWhen || 'booking' });
      }
    }

    // A return journey: the passenger travels back too. The return leg ends at the pickup unless the customer chose another place.
    const returnJourney = dto.serviceType !== SERVICE_TYPES.HOURLY_HIRE && dto.returnJourney === true;
    let returnDate: Date | null = null;
    if (returnJourney) {
      returnDate = dto.returnDateTime ? new Date(dto.returnDateTime) : null;
      if (!returnDate || isNaN(returnDate.getTime())) throw new BadRequestException('Enter the date and time for the return journey.');
      if (returnDate <= pickupDate) throw new BadRequestException('The return journey must be after the pickup.');
    }
    const returnAddress = returnJourney ? (dto.returnAddress || '').trim() || dto.pickupAddress : null;

    // The fare, from the vehicle's own rates, with VAT on its own line. If it cannot be worked out (for example the map service
    // is unavailable) the booking is still taken and the office confirms the price.
    let quote: any = null;
    try {
      const q: any = await this.pricing.quote({
        vehicleSlug: dto.vehicleSlug,
        serviceType: dto.serviceType,
        hours: dto.hourlyHours,
        pickupDateTime: dto.pickupDateTime,
        pickup: { placeId: dto.pickupPlaceId, address: dto.pickupAddress },
        dropoff: { placeId: dto.dropoffPlaceId, address: dto.dropoffAddress },
        returnJourney,
        returnTo: returnJourney ? { placeId: dto.returnAddress ? dto.returnPlaceId : dto.pickupPlaceId, address: returnAddress || dto.pickupAddress } : undefined,
        extras: { childSeats, airportParking, services: requestedServices, serviceQuantities: dto.serviceQuantities || {}, passengers: dto.passengers, airportCode }
      });
      if (q?.available) quote = q;
      else this.logger.warn(`No fare for the new booking (vehicle ${dto.vehicleSlug}, service ${dto.serviceType}): no rate found, so no payment link will be made`);
    } catch (e: any) {
      this.logger.warn(`Fare not worked out for the new booking: ${e?.message || e}`);
    }

    const reference = this.generateReference();
    const submittedAt = new Date().toISOString();

    // A guest who chose a password gets a portal account. It cannot be used to sign in until they confirm their email.
    let accountPending = false;
    if (!customerUserId && dto.password) {
      if (dto.confirmPassword !== undefined && dto.confirmPassword !== dto.password) {
        throw new BadRequestException('The two passwords do not match.');
      }
      const made = await this.auth.createPendingCustomer({ email: dto.bookerEmail, fullName: dto.bookerName, phone: dto.bookerPhone, password: dto.password, bookingReference: reference });
      if (made.created) {
        customerUserId = made.userId;
        accountPending = true;
      }
    }
    // Passwords never go into emails, logs or stored payloads.
    const { password: _pw, confirmPassword: _cpw, ...safeDto } = dto as any;

    // A guest whose email already belongs to a customer account is told to sign in, not left thinking they have none.
    let existingAccount = false;
    // Check if a registered user exists with bookerEmail to ensure proper attribution
    if (!customerUserId && dto.bookerEmail) {
      try {
        const profileMatch = await this.db.query(
          'SELECT id FROM profiles WHERE LOWER(email) = LOWER($1)',
          [dto.bookerEmail.trim()]
        );
        if (profileMatch.rows.length > 0) {
          customerUserId = profileMatch.rows[0].id;
          existingAccount = true;
        }
      } catch (e) {
        // Fall back to provided customerUserId
      }
    }

    // 6. Atomic Transaction
    let createdBookingId: string | null = null;
    await this.db.transaction(async (client) => {
      // Insert Booking
      const bookingRes = await client.query(
        `INSERT INTO bookings (
          public_reference,
          booking_type,
          customer_user_id,
          booker_name,
          booker_email,
          booker_phone,
          is_passenger_booker,
          passenger_name,
          passenger_phone,
          status,
          terms_version,
          privacy_version,
          submitted_at,
          fare_net_pence,
          fare_vat_pence,
          fare_total_pence,
          fare_details,
          sms_updates,
          whatsapp_updates
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
        RETURNING id`,
        [
          reference,
          'single',
          customerUserId || null,
          dto.bookerName,
          dto.bookerEmail,
          dto.bookerPhone,
          dto.isPassengerBooker,
          dto.passengerName || null,
          dto.passengerPhone || null,
          'requested',
          '2026-v1',
          '2026-v1',
          submittedAt,
          quote ? quote.netPence : null,
          quote ? quote.vatPence : null,
          quote ? quote.totalPence : null,
          quote
            ? JSON.stringify({
                lines: quote.lines,
                vatRatePercent: quote.vatRatePercent,
                miles: quote.miles ?? null,
                legMiles: quote.legMiles,
                returnJourney,
                includedMiles: quote.includedMiles ?? null,
                billableHours: quote.billableHours ?? null
              })
            : null,
          dto.smsUpdates !== false,
          dto.whatsappUpdates === true
        ]
      );

      const bookingId = bookingRes.rows[0].id;
      createdBookingId = bookingId;

      // Compile airport details
      const airportDetails =
        dto.serviceType === SERVICE_TYPES.AIRPORT_PICKUP ||
        dto.serviceType === SERVICE_TYPES.AIRPORT_DROPOFF
          ? {
              arrivalAirport: dto.arrivalAirport,
              departureAirport: dto.departureAirport,
              terminal: dto.terminal,
              airportName: airportPoint?.airportName,
              airportPointName: airportPoint?.name,
              airportPointInstructions: airportPoint?.instructions || undefined,
              flightNumber: dto.flightNumber,
              airline: dto.airline,
              flightDate: dto.flightDate,
              scheduledFlightArrivalDateTime: dto.scheduledFlightArrivalDateTime,
              requestedChauffeurPickupDateTime: dto.requestedChauffeurPickupDateTime,
              meetAndGreetRequested: requestedServices.includes('meet_and_greet'),
              signboardName: dto.signboardName,
              scheduledFlightDepartureDateTime: dto.scheduledFlightDepartureDateTime,
              desiredAirportArrivalDateTime: dto.desiredAirportArrivalDateTime
            }
          : null;

      // Insert Child Booking Job (enforce 1 child job in Phase 1)
      await client.query(
        `INSERT INTO booking_jobs (
          booking_id,
          vehicle_id,
          service_type,
          pickup_address,
          dropoff_address,
          local_timezone,
          pickup_at,
          requested_dropoff_at,
          passengers,
          large_suitcases,
          cabin_bags,
          special_baggage,
          hourly_hours,
          notes,
          airport_details,
          review_flags,
          child_seats,
          airport_parking,
          return_journey,
          return_address,
          return_at,
          quoted_miles,
          services,
          pickup_place_id,
          dropoff_place_id,
          return_place_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26)`,
        [
          bookingId,
          vehicle.id,
          dto.serviceType,
          dto.pickupAddress,
          dto.dropoffAddress,
          'Europe/London',
          pickupDate.toISOString(),
          dropoffDate.toISOString(),
          dto.passengers,
          dto.largeSuitcases,
          dto.cabinBags,
          dto.specialBaggageNotes || null,
          dto.hourlyHours || null,
          dto.journeyNotes || null,
          airportDetails ? JSON.stringify(airportDetails) : null,
          JSON.stringify(reviewFlags),
          childSeats,
          airportParking,
          returnJourney,
          returnAddress,
          returnDate ? returnDate.toISOString() : null,
          quote && quote.type === 'transfer' ? quote.miles : null,
          JSON.stringify(chosenServices),
          dto.pickupPlaceId || null,
          dto.dropoffPlaceId || null,
          returnJourney ? (dto.returnAddress ? dto.returnPlaceId : dto.pickupPlaceId) || null : null
        ]
      );

      // Create Email Outbox Record
      const outboxEventKey = `booking-request-${bookingId}`;
      const officeRecipient = process.env.BOOKING_TO_EMAIL || 'info@comfortchauffeur.com';

      const emailPayload = {
        reference,
        type: 'booking',
        senderName: dto.bookerName,
        senderEmail: dto.bookerEmail,
        senderPhone: dto.bookerPhone,
        subject: `New Booking Request: ${reference} (${vehicle.displayName})`,
        rawContent: `Booking Request for ${vehicle.displayName}\nService: ${dto.serviceType}\nPickup: ${dto.pickupAddress} at ${dto.pickupDateTime}\nDropoff: ${dto.dropoffAddress} at ${dto.requestedDropoffDateTime}\nPassengers: ${dto.passengers}, Luggage: ${dto.largeSuitcases} large, ${dto.cabinBags} cabin\nBooker: ${dto.bookerName} (${dto.bookerEmail}, ${dto.bookerPhone})\nNotes: ${dto.journeyNotes || 'None'}`,
        fullData: {
          ...safeDto,
          vehicleDisplayName: vehicle.displayName,
          reference,
          reviewFlags
        },
        submittedAt
      };

      await client.query(
        `INSERT INTO email_outbox (
          event_key,
          associated_record_type,
          associated_record_id,
          template,
          recipient,
          reply_to,
          subject,
          payload,
          status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          outboxEventKey,
          'booking',
          bookingId,
          'booking_office_notification',
          officeRecipient,
          dto.bookerEmail,
          `New Booking Request [${reference}] - ${vehicle.displayName}`,
          JSON.stringify(emailPayload),
          'pending'
        ]
      );

      // Queue Customer Booking Acknowledgment Email
      if (dto.bookerEmail) {
        const customerOutboxEventKey = `booking-ack-${bookingId}`;
        const customerPayload = {
          reference,
          type: 'booking_acknowledgment',
          senderName: 'Comfort Chauffeurs',
          senderEmail: process.env.EMAIL_FROM || 'info@comfortchauffeur.com',
          subject: `Booking Request Received: ${reference} - Comfort Chauffeurs`,
          rawContent: `Dear ${dto.bookerName},\n\nThank you for choosing Comfort Chauffeurs. We have received your booking request (${reference}) for a ${vehicle.displayName}.\n\nJourney Details:\n• Reference: ${reference}\n• Vehicle: ${vehicle.displayName}\n• Service: ${dto.serviceType}\n• Pickup: ${dto.pickupAddress} (${dto.pickupDateTime})\n• Drop-off: ${dto.dropoffAddress} (${dto.requestedDropoffDateTime})\n• Passengers: ${dto.passengers}\n• Luggage: ${dto.largeSuitcases} large suitcases, ${dto.cabinBags} cabin bags\n\nOur operations team is reviewing your schedule and will confirm chauffeur assignment shortly.\n\nWarm regards,\nComfort Chauffeurs Concierge\ninfo@comfortchauffeur.com`,
          fullData: {
            ...safeDto,
            vehicleDisplayName: vehicle.displayName,
            reference
          },
          submittedAt
        };

        await client.query(
          `INSERT INTO email_outbox (
            event_key,
            associated_record_type,
            associated_record_id,
            template,
            recipient,
            reply_to,
            subject,
            payload,
            status
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            customerOutboxEventKey,
            'booking',
            bookingId,
            'booking_customer_acknowledgment',
            dto.bookerEmail,
            process.env.EMAIL_FROM || 'info@comfortchauffeur.com',
            `Booking Request Received [${reference}] - Comfort Chauffeurs`,
            JSON.stringify(customerPayload),
            'pending'
          ]
        );
      }
    });

    this.logger.log(`Created booking request ${reference} successfully`);

    // Tell the operations team straight away (in-app and push). Never blocks or fails the booking.
    this.notifications
      .notifyRoles({
        title: 'New booking request',
        body: `${reference}: ${dto.bookerName}, ${dto.pickupAddress} to ${dto.dropoffAddress}`.slice(0, 220),
        category: 'booking_update',
        reference,
        route: createdBookingId ? `/(admin)/booking/${createdBookingId}` : '/(admin)/bookings'
      })
      .catch(() => undefined);

    // A link the customer can use to pay the fare straight away. It is optional: unpaid bookings can be paid later.
    let paymentToken: string | undefined;
    if (quote && createdBookingId && quote.totalPence > 0) {
      try {
        const link: any = await this.paymentLinks.createCustomerLink((customerUserId || null) as any, {
          booking_id: createdBookingId,
          idempotency_key: `booking-pay-${createdBookingId}`,
          expires_in_hours: 72
        });
        paymentToken = link.token;
        // The payment link by email too, so the customer (or whoever pays for them) can pay any time in the next 72 hours.
        const web = (process.env.WEB_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
        await this.notifications.queueEmail({
          eventKey: `booking-paylink-${createdBookingId}`, recordType: 'booking', recordId: createdBookingId, template: 'payment_link', to: dto.bookerEmail,
          subject: `Pay for booking ${reference}`,
          payload: { reference, type: 'payment', rawContent: `Dear ${dto.bookerName},\n\nYour fare for booking ${reference} is £${(quote.totalPence / 100).toFixed(2)} including VAT. You can pay it securely by card (Visa, Mastercard or debit card) here:\n${web}/pay/${link.token}\n\nThis link works for 72 hours. You do not have to pay now: you can also pay later from your customer account.` }
        });
      } catch (e: any) {
        this.logger.warn(`Payment link not created for ${reference}: ${e?.message || e}`);
      }
    }

    return {
      reference,
      fare: quote
        ? {
            netPence: quote.netPence, vatPence: quote.vatPence, totalPence: quote.totalPence, vatRatePercent: quote.vatRatePercent, lines: quote.lines,
            // The services chosen, charged after the journey: shown with the fare so the customer sees what everything will cost.
            services: chosenServices.filter((x) => typeof x.netPence === 'number').map((x) => ({ code: x.code, name: x.name, description: x.description, netPence: x.netPence, vatPence: x.vatPence, totalPence: x.totalPence, vatIncluded: !!x.vatIncluded })),
            servicesTotalPence: chosenServices.reduce((s, x) => s + (typeof x.totalPence === 'number' ? x.totalPence : 0), 0),
            grandTotalPence: quote.totalPence + chosenServices.reduce((s, x) => s + (typeof x.totalPence === 'number' ? x.totalPence : 0), 0)
          }
        : undefined,
      paymentToken,
      status: 'requested',
      message: accountPending
        ? 'Your request has been received and is subject to availability and confirmation by Comfort Chauffeurs. We have emailed you a link: confirm your email address to open your customer portal.'
        : 'Your request has been received. Your booking is subject to availability and confirmation by Comfort Chauffeurs.',
      submittedAt,
      accountPending,
      existingAccount
    };
  }

  async getCustomerBookings(customerUserId: string) {
    // Only bookings already owned by this account are listed (claims go through ClaimsService).
    const res = await this.db.query(
      `SELECT b.id, b.public_reference, b.booking_type, b.booker_name, b.booker_email,
              b.booker_phone, b.is_passenger_booker, b.passenger_name, b.passenger_phone,
              b.status, b.assigned_quote_version_id, b.submitted_at, b.created_at,
              j.id as job_id, j.service_type, j.pickup_address, j.dropoff_address,
              j.pickup_at, j.requested_dropoff_at, j.passengers, j.large_suitcases,
              j.cabin_bags, j.special_baggage, j.hourly_hours, j.notes as job_notes,
              j.airport_details, j.services, j.return_journey, j.return_address, j.return_at, j.child_seats, j.airport_parking, v.display_name as vehicle_name, v.category as vehicle_category,
              v.public_image_path,
              EXISTS (SELECT 1 FROM assignments a WHERE a.job_id = j.id AND a.status = 'acknowledged') AS chauffeur_confirmed
       FROM bookings b
       LEFT JOIN LATERAL (
         SELECT * FROM booking_jobs x WHERE x.booking_id = b.id
         ORDER BY x.is_cancelled, x.job_sequence NULLS LAST, x.created_at LIMIT 1
       ) j ON TRUE
       LEFT JOIN vehicles v ON v.id = j.vehicle_id
       WHERE b.customer_user_id = $1
       ORDER BY b.created_at DESC`,
      [customerUserId]
    );

    return res.rows.map((r) => ({
      id: r.id,
      publicReference: r.public_reference,
      bookingType: r.booking_type,
      bookerName: r.booker_name,
      bookerEmail: r.booker_email,
      bookerPhone: r.booker_phone,
      isPassengerBooker: r.is_passenger_booker,
      passengerName: r.passenger_name,
      passengerPhone: r.passenger_phone,
      status: r.status,
      assignedQuoteVersionId: r.assigned_quote_version_id,
      submittedAt: r.submitted_at,
      createdAt: r.created_at,
      job: {
        id: r.job_id,
        serviceType: r.service_type,
        pickupAddress: r.pickup_address,
        dropoffAddress: r.dropoff_address,
        pickupAt: r.pickup_at,
        requestedDropoffAt: r.requested_dropoff_at,
        passengers: r.passengers,
        largeSuitcases: r.large_suitcases,
        cabinBags: r.cabin_bags,
        specialBaggage: r.special_baggage,
        hourlyHours: r.hourly_hours,
        notes: r.job_notes,
        airportDetails: r.airport_details,
        childSeats: r.child_seats ?? 0,
        airportParking: !!r.airport_parking,
        vehicleName: r.vehicle_name,
        vehicleCategory: r.vehicle_category,
        vehicleImagePath: r.public_image_path,
        // True only once the chauffeur has accepted the job; until then the customer is not told who is driving.
        chauffeurConfirmed: !!r.chauffeur_confirmed
      }
    }));
  }

  /** The accepted chauffeur and vehicle for a journey, as a customer may see them. Null until a chauffeur has accepted. */
  private async confirmedChauffeur(jobId: string) {
    const r = (
      await this.db.query(
        `SELECT c.full_name, c.phone, pv.make, pv.model, pv.colour, pv.registration_plate
         FROM assignments a
         JOIN chauffeurs c ON c.id = a.chauffeur_id
         JOIN booking_jobs j ON j.id = a.job_id
         LEFT JOIN physical_vehicles pv ON pv.id = j.assigned_vehicle_id
         WHERE a.job_id = $1 AND a.status = 'acknowledged' AND NOT j.is_cancelled
         ORDER BY a.acknowledged_at DESC NULLS LAST LIMIT 1`,
        [jobId]
      )
    ).rows[0];
    if (!r) return null;
    return {
      firstName: String(r.full_name || '').trim().split(/\s+/)[0] || null,
      phone: r.phone || null,
      vehicle: [r.colour, r.make, r.model].filter(Boolean).join(' ') || null,
      registration: r.registration_plate || null
    };
  }

  async getCustomerBookingByReference(reference: string, customerUserId: string) {
    const res = await this.db.query(
      `SELECT b.id, b.public_reference, b.booking_type, b.customer_user_id,
              b.booker_name, b.booker_email, b.booker_phone, b.is_passenger_booker,
              b.passenger_name, b.passenger_phone, b.status, b.assigned_quote_version_id,
              b.submitted_at, b.created_at,
              j.id as job_id, j.is_cancelled as job_cancelled, j.job_sequence, j.service_type, j.pickup_address, j.dropoff_address,
              j.pickup_at, j.requested_dropoff_at, j.passengers, j.large_suitcases,
              j.cabin_bags, j.special_baggage, j.hourly_hours, j.notes as job_notes,
              j.airport_details, j.services, j.return_journey, j.return_address, j.return_at, j.child_seats, j.airport_parking, v.display_name as vehicle_name, v.category as vehicle_category,
              v.public_image_path,
              EXISTS (SELECT 1 FROM assignments a WHERE a.job_id = j.id AND a.status = 'acknowledged') AS chauffeur_confirmed
       FROM bookings b
       LEFT JOIN booking_jobs j ON j.booking_id = b.id
       LEFT JOIN vehicles v ON v.id = j.vehicle_id
       WHERE b.public_reference = $1 OR b.id::text = $1
       ORDER BY j.is_cancelled NULLS LAST, j.job_sequence NULLS LAST, j.created_at`,
      [reference]
    );

    if (res.rows.length === 0) {
      throw new NotFoundException(`Booking '${reference}' was not found.`);
    }

    const b = res.rows[0];

    // Ownership is strictly by customer_user_id; email matching is not proof of identity.
    if (b.customer_user_id !== customerUserId) {
      throw new ForbiddenException('You do not have access to view this booking.');
    }

    // Who is driving: only once the chauffeur has accepted the job (first name, vehicle, registration and phone).
    const driver = b.chauffeur_confirmed && b.job_id ? await this.confirmedChauffeur(b.job_id) : null;

    // Fetch quotes and requests
    const [quotesRes, changesRes, cancRes] = await Promise.all([
      this.db.query(
        `SELECT id, version_number, status, total_pence, currency, issued_at, expires_at, created_at
         FROM quote_versions
         WHERE booking_id = $1 AND status != 'draft'
         ORDER BY version_number DESC`,
        [b.id]
      ),
      this.db.query(
        `SELECT * FROM change_requests WHERE booking_id = $1 ORDER BY created_at DESC`,
        [b.id]
      ),
      this.db.query(
        `SELECT * FROM cancellation_requests WHERE booking_id = $1 ORDER BY created_at DESC`,
        [b.id]
      )
    ]);

    return {
      id: b.id,
      publicReference: b.public_reference,
      bookingType: b.booking_type,
      bookerName: b.booker_name,
      bookerEmail: b.booker_email,
      bookerPhone: b.booker_phone,
      isPassengerBooker: b.is_passenger_booker,
      passengerName: b.passenger_name,
      passengerPhone: b.passenger_phone,
      status: b.status,
      assignedQuoteVersionId: b.assigned_quote_version_id,
      submittedAt: b.submitted_at,
      createdAt: b.created_at,
      // Every vehicle on the booking (extra vehicles added later included), so the customer sees them all.
      vehicles: res.rows.filter((r: any) => r.job_id && !r.job_cancelled).map((r: any) => ({
        jobId: r.job_id, vehicleName: r.vehicle_name, category: r.vehicle_category, passengers: r.passengers,
        largeSuitcases: r.large_suitcases ?? 0, cabinBags: r.cabin_bags ?? 0, childSeats: r.child_seats ?? 0
      })),
      chauffeurName: driver?.firstName ?? null,
      chauffeurPhone: driver?.phone ?? null,
      vehicleDescription: driver?.vehicle ?? null,
      vehicleReg: driver?.registration ?? null,
      job: {
        id: b.job_id,
        serviceType: b.service_type,
        pickupAddress: b.pickup_address,
        dropoffAddress: b.dropoff_address,
        pickupAt: b.pickup_at,
        requestedDropoffAt: b.requested_dropoff_at,
        passengers: b.passengers,
        largeSuitcases: b.large_suitcases,
        cabinBags: b.cabin_bags,
        specialBaggage: b.special_baggage,
        hourlyHours: b.hourly_hours,
        notes: b.job_notes,
        airportDetails: b.airport_details,
        services: b.services || [],
        returnJourney: !!b.return_journey,
        returnAddress: b.return_address || null,
        returnAt: b.return_at || null,
        childSeats: b.child_seats ?? 0,
        airportParking: !!b.airport_parking,
        vehicleName: b.vehicle_name,
        vehicleCategory: b.vehicle_category,
        vehicleImagePath: b.public_image_path,
        chauffeurConfirmed: !!b.chauffeur_confirmed
      },
      quotes: quotesRes.rows,
      changeRequests: changesRes.rows,
      cancellationRequests: cancRes.rows
    };
  }
}
