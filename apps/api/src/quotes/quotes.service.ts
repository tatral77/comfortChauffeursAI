import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Logger
} from '@nestjs/common';
import { percentOfPence } from '../common/money';
import { DatabaseService } from '../database/database.service';
import { EmailOutboxService } from '../outbox/email-outbox.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PricingService } from '../places/pricing.service';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import {
  QuoteVersionDto,
  QuoteLineDto,
  CreateQuoteDraftDto,
  UserProfile,
  QuoteStatus
} from '@comfort-chauffeurs/contracts';

@Injectable()
export class QuotesService {
  private readonly logger = new Logger(QuotesService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly emailOutboxService: EmailOutboxService,
    private readonly notificationsService: NotificationsService,
    private readonly pricing: PricingService
  ) {}

  /** staff = true adds what the airport services cost us and the margin; the customer's view never carries them. */
  private mapQuote(row: any, lines: any[], staff = false): QuoteVersionDto {
    return {
      id: row.id,
      bookingId: row.booking_id,
      versionNumber: row.version_number,
      status: row.status as QuoteStatus,
      currency: row.currency,
      subtotalPence: row.subtotal_pence,
      vatPence: row.vat_pence,
      extrasPence: row.extras_pence,
      discountPence: row.discount_pence,
      totalPence: row.total_pence,
      inclusions: row.inclusions || [],
      exclusions: row.exclusions || [],
      termsAndConditions: row.terms_and_conditions,
      itinerarySnapshot:
        typeof row.itinerary_snapshot === 'object'
          ? row.itinerary_snapshot
          : JSON.parse(row.itinerary_snapshot || '{}'),
      lines: lines.map((l) => ({
        id: l.id,
        lineType: l.line_type,
        description: l.description,
        unitPricePence: l.unit_price_pence,
        quantity: l.quantity,
        totalPricePence: l.total_price_pence,
        ...(l.service_code ? { serviceCode: l.service_code } : {}),
        ...(staff && (l.unit_cost_pence ?? l.unitCostPence) != null
          ? {
              unitCostPence: l.unit_cost_pence ?? l.unitCostPence,
              supplierName: l.supplier_name ?? l.supplierName ?? null,
              marginPence: l.total_price_pence - (l.unit_cost_pence ?? l.unitCostPence) * l.quantity
            }
          : {})
      })),
      expiresAt: row.expires_at,
      issuedAt: row.issued_at,
      createdAt: row.created_at
    };
  }


  /** The office mailbox that receives a copy of every quotation event (configurable, defaults to the published address). */
  private officeEmail(): string {
    return process.env.BOOKING_TO_EMAIL || process.env.CONTACT_TO_EMAIL || BUSINESS_INFO.email;
  }

  /**
   * Queues one outbox email. Each recipient gets its own row (own event key, retries and delivery state),
   * so a failure for one address never blocks the other.
   */
  private async queueEmail(
    db: { query: (text: string, params?: any[]) => Promise<any> },
    row: { eventKey: string; quoteId: string; template: string; recipient: string; replyTo?: string; subject: string; payload: object }
  ) {
    await db.query(
      `INSERT INTO email_outbox (event_key, associated_record_type, associated_record_id, template, recipient, reply_to, subject, payload)
       VALUES ($1, 'quote', $2, $3, $4, $5, $6, $7)`,
      [row.eventKey, row.quoteId, row.template, row.recipient, row.replyTo || null, row.subject, JSON.stringify(row.payload)]
    );
  }

  async getQuotesForBooking(bookingId: string, user: UserProfile): Promise<QuoteVersionDto[]> {
    const isStaff = user.roles.some((r) =>
      ['admin', 'operations', 'finance', 'customer_support'].includes(r)
    );

    // If customer, verify ownership of booking
    if (!isStaff) {
      const bRes = await this.db.query(
        `SELECT customer_user_id FROM bookings WHERE id = $1`,
        [bookingId]
      );
      if (bRes.rows.length === 0 || bRes.rows[0].customer_user_id !== user.id) {
        throw new ForbiddenException('Access denied to quotes for this booking.');
      }
    }

    const quotesRes = await this.db.query(
      `SELECT * FROM quote_versions
       WHERE booking_id = $1 ${isStaff ? '' : "AND status IN ('issued', 'accepted', 'declined', 'expired')"}
       ORDER BY version_number DESC`,
      [bookingId]
    );

    const result: QuoteVersionDto[] = [];
    for (const q of quotesRes.rows) {
      const linesRes = await this.db.query(
        `SELECT * FROM quote_lines WHERE quote_version_id = $1 ORDER BY created_at ASC`,
        [q.id]
      );
      result.push(this.mapQuote(q, linesRes.rows, isStaff));
    }

    return result;
  }

