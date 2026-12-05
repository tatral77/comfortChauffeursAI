import { Injectable, NotFoundException, BadRequestException, ConflictException, GoneException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { PaymentAdapter } from './payment-adapter';
import { SupplierAccountsService } from '../ledger/supplier-accounts.service';
import { NotificationsService } from '../notifications/notifications.service';
import { allocatePence } from '../common/money';

type Db = { query: (sql: string, params?: unknown[]) => Promise<any> };
const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;

/**
 * Hosted payment links, cash received by the company, and the checks around them.
 *
 * Card details never reach our servers: the provider's hosted page collects them. A link only becomes "paid" when the
 * provider's signed webhook says so. Coming back from a checkout page changes nothing.
 */
@Injectable()
export class PaymentLinksService {
  constructor(
    private readonly db: DatabaseService,
    private readonly adapter: PaymentAdapter,
    private readonly suppliers: SupplierAccountsService,
    private readonly notifications: NotificationsService
  ) {}

  private async settings() {
    const v = (await this.db.query(`SELECT value FROM business_settings WHERE key = 'payment_links'`)).rows[0]?.value || {};
    return { defaultExpiryHours: Number(v.defaultExpiryHours ?? 72), maxExpiryHours: Number(v.maxExpiryHours ?? 336) };
  }

  /** What is still unpaid on a booking: the agreed fare, less what was paid to the company or collected by a supplier. */
  async outstanding(db: Db, bookingId: string) {
    const b = (await db.query(`SELECT id, public_reference, status, total_paid_pence, fare_adjustment_pence FROM bookings WHERE id = $1`, [bookingId])).rows[0];
    if (!b) throw new NotFoundException('Booking not found.');
    const rev = (await db.query(`SELECT total_gross_pence FROM itinerary_revisions WHERE booking_id = $1 AND status = 'accepted' ORDER BY revision_number DESC LIMIT 1`, [bookingId])).rows[0];
    let fare = rev ? Number(rev.total_gross_pence) : null;
    if (fare == null) {
      const qv = (await db.query(`SELECT total_pence FROM quote_versions WHERE booking_id = $1 AND status = 'accepted' ORDER BY version_number DESC LIMIT 1`, [bookingId])).rows[0];
      if (qv) fare = Number(qv.total_pence);
    }
    if (fare == null) {
      const inv = (await db.query(`SELECT total_gross_pence FROM customer_invoices WHERE booking_id = $1 AND status <> 'void' ORDER BY created_at DESC LIMIT 1`, [bookingId])).rows[0];
      if (inv) fare = Number(inv.total_gross_pence);
    }
    // Last, the fare worked out from the vehicle's rates when the booking was made.
    if (fare == null) {
      const snap = (await db.query(`SELECT fare_total_pence FROM bookings WHERE id = $1`, [bookingId])).rows[0];
      if (snap?.fare_total_pence != null) fare = Number(snap.fare_total_pence);
    }
    // Charges added after the trip (waiting, parking, tolls, extra time or miles) once the office has approved them.
    const later = Number((await db.query(`SELECT COALESCE(SUM(total_pence), 0)::bigint AS n FROM booking_charges WHERE booking_id = $1 AND status IN ('approved', 'paid')`, [bookingId])).rows[0].n);
    if (later > 0) fare = (fare ?? 0) + later;
    // A reduced or waived no-show fee is written off the booking (never more than the fare itself).
    if (fare != null && Number(b.fare_adjustment_pence || 0) < 0) fare = Math.max(0, fare + Number(b.fare_adjustment_pence));
    const held = Number((await db.query(`SELECT COALESCE(SUM(amount_pence), 0)::bigint AS n FROM collection_declarations WHERE booking_id = $1 AND status IN ('declared', 'verified', 'disputed')`, [bookingId])).rows[0].n);
    const paid = Number(b.total_paid_pence || 0);
    return { booking: b, farePence: fare, paidPence: paid, heldBySupplierPence: held, outstandingPence: fare == null ? null : Math.max(0, fare - paid - held) };
  }

  // ===============================================================================================
  // Staff: customer links
  // ===============================================================================================

  async createCustomerLink(actorId: string, dto: { booking_id: string; amount_pence?: number; expires_in_hours?: number; idempotency_key?: string }) {
    const st = await this.settings();
    const hours = dto.expires_in_hours ?? st.defaultExpiryHours;
    if (hours < 1 || hours > st.maxExpiryHours) throw new BadRequestException(`A link can last between 1 and ${st.maxExpiryHours} hours.`);
    return this.db.transaction(async (client) => {
      if (dto.idempotency_key) {
        const dup = (await client.query(`SELECT * FROM payment_links WHERE idempotency_key = $1`, [dto.idempotency_key])).rows[0];
        if (dup) return { ...this.staffView(dup), duplicate: true };
      }
      await client.query(`SELECT id FROM bookings WHERE id = $1 FOR UPDATE`, [dto.booking_id]);
      const o = await this.outstanding(client, dto.booking_id);
      if (o.outstandingPence == null) throw new BadRequestException('This booking has no agreed fare yet, so there is nothing to pay.');
      if (o.outstandingPence <= 0) throw new BadRequestException('This booking is already paid in full.');
      if (o.booking.status === 'cancelled') throw new BadRequestException('This booking is cancelled.');
      const amount = dto.amount_pence ?? o.outstandingPence;
      if (!Number.isSafeInteger(amount) || amount <= 0) throw new BadRequestException('The amount must be whole pence greater than zero.');
      if (amount > o.outstandingPence) throw new BadRequestException(`Only ${gbp(o.outstandingPence)} is still unpaid on ${o.booking.public_reference}.`);

      const token = randomBytes(24).toString('hex');
      const intent = await this.adapter.createPaymentIntent(amount, 'GBP', { bookingId: dto.booking_id, reference: o.booking.public_reference, link: true }, dto.idempotency_key ? `link_${dto.idempotency_key}` : `link_${token}`);
      const idem = dto.idempotency_key ? `link_${dto.idempotency_key}` : `link_${token}`;
      const att = (await client.query(
        `INSERT INTO payment_attempts (booking_id, idempotency_key, amount_pence, currency, payment_method, payment_type, status, external_reference, client_secret)
         VALUES ($1,$2,$3,'GBP','card',$4,'processing',$5,$6) RETURNING *`,
        [dto.booking_id, idem, amount, amount < o.outstandingPence ? 'deposit' : 'full', intent.externalReference, intent.clientSecret]
      )).rows[0];
      const link = (await client.query(
        `INSERT INTO payment_links (token, purpose, booking_id, attempt_id, amount_pence, status, external_reference, expires_at, idempotency_key, created_by)
         VALUES ($1,'customer_payment',$2,$3,$4,'active',$5,NOW() + make_interval(hours => $6),$7,$8) RETURNING *`,
        [token, dto.booking_id, att.id, amount, intent.externalReference, hours, dto.idempotency_key || null, actorId]
      )).rows[0];
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'finance','payment_link',$2,'payment_link.created',$3)`,
        [actorId, link.id, JSON.stringify({ bookingId: dto.booking_id, amountPence: amount, hours })]
      );
      return this.staffView(link);
    });
  }

  /** A pending "supplier pays company" settlement can be paid by the supplier through a hosted link. */
  async createRemittanceLink(actorId: string, settlementId: string, expiresInHours?: number) {
    const st = await this.settings();
    const hours = expiresInHours ?? st.defaultExpiryHours;
    return this.db.transaction(async (client) => {
      const s = (await client.query(`SELECT * FROM supplier_settlements WHERE id = $1 FOR UPDATE`, [settlementId])).rows[0];
      if (!s) throw new NotFoundException('Settlement not found.');
      if (s.direction !== 'supplier_pays_company' || s.status !== 'pending') throw new BadRequestException('Only a pending request for the supplier to send money can have a payment link.');
      await client.query(`UPDATE payment_links SET status = 'cancelled', cancelled_reason = 'Replaced by a newer link' WHERE settlement_id = $1 AND status = 'active'`, [settlementId]);
      const token = randomBytes(24).toString('hex');
      const intent = await this.adapter.createPaymentIntent(s.amount_pence, 'GBP', { settlementId, link: true }, `remit_${token}`);
      const link = (await client.query(
        `INSERT INTO payment_links (token, purpose, settlement_id, amount_pence, status, external_reference, expires_at, created_by)
         VALUES ($1,'supplier_remittance',$2,$3,'active',$4,NOW() + make_interval(hours => $5),$6) RETURNING *`,
        [token, settlementId, s.amount_pence, intent.externalReference, hours, actorId]
      )).rows[0];
      await client.query(`UPDATE supplier_settlements SET payment_link_url = $2 WHERE id = $1`, [settlementId, `/pay/${token}`]);
      return { ...this.staffView(link), settlementReference: s.reference };
    });
  }

  async cancel(actorId: string, id: string, reason: string) {
    if ((reason || '').trim().length < 3) throw new BadRequestException('Give a reason.');
    const r = (await this.db.query(
      `UPDATE payment_links SET status = 'cancelled', cancelled_reason = $2 WHERE id = $1 AND status = 'active' RETURNING *`, [id, reason.trim()]
    )).rows[0];
    if (!r) throw new ConflictException('Only an active link can be cancelled.');
    await this.db.query(`INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'finance','payment_link',$2,'payment_link.cancelled',$3)`, [actorId, id, JSON.stringify({ reason: reason.trim() })]);
    return this.staffView(r);
  }

  async list(bookingId?: string) {
    await this.expireDue();
    const rows = (await this.db.query(
      `SELECT l.*, b.public_reference FROM payment_links l LEFT JOIN bookings b ON b.id = l.booking_id
       ${bookingId ? 'WHERE l.booking_id = $1' : ''} ORDER BY l.created_at DESC LIMIT 200`, bookingId ? [bookingId] : []
    )).rows;
    return rows.map((r: any) => ({ ...this.staffView(r), bookingReference: r.public_reference }));
  }

  private staffView(l: any) {
    return { id: l.id, purpose: l.purpose, bookingId: l.booking_id, settlementId: l.settlement_id, amountPence: l.amount_pence, status: l.status, expiresAt: l.expires_at, paidAt: l.paid_at, url: `/pay/${l.token}`, token: l.token, cancelledReason: l.cancelled_reason };
  }

  /** Links past their expiry stop working. */
  async expireDue(): Promise<number> {
    const r = await this.db.query(`UPDATE payment_links SET status = 'expired' WHERE status = 'active' AND expires_at <= NOW() RETURNING id`);
    return r.rows.length;
  }

  // ===============================================================================================
  // Public hosted page (no login: the unguessable token is the credential)
  // ===============================================================================================

  private async byToken(token: string) {
    await this.expireDue();
    const l = (await this.db.query(
      `SELECT l.*, b.public_reference, s.reference AS settlement_reference FROM payment_links l
       LEFT JOIN bookings b ON b.id = l.booking_id LEFT JOIN supplier_settlements s ON s.id = l.settlement_id WHERE l.token = $1`, [token]
    )).rows[0];
    if (!l) throw new NotFoundException('This payment link was not found.');
    return l;
  }

  /** What the customer sees before paying: the amount and what it is for. Nothing personal. */
  async publicView(token: string) {
    const l = await this.byToken(token);
    return {
      status: l.status,
      amountPence: l.amount_pence,
      currency: l.currency,
      for: l.purpose === 'customer_payment' ? `Booking ${l.public_reference}` : `Remittance ${l.settlement_reference}`,
      expiresAt: l.expires_at,
      payable: l.status === 'active',
      message:
        l.status === 'paid' ? 'Thank you, this payment has been received.'
          : l.status === 'expired' ? 'This payment link has expired. Please contact Comfort Chauffeurs for a new one.'
            : l.status === 'cancelled' ? 'This payment link is no longer valid. Please contact Comfort Chauffeurs.'
              : l.status === 'failed' ? 'The last payment attempt did not go through. You can try again.'
                : 'Pay securely by card. Card details are entered on the payment provider\'s page, never on ours.'
    };
  }

  /** Which payment provider is running: 'stripe' (real cards) or 'sandbox' (pretend). */
  get provider(): 'stripe' | 'sandbox' | 'disabled' {
    return this.adapter.provider;
  }

  /**
   * The customer says how they will pay, from the booking confirmation. 'card' opens the card page (nothing to record but the choice),
   * 'link' emails them the payment link, 'cash' tells the office to expect cash, 'later' notes it. Nothing here marks anything paid.
   */
  async choose(token: string, choice: string) {
    if (!['card', 'link', 'cash', 'later'].includes(choice)) throw new BadRequestException('Choose card, link, cash or later.');
    const l = await this.byToken(token);
    if (l.purpose !== 'customer_payment' || !l.booking_id) throw new BadRequestException('This link is not for a booking.');
    if (l.status === 'paid') return { choice, message: 'This booking is already paid. Thank you.' };
    const b = (await this.db.query(`SELECT id, public_reference, booker_email, booker_name FROM bookings WHERE id = $1`, [l.booking_id])).rows[0];
    if (!b) throw new NotFoundException('Booking not found.');
    await this.db.query(`UPDATE bookings SET payment_preference = $2, payment_preference_at = NOW() WHERE id = $1`, [b.id, choice]);
    const amount = gbp(l.amount_pence);
    const web = (process.env.WEB_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

    if (choice === 'link') {
      if (l.status !== 'active') throw new BadRequestException('This payment link is no longer valid. Please contact Comfort Chauffeurs.');
      // One email per link every five minutes, so the button cannot be used to flood an inbox. A booking made moments ago has already been
      // emailed this same link, so choosing "email me the link" straight after does not send a second copy.
      const recent = (await this.db.query(
        `SELECT 1 FROM email_outbox WHERE associated_record_id = $1 AND template = 'payment_link' AND created_at > NOW() - INTERVAL '10 minutes' AND payload->>'rawContent' LIKE '%' || $2 || '%' LIMIT 1`,
        [b.id, token]
      )).rows[0];
      if (recent) return { choice, message: `We have emailed the payment link to ${b.booker_email}.` };
      await this.notifications.queueEmail({
        eventKey: `paylink-${l.id}-${Math.floor(Date.now() / 300000)}`, recordType: 'booking', recordId: b.id, template: 'payment_link', to: b.booker_email,
        subject: `Pay for booking ${b.public_reference}`,
        payload: { reference: b.public_reference, type: 'payment', rawContent: `Dear ${b.booker_name || 'customer'},\n\nYou can pay ${amount} for booking ${b.public_reference} securely by card (Visa, Mastercard or debit card) here:\n${web}/pay/${token}\n\nThis link works until ${new Date(l.expires_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' })}. You can forward it to someone else if they are paying for you.` }
      });
      return { choice, message: `We have emailed the payment link to ${b.booker_email}.` };
    }
    if (choice === 'cash') {
      this.notifications.notifyRoles({
        title: 'Customer will pay cash', body: `${b.public_reference}: ${b.booker_name || 'the customer'} will pay ${amount} in cash. Record it when received.`, category: 'booking_update',
        reference: b.public_reference, route: `/(admin)/booking/${b.id}`
      }, ['admin', 'operations', 'finance']).catch(() => undefined);
      return { choice, message: `Thank you. Please pay ${amount} in cash to your chauffeur or at our office. We will record it when it is received.` };
    }
    if (choice === 'later') return { choice, message: 'No problem. You can pay any time from your customer account or with the payment link in your email.' };
    return { choice, message: 'Opening the secure card page.' };
  }

  /** Starts (or resumes) the provider checkout for an active link. Does not mark anything paid. */
  async publicSession(token: string) {
    const l = await this.byToken(token);
    if (l.status === 'paid') throw new ConflictException('This payment has already been received.');
    if (l.status !== 'active' && l.status !== 'failed') throw new GoneException('This payment link is no longer valid.');
    if (l.status === 'failed') await this.db.query(`UPDATE payment_links SET status = 'active' WHERE id = $1 AND status = 'failed'`, [l.id]);
    // Re-check the amount against what is still unpaid: a payment made another way meanwhile shrinks or closes the link.
    if (l.purpose === 'customer_payment') {
      const o = await this.outstanding(this.db, l.booking_id);
      if (o.outstandingPence != null && l.amount_pence > o.outstandingPence) {
        await this.db.query(`UPDATE payment_links SET status = 'cancelled', cancelled_reason = 'Balance changed' WHERE id = $1`, [l.id]);
        throw new GoneException('The balance on this booking has changed. Please contact Comfort Chauffeurs for a new link.');
      }
    }
    const att = l.attempt_id ? (await this.db.query(`SELECT client_secret FROM payment_attempts WHERE id = $1`, [l.attempt_id])).rows[0] : null;
    return { externalReference: l.external_reference, clientSecret: att?.client_secret || null, amountPence: l.amount_pence, currency: l.currency, provider: this.adapter.provider, publishableKey: this.adapter.publishableKey };
  }

  /** Looks up the link for a provider reference (used by the webhook handler). */
  async linkFor(externalReference: string) {
    return (await this.db.query(`SELECT * FROM payment_links WHERE external_reference = $1`, [externalReference])).rows[0] || null;
  }

  /**
   * Called after a provider event has been recorded. For a supplier remittance link this settles the remittance in the ledger;
   * for a customer link it marks the link paid (the payment itself was recorded by the card payment flow).
   */
  async afterEvent(payload: any) {
    const type = payload?.type;
    const obj = payload?.data?.object || {};
    const ref = obj.id;
    if (!ref) return;
    const l = await this.linkFor(ref);
    if (!l) return;
    if (type === 'payment_intent.succeeded') {
      if (l.purpose === 'supplier_remittance') {
        const s = (await this.db.query(`SELECT status FROM supplier_settlements WHERE id = $1`, [l.settlement_id])).rows[0];
        if (l.status !== 'paid') await this.db.query(`UPDATE payment_links SET status = 'paid', paid_at = NOW() WHERE id = $1`, [l.id]);
        if (s?.status === 'pending') {
          await this.suppliers.completeSettlement(l.settlement_id, null, { method: 'card_payment_link', external_reference: ref });
        }
      } else if (l.status !== 'paid') {
        await this.db.query(`UPDATE payment_links SET status = 'paid', paid_at = NOW() WHERE id = $1`, [l.id]);
      }
    } else if ((type === 'payment_intent.payment_failed') && l.status === 'active') {
      await this.db.query(`UPDATE payment_links SET status = 'failed' WHERE id = $1 AND status = 'active'`, [l.id]);
    } else if (type === 'payment_intent.canceled' && l.status === 'active') {
      await this.db.query(`UPDATE payment_links SET status = 'cancelled', cancelled_reason = 'Cancelled at the provider' WHERE id = $1`, [l.id]);
    }
  }

  // ===============================================================================================
  // Cash received by the company
  // ===============================================================================================

  async recordCash(actorId: string, dto: { booking_id: string; amount_pence: number; received_on?: string; receipt_reference?: string; note?: string; idempotency_key?: string }) {
    return this.db.transaction(async (client) => {
      if (dto.idempotency_key) {
        const dup = (await client.query(`SELECT * FROM cash_receipts WHERE idempotency_key = $1`, [dto.idempotency_key])).rows[0];
        if (dup) return { ...this.cashView(dup), duplicate: true };
      }
      const bk = (await client.query(`SELECT * FROM bookings WHERE id = $1 FOR UPDATE`, [dto.booking_id])).rows[0];
      if (!bk) throw new NotFoundException('Booking not found.');
      if (bk.status === 'cancelled') throw new BadRequestException('This booking is cancelled.');
      const o = await this.outstanding(client, dto.booking_id);
      if (o.outstandingPence == null) throw new BadRequestException('This booking has no agreed fare yet.');
      if (dto.amount_pence > o.outstandingPence) throw new BadRequestException(`Only ${gbp(o.outstandingPence)} is still unpaid on this booking.`);
      const on = dto.received_on ? new Date(dto.received_on) : new Date();
      if (Number.isNaN(on.getTime()) || on.getTime() > Date.now() + 86400000) throw new BadRequestException('The date received is not valid.');

      // Cash goes through the same tables as a card payment, so totals, allocations and refunds all behave the same way.
      const att = (await client.query(
        `INSERT INTO payment_attempts (booking_id, idempotency_key, amount_pence, currency, payment_method, payment_type, status)
         VALUES ($1,$2,$3,'GBP','cash',$4,'succeeded') RETURNING id`,
        [dto.booking_id, `cash_${randomBytes(8).toString('hex')}`, dto.amount_pence, dto.amount_pence < o.outstandingPence ? 'deposit' : 'full']
      )).rows[0];
      const txn = (await client.query(
        `INSERT INTO payment_transactions (attempt_id, booking_id, transaction_reference, amount_pence, currency, status, captured_at, method, provider, receipt_number, recorded_by, raw_response)
         VALUES ($1,$2,$3,$4,'GBP','succeeded',$5,'cash','cash','RCT-' || to_char(NOW(), 'YYYY') || '-' || nextval('receipt_number_seq'),$6,'{}'::jsonb) RETURNING *`,
        [att.id, dto.booking_id, `cash_${randomBytes(8).toString('hex')}`, dto.amount_pence, on.toISOString(), actorId]
      )).rows[0];

      const jobs = (await client.query(`SELECT id FROM booking_jobs WHERE booking_id = $1 AND is_cancelled = false ORDER BY job_sequence NULLS LAST, id`, [dto.booking_id])).rows;
      const parts = jobs.length ? allocatePence(dto.amount_pence, jobs.map(() => 1)) : [];
      for (let i = 0; i < jobs.length; i++) {
        await client.query(`INSERT INTO payment_allocations (transaction_id, booking_id, job_id, allocated_amount_pence, allocation_type) VALUES ($1,$2,$3,$4,'cash')`, [txn.id, dto.booking_id, jobs[i].id, parts[i]]);
      }
      const newPaid = Number(bk.total_paid_pence || 0) + dto.amount_pence;
      const balance = Math.max(0, (o.farePence as number) - newPaid - o.heldBySupplierPence);
      const status = balance === 0 ? 'paid' : 'part_paid';
      const next = ['quoted', 'under_review', 'submitted'].includes(bk.status) ? 'confirmed' : bk.status;
      await client.query(`UPDATE bookings SET total_paid_pence = $1, balance_due_pence = $2, payment_status = $3, status = $4, updated_at = NOW() WHERE id = $5`, [newPaid, balance, status, next, dto.booking_id]);
      if (balance === 0) await client.query(`UPDATE booking_charges SET status = 'paid', updated_at = NOW() WHERE booking_id = $1 AND status = 'approved'`, [dto.booking_id]);

      const cr = (await client.query(
        `INSERT INTO cash_receipts (booking_id, transaction_id, amount_pence, received_on, received_by, receipt_reference, note, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [dto.booking_id, txn.id, dto.amount_pence, on.toISOString().slice(0, 10), actorId, dto.receipt_reference || null, dto.note || null, dto.idempotency_key || null]
      )).rows[0];
      const cust = (await client.query(`SELECT email FROM profiles WHERE id = $1`, [bk.customer_user_id])).rows[0];
      await client.query(
        `INSERT INTO email_outbox (event_key, associated_record_type, associated_record_id, template, recipient, subject, payload)
         VALUES ($1,'payment',$2,'payment_receipt',$3,$4,$5)`,
        [`pay-rcpt-${txn.id}`, dto.booking_id, bk.booker_email || cust?.email || 'office@comfortchauffeur.com', `Payment received: ${bk.public_reference} (${gbp(dto.amount_pence)}, cash)`,
          JSON.stringify({ reference: bk.public_reference, receiptNumber: txn.receipt_number, amountPence: dto.amount_pence, paymentStatus: status, balanceDuePence: balance, method: 'cash' })]
      );
      await client.query(`INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'finance','booking',$2,'payment.cash_recorded',$3)`, [actorId, dto.booking_id, JSON.stringify({ amountPence: dto.amount_pence, receiptNumber: txn.receipt_number })]);
      return { ...this.cashView(cr), receiptNumber: txn.receipt_number, transactionId: txn.id, paymentStatus: status, balanceDuePence: balance };
    });
  }

  private cashView(c: any) {
    return { id: c.id, bookingId: c.booking_id, amountPence: c.amount_pence, receivedOn: c.received_on, receiptReference: c.receipt_reference, status: c.status, bankedOn: c.banked_on, bankReference: c.bank_reference };
  }

  async listCash(status?: string) {
    const rows = (await this.db.query(
      `SELECT c.*, b.public_reference, t.receipt_number, u.full_name AS received_by_name
       FROM cash_receipts c JOIN bookings b ON b.id = c.booking_id JOIN payment_transactions t ON t.id = c.transaction_id JOIN profiles u ON u.id = c.received_by
       ${status ? 'WHERE c.status = $1' : ''} ORDER BY c.received_on DESC, c.created_at DESC LIMIT 300`, status ? [status] : []
    )).rows;
    const unbanked = rows.filter((r: any) => r.status === 'recorded');
    return {
      unbankedPence: unbanked.reduce((a: number, r: any) => a + r.amount_pence, 0),
      unbankedCount: unbanked.length,
      receipts: rows.map((r: any) => ({ ...this.cashView(r), bookingReference: r.public_reference, receiptNumber: r.receipt_number, receivedBy: r.received_by_name }))
    };
  }

  async markBanked(actorId: string, id: string, dto: { banked_on?: string; bank_reference: string }) {
    if (!(dto.bank_reference || '').trim()) throw new BadRequestException('Enter the bank paying-in reference.');
    const r = (await this.db.query(
      `UPDATE cash_receipts SET status = 'banked', banked_on = $2, bank_reference = $3, banked_by = $4 WHERE id = $1 AND status = 'recorded' RETURNING *`,
      [id, dto.banked_on || new Date().toISOString().slice(0, 10), dto.bank_reference.trim(), actorId]
    )).rows[0];
    if (!r) throw new ConflictException('Only cash that has not been banked yet can be marked as banked.');
    await this.db.query(`INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'finance','cash_receipt',$2,'cash.banked',$3)`, [actorId, id, JSON.stringify({ bankReference: dto.bank_reference })]);
    return this.cashView(r);
  }

  // ===============================================================================================
  // Reconciliation against the provider's own records
  // ===============================================================================================

  async reconcile(actorId: string, dto: { provider?: string; records: Array<{ external_reference: string; amount_pence: number; status: string; type?: string }> }) {
    const matched: any[] = [], mismatched: any[] = [], missingLocally: any[] = [];
    const seen = new Set<string>();
    for (const r of dto.records) {
      const key = r.external_reference;
      seen.add(key);
      if ((r.type || 'payment') === 'refund') {
        const f = (await this.db.query(`SELECT amount_pence, status FROM refunds WHERE external_refund_id = $1`, [key])).rows[0];
        if (!f) { missingLocally.push({ reference: key, type: 'refund', amountPence: r.amount_pence }); continue; }
        if (f.amount_pence !== r.amount_pence || (r.status === 'succeeded') !== (f.status === 'succeeded')) mismatched.push({ reference: key, type: 'refund', providerAmountPence: r.amount_pence, localAmountPence: f.amount_pence, providerStatus: r.status, localStatus: f.status });
        else matched.push({ reference: key, type: 'refund' });
        continue;
      }
      const a = (await this.db.query(`SELECT pa.amount_pence, pa.status, (SELECT COUNT(*) FROM payment_transactions t WHERE t.attempt_id = pa.id AND t.status = 'succeeded')::int AS txns FROM payment_attempts pa WHERE pa.external_reference = $1`, [key])).rows[0];
      if (!a) { missingLocally.push({ reference: key, type: 'payment', amountPence: r.amount_pence }); continue; }
      const localOk = a.status === 'succeeded' && a.txns > 0;
      if (a.amount_pence !== r.amount_pence || (r.status === 'succeeded') !== localOk) mismatched.push({ reference: key, type: 'payment', providerAmountPence: r.amount_pence, localAmountPence: a.amount_pence, providerStatus: r.status, localStatus: a.status });
      else matched.push({ reference: key, type: 'payment' });
    }
    const local = (await this.db.query(
      `SELECT pa.external_reference, pa.amount_pence FROM payment_attempts pa JOIN payment_transactions t ON t.attempt_id = pa.id AND t.status = 'succeeded' AND t.method = 'card'
       WHERE t.captured_at >= NOW() - interval '90 days' AND pa.external_reference IS NOT NULL`
    )).rows;
    const missingAtProvider = local.filter((l: any) => !seen.has(l.external_reference)).map((l: any) => ({ reference: l.external_reference, amountPence: l.amount_pence }));
    const detail = { matched, mismatched, missingLocally, missingAtProvider };
    const row = (await this.db.query(
      `INSERT INTO payment_reconciliations (run_by, provider, record_count, matched, mismatched, missing_locally, missing_at_provider, detail) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, created_at`,
      [actorId, dto.provider || 'sandbox', dto.records.length, matched.length, mismatched.length, missingLocally.length, missingAtProvider.length, JSON.stringify(detail)]
    )).rows[0];
    if (mismatched.length || missingLocally.length) {
      this.notifications.notifyRoles({ title: 'Payment reconciliation differences', body: `${mismatched.length} mismatched and ${missingLocally.length} unknown payment(s) need review.`, category: 'alert', route: '/(admin)/finance' }, ['admin', 'finance']).catch(() => undefined);
    }
    return { id: row.id, createdAt: row.created_at, recordCount: dto.records.length, matched: matched.length, mismatched, missingLocally, missingAtProvider };
  }

  async listReconciliations() {
    return (await this.db.query(`SELECT id, provider, record_count, matched, mismatched, missing_locally, missing_at_provider, created_at FROM payment_reconciliations ORDER BY created_at DESC LIMIT 50`)).rows;
  }

  /** Payments that need a person: failed attempts, money received on a closed link, unmatched events. */
  async exceptions() {
    const rows = (await this.db.query(
      `SELECT 'transaction' AS kind, t.id, b.public_reference, t.amount_pence, t.needs_review AS detail, t.created_at
         FROM payment_transactions t JOIN bookings b ON b.id = t.booking_id WHERE t.needs_review IS NOT NULL
       UNION ALL
       SELECT 'attempt', a.id, b.public_reference, a.amount_pence, COALESCE(a.failure_reason, a.status), a.updated_at
         FROM payment_attempts a JOIN bookings b ON b.id = a.booking_id WHERE a.status IN ('failed', 'requires_reconciliation')
       ORDER BY created_at DESC LIMIT 200`
    )).rows;
    return rows.map((r: any) => ({ kind: r.kind, id: r.id, bookingReference: r.public_reference, amountPence: r.amount_pence, detail: r.detail, at: r.created_at }));
  }
}
