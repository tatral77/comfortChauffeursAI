import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException
} from '@nestjs/common';
import { percentOfPence, percentToBasisPoints, allocatePence } from '../common/money';
import { PaymentLinksService } from './payment-links.service';
import { RefundsService } from './refunds.service';
import { LedgerService, ACC } from '../ledger/ledger.service';
import { DatabaseService } from '../database/database.service';
import { PaymentAdapter } from './payment-adapter';
import {
  PricingCalculationDto,
  CreatePaymentIntentDto,
  CreateInvoiceDto,
  CreateCreditNoteDto,
  RequestRefundDto,
  CreateSettlementBatchDto,
  ExecutePayoutDto,
  FinancialExportQueryDto
} from './dto/finance.dto';

@Injectable()
export class FinanceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly paymentAdapter: PaymentAdapter,
    private readonly links: PaymentLinksService,
    private readonly refundsV2: RefundsService,
    private readonly ledger: LedgerService
  ) {}

  // 1. PRICING RULES & SERVER-SIDE CALCULATION
  async calculatePricing(dto: PricingCalculationDto) {
    const rulesRes = await this.db.query(
      `SELECT * FROM pricing_rule_versions
       WHERE service_type = $1 AND vehicle_category = $2 AND is_active = true
       ORDER BY effective_from DESC LIMIT 1;`,
      [dto.serviceType, dto.vehicleCategory]
    );

    let rule = rulesRes.rows[0];
    if (!rule) {
      // Fallback to generic pricing rule
      rule = {
        version_code: 'DEFAULT-2026',
        base_fee_pence: 9500,
        minimum_hours: dto.serviceType === 'hourly-hire' ? 6 : 0,
        hourly_rate_pence: 6500,
        per_mile_pence: 350,
        per_stop_fee_pence: 2500,
        waiting_per_hour_pence: 5000,
        airport_pickup_surcharge_pence: 3500,
        night_surcharge_percent: 20.00
      };
    }

    const baseFeePence = Number(rule.base_fee_pence);
    const miles = dto.estimatedMiles || 0;
    const mileageFeePence = Math.round(miles * Number(rule.per_mile_pence));

    let durationFeePence = 0;
    if (dto.serviceType === 'hourly-hire') {
      const minHours = Number(rule.minimum_hours) || 6;
      const hours = Math.max(minHours, dto.durationHours || minHours);
      durationFeePence = Math.round(hours * Number(rule.hourly_rate_pence));
    }

    const stops = dto.stopCount || 0;
    const stopFeesPence = Math.round(stops * Number(rule.per_stop_fee_pence));

    const waitingHours = dto.waitingHours || 0;
    const waitingFeePence = Math.round(waitingHours * Number(rule.waiting_per_hour_pence));

    const airportSurchargePence = dto.isAirportPickup ? Number(rule.airport_pickup_surcharge_pence) : 0;

    let subtotalPence = baseFeePence + mileageFeePence + durationFeePence + stopFeesPence + waitingFeePence + airportSurchargePence;

    let nightSurchargePence = 0;
    if (dto.isNightService) {
      nightSurchargePence = percentOfPence(subtotalPence, percentToBasisPoints(String(rule.night_surcharge_percent)));
      subtotalPence += nightSurchargePence;
    }

    // Standard UK VAT (20%)
    const estimatedTaxPence = percentOfPence(subtotalPence, 2000);
    const totalPence = subtotalPence + estimatedTaxPence;

    return {
      ruleVersionCode: rule.version_code,
      baseFeePence,
      mileageFeePence,
      durationFeePence,
      stopFeesPence,
      waitingFeePence,
      airportSurchargePence,
      nightSurchargePence,
      subtotalPence,
      estimatedTaxPence,
      totalPence,
      currency: 'GBP'
    };
  }

  // 2. CUSTOMER PAYMENTS (Intents, Idempotency, and Authoritative Totals)
  async createPaymentIntent(user: any, dto: CreatePaymentIntentDto) {
    // 1. Fetch booking with locking check
    const bkRes = await this.db.query(
      `SELECT b.*, p.email as customer_email, p.full_name as customer_name
       FROM bookings b
       LEFT JOIN profiles p ON p.id = b.customer_user_id
       WHERE b.id = $1;`,
      [dto.bookingId]
    );

    if (bkRes.rows.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bkRes.rows[0];
    const roles: string[] = user?.roles || [];
    const isStaff = roles.some((r) => ['admin', 'operations', 'finance'].includes(r));

    if (!isStaff && booking.customer_user_id !== user?.id) {
      throw new ForbiddenException('Access denied to this booking payment.');
    }

    // 2. Fetch authoritative accepted quote revision
    const revRes = await this.db.query(
      `SELECT * FROM itinerary_revisions
       WHERE booking_id = $1 AND status = 'accepted'
       ORDER BY revision_number DESC LIMIT 1;`,
      [booking.id]
    );

    let totalGrossPence = 0;
    let revisionId: string | null = null;

    if (revRes.rows.length > 0) {
      totalGrossPence = Number(revRes.rows[0].total_gross_pence);
      revisionId = revRes.rows[0].id;
    } else {
      // Check Phase 2 single-vehicle quote_versions
      const qvRes = await this.db.query(
        `SELECT * FROM quote_versions
         WHERE booking_id = $1 AND status = 'accepted'
         ORDER BY version_number DESC LIMIT 1;`,
        [booking.id]
      );
      if (qvRes.rows.length > 0) {
        totalGrossPence = Number(qvRes.rows[0].total_pence ?? qvRes.rows[0].total_amount_pence);
        revisionId = qvRes.rows[0].id;
      }
    }

    if (totalGrossPence <= 0) {
      throw new BadRequestException('Cannot initiate payment: No accepted quotation or pricing revision exists for this booking.');
    }

    const totalPaidPence = Number(booking.total_paid_pence || 0);
    const remainingBalancePence = Math.max(0, totalGrossPence - totalPaidPence);

    if (remainingBalancePence <= 0) {
      throw new BadRequestException('This booking is already fully paid.');
    }

    // 3. Compute payable amount based on payment type
    let payableAmountPence = remainingBalancePence;
    const paymentType = dto.paymentType || 'full';

    if (paymentType === 'deposit') {
      // 25% deposit minimum
      const depositTarget = percentOfPence(totalGrossPence, 2500);
      payableAmountPence = Math.min(remainingBalancePence, Math.max(depositTarget, 5000));
    }

    // 4. Idempotency handling
    const idempotencyKey = dto.idempotencyKey || `pay_idem_${booking.id}_${paymentType}_${payableAmountPence}`;

    const existingAttempt = await this.db.query(
      `SELECT * FROM payment_attempts WHERE idempotency_key = $1;`,
      [idempotencyKey]
    );

    if (existingAttempt.rows.length > 0) {
      const att = existingAttempt.rows[0];
      return {
        attemptId: att.id,
        bookingId: booking.id,
        clientSecret: att.client_secret,
        externalReference: att.external_reference,
        amountPence: att.amount_pence,
        currency: att.currency,
        paymentType: att.payment_type,
        status: att.status,
        balanceDuePence: remainingBalancePence,
        totalPaidPence
      };
    }

    // 5. Create Payment Intent via Adapter
    const intentResult = await this.paymentAdapter.createPaymentIntent(
      payableAmountPence,
      'GBP',
      { bookingId: booking.id, reference: booking.public_reference },
      dto.idempotencyKey ? `intent_${dto.idempotencyKey}` : undefined
    );

    const attRes = await this.db.query(
      `INSERT INTO payment_attempts (
         booking_id, revision_id, idempotency_key, amount_pence, currency,
         payment_method, payment_type, status, external_reference, client_secret
       )
       VALUES ($1, $2, $3, $4, 'GBP', $5, $6, 'processing', $7, $8)
       RETURNING *;`,
      [
        booking.id,
        revisionId,
        idempotencyKey,
        payableAmountPence,
        dto.paymentMethod || 'card',
        paymentType,
        intentResult.externalReference,
        intentResult.clientSecret
      ]
    );

    const newAttempt = attRes.rows[0];

    return {
      attemptId: newAttempt.id,
      bookingId: booking.id,
      clientSecret: newAttempt.client_secret,
      externalReference: newAttempt.external_reference,
      amountPence: newAttempt.amount_pence,
      currency: newAttempt.currency,
      paymentType: newAttempt.payment_type,
      status: newAttempt.status,
      balanceDuePence: remainingBalancePence,
      totalPaidPence
    };
  }

  // 3. PAYMENT WEBHOOK PROCESSING (Signed, Idempotent, Out-of-Order Resilient)
  async handlePaymentWebhook(rawBody: string | Buffer, signature: string, payload: any) {
    // 1. Signature Verification
    const isValidSig = this.paymentAdapter.verifyWebhookSignature(rawBody, signature);
    if (!isValidSig) {
      throw new BadRequestException('Invalid webhook signature');
    }
    const result = await this.processPaymentEvent(payload);
    await this.links.afterEvent(payload).catch(() => undefined);
    return result;
  }

  /**
   * SANDBOX ONLY: stands in for the provider's server-to-server webhook so the demo checkout can
   * complete without a real PSP. The browser never supplies amounts or signatures; the event is
   * built from our own payment_attempts row and only the booking owner (or staff) may trigger it.
   */
  async confirmSandboxPayment(user: any, externalReference: string) {
    if (process.env.NODE_ENV === 'production' || this.paymentAdapter.provider !== 'sandbox') {
      throw new NotFoundException('Not found');
    }
    const res = await this.db.query(
      `SELECT pa.external_reference, pa.amount_pence, b.customer_user_id
       FROM payment_attempts pa JOIN bookings b ON b.id = pa.booking_id
       WHERE pa.external_reference = $1;`,
      [externalReference]
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Payment attempt not found');
    }
    const row = res.rows[0];
    const isStaff = (user?.roles || []).some((r: string) => ['admin', 'finance'].includes(r));
    if (!isStaff && row.customer_user_id !== user?.id) {
      throw new ForbiddenException('Access denied to this payment.');
    }
    const event = {
      id: `evt_sandbox_${externalReference}`,
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: row.external_reference,
          amount: Number(row.amount_pence),
          currency: 'gbp',
          status: 'succeeded'
        }
      }
    };
    const result = await this.processPaymentEvent(event);
    await this.links.afterEvent(event).catch(() => undefined);
    return result;
  }

  async processPaymentEvent(payload: any) {
    const eventId = payload.id || `evt_sim_${Date.now()}`;
    const eventType = payload.type || 'payment_intent.succeeded';

    // 2. Webhook Event Idempotency Check
    const existingEvt = await this.db.query(
      `SELECT * FROM payment_webhook_events WHERE event_id = $1;`,
      [eventId]
    );

    if (existingEvt.rows.length > 0 && existingEvt.rows[0].processed) {
      return { received: true, idempotent: true, message: 'Event already processed.' };
    }

    if (existingEvt.rows.length === 0) {
      await this.db.query(
        `INSERT INTO payment_webhook_events (event_id, event_type, payload, signature_verified)
         VALUES ($1, $2, $3, true);`,
        [eventId, eventType, JSON.stringify(payload)]
      );
    }

    // Refunds that finish later at the provider
    if (eventType === 'refund.updated' || eventType === 'charge.refund.updated') {
      const r = await this.refundsV2.handleProviderRefundEvent(payload);
      await this.db.query(`UPDATE payment_webhook_events SET processed = true, processed_at = NOW() WHERE event_id = $1;`, [eventId]);
      return { received: true, status: r.handled ? 'processed' : 'ignored' };
    }

    // Failed or cancelled payments. A late "failed" never undoes a payment that already succeeded.
    if (eventType === 'payment_intent.payment_failed' || eventType === 'payment_intent.canceled') {
      const obj = payload.data?.object || {};
      const failedStatus = eventType === 'payment_intent.canceled' ? 'cancelled' : 'failed';
      const upd = await this.db.query(
        `UPDATE payment_attempts SET status = $2, failure_reason = $3, last_event_at = NOW(), updated_at = NOW()
         WHERE external_reference = $1 AND status NOT IN ('succeeded', 'requires_reconciliation') RETURNING id;`,
        [obj.id, failedStatus, obj.last_payment_error?.message || obj.cancellation_reason || (failedStatus === 'failed' ? 'The payment did not go through.' : 'The payment was cancelled.')]
      );
      await this.db.query(`UPDATE payment_webhook_events SET processed = true, processed_at = NOW() WHERE event_id = $1;`, [eventId]);
      return { received: true, status: upd.rows.length ? 'processed' : 'ignored' };
    }

    // 3. Process payment_intent.succeeded
    if (eventType === 'payment_intent.succeeded') {
      const intentObj = payload.data?.object || payload;
      const externalRef = intentObj.id;
      // The card that paid (brand and last four digits), when the provider can say; read before the database transaction starts.
      const card = await this.paymentAdapter.cardDetails(intentObj).catch(() => null);

      await this.db.transaction(async (client) => {
        // Find matching payment attempt
        const attRes = await client.query(
          `SELECT * FROM payment_attempts WHERE external_reference = $1 FOR UPDATE;`,
          [externalRef]
        );

        if (attRes.rows.length === 0) {
          // Unmatched attempt - flag for reconciliation
          return;
        }

        const attempt = attRes.rows[0];
        // Out-of-order protection: a duplicate or older success for an attempt that is already settled changes nothing.
        if (attempt.status === 'succeeded') return;
        const linkRow = (await client.query(`SELECT id, status FROM payment_links WHERE attempt_id = $1`, [attempt.id])).rows[0];

        // Fetch parent booking FOR UPDATE
        const bkRes = await client.query(
          `SELECT * FROM bookings WHERE id = $1 FOR UPDATE;`,
          [attempt.booking_id]
        );

        if (bkRes.rows.length === 0) {
          return;
        }

        const booking = bkRes.rows[0];

        // Edge case: Payment arrives after quote cancellation or expiry
        if (booking.status === 'cancelled') {
          await client.query(
            `UPDATE payment_attempts SET status = 'requires_reconciliation', updated_at = NOW() WHERE id = $1;`,
            [attempt.id]
          );
          await client.query(
            `INSERT INTO financial_adjustments (booking_id, adjustment_type, amount_pence, reason, approved_by)
             VALUES ($1, 'chargeback', $2, 'Payment arrived for cancelled booking - manual review required', $3);`,
            [booking.id, attempt.amount_pence, booking.customer_user_id || '00000000-0000-0000-0000-000000000000']
          );
          return;
        }

        // Insert authorative transaction
        const txnRef = `txn_${externalRef}`;
        const txnRes = await client.query(
          `INSERT INTO payment_transactions (
             attempt_id, booking_id, transaction_reference, amount_pence, currency,
             status, card_brand, card_last4, captured_at, raw_response, method, provider, receipt_number, link_id, needs_review
           )
           VALUES ($1, $2, $3, $4, $5, 'succeeded', $9, $10, NOW(), $6, 'card', $11,
                   'RCT-' || to_char(NOW(), 'YYYY') || '-' || nextval('receipt_number_seq'), $7, $8)
           ON CONFLICT (transaction_reference) DO UPDATE SET status = 'succeeded'
           RETURNING *;`,
          [
            attempt.id,
            booking.id,
            txnRef,
            attempt.amount_pence,
            attempt.currency,
            JSON.stringify(payload),
            linkRow?.id || null,
            linkRow && ['expired', 'cancelled'].includes(linkRow.status) ? `Money arrived on a payment link that was already ${linkRow.status}. Check with the customer.` : null,
            card?.brand || null,
            card?.last4 || null,
            this.paymentAdapter.provider
          ]
        );
        const transaction = txnRes.rows[0];

        // Record payment allocations across jobs
        const jobsRes = await client.query(
          `SELECT id FROM booking_jobs WHERE booking_id = $1 AND is_cancelled = false;`,
          [booking.id]
        );
        const activeJobs = jobsRes.rows;
        // Whole pence, shared so the parts always add up to the payment.
        const shares = activeJobs.length > 0 ? allocatePence(Number(attempt.amount_pence), activeJobs.map(() => 1)) : [];

        for (let i = 0; i < activeJobs.length; i++) {
          await client.query(
            `INSERT INTO payment_allocations (transaction_id, booking_id, job_id, allocated_amount_pence, allocation_type)
             VALUES ($1, $2, $3, $4, $5);`,
            [transaction.id, booking.id, activeJobs[i].id, shares[i], attempt.payment_type]
          );
        }

        // Update booking totals and status
        const newTotalPaid = Number(booking.total_paid_pence || 0) + attempt.amount_pence;

        // The agreed fare (accepted revision, accepted quote or invoice) decides whether this payment settles the booking.
        const owed = await this.links.outstanding(client, booking.id);
        const expectedTotal = owed.farePence != null ? owed.farePence : newTotalPaid;
        const newBalanceDue = Math.max(0, expectedTotal - newTotalPaid - (owed.farePence != null ? owed.heldBySupplierPence : 0));
        const paymentStatus = newBalanceDue === 0 ? 'paid' : 'part_paid';

        // Auto-transition to confirmed if quoted/under_review
        const nextStatus = ['quoted', 'under_review', 'submitted'].includes(booking.status) ? 'confirmed' : booking.status;

        await client.query(
          `UPDATE bookings
           SET total_paid_pence = $1, balance_due_pence = $2, payment_status = $3,
               status = $4, updated_at = NOW()
           WHERE id = $5;`,
          [newTotalPaid, newBalanceDue, paymentStatus, nextStatus, booking.id]
        );

        // Charges added after the trip are settled once nothing is left to pay.
        if (newBalanceDue === 0) {
          await client.query(`UPDATE booking_charges SET status = 'paid', updated_at = NOW() WHERE booking_id = $1 AND status = 'approved';`, [booking.id]);
        }

        // Mark attempt as succeeded
        await client.query(
          `UPDATE payment_attempts SET status = 'succeeded', updated_at = NOW() WHERE id = $1;`,
          [attempt.id]
        );

        // Queue payment confirmation outbox email
        await client.query(
          `INSERT INTO email_outbox (event_key, associated_record_type, associated_record_id, template, recipient, subject, payload)
           VALUES ($1, 'payment', $2, 'payment_receipt', $3, $4, $5);`,
          [
            `pay-rcpt-${transaction.id}-${Date.now()}`,
            booking.id,
            booking.booker_email || booking.customer_email || 'office@comfortchauffeur.com',
            `Payment Confirmed: ${booking.public_reference} (£${(attempt.amount_pence / 100).toFixed(2)})`,
            JSON.stringify({
              reference: booking.public_reference,
              receiptNumber: transaction.receipt_number,
              amountPence: attempt.amount_pence,
              paymentStatus,
              balanceDuePence: newBalanceDue
            })
          ]
        );
      });

      // Mark webhook processed
      await this.db.query(
        `UPDATE payment_webhook_events SET processed = true, processed_at = NOW() WHERE event_id = $1;`,
        [eventId]
      );
    }

    return { received: true, status: 'processed' };
  }

  // 4. INVOICES, CREDIT NOTES & PDF GENERATION
  async createInvoice(user: any, dto: CreateInvoiceDto) {
    const bkRes = await this.db.query(
      `SELECT b.*, p.email as customer_email, p.full_name as customer_name
       FROM bookings b
       LEFT JOIN profiles p ON p.id = b.customer_user_id
       WHERE b.id = $1;`,
      [dto.bookingId]
    );

    if (bkRes.rows.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bkRes.rows[0];

    // Fetch accepted revision
    const revRes = await this.db.query(
      `SELECT r.* FROM itinerary_revisions r
       WHERE r.booking_id = $1 AND r.status = 'accepted'
       ORDER BY r.revision_number DESC LIMIT 1;`,
      [booking.id]
    );

    if (revRes.rows.length === 0) {
      throw new BadRequestException('Cannot issue invoice: Booking has no accepted quote revision.');
    }

    const revision = revRes.rows[0];

    // Fetch line items
    const linesRes = await this.db.query(
      `SELECT * FROM itinerary_items WHERE revision_id = $1;`,
      [revision.id]
    );

    // Generate unique sequential invoice number
    const countRes = await this.db.query(`SELECT COUNT(*) as cnt FROM customer_invoices;`);
    const invSeq = Number(countRes.rows[0].cnt) + 1;
    const invoiceNumber = `INV-2026-${invSeq.toString().padStart(4, '0')}`;

    const totalNetPence = Number(revision.total_net_pence);
    const discountPence = Number(revision.discount_pence);
    const taxPence = Number(revision.tax_pence);
    const totalGrossPence = Number(revision.total_gross_pence);
    const paidAmountPence = Number(booking.total_paid_pence || 0);

    const invStatus = paidAmountPence >= totalGrossPence ? 'paid' : (paidAmountPence > 0 ? 'partially_paid' : 'issued');

    return this.db.transaction(async (client) => {
      const invRes = await client.query(
        `INSERT INTO customer_invoices (
           invoice_number, booking_id, revision_id, customer_id, billing_name,
           billing_email, billing_address, total_net_pence, discount_pence,
           tax_pence, total_gross_pence, paid_amount_pence, status, issued_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
         RETURNING *;`,
        [
          invoiceNumber,
          booking.id,
          revision.id,
          booking.customer_user_id,
          dto.billingName || booking.customer_name || 'Client',
          dto.billingEmail || booking.customer_email || 'client@example.com',
          dto.billingAddress || 'London, United Kingdom',
          totalNetPence,
          discountPence,
          taxPence,
          totalGrossPence,
          paidAmountPence,
          invStatus
        ]
      );

      const invoice = invRes.rows[0];

      // Insert invoice lines
      for (const line of linesRes.rows) {
        await client.query(
          `INSERT INTO customer_invoice_lines (
             invoice_id, job_id, item_type, description, quantity, unit_price_pence, total_price_pence
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7);`,
          [
            invoice.id,
            line.job_id,
            line.item_type,
            line.description,
            line.quantity,
            line.unit_price_pence,
            line.total_price_pence
          ]
        );
      }

      return {
        id: invoice.id,
        invoiceNumber: invoice.invoice_number,
        bookingId: invoice.booking_id,
        totalGrossPence: invoice.total_gross_pence,
        paidAmountPence: invoice.paid_amount_pence,
        status: invoice.status,
        issuedAt: invoice.issued_at,
        currency: 'GBP'
      };
    });
  }

  async getCustomerInvoices(user: any, bookingId?: string) {
    const roles: string[] = user?.roles || [];
    const isStaff = roles.some((r) => ['admin', 'operations', 'finance'].includes(r));

    let query = `
      SELECT ci.*, b.public_reference as booking_reference
      FROM customer_invoices ci
      JOIN bookings b ON b.id = ci.booking_id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (!isStaff) {
      query += ` AND ci.customer_id = $${params.length + 1}`;
      params.push(user.id);
    }

    if (bookingId) {
      query += ` AND ci.booking_id = $${params.length + 1}`;
      params.push(bookingId);
    }

    query += ` ORDER BY ci.issued_at DESC;`;
    const res = await this.db.query(query, params);
    return res.rows;
  }

  async createCreditNote(user: any, dto: CreateCreditNoteDto) {
    const invRes = await this.db.query(
      `SELECT * FROM customer_invoices WHERE id = $1;`,
      [dto.invoiceId]
    );

    if (invRes.rows.length === 0) {
      throw new NotFoundException('Invoice not found');
    }

    const invoice = invRes.rows[0];

    if (dto.amountPence > invoice.total_gross_pence) {
      throw new BadRequestException('Credit note amount cannot exceed invoice gross amount.');
    }

    const countRes = await this.db.query(`SELECT COUNT(*) as cnt FROM credit_notes;`);
    const cnSeq = Number(countRes.rows[0].cnt) + 1;
    const creditNoteNumber = `CRN-2026-${cnSeq.toString().padStart(4, '0')}`;

    const cnRes = await this.db.query(
      `INSERT INTO credit_notes (credit_note_number, invoice_id, booking_id, amount_pence, reason, status, created_by)
       VALUES ($1, $2, $3, $4, $5, 'issued', $6)
       RETURNING *;`,
      [creditNoteNumber, invoice.id, invoice.booking_id, dto.amountPence, dto.reason, user.id]
    );

    return cnRes.rows[0];
  }

  // 5. REFUNDS (Concurrency Safe & Strict Limit Checks)
  // Customers can only create a PENDING request. Money moves only when finance/admin
  // staff request or approve it, and the refund row is written from the adapter result.
  async requestRefund(user: any, dto: RequestRefundDto) {
    return this.db.transaction(async (client) => {
      const txRes = await client.query(
        `SELECT pt.*, b.total_paid_pence, b.total_refunded_pence, b.customer_user_id
         FROM payment_transactions pt
         JOIN bookings b ON b.id = pt.booking_id
         WHERE pt.id = $1 AND pt.booking_id = $2 FOR UPDATE OF pt;`,
        [dto.transactionId, dto.bookingId]
      );

      if (txRes.rows.length === 0) {
        throw new NotFoundException('Payment transaction not found');
      }

      const tx = txRes.rows[0];
      const roles: string[] = user?.roles || [];
      const isStaff = roles.some((r) => ['admin', 'finance'].includes(r));
      if (!isStaff && tx.customer_user_id !== user.id) {
        throw new ForbiddenException('Access denied to refund this transaction.');
      }
      if (tx.method && tx.method !== 'card') {
        throw new BadRequestException('Only card payments can be refunded this way. Use the refund workflow, which handles cash and money held by a supplier.');
      }

      const refundableBalance = await this.getRefundableBalance(client, tx);
      if (dto.amountPence > refundableBalance) {
        throw new BadRequestException(
          `Refund amount (£${(dto.amountPence / 100).toFixed(2)}) exceeds captured refundable balance (£${(refundableBalance / 100).toFixed(2)}).`
        );
      }

      const reqRes = await client.query(
        `INSERT INTO refund_requests (booking_id, transaction_id, amount_pence, reason, status, requested_by)
         VALUES ($1, $2, $3, $4, 'pending', $5)
         RETURNING *;`,
        [tx.booking_id, tx.id, dto.amountPence, dto.reason, user.id]
      );

      if (!isStaff) {
        return {
          refundRequestId: reqRes.rows[0].id,
          amountPence: dto.amountPence,
          status: 'pending',
          message: 'Your refund request has been received and is subject to review by Comfort Chauffeurs.'
        };
      }

      return this.executeRefundRequest(client, tx, reqRes.rows[0], user);
    });
  }

  async approveRefund(user: any, refundRequestId: string) {
    return this.db.transaction(async (client) => {
      const reqRes = await client.query(
        `SELECT * FROM refund_requests WHERE id = $1 FOR UPDATE;`,
        [refundRequestId]
      );
      if (reqRes.rows.length === 0) {
        throw new NotFoundException('Refund request not found');
      }
      const request = reqRes.rows[0];
      if (request.status !== 'pending') {
        throw new ConflictException(`Refund request is already ${request.status}.`);
      }

      const txRes = await client.query(
        `SELECT pt.*, b.total_paid_pence, b.total_refunded_pence, b.customer_user_id
         FROM payment_transactions pt
         JOIN bookings b ON b.id = pt.booking_id
         WHERE pt.id = $1 FOR UPDATE OF pt;`,
        [request.transaction_id]
      );
      const tx = txRes.rows[0];

      // Re-check the cap excluding this request itself (it is still 'pending').
      const refundable = await this.getRefundableBalance(client, tx, request.id);
      if (request.amount_pence > refundable) {
        throw new BadRequestException('Refund amount now exceeds the refundable balance.');
      }

      return this.executeRefundRequest(client, tx, request, user);
    });
  }

  /** Captured amount minus succeeded refunds minus other still-pending requests. */
  private async getRefundableBalance(client: any, tx: any, excludeRequestId?: string): Promise<number> {
    const refunded = await client.query(
      `SELECT COALESCE(SUM(amount_pence), 0) AS total FROM refunds
       WHERE transaction_id = $1 AND status = 'succeeded';`,
      [tx.id]
    );
    const pending = await client.query(
      `SELECT COALESCE(SUM(amount_pence), 0) AS total FROM refund_requests
       WHERE transaction_id = $1 AND status = 'pending' AND ($2::uuid IS NULL OR id <> $2::uuid);`,
      [tx.id, excludeRequestId || null]
    );
    return Number(tx.amount_pence) - Number(refunded.rows[0].total) - Number(pending.rows[0].total);
  }

  private async executeRefundRequest(client: any, tx: any, request: any, reviewer: any) {
    const amountPence = Number(request.amount_pence);
    const refundResult = await this.paymentAdapter.executeRefund(tx.transaction_reference, amountPence, request.reason);

    const refStatus = refundResult.status;
    await client.query(
      `UPDATE refund_requests SET status = $1, reviewed_by = $2 WHERE id = $3;`,
      [refStatus === 'succeeded' ? 'processed' : refStatus === 'pending' ? 'approved' : 'failed', reviewer.id, request.id]
    );

    const refRes = await client.query(
      `INSERT INTO refunds (
         refund_request_id, transaction_id, booking_id, external_refund_id,
         amount_pence, currency, status, processed_at
       )
       VALUES ($1, $2, $3, $4, $5, 'GBP', $6, NOW())
       RETURNING *;`,
      [request.id, tx.id, tx.booking_id, refundResult.externalRefundId, amountPence, refStatus]
    );

    let paymentStatus: string | undefined;
    if (refStatus === 'succeeded') {
      const updatedTotalRefunded = Number(tx.total_refunded_pence || 0) + amountPence;
      const totalPaid = Number(tx.total_paid_pence || 0);
      paymentStatus = updatedTotalRefunded >= totalPaid ? 'refunded' : 'part_refunded';
      await client.query(
        `UPDATE bookings
         SET total_refunded_pence = $1, payment_status = $2, updated_at = NOW()
         WHERE id = $3;`,
        [updatedTotalRefunded, paymentStatus, tx.booking_id]
      );
      // The money leaving the company bank is recorded in the ledger, as the newer refund workflow does.
      const entry = await this.ledger.post(client, {
        type: 'customer_refund', key: `refund:${refRes.rows[0].id}`, providerId: null, bookingId: tx.booking_id, jobId: null,
        sourceType: 'refund', sourceId: refRes.rows[0].id, createdBy: reviewer.id,
        description: `Customer refund £${(amountPence / 100).toFixed(2)} (card). ${request.reason || ''}`.trim(),
        postings: [
          { account: 'customer_refunds', party: 'company', direction: 'debit', amountPence },
          { account: ACC.BANK, party: 'company', direction: 'credit', amountPence }
        ]
      });
      await client.query(`UPDATE refunds SET journal_entry_id = $2 WHERE id = $1`, [refRes.rows[0].id, entry.entryId]);
      // The customer is told once the refund has really happened (the same email the newer refund workflow sends).
      const bk = (await client.query(`SELECT public_reference, booker_email FROM bookings WHERE id = $1`, [tx.booking_id])).rows[0];
      if (bk) {
        const amountText = `£${(amountPence / 100).toFixed(2)}`;
        await client.query(
          `INSERT INTO email_outbox (event_key, associated_record_type, associated_record_id, template, recipient, subject, payload)
           VALUES ($1,'refund',$2,'refund_update',$3,$4,$5) ON CONFLICT DO NOTHING`,
          [`refund-${refRes.rows[0].id}`, tx.booking_id, bk.booker_email || 'office@comfortchauffeur.com', `Refund for ${bk.public_reference}: ${amountText}`,
            JSON.stringify({ reference: bk.public_reference, amountPence, message: `We have refunded ${amountText} for booking ${bk.public_reference}. It will appear on the card you paid with in a few working days.` })]
        );
      }
    }

    return {
      refundId: refRes.rows[0].id,
      externalRefundId: refundResult.externalRefundId,
      amountPence,
      status: refStatus,
      bookingPaymentStatus: paymentStatus
    };
  }

  // 6. SUPPLIER SETTLEMENT BATCHES & AUDITED PAYOUTS (No Duplicate Allocations)
  async createSettlementBatch(user: any, dto: CreateSettlementBatchDto) {
    if (!dto.payableIds || dto.payableIds.length === 0) {
      throw new BadRequestException('Settlement batch must contain at least one payable allocation.');
    }

    return this.db.transaction(async (client) => {
      // 1. Verify that NONE of the payables are already in an active/paid settlement item
      const duplicateRes = await client.query(
        `SELECT si.payable_id, sb.batch_reference
         FROM settlement_items si
         JOIN settlement_batches sb ON sb.id = si.batch_id
         WHERE si.payable_id = ANY($1) AND si.status IN ('included', 'paid');`,
        [dto.payableIds]
      );

      if (duplicateRes.rows.length > 0) {
        const dup = duplicateRes.rows[0];
        throw new ConflictException(
          `Payable ${dup.payable_id} is already allocated in active settlement batch ${dup.batch_reference}. Duplicate payment blocked.`
        );
      }

      // 2. Fetch payables to calculate total
      const payablesRes = await client.query(
        `SELECT id, amount_pence, provider_id, status FROM payable_allocations WHERE id = ANY($1);`,
        [dto.payableIds]
      );

      if (payablesRes.rows.length !== dto.payableIds.length) {
        throw new BadRequestException('One or more payable allocations do not exist.');
      }

      const totalAmountPence = payablesRes.rows.reduce((sum, p) => sum + Number(p.amount_pence), 0);

      // Generate batch reference
      const countRes = await client.query(`SELECT COUNT(*) as cnt FROM settlement_batches;`);
      const batchSeq = Number(countRes.rows[0].cnt) + 1;
      const batchReference = dto.batchReference || `BATCH-2026-${batchSeq.toString().padStart(4, '0')}`;

      // Insert settlement batch
      const batchRes = await client.query(
        `INSERT INTO settlement_batches (
           batch_reference, total_amount_pence, currency, status, payment_method, manual_settlement_notes, recorded_by, created_at
         )
         VALUES ($1, $2, 'GBP', 'draft', $3, $4, $5, NOW())
         RETURNING *;`,
        [
          batchReference,
          totalAmountPence,
          dto.paymentMethod || 'bacs_manual',
          dto.manualSettlementNotes || 'Automated weekly partner settlement',
          user.id
        ]
      );

      const batch = batchRes.rows[0];

      // Insert settlement items
      for (const payable of payablesRes.rows) {
        await client.query(
          `INSERT INTO settlement_items (batch_id, payable_id, amount_pence, status)
           VALUES ($1, $2, $3, 'included');`,
          [batch.id, payable.id, payable.amount_pence]
        );
      }

      return {
        id: batch.id,
        batchReference: batch.batch_reference,
        totalAmountPence: batch.total_amount_pence,
        itemCount: payablesRes.rows.length,
        status: batch.status,
        currency: 'GBP'
      };
    });
  }

  async executePayoutBatch(user: any, dto: ExecutePayoutDto) {
    return this.db.transaction(async (client) => {
      // 1. Fetch batch FOR UPDATE
      const batchRes = await client.query(
        `SELECT * FROM settlement_batches WHERE id = $1 FOR UPDATE;`,
        [dto.batchId]
      );

      if (batchRes.rows.length === 0) {
        throw new NotFoundException('Settlement batch not found');
      }

      const batch = batchRes.rows[0];
      if (batch.status === 'settled') {
        throw new ConflictException('This settlement batch has already been settled.');
      }

      // Step transition: draft -> submitted -> settled
      await client.query(
        `UPDATE settlement_batches SET status = 'submitted' WHERE id = $1;`,
        [batch.id]
      );

      // 2. Fetch all payables in this batch grouped by provider
      const itemsRes = await client.query(
        `SELECT si.*, pa.provider_id
         FROM settlement_items si
         JOIN payable_allocations pa ON pa.id = si.payable_id
         WHERE si.batch_id = $1;`,
        [batch.id]
      );

      const providerTotals = new Map<string, number>();
      for (const it of itemsRes.rows) {
        const cur = providerTotals.get(it.provider_id) || 0;
        providerTotals.set(it.provider_id, cur + Number(it.amount_pence));
      }

      // 3. Record payout attempt and execution for each provider
      for (const [providerId, amountPence] of providerTotals.entries()) {
        const payoutRes = await this.paymentAdapter.executePayout(providerId, amountPence, 'GBP');

        await client.query(
          `INSERT INTO payout_attempts (
             batch_id, provider_id, amount_pence, currency, payout_method,
             status, external_payout_id, released_by, released_at
           )
           VALUES ($1, $2, $3, 'GBP', $4, 'settled', $5, $6, NOW());`,
          [
            batch.id,
            providerId,
            amountPence,
            batch.payment_method,
            payoutRes.externalPayoutId,
            user.id
          ]
        );
      }

      // 4. Mark all payables as settled
      const payableIds = itemsRes.rows.map((r) => r.payable_id);
      await client.query(
        `UPDATE payable_allocations SET status = 'settled', updated_at = NOW() WHERE id = ANY($1);`,
        [payableIds]
      );

      await client.query(
        `UPDATE settlement_items SET status = 'paid' WHERE batch_id = $1;`,
        [batch.id]
      );

      // Mark batch settled
      await client.query(
        `UPDATE settlement_batches
         SET status = 'settled', recorded_by = $1, recorded_at = NOW()
         WHERE id = $2;`,
        [user.id, batch.id]
      );

      return {
        batchId: batch.id,
        batchReference: batch.batch_reference,
        status: 'settled',
        providersPaid: providerTotals.size,
        totalAmountPence: batch.total_amount_pence
      };
    });
  }

  // 7. FINANCIAL REPORTING & SPREADSHEET FORMULA-SAFE CSV EXPORT
  async exportFinancialData(user: any, dto: FinancialExportQueryDto) {
    const roles: string[] = user?.roles || [];
    const isAuthorized = roles.some((r) => ['admin', 'finance'].includes(r));
    if (!isAuthorized) {
      throw new ForbiddenException('Access denied: Financial export requires admin or finance role.');
    }

    let records: any[] = [];
    if (dto.entity === 'invoices') {
      const res = await this.db.query(
        `SELECT invoice_number, billing_name, billing_email, total_gross_pence, paid_amount_pence, status, issued_at
         FROM customer_invoices ORDER BY issued_at DESC;`
      );
      records = res.rows;
    } else if (dto.entity === 'payments') {
      const res = await this.db.query(
        `SELECT transaction_reference, amount_pence, currency, status, card_brand, card_last4, captured_at
         FROM payment_transactions ORDER BY captured_at DESC;`
      );
      records = res.rows;
    } else if (dto.entity === 'settlements') {
      const res = await this.db.query(
        `SELECT batch_reference, total_amount_pence, currency, status, payment_method, recorded_at, created_at
         FROM settlement_batches ORDER BY created_at DESC;`
      );
      records = res.rows;
    } else {
      const res = await this.db.query(
        `SELECT id, amount_pence, status, created_at FROM payable_allocations ORDER BY created_at DESC;`
      );
      records = res.rows;
    }

    if (dto.format === 'json') {
      return { count: records.length, entity: dto.entity, data: records };
    }

    // Generate CSV with Formula Injection Sanitization
    // Any cell starting with =, +, -, @, \t, \r must be escaped with a leading single quote (')
    if (records.length === 0) {
      return 'No data available';
    }

    const headers = Object.keys(records[0]);
    const sanitizeCsvCell = (val: any): string => {
      if (val === null || val === undefined) return '';
      let str = String(val);
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`; // Formula injection protection
      }
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        str = `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const csvLines = [headers.join(',')];
    for (const row of records) {
      const line = headers.map((h) => sanitizeCsvCell(row[h])).join(',');
      csvLines.push(line);
    }

    return csvLines.join('\n');
  }

  async getFinancialReportsSummary(user: any) {
    const roles: string[] = user?.roles || [];
    const isAuthorized = roles.some((r) => ['admin', 'finance'].includes(r));
    if (!isAuthorized) {
      throw new ForbiddenException('Access denied to financial reports.');
    }

    // Authoritative aggregation
    const bookingStats = await this.db.query(
      `SELECT
         COUNT(*) as total_bookings,
         COUNT(*) FILTER (WHERE status = 'confirmed' OR status = 'completed') as confirmed_bookings,
         COALESCE(SUM(total_paid_pence), 0) as total_received,
         COALESCE(SUM(total_refunded_pence), 0) as total_refunded,
         COALESCE(SUM(balance_due_pence), 0) as outstanding_receivables
       FROM bookings;`
    );

    const invoiceStats = await this.db.query(
      `SELECT COALESCE(SUM(total_gross_pence), 0) as total_invoiced FROM customer_invoices;`
    );

    const supplierStats = await this.db.query(
      `SELECT
         COALESCE(SUM(amount_pence) FILTER (WHERE status = 'approved' OR status = 'pending_review'), 0) as supplier_liabilities,
         COALESCE(SUM(amount_pence) FILTER (WHERE status = 'settled'), 0) as supplier_settled
       FROM payable_allocations;`
    );

    const b = bookingStats.rows[0];
    const totalBookings = Number(b.total_bookings) || 1;
    const confirmedBookings = Number(b.confirmed_bookings) || 0;
    const conversionRatePercent = Math.round((confirmedBookings / totalBookings) * 100);

    const totalInvoicedPence = Number(invoiceStats.rows[0].total_invoiced);
    const totalReceivedPence = Number(b.total_received);
    const totalRefundedPence = Number(b.total_refunded);
    const outstandingReceivablesPence = Number(b.outstanding_receivables);

    const supplierLiabilitiesPence = Number(supplierStats.rows[0].supplier_liabilities);
    const supplierSettledPence = Number(supplierStats.rows[0].supplier_settled);

    const grossMarginPence = Math.max(0, totalReceivedPence - supplierSettledPence - supplierLiabilitiesPence);
    const marginPercent = totalReceivedPence > 0 ? Math.round((grossMarginPence / totalReceivedPence) * 100) : 0;

    return {
      conversionRatePercent,
      totalBookings,
      totalInvoicedPence,
      totalReceivedPence,
      totalRefundedPence,
      outstandingReceivablesPence,
      supplierLiabilitiesPence,
      supplierSettledPence,
      grossMarginPence,
      marginPercent,
      disputeCount: 0
    };
  }
}