  async getQuoteById(quoteId: string, user: UserProfile): Promise<QuoteVersionDto> {
    const qRes = await this.db.query(`SELECT * FROM quote_versions WHERE id = $1`, [quoteId]);
    if (qRes.rows.length === 0) {
      throw new NotFoundException(`Quote with ID '${quoteId}' was not found.`);
    }

    const quote = qRes.rows[0];
    const isStaff = user.roles.some((r) =>
      ['admin', 'operations', 'finance', 'customer_support'].includes(r)
    );

    if (!isStaff) {
      const bRes = await this.db.query(`SELECT customer_user_id FROM bookings WHERE id = $1`, [
        quote.booking_id
      ]);
      if (bRes.rows.length === 0 || bRes.rows[0].customer_user_id !== user.id) {
        throw new ForbiddenException('Access denied to this quote.');
      }
      if (quote.status === 'draft') {
        throw new NotFoundException('Quote is currently in draft.');
      }
    }

    const linesRes = await this.db.query(
      `SELECT * FROM quote_lines WHERE quote_version_id = $1 ORDER BY created_at ASC`,
      [quote.id]
    );

    return this.mapQuote(quote, linesRes.rows, isStaff);
  }

  /**
   * The airport services a booking's airport offers, with our usual customer price as a starting point, for adding to a quotation.
   * The company price is not stored (it differs by supplier and airport): staff enter it on the line.
   */
  async airportServicesForBooking(bookingId: string) {
    const r = (await this.db.query(
      `SELECT j.service_type, j.passengers, j.airport_details FROM bookings b JOIN booking_jobs j ON j.booking_id = b.id WHERE b.id::text = $1 OR b.public_reference = $1 LIMIT 1`, [bookingId]
    )).rows[0];
    if (!r) throw new NotFoundException('Booking not found.');
    const d = typeof r.airport_details === 'string' ? JSON.parse(r.airport_details || '{}') : (r.airport_details || {});
    const airportCode = String(d.arrivalAirport || d.departureAirport || '').toUpperCase() || null;
    if (!airportCode) return { airportCode: null, services: [] as any[] };
    const vat = await this.pricing.vatConfig();
    const offered = (await this.pricing.offeredServices(airportCode, r.service_type)).filter((s: any) => (s.airportCodes || []).includes(airportCode));
    const services: any[] = [];
    for (const s of offered) {
      const priced = await this.pricing.priceServices([s.code], r.service_type, airportCode, Number(r.passengers) || 1, {}, vat);
      const item = priced.items[0];
      services.push({ code: s.code, name: s.name, unitLabel: s.unitLabel || null, perUnit: !!s.perUnit, maxQuantity: s.maxQuantity, summary: s.summary, suggestedNetPence: item ? item.netPence : null, suggestedQuantity: item ? item.quantity : 1, problem: priced.problems[0]?.message || null });
    }
    return { airportCode, services };
  }

  async createDraftQuote(dto: CreateQuoteDraftDto, staffUser: UserProfile): Promise<QuoteVersionDto> {
    // 1. Verify booking exists
    const bRes = await this.db.query(
      `SELECT b.*, j.service_type, j.pickup_address, j.dropoff_address, j.pickup_at, j.requested_dropoff_at,
              j.passengers, j.large_suitcases, j.cabin_bags, v.display_name AS vehicle_name
       FROM bookings b
       LEFT JOIN booking_jobs j ON j.booking_id = b.id
       LEFT JOIN vehicles v ON j.vehicle_id = v.id
       WHERE b.id = $1`,
      [dto.bookingId]
    );

    if (bRes.rows.length === 0) {
      throw new NotFoundException(`Booking with ID '${dto.bookingId}' not found.`);
    }

    const booking = bRes.rows[0];

    // Determine next version number
    const vRes = await this.db.query(
      `SELECT COALESCE(MAX(version_number), 0) + 1 AS next_version
       FROM quote_versions WHERE booking_id = $1`,
      [dto.bookingId]
    );
    const nextVersion: number = vRes.rows[0].next_version;

    // Server-computed line totals & subtotals
    let subtotalPence = 0;
    let extrasPence = 0;

    const money = (v: any, what: string) => {
      if (!Number.isInteger(v) || v < 0) throw new BadRequestException(`${what} must be a whole number of pence, zero or more.`);
      return v as number;
    };
    const computedLines = dto.lines.map((l: any) => {
      if (l.lineType === 'airport_service') {
        if (!/^[a-z0-9_]{2,40}$/.test(String(l.serviceCode || ''))) throw new BadRequestException('Choose the airport service for that line.');
        money(l.unitCostPence, `The company price for ${l.description || 'the airport service'}`);
        money(l.unitPricePence, `The customer price for ${l.description || 'the airport service'}`);
        if (!Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > 50) throw new BadRequestException('The quantity of an airport service is 1 to 50.');
      }
      const lineTotal = l.unitPricePence * l.quantity;
      if (['airport_parking', 'dropoff_fee', 'extra_stop', 'airport_service', 'other'].includes(l.lineType)) {
        extrasPence += lineTotal;
      } else if (l.lineType !== 'discount') {
        subtotalPence += lineTotal;
      }
      return {
        ...l,
        totalPricePence: lineTotal
      };
    });

    const discountPence = dto.discountPence || 0;
    const vatPence =
      dto.vatPence !== undefined
        ? dto.vatPence
        : percentOfPence(subtotalPence + extrasPence - discountPence, 2000); // 20% standard VAT
    const totalPence = subtotalPence + extrasPence - discountPence + vatPence;

    const itinerarySnapshot = {
      bookingReference: booking.public_reference,
      vehicle: booking.vehicle_name,
      serviceType: booking.service_type,
      pickup: booking.pickup_address,
      dropoff: booking.dropoff_address,
      pickupAt: booking.pickup_at,
      requestedDropoffAt: booking.requested_dropoff_at,
      passengers: booking.passengers,
      largeSuitcases: booking.large_suitcases,
      cabinBags: booking.cabin_bags
    };

    return this.db.transaction(async (client) => {
      const qRes = await client.query(
        `INSERT INTO quote_versions (
          booking_id,
          version_number,
          status,
          currency,
          subtotal_pence,
          vat_pence,
          extras_pence,
          discount_pence,
          total_pence,
          inclusions,
          exclusions,
          terms_and_conditions,
          itinerary_snapshot,
          created_by_user_id
        ) VALUES ($1, $2, 'draft', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        RETURNING *`,
        [
          dto.bookingId,
          nextVersion,
          dto.currency || 'GBP',
          subtotalPence,
          vatPence,
          extrasPence,
          discountPence,
          totalPence,
          dto.inclusions || ['Executive Chauffeur', 'Complimentary onboard Wi-Fi', 'Bottled Mineral Water'],
          dto.exclusions || ['Gratuities (at client discretion)'],
          dto.termsAndConditions || 'Subject to Comfort Chauffeurs London Terms & Conditions.',
          JSON.stringify(itinerarySnapshot),
          staffUser.id
        ]
      );

      const quote = qRes.rows[0];

      for (const line of computedLines) {
        await client.query(
          `INSERT INTO quote_lines (
            quote_version_id,
            line_type,
            description,
            unit_price_pence,
            quantity,
            total_price_pence,
            service_code,
            unit_cost_pence,
            supplier_name
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [quote.id, line.lineType, line.description, line.unitPricePence, line.quantity, line.totalPricePence,
            line.lineType === 'airport_service' ? line.serviceCode : null,
            line.lineType === 'airport_service' ? line.unitCostPence : null,
            line.lineType === 'airport_service' ? String(line.supplierName || '').trim().slice(0, 120) || null : null]
        );
      }

      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, 'operations', 'quote', $2, 'create_draft', $3)`,
        [staffUser.id, quote.id, JSON.stringify({ versionNumber: nextVersion, totalPence })]
      );

      // The saved lines, in the shape the database returns them, so the answer reads the same as a later fetch.
      return this.mapQuote(quote, computedLines.map((l: any) => ({
        line_type: l.lineType, description: l.description, unit_price_pence: l.unitPricePence, quantity: l.quantity, total_price_pence: l.totalPricePence,
        service_code: l.lineType === 'airport_service' ? l.serviceCode : null,
        unit_cost_pence: l.lineType === 'airport_service' ? l.unitCostPence : null,
        supplier_name: l.lineType === 'airport_service' ? String(l.supplierName || '').trim().slice(0, 120) || null : null
      })), true);
    });
  }

  private buildQuotationPayload(quote: any, booking: any, lines: any[], expiresAt: Date) {
    const webBaseUrl = process.env.WEB_BASE_URL || 'https://comfortchauffeur.com';
    const totalFormatted = `£${(quote.total_pence / 100).toFixed(2)}`;
    const expiresAtFormatted = expiresAt.toLocaleString('en-GB', {
      dateStyle: 'full',
      timeStyle: 'short'
    });

    const mappedLines = lines.map((l) => ({
      description: l.description,
      lineType: l.line_type,
      quantity: l.quantity,
      unitPricePence: l.unit_price_pence,
      totalPricePence: l.total_price_pence
    }));

    const airportDetails = typeof booking.airport_details === 'object' && booking.airport_details !== null
      ? booking.airport_details
      : (typeof booking.airport_details === 'string' ? JSON.parse(booking.airport_details || '{}') : {});

    return {
      reference: booking.public_reference,
      type: 'quote_issued',
      quoteId: quote.id,
      versionNumber: quote.version_number,
      customerName: booking.booker_name,
      customerEmail: booking.booker_email,
      customerPhone: booking.booker_phone,
      senderName: 'Comfort Chauffeurs London',
      senderEmail: 'info@comfortchauffeur.com',
      subject: `Official Quotation: #${booking.public_reference} (Version ${quote.version_number}) — Comfort Chauffeurs London`,
      expiresAt: expiresAt.toISOString(),
      expiresAtFormatted,
      subtotalPence: quote.subtotal_pence,
      vatPence: quote.vat_pence,
      extrasPence: quote.extras_pence,
      discountPence: quote.discount_pence,
      totalPence: quote.total_pence,
      totalFormatted,
      currency: quote.currency || 'GBP',
      inclusions: Array.isArray(quote.inclusions) ? quote.inclusions : [],
      exclusions: Array.isArray(quote.exclusions) ? quote.exclusions : [],
      termsAndConditions: quote.terms_and_conditions,
      lines: mappedLines,
      itinerary: {
        vehicle: booking.vehicle_name || 'Executive Chauffeur Vehicle',
        serviceType: booking.service_type || 'Executive Transfer',
        pickupAddress: booking.pickup_address,
        dropoffAddress: booking.dropoff_address,
        pickupAt: booking.pickup_at ? new Date(booking.pickup_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '',
        requestedDropoffAt: booking.requested_dropoff_at ? new Date(booking.requested_dropoff_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '',
        passengers: booking.passengers,
        largeSuitcases: booking.large_suitcases,
        cabinBags: booking.cabin_bags,
        flightNumber: airportDetails.flightNumber || '',
        airline: airportDetails.airline || '',
        airport: airportDetails.airport || '',
        terminal: airportDetails.terminal || '',
        signboardName: airportDetails.signboardName || ''
      },
      reviewUrl: `${webBaseUrl}/customer/quotes/${quote.id}`,
      submittedAt: new Date().toISOString()
    };
  }

  async deleteDraftQuote(quoteId: string, staffUser: UserProfile): Promise<{ success: boolean }> {
    const q = (await this.db.query(`SELECT id, booking_id, version_number, status FROM quote_versions WHERE id = $1`, [quoteId])).rows[0];
    if (!q) throw new NotFoundException(`Quote with ID '${quoteId}' was not found.`);
    if (q.status !== 'draft') throw new BadRequestException(`Only drafts can be removed. This quotation is '${q.status}'.`);
    await this.db.query(`DELETE FROM quote_versions WHERE id = $1 AND status = 'draft'`, [quoteId]);
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1, 'staff', 'quote_version', $2, 'quote.draft_deleted', $3)`,
      [staffUser.id, quoteId, JSON.stringify({ bookingId: q.booking_id, versionNumber: q.version_number })]
    );
    return { success: true };
  }

  async issueQuote(quoteId: string, staffUser: UserProfile): Promise<QuoteVersionDto> {
    const qRes = await this.db.query(`SELECT * FROM quote_versions WHERE id = $1`, [quoteId]);
    if (qRes.rows.length === 0) {
      throw new NotFoundException(`Quote with ID '${quoteId}' was not found.`);
    }

    const quote = qRes.rows[0];
    if (quote.status !== 'draft') {
      throw new BadRequestException(`Cannot issue quote with status '${quote.status}'. Only drafts can be issued.`);
    }

    const bookingRes = await this.db.query(
      `SELECT b.*, j.service_type, j.pickup_address, j.dropoff_address, j.pickup_at, j.requested_dropoff_at,
              j.passengers, j.large_suitcases, j.cabin_bags, j.airport_details,
              v.display_name AS vehicle_name
       FROM bookings b
       LEFT JOIN booking_jobs j ON j.booking_id = b.id
       LEFT JOIN vehicles v ON j.vehicle_id = v.id
       WHERE b.id = $1`,
      [quote.booking_id]
    );

    if (bookingRes.rows.length === 0) {
      throw new NotFoundException(`Booking with ID '${quote.booking_id}' not found.`);
    }

    const booking = bookingRes.rows[0];
    const validityHours = 72; // default 72 hours
    const expiresAt = new Date(Date.now() + validityHours * 60 * 60 * 1000);

    const linesRes = await this.db.query(
      `SELECT * FROM quote_lines WHERE quote_version_id = $1 ORDER BY created_at ASC`,
      [quote.id]
    );

    const emailPayload = this.buildQuotationPayload(quote, booking, linesRes.rows, expiresAt);

    const issuedQuote = await this.db.transaction(async (client) => {
      // 1. Supersede any currently active issued quote for this booking
      await client.query(
        `UPDATE quote_versions
         SET status = 'superseded', updated_at = NOW()
         WHERE booking_id = $1 AND status = 'issued'`,
        [quote.booking_id]
      );

      // 2. Mark this quote as issued
      const updatedQuoteRes = await client.query(
        `UPDATE quote_versions
         SET status = 'issued',
             issued_at = NOW(),
             expires_at = $1,
             updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [expiresAt, quote.id]
      );

      // 3. Update booking status
      await client.query(
        `UPDATE bookings
         SET status = 'awaiting_acceptance',
             assigned_quote_version_id = $1,
             updated_at = NOW()
         WHERE id = $2`,
        [quote.id, quote.booking_id]
      );

      // 4. Queue Outbox Notifications: the client, and a copy for the office
      await this.queueEmail(client, {
        eventKey: `quote-issued-${quote.id}-${Date.now()}`,
        quoteId: quote.id,
        template: 'quote_issued',
        recipient: booking.booker_email,
        replyTo: this.officeEmail(),
        subject: emailPayload.subject,
        payload: emailPayload
      });
      await this.queueEmail(client, {
        eventKey: `quote-issued-office-${quote.id}-${Date.now()}`,
        quoteId: quote.id,
        template: 'quote_issued',
        recipient: this.officeEmail(),
        replyTo: booking.booker_email,
        subject: `Quotation sent to ${booking.booker_email}: ${emailPayload.subject}`,
        payload: { ...emailPayload, subject: `Quotation sent to ${booking.booker_email}: ${emailPayload.subject}` }
      });

      // 5. Audit Log
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, 'operations', 'quote', $2, 'issue', $3)`,
        [staffUser.id, quote.id, JSON.stringify({ versionNumber: quote.version_number, expiresAt })]
      );

      return this.mapQuote(updatedQuoteRes.rows[0], linesRes.rows, true);
    });

    // Flush outbox delivery immediately in background
    this.emailOutboxService.processOutbox().catch((err) => {
      this.logger.warn(`Failed to immediately process outbox for quote ${quote.id}: ${err.message}`);
    });

    // Dispatch mobile push notification & in-app alert to customer if account exists
    if (booking.customer_user_id) {
      this.notificationsService.createNotification({
        userId: booking.customer_user_id,
        title: 'New Quotation Ready',
        body: `Quotation for booking #${booking.public_reference} is ready for review (${emailPayload.totalFormatted}).`,
        category: 'quote',
        reference: booking.public_reference,
        data: {
          quoteId: quote.id,
          bookingId: booking.id,
          bookingReference: booking.public_reference,
          url: `/customer/quotes/${quote.id}`
        }
      }).catch((err) => {
        this.logger.warn(`Failed to dispatch quotation notification for user ${booking.customer_user_id}: ${err.message}`);
      });
    }

    return issuedQuote;
  }

  async sendQuoteEmail(quoteId: string, staffUser: UserProfile): Promise<{ success: boolean; message: string }> {
    const qRes = await this.db.query(`SELECT * FROM quote_versions WHERE id = $1`, [quoteId]);
    if (qRes.rows.length === 0) {
      throw new NotFoundException(`Quote with ID '${quoteId}' was not found.`);
    }

    const quote = qRes.rows[0];
    const bookingRes = await this.db.query(
      `SELECT b.*, j.service_type, j.pickup_address, j.dropoff_address, j.pickup_at, j.requested_dropoff_at,
              j.passengers, j.large_suitcases, j.cabin_bags, j.airport_details,
              v.display_name AS vehicle_name
       FROM bookings b
       LEFT JOIN booking_jobs j ON j.booking_id = b.id
       LEFT JOIN vehicles v ON j.vehicle_id = v.id
       WHERE b.id = $1`,
      [quote.booking_id]
    );

    if (bookingRes.rows.length === 0) {
      throw new NotFoundException(`Booking associated with quote '${quoteId}' was not found.`);
    }

    const booking = bookingRes.rows[0];
    const linesRes = await this.db.query(
      `SELECT * FROM quote_lines WHERE quote_version_id = $1 ORDER BY created_at ASC`,
      [quote.id]
    );

    const expiresAt = quote.expires_at ? new Date(quote.expires_at) : new Date(Date.now() + 72 * 3600 * 1000);
    const emailPayload = this.buildQuotationPayload(quote, booking, linesRes.rows, expiresAt);

    await this.queueEmail(this.db, {
      eventKey: `quote-send-${quote.id}-${Date.now()}`,
      quoteId: quote.id,
      template: 'quote_issued',
      recipient: booking.booker_email,
      replyTo: this.officeEmail(),
      subject: emailPayload.subject,
      payload: emailPayload
    });
    await this.queueEmail(this.db, {
      eventKey: `quote-send-office-${quote.id}-${Date.now()}`,
      quoteId: quote.id,
      template: 'quote_issued',
      recipient: this.officeEmail(),
      replyTo: booking.booker_email,
      subject: `Quotation re-sent to ${booking.booker_email}: ${emailPayload.subject}`,
      payload: { ...emailPayload, subject: `Quotation re-sent to ${booking.booker_email}: ${emailPayload.subject}` }
    });

    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1, 'operations', 'quote', $2, 'send_email', $3)`,
      [staffUser.id, quote.id, JSON.stringify({ recipient: booking.booker_email, versionNumber: quote.version_number })]
    );

    // Trigger immediate outbox delivery
    this.emailOutboxService.processOutbox().catch((err) => {
      this.logger.warn(`Failed to process outbox after sending quote email: ${err.message}`);
    });

    if (booking.customer_user_id) {
      this.notificationsService.createNotification({
        userId: booking.customer_user_id,
        title: 'Quotation Dispatched',
        body: `Quotation for booking #${booking.public_reference} has been sent to your email (${emailPayload.totalFormatted}).`,
        category: 'quote',
        reference: booking.public_reference,
        data: {
          quoteId: quote.id,
          bookingId: booking.id,
          bookingReference: booking.public_reference,
          url: `/customer/quotes/${quote.id}`
        }
      }).catch(() => {});
    }

    return {
      success: true,
      message: `Quotation email successfully queued and sent to ${booking.booker_email}.`
    };
  }

  async acceptQuote(quoteId: string, user: UserProfile): Promise<QuoteVersionDto> {
    const qRes = await this.db.query(`SELECT * FROM quote_versions WHERE id = $1`, [quoteId]);
    if (qRes.rows.length === 0) {
      throw new NotFoundException(`Quote with ID '${quoteId}' was not found.`);
    }

    const quote = qRes.rows[0];

    // Check ownership
    const bRes = await this.db.query(`SELECT * FROM bookings WHERE id = $1`, [quote.booking_id]);
    const booking = bRes.rows[0];

    const isStaff = user.roles.some((r) => ['admin', 'operations'].includes(r));
    if (!isStaff && booking.customer_user_id !== user.id) {
      throw new ForbiddenException('You do not have permission to accept this quote.');
    }

    if (quote.status !== 'issued') {
      throw new ConflictException(`Cannot accept quote with status '${quote.status}'. Only active issued quotes can be accepted.`);
    }

    if (quote.expires_at && new Date(quote.expires_at) < new Date()) {
      await this.db.query(`UPDATE quote_versions SET status = 'expired' WHERE id = $1`, [quote.id]);
      throw new ConflictException('This quotation has expired. Please contact our office for a refreshed quote.');
    }

    const accepted = await this.db.transaction(async (client) => {
      // Update quote status to accepted
      const updRes = await client.query(
        `UPDATE quote_versions
         SET status = 'accepted', updated_at = NOW()
         WHERE id = $1 AND status = 'issued'
         RETURNING *`,
        [quote.id]
      );

      if (updRes.rows.length === 0) {
        throw new ConflictException('Quote state changed concurrently. Please refresh.');
      }

      // Record Acceptance audit record
      await client.query(
        `INSERT INTO quote_acceptances (quote_version_id, accepted_by_user_id)
         VALUES ($1, $2)`,
        [quote.id, user.id]
      );

      // Transition booking to confirmed under Phase 2 offline commercial policy
      await client.query(
        `UPDATE bookings
         SET status = 'confirmed',
             updated_at = NOW()
         WHERE id = $1`,
        [quote.booking_id]
      );

      // Notify office
      const emailPayload = {
        reference: booking.public_reference,
        type: 'quote_accepted',
        senderName: user.fullName,
        senderEmail: user.email,
        subject: `Quote Accepted: ${booking.public_reference} (Version ${quote.version_number})`,
        rawContent: `Client ${user.fullName} (${user.email}) has accepted Quotation Version ${quote.version_number} for booking ${booking.public_reference}.\n\nBooking status is now CONFIRMED. Total: £${(quote.total_pence / 100).toFixed(2)}.`,
        fullData: {
          publicReference: booking.public_reference,
          quoteId: quote.id,
          acceptedBy: user.email
        },
        submittedAt: new Date().toISOString()
      };

      await this.queueEmail(client, {
        eventKey: `quote-accepted-${quote.id}-${Date.now()}`,
        quoteId: quote.id,
        template: 'quote_accepted',
        recipient: this.officeEmail(),
        replyTo: user.email,
        subject: `Quote Accepted: ${booking.public_reference}`,
        payload: emailPayload
      });

      // Confirmation to the client. Wording records the acceptance only: it does not promise a
      // chauffeur, vehicle or payment, which are arranged by the office afterwards.
      const acceptedTotal = `£${(quote.total_pence / 100).toFixed(2)}`;
      await this.queueEmail(client, {
        eventKey: `quote-accepted-client-${quote.id}-${Date.now()}`,
        quoteId: quote.id,
        template: 'acceptance_confirmation',
        recipient: booking.booker_email,
        replyTo: this.officeEmail(),
        subject: `Quotation accepted [${booking.public_reference}] - Comfort Chauffeurs`,
        payload: {
          reference: booking.public_reference,
          type: 'acceptance_confirmation',
          senderName: 'Comfort Chauffeurs',
          senderEmail: this.officeEmail(),
          subject: `Quotation accepted [${booking.public_reference}] - Comfort Chauffeurs`,
          rawContent:
            `Dear ${booking.booker_name || 'Client'},\n\n` +
            `Thank you. We have recorded your acceptance of quotation version ${quote.version_number} for booking ${booking.public_reference}.\n\n` +
            `Accepted total: ${acceptedTotal}\n\n` +
            `Our team will contact you to confirm the remaining arrangements for your journey. ` +
            `If anything needs to change, reply to this email or call ${BUSINESS_INFO.phone}.\n\n` +
            `Warm regards,\nComfort Chauffeurs\n${BUSINESS_INFO.email}`,
          fullData: { reference: booking.public_reference, vehicleDisplayName: undefined },
          submittedAt: new Date().toISOString()
        }
      });

      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, 'customer', 'quote', $2, 'accept', $3)`,
        [user.id, quote.id, JSON.stringify({ bookingId: quote.booking_id, versionNumber: quote.version_number })]
      );

      const linesRes = await client.query(
        `SELECT * FROM quote_lines WHERE quote_version_id = $1 ORDER BY created_at ASC`,
        [quote.id]
      );

      return this.mapQuote(updRes.rows[0], linesRes.rows);
    });

    // Deliver the confirmation emails now rather than waiting for the next worker tick.
    this.emailOutboxService.processOutbox().catch((err) => {
      this.logger.warn(`Failed to immediately process outbox after quote acceptance: ${err.message}`);
    });
    this.notificationsService
      .notifyRoles({
        title: 'Quotation accepted',
        body: `${booking.public_reference}: ${user.fullName || 'The client'} accepted version ${quote.version_number}. Booking is confirmed.`,
        category: 'quote',
        reference: booking.public_reference,
        route: `/(admin)/booking/${quote.booking_id}`
      })
      .catch(() => undefined);
    return accepted;
  }

  async declineQuote(quoteId: string, user: UserProfile, reason?: string): Promise<QuoteVersionDto> {
    const qRes = await this.db.query(`SELECT * FROM quote_versions WHERE id = $1`, [quoteId]);
    if (qRes.rows.length === 0) {
      throw new NotFoundException(`Quote with ID '${quoteId}' was not found.`);
    }

    const quote = qRes.rows[0];
    const bRes = await this.db.query(`SELECT * FROM bookings WHERE id = $1`, [quote.booking_id]);
    const booking = bRes.rows[0];

    const isStaff = user.roles.some((r) => ['admin', 'operations'].includes(r));
    if (!isStaff && booking.customer_user_id !== user.id) {
      throw new ForbiddenException('You do not have permission to decline this quote.');
    }

    if (quote.status !== 'issued') {
      throw new ConflictException(`Cannot decline quote with status '${quote.status}'.`);
    }

    const declined = await this.db.transaction(async (client) => {
      const updRes = await client.query(
        `UPDATE quote_versions
         SET status = 'declined', updated_at = NOW()
         WHERE id = $1 AND status = 'issued'
         RETURNING *`,
        [quote.id]
      );

      // Declining a price is not cancelling the journey: the booking goes back to "requested" so staff can send a new quotation.
      // (To cancel, the customer uses a cancellation request.)
      await client.query(
        `UPDATE bookings
         SET status = 'requested', updated_at = NOW()
         WHERE id = $1 AND status IN ('awaiting_acceptance', 'requested')`,
        [quote.booking_id]
      );

      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, 'customer', 'quote', $2, 'decline', $3)`,
        [user.id, quote.id, JSON.stringify({ bookingId: quote.booking_id, reason: reason || null })]
      );

      const linesRes = await client.query(
        `SELECT * FROM quote_lines WHERE quote_version_id = $1 ORDER BY created_at ASC`,
        [quote.id]
      );

      return this.mapQuote(updRes.rows[0], linesRes.rows);
    });

    // Staff hear about it straight away and can send a revised quotation. Never blocks the customer.
    this.notificationsService
      .notifyRoles({
        title: 'Quotation declined',
        body: `${booking.public_reference}: ${user.fullName || 'The client'} declined version ${quote.version_number}.${reason ? ` Reason: ${String(reason).slice(0, 120)}` : ''} The booking is open again for a new quotation.`.slice(0, 220),
        category: 'booking_update',
        reference: booking.public_reference,
        route: `/(admin)/booking/${booking.id}`
      })
      .catch(() => undefined);

    return declined;
  }
}
