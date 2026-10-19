import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { SandboxPaymentAdapter } from './sandbox-payment.adapter';
import { LedgerService, ACC, Db, PostingInput } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';

const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;
/** Requests that still hold back part of the refundable amount (everything except rejected and failed). */
const HOLDING = `('pending', 'pending_approval', 'approved', 'processing', 'awaiting_return', 'processed')`;

export interface RefundInput {
  booking_id: string;
  job_id?: string;
  transaction_id?: string;
  collection_id?: string;
  amount_pence: number;
  reason: string;
  /** For money still held by a supplier: how the customer gets it back. */
  method?: 'supplier_return' | 'company_funded';
  evidence_reference?: string;
  supplier_liability?: 'undecided' | 'none' | 'partial' | 'full';
  supplier_liability_pence?: number;
  liability_reason?: string;
  idempotency_key?: string;
}

/**
 * Refunds. How the money goes back depends on where it went in the first place:
 *  - company card payment    -> refunded through the original provider transaction;
 *  - cash received by company -> an authorised cash refund with evidence, never a card-refund call;
 *  - money held by a supplier -> the supplier returns it, or the company pays the customer.
 * The customer refund, a customer invoice credit note and a supplier earning adjustment are three separate actions.
 */
@Injectable()
export class RefundsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly adapter: SandboxPaymentAdapter,
    private readonly ledger: LedgerService,
    private readonly notifications: NotificationsService
  ) {}

  async settings() {
    const v = (await this.db.query(`SELECT value FROM business_settings WHERE key = 'refunds'`)).rows[0]?.value || {};
    return { approvalThresholdPence: Number(v.approvalThresholdPence ?? 5000), evidenceRequiredForCash: v.evidenceRequiredForCash !== false };
  }

  private roles(user: any): string[] { return user?.roles || []; }
  private isAdmin(user: any) { return this.roles(user).includes('admin'); }

  // ===============================================================================================
  // What can still be refunded
  // ===============================================================================================

  private async refundable(db: Db, src: { transactionId?: string; collectionId?: string }, excludeRequestId?: string) {
    if (src.transactionId) {
      const tx = (await db.query(`SELECT amount_pence FROM payment_transactions WHERE id = $1`, [src.transactionId])).rows[0];
      const held = (await db.query(`SELECT COALESCE(SUM(amount_pence), 0)::bigint AS n FROM refund_requests WHERE transaction_id = $1 AND status IN ${HOLDING} AND ($2::uuid IS NULL OR id <> $2::uuid)`, [src.transactionId, excludeRequestId || null])).rows[0].n;
      return { total: Number(tx.amount_pence), remaining: Number(tx.amount_pence) - Number(held) };
    }
    const c = (await db.query(`SELECT amount_pence FROM collection_declarations WHERE id = $1`, [src.collectionId]).then((r: any) => r)).rows[0];
    const held = (await db.query(`SELECT COALESCE(SUM(amount_pence), 0)::bigint AS n FROM refund_requests WHERE collection_id = $1 AND status IN ${HOLDING} AND ($2::uuid IS NULL OR id <> $2::uuid)`, [src.collectionId, excludeRequestId || null])).rows[0].n;
    return { total: Number(c.amount_pence), remaining: Number(c.amount_pence) - Number(held) };
  }

  /** Every payment source on a booking with how much of it can still be refunded (the refund form uses this). */
  async sourcesForBooking(bookingId: string) {
    const b = (await this.db.query(`SELECT id, public_reference, payment_status, total_paid_pence, total_refunded_pence FROM bookings WHERE id = $1`, [bookingId])).rows[0];
    if (!b) throw new NotFoundException('Booking not found.');
    const tx = (await this.db.query(`SELECT id, method, amount_pence, receipt_number, captured_at, status FROM payment_transactions WHERE booking_id = $1 AND status = 'succeeded' ORDER BY captured_at`, [bookingId])).rows;
    const col = (await this.db.query(`SELECT d.id, d.amount_pence, d.method, d.collected_on, p.business_name FROM collection_declarations d LEFT JOIN providers p ON p.id = d.provider_id WHERE d.booking_id = $1 AND d.status = 'verified' ORDER BY d.collected_on`, [bookingId])).rows;
    const sources: any[] = [];
    for (const t of tx) {
      const r = await this.refundable(this.db, { transactionId: t.id });
      sources.push({ type: 'transaction', id: t.id, origin: t.method === 'cash' ? 'company_cash' : 'company_card', label: `${t.method === 'cash' ? 'Cash received by the company' : 'Card payment to the company'} ${t.receipt_number || ''}`.trim(), amountPence: t.amount_pence, refundablePence: r.remaining, date: t.captured_at });
    }
    for (const c of col) {
      const r = await this.refundable(this.db, { collectionId: c.id });
      sources.push({ type: 'collection', id: c.id, origin: 'supplier_held', label: `Collected by ${c.business_name || 'a supplier'} (${String(c.method).replace('_', ' ')}), still held by the supplier`, amountPence: c.amount_pence, refundablePence: r.remaining, date: c.collected_on });
    }
    return { bookingId, bookingReference: b.public_reference, paymentStatus: b.payment_status, totalPaidPence: Number(b.total_paid_pence || 0), totalRefundedPence: Number(b.total_refunded_pence || 0), sources };
  }

  // ===============================================================================================
  // Create / approve / reject
  // ===============================================================================================

  async create(user: any, dto: RefundInput) {
    if ((dto.reason || '').trim().length < 5) throw new BadRequestException('Give a reason for the refund (at least 5 characters).');
    if (!Number.isSafeInteger(dto.amount_pence) || dto.amount_pence <= 0) throw new BadRequestException('The refund must be whole pence greater than zero.');
    if (!!dto.transaction_id === !!dto.collection_id) throw new BadRequestException('Choose the original payment to refund: a company payment or a supplier collection.');
    const st = await this.settings();
    const admin = this.isAdmin(user);
    const finance = this.roles(user).includes('finance');
    const requiresApproval = !(admin || (finance && dto.amount_pence <= st.approvalThresholdPence));

    return this.db.transaction(async (client) => {
      if (dto.idempotency_key) {
        const dup = (await client.query(`SELECT * FROM refund_requests WHERE idempotency_key = $1`, [dto.idempotency_key])).rows[0];
        if (dup) return { ...this.view(dup), duplicate: true };
      }
      await client.query(`SELECT id FROM bookings WHERE id = $1 FOR UPDATE`, [dto.booking_id]);
      if (dto.job_id) {
        const j = await client.query(`SELECT 1 FROM booking_jobs WHERE id = $1 AND booking_id = $2`, [dto.job_id, dto.booking_id]);
        if (!j.rows.length) throw new BadRequestException('That vehicle/job is not part of this booking.');
      }
      let origin: string, method: string, providerId: string | null = null;
      if (dto.transaction_id) {
        const tx = (await client.query(`SELECT * FROM payment_transactions WHERE id = $1 AND booking_id = $2 AND status = 'succeeded' FOR UPDATE`, [dto.transaction_id, dto.booking_id])).rows[0];
        if (!tx) throw new NotFoundException('That payment was not found on this booking.');
        origin = tx.method === 'cash' ? 'company_cash' : 'company_card';
        method = tx.method === 'cash' ? 'cash' : 'card_provider';
        if (dto.method) throw new BadRequestException('A company payment is refunded the way it was paid. Do not choose a method.');
        if (origin === 'company_cash' && st.evidenceRequiredForCash && !(dto.evidence_reference || '').trim()) throw new BadRequestException('A cash refund needs evidence: a signed receipt or payout record reference.');
      } else {
        const c = (await client.query(`SELECT * FROM collection_declarations WHERE id = $1 AND booking_id = $2 AND status = 'verified' FOR UPDATE`, [dto.collection_id, dto.booking_id])).rows[0];
        if (!c) throw new NotFoundException('That supplier collection was not found, or has not been verified.');
        if (dto.method !== 'supplier_return' && dto.method !== 'company_funded') throw new BadRequestException('Money held by a supplier is returned either by the supplier ("supplier_return") or paid by the company ("company_funded").');
        origin = 'supplier_held'; method = dto.method; providerId = c.provider_id;
      }
      const room = await this.refundable(client, { transactionId: dto.transaction_id, collectionId: dto.collection_id });
      if (dto.amount_pence > room.remaining) {
        throw new BadRequestException(`That is more than can still be refunded: ${gbp(room.remaining)} remains of ${gbp(room.total)} on this payment.`);
      }
      const liability = dto.supplier_liability || 'undecided';
      this.checkLiability(liability, dto.supplier_liability_pence, dto.liability_reason, dto.amount_pence, !!(providerId || dto.job_id));
      const row = (await client.query(
        `INSERT INTO refund_requests (booking_id, transaction_id, collection_id, job_id, amount_pence, reason, status, requested_by, origin, method, requires_approval, evidence_reference,
           supplier_liability, supplier_liability_pence, liability_reason, liability_decided_by, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,'pending_approval',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
        [dto.booking_id, dto.transaction_id || null, dto.collection_id || null, dto.job_id || null, dto.amount_pence, dto.reason.trim(), user.id, origin, method, requiresApproval, dto.evidence_reference || null,
          liability, liability === 'partial' ? dto.supplier_liability_pence : liability === 'full' ? dto.amount_pence : null, dto.liability_reason || null, liability === 'undecided' ? null : user.id, dto.idempotency_key || null]
      )).rows[0];
      await this.audit(client, user.id, row.id, 'refund.requested', { amountPence: dto.amount_pence, origin, method, requiresApproval });
      if (requiresApproval) {
        setImmediate(() => this.notifications.notifyRoles({ title: 'Refund needs approval', body: `${gbp(dto.amount_pence)} refund requested. ${dto.reason}`.slice(0, 220), category: 'alert', route: '/(admin)/finance' }, ['admin', 'finance']).catch(() => undefined));
        return this.view(row);
      }
      return this.execute(client, row, user);
    });
  }

  private checkLiability(liability: string, pence: number | undefined, reason: string | undefined, amount: number, hasSupplier: boolean) {
    if (liability === 'undecided' || liability === 'none') return;
    if (!hasSupplier) throw new BadRequestException('There is no supplier on this booking to hold responsible.');
    if ((reason || '').trim().length < 5) throw new BadRequestException('Say why the supplier is responsible (at least 5 characters): this reduces what they earn.');
    if (liability === 'partial' && (!Number.isSafeInteger(pence) || (pence as number) <= 0 || (pence as number) >= amount)) throw new BadRequestException('A partial share must be whole pence, more than zero and less than the refund.');
  }

  async approve(user: any, id: string) {
    const st = await this.settings();
    return this.db.transaction(async (client) => {
      const r = (await client.query(`SELECT * FROM refund_requests WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      if (!r) throw new NotFoundException('Refund request not found.');
      if (!['pending', 'pending_approval'].includes(r.status)) throw new ConflictException(`This refund is already ${r.status.replace('_', ' ')}.`);
      const admin = this.isAdmin(user);
      if (!admin && !this.roles(user).includes('finance')) throw new ForbiddenException('Only finance or an administrator can approve refunds.');
      if (!admin && r.requested_by === user.id) throw new ForbiddenException('Someone else must approve a refund you requested.');
      if (!admin && r.amount_pence > st.approvalThresholdPence) throw new ForbiddenException(`Refunds above ${gbp(st.approvalThresholdPence)} need an administrator.`);
      await this.fillOrigin(client, r);
      const room = await this.refundable(client, { transactionId: r.transaction_id || undefined, collectionId: r.collection_id || undefined }, r.id);
      if (r.amount_pence > room.remaining) throw new BadRequestException(`That is now more than can be refunded (${gbp(room.remaining)} remains).`);
      await client.query(`UPDATE refund_requests SET approved_by = $2, approved_at = NOW() WHERE id = $1`, [id, user.id]);
      await this.audit(client, user.id, id, 'refund.approved', {});
      return this.execute(client, { ...r, approved_by: user.id }, user);
    });
  }

  /** Requests made by customers through the older route have no origin yet: work it out from the original payment. */
  private async fillOrigin(client: Db, r: any) {
    if (r.origin) return;
    const tx = (await client.query(`SELECT method FROM payment_transactions WHERE id = $1`, [r.transaction_id])).rows[0];
    r.origin = tx?.method === 'cash' ? 'company_cash' : 'company_card';
    r.method = tx?.method === 'cash' ? 'cash' : 'card_provider';
    await client.query(`UPDATE refund_requests SET origin = $2, method = $3 WHERE id = $1`, [r.id, r.origin, r.method]);
  }

  async reject(user: any, id: string, reason: string) {
    if ((reason || '').trim().length < 5) throw new BadRequestException('Give a reason (at least 5 characters).');
    const r = (await this.db.query(
      `UPDATE refund_requests SET status = 'rejected', rejected_reason = $2, reviewed_by = $3 WHERE id = $1 AND status IN ('pending', 'pending_approval') RETURNING *`, [id, reason.trim(), user.id]
    )).rows[0];
    if (!r) throw new ConflictException('Only a refund waiting for approval can be rejected.');
    await this.audit(this.db, user.id, id, 'refund.rejected', { reason: reason.trim() });
    return this.view(r);
  }

  // ===============================================================================================
  // Execute: the method follows the origin of the money
  // ===============================================================================================

  private async execute(client: Db, r: any, user: any) {
    await this.fillOrigin(client, r);
    const amount = Number(r.amount_pence);
    const tx = r.transaction_id ? (await client.query(`SELECT * FROM payment_transactions WHERE id = $1`, [r.transaction_id])).rows[0] : null;

    if (r.method === 'card_provider') {
      if (tx.method !== 'card') throw new BadRequestException('Only a card payment can be refunded through the card provider.');
      const res = this.adapter.executeRefund(tx.transaction_reference, amount, r.reason);
      const refund = await this.insertRefund(client, r, res.externalRefundId, res.status, res.status === 'failed' ? 'The card provider could not process this refund.' : null);
      if (res.status === 'succeeded') return this.complete(client, refund.id, user.id);
      const status = res.status === 'pending' ? 'processing' : 'failed';
      await client.query(`UPDATE refund_requests SET status = $2, reviewed_by = $3 WHERE id = $1`, [r.id, status, user.id]);
      await this.audit(client, user.id, r.id, `refund.${status}`, { externalRefundId: res.externalRefundId });
      if (status === 'failed') this.notifications.notifyRoles({ title: 'Refund failed at the provider', body: `${gbp(amount)} refund was not completed. Nothing has been refunded.`, category: 'alert', route: '/(admin)/finance' }, ['admin', 'finance']).catch(() => undefined);
      return { ...this.view({ ...r, status }), refundId: refund.id, refundStatus: refund.status };
    }
    if (r.method === 'cash') {
      if (tx?.method !== 'cash') throw new BadRequestException('A cash refund can only return cash that the company received.');
      const refund = await this.insertRefund(client, r, `cash_refund_${randomBytes(8).toString('hex')}`, 'succeeded', null);
      return this.complete(client, refund.id, user.id);
    }
    // supplier_return / company_funded: wait for someone to confirm it really happened, with evidence
    const refund = await this.insertRefund(client, r, null, 'pending', null);
    await client.query(`UPDATE refund_requests SET status = 'awaiting_return', reviewed_by = $2 WHERE id = $1`, [r.id, user.id]);
    await this.audit(client, user.id, r.id, 'refund.awaiting_return', { method: r.method });
    return { ...this.view({ ...r, status: 'awaiting_return' }), refundId: refund.id, refundStatus: 'pending' };
  }

  private async insertRefund(client: Db, r: any, externalId: string | null, status: string, failure: string | null) {
    return (await client.query(
      `INSERT INTO refunds (refund_request_id, transaction_id, collection_id, booking_id, external_refund_id, amount_pence, currency, status, failure_reason, method, processed_at)
       VALUES ($1,$2,$3,$4,$5,$6,'GBP',$7::varchar,$8,$9, CASE WHEN $7::varchar = 'succeeded' THEN NOW() ELSE NULL END) RETURNING *`,
      [r.id, r.transaction_id || null, r.collection_id || null, r.booking_id, externalId, r.amount_pence, status, failure, r.method]
    )).rows[0];
  }

  /** The supplier handed the money back, or the company paid the customer: staff confirm it with evidence. */
  async confirmReturn(user: any, id: string, evidence: string) {
    if ((evidence || '').trim().length < 3) throw new BadRequestException('Enter the evidence reference (a bank reference, signed receipt or similar).');
    return this.db.transaction(async (client) => {
      const r = (await client.query(`SELECT * FROM refund_requests WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      if (!r) throw new NotFoundException('Refund request not found.');
      if (r.status !== 'awaiting_return') throw new ConflictException('This refund is not waiting for confirmation.');
      const refund = (await client.query(`SELECT id FROM refunds WHERE refund_request_id = $1 AND status = 'pending'`, [id])).rows[0];
      await client.query(`UPDATE refund_requests SET evidence_reference = $2 WHERE id = $1`, [id, evidence.trim()]);
      return this.complete(client, refund.id, user.id);
    });
  }

  /** A refund really succeeded: books, journal, supplier share, customer told. Runs once per refund. */
  private async complete(client: Db, refundId: string, actorId: string | null) {
    const f = (await client.query(`SELECT * FROM refunds WHERE id = $1 FOR UPDATE`, [refundId])).rows[0];
    const r = (await client.query(`SELECT * FROM refund_requests WHERE id = $1 FOR UPDATE`, [f.refund_request_id])).rows[0];
    if (f.status === 'succeeded' && f.journal_entry_id) return { ...this.view(r), refundId, refundStatus: 'succeeded', duplicate: true };
    const amount = Number(f.amount_pence);
    await client.query(`UPDATE refunds SET status = 'succeeded', processed_at = NOW() WHERE id = $1`, [refundId]);
    await client.query(`UPDATE refund_requests SET status = 'processed', reviewed_by = COALESCE($2, reviewed_by) WHERE id = $1`, [r.id, actorId]);

    // Booking totals only move for money the company itself took. A partial refund never marks the whole booking refunded.
    let paymentStatus: string | undefined;
    if (r.origin !== 'supplier_held') {
      const bk = (await client.query(`SELECT total_paid_pence, total_refunded_pence FROM bookings WHERE id = $1 FOR UPDATE`, [r.booking_id])).rows[0];
      const refunded = Number(bk.total_refunded_pence || 0) + amount;
      paymentStatus = refunded >= Number(bk.total_paid_pence || 0) ? 'refunded' : 'part_refunded';
      await client.query(`UPDATE bookings SET total_refunded_pence = $2, payment_status = $3, updated_at = NOW() WHERE id = $1`, [r.booking_id, refunded, paymentStatus]);
    }

    // Journal: the company's refund outflow, or the supplier handing customer money back.
    const ref = (await client.query(`SELECT public_reference, booker_email, customer_user_id FROM bookings WHERE id = $1`, [r.booking_id])).rows[0];
    let providerId: string | null = null;
    if (r.collection_id) providerId = (await client.query(`SELECT provider_id FROM collection_declarations WHERE id = $1`, [r.collection_id])).rows[0].provider_id;
    else if (r.job_id) providerId = (await client.query(`SELECT assigned_provider_id FROM booking_jobs WHERE id = $1`, [r.job_id])).rows[0]?.assigned_provider_id || null;
    let postings: PostingInput[];
    if (r.method === 'supplier_return') {
      postings = [
        { account: ACC.OWED, party: 'supplier', partyId: providerId, direction: 'credit', amountPence: amount },
        { account: ACC.COLLECTED, party: 'customer', direction: 'debit', amountPence: amount }
      ];
    } else {
      postings = [
        { account: 'customer_refunds', party: 'company', direction: 'debit', amountPence: amount },
        { account: ACC.BANK, party: 'company', direction: 'credit', amountPence: amount }
      ];
    }
    const entry = await this.ledger.post(client, {
      type: 'customer_refund', key: `refund:${refundId}`, providerId: r.method === 'supplier_return' ? providerId : null, bookingId: r.booking_id, jobId: r.job_id || null,
      sourceType: 'refund', sourceId: refundId, createdBy: actorId,
      description: `Customer refund ${gbp(amount)} for ${ref.public_reference} (${String(r.method).replace('_', ' ')}${r.method === 'supplier_return' ? ': returned by the supplier' : r.method === 'company_funded' ? ': paid by the company, the supplier still holds the customer money' : ''}). ${r.reason}`,
      postings
    });
    await client.query(`UPDATE refunds SET journal_entry_id = $2 WHERE id = $1`, [refundId, entry.entryId]);

    // The customer is told once it has really happened.
    await client.query(
      `INSERT INTO email_outbox (event_key, associated_record_type, associated_record_id, template, recipient, subject, payload)
       VALUES ($1,'refund',$2,'refund_update',$3,$4,$5) ON CONFLICT DO NOTHING`,
      [`refund-${refundId}`, r.booking_id, ref.booker_email || 'office@comfortchauffeur.com', `Refund for ${ref.public_reference}: ${gbp(amount)}`,
        JSON.stringify({ reference: ref.public_reference, amountPence: amount, message: `We have refunded ${gbp(amount)} for booking ${ref.public_reference}. ${r.method === 'cash' ? 'It was returned to you in cash.' : r.method === 'card_provider' ? 'It will appear on the card you paid with in a few working days.' : 'It has been returned to you.'}` })]
    );
    await client.query(`UPDATE refunds SET customer_notified_at = NOW() WHERE id = $1`, [refundId]);
    if (ref.customer_user_id) {
      setImmediate(() => this.notifications.createNotification({ userId: ref.customer_user_id, title: 'Refund issued', body: `${gbp(amount)} has been refunded for ${ref.public_reference}.`, category: 'booking_update', reference: ref.public_reference, route: `/(customer)/trip/${ref.public_reference}` }).catch(() => undefined));
    }
    await this.audit(client, actorId, r.id, 'refund.completed', { refundId, amountPence: amount, entryId: entry.entryId });

    // A supplier share that was already decided is applied now; it is a separate entry on the supplier account.
    if (['partial', 'full'].includes(r.supplier_liability)) await this.applySupplierShare(client, { ...r, status: 'processed' }, refundId, providerId, actorId);
    return { ...this.view({ ...r, status: 'processed' }), refundId, refundStatus: 'succeeded', bookingPaymentStatus: paymentStatus, journalEntryId: entry.entryId };
  }

  // ===============================================================================================
  // Supplier share and credit note: separate actions
  // ===============================================================================================

  private async applySupplierShare(client: Db, r: any, refundId: string, providerId: string | null, actorId: string | null) {
    if (!providerId) throw new BadRequestException('There is no supplier on this refund.');
    const f = (await client.query(`SELECT supplier_adjustment_entry_id FROM refunds WHERE id = $1`, [refundId])).rows[0];
    if (f.supplier_adjustment_entry_id) return f.supplier_adjustment_entry_id;
    const share = r.supplier_liability === 'full' ? Number(r.amount_pence) : Number(r.supplier_liability_pence);
    const res = await this.ledger.post(client, {
      type: 'adjustment', key: `refund-liability:${refundId}`, providerId, bookingId: r.booking_id, jobId: r.job_id || null, sourceType: 'refund', sourceId: refundId, createdBy: actorId,
      description: `Supplier earnings reduced by ${gbp(share)} for a customer refund the supplier is responsible for. ${r.liability_reason || ''}`.trim(),
      postings: [
        { account: ACC.PAYABLE, party: 'supplier', partyId: providerId, direction: 'debit', amountPence: share },
        { account: ACC.ADJ, party: 'company', direction: 'credit', amountPence: share }
      ]
    });
    await client.query(`UPDATE refunds SET supplier_adjustment_entry_id = $2 WHERE id = $1`, [refundId, res.entryId]);
    await this.audit(client, actorId, r.id, 'refund.supplier_share_applied', { sharePence: share, entryId: res.entryId });
    return res.entryId;
  }

  /** Decide, after the event, whether the supplier carries the cost. Needs a reason; reduces their earnings, not the customer refund. */
  async setLiability(user: any, id: string, dto: { supplier_liability: 'none' | 'partial' | 'full'; supplier_liability_pence?: number; liability_reason?: string }) {
    return this.db.transaction(async (client) => {
      const r = (await client.query(`SELECT * FROM refund_requests WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      if (!r) throw new NotFoundException('Refund request not found.');
      if (r.supplier_liability !== 'undecided') throw new ConflictException('The supplier share has already been decided. Post a manual adjustment on the supplier account to change it.');
      let providerId: string | null = null;
      if (r.collection_id) providerId = (await client.query(`SELECT provider_id FROM collection_declarations WHERE id = $1`, [r.collection_id])).rows[0].provider_id;
      else if (r.job_id) providerId = (await client.query(`SELECT assigned_provider_id FROM booking_jobs WHERE id = $1`, [r.job_id])).rows[0]?.assigned_provider_id || null;
      this.checkLiability(dto.supplier_liability, dto.supplier_liability_pence, dto.liability_reason, Number(r.amount_pence), !!providerId);
      const u = (await client.query(
        `UPDATE refund_requests SET supplier_liability = $2, supplier_liability_pence = $3, liability_reason = $4, liability_decided_by = $5 WHERE id = $1 RETURNING *`,
        [id, dto.supplier_liability, dto.supplier_liability === 'partial' ? dto.supplier_liability_pence : dto.supplier_liability === 'full' ? r.amount_pence : null, dto.liability_reason || null, user.id]
      )).rows[0];
      await this.audit(client, user.id, id, 'refund.liability_decided', { decision: dto.supplier_liability, pence: u.supplier_liability_pence });
      const f = (await client.query(`SELECT id FROM refunds WHERE refund_request_id = $1 AND status = 'succeeded'`, [id])).rows[0];
      if (f && dto.supplier_liability !== 'none') await this.applySupplierShare(client, u, f.id, providerId, user.id);
      return this.view(u);
    });
  }

  /** A credit note is a document against the customer invoice. It moves no money and does not refund anything. */
  async issueCreditNote(user: any, id: string, invoiceId?: string) {
    return this.db.transaction(async (client) => {
      const r = (await client.query(`SELECT * FROM refund_requests WHERE id = $1`, [id])).rows[0];
      if (!r) throw new NotFoundException('Refund request not found.');
      const f = (await client.query(`SELECT * FROM refunds WHERE refund_request_id = $1 AND status = 'succeeded'`, [id])).rows[0];
      if (!f) throw new ConflictException('A credit note can be issued once the refund has succeeded.');
      if (f.credit_note_id) throw new ConflictException('A credit note was already issued for this refund.');
      const inv = (await (invoiceId
        ? client.query(`SELECT * FROM customer_invoices WHERE id = $1 AND booking_id = $2`, [invoiceId, r.booking_id])
        : client.query(`SELECT * FROM customer_invoices WHERE booking_id = $1 AND status <> 'void' ORDER BY created_at DESC LIMIT 1`, [r.booking_id]))).rows[0];
      if (!inv) throw new NotFoundException('No invoice found on this booking.');
      const credited = Number((await client.query(`SELECT COALESCE(SUM(amount_pence), 0)::bigint AS n FROM credit_notes WHERE invoice_id = $1`, [inv.id])).rows[0].n);
      if (credited + Number(f.amount_pence) > Number(inv.total_gross_pence)) throw new BadRequestException('Credit notes cannot add up to more than the invoice.');
      const seq = Number((await client.query(`SELECT COUNT(*)::int AS n FROM credit_notes`)).rows[0].n) + 1;
      const cn = (await client.query(
        `INSERT INTO credit_notes (credit_note_number, invoice_id, booking_id, amount_pence, reason, status, created_by) VALUES ($1,$2,$3,$4,$5,'issued',$6) RETURNING *`,
        [`CRN-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`, inv.id, r.booking_id, f.amount_pence, `Refund: ${r.reason}`, user.id]
      )).rows[0];
      await client.query(`UPDATE refunds SET credit_note_id = $2 WHERE id = $1`, [f.id, cn.id]);
      await this.audit(client, user.id, id, 'refund.credit_note_issued', { creditNote: cn.credit_note_number });
      return { creditNoteNumber: cn.credit_note_number, amountPence: cn.amount_pence, invoiceNumber: inv.invoice_number };
    });
  }

  // ===============================================================================================
  // Provider events for refunds that finish later
  // ===============================================================================================

  /** refund.updated from the provider. Only a refund still pending can change; repeats and late duplicates do nothing. */
  async handleProviderRefundEvent(payload: any) {
    const obj = payload?.data?.object || {};
    if (!obj.id) return { handled: false };
    return this.db.transaction(async (client) => {
      const f = (await client.query(`SELECT * FROM refunds WHERE external_refund_id = $1 FOR UPDATE`, [obj.id])).rows[0];
      if (!f) return { handled: false };
      if (f.status !== 'pending') return { handled: true, idempotent: true };
      if (obj.status === 'succeeded') {
        await this.complete(client, f.id, null);
      } else if (obj.status === 'failed') {
        await client.query(`UPDATE refunds SET status = 'failed', failure_reason = $2 WHERE id = $1`, [f.id, obj.failure_reason || 'The card provider reported that the refund failed.']);
        await client.query(`UPDATE refund_requests SET status = 'failed' WHERE id = $1`, [f.refund_request_id]);
        this.notifications.notifyRoles({ title: 'Refund failed at the provider', body: 'A pending card refund failed. Nothing has been refunded.', category: 'alert', route: '/(admin)/finance' }, ['admin', 'finance']).catch(() => undefined);
      }
      return { handled: true };
    });
  }

  // ===============================================================================================
  // Views
  // ===============================================================================================

  private view(r: any) {
    return {
      id: r.id, bookingId: r.booking_id, jobId: r.job_id, transactionId: r.transaction_id, collectionId: r.collection_id, amountPence: r.amount_pence, reason: r.reason,
      status: r.status, origin: r.origin, method: r.method, requiresApproval: r.requires_approval, evidenceReference: r.evidence_reference, rejectedReason: r.rejected_reason,
      supplierLiability: r.supplier_liability, supplierLiabilityPence: r.supplier_liability_pence, liabilityReason: r.liability_reason
    };
  }

  async list(status?: string) {
    const rows = (await this.db.query(
      `SELECT rr.*, b.public_reference, f.id AS refund_id, f.status AS refund_status, f.failure_reason, f.credit_note_id, f.supplier_adjustment_entry_id, f.external_refund_id, u.full_name AS requested_by_name
       FROM refund_requests rr JOIN bookings b ON b.id = rr.booking_id LEFT JOIN refunds f ON f.refund_request_id = rr.id LEFT JOIN profiles u ON u.id = rr.requested_by
       ${status ? 'WHERE rr.status = $1' : ''} ORDER BY rr.created_at DESC LIMIT 300`, status ? [status] : []
    )).rows;
    return rows.map((r: any) => ({ ...this.view(r), bookingReference: r.public_reference, refundId: r.refund_id, refundStatus: r.refund_status, failureReason: r.failure_reason, creditNoteIssued: !!r.credit_note_id, supplierShareApplied: !!r.supplier_adjustment_entry_id, requestedBy: r.requested_by_name, createdAt: r.created_at }));
  }

  /** What a customer sees of their money: payments with receipts, refunds with plain-language status. */
  async customerPayments(reference: string, userId: string) {
    const b = (await this.db.query(`SELECT id, customer_user_id, payment_status, total_paid_pence, total_refunded_pence FROM bookings WHERE public_reference = $1`, [reference])).rows[0];
    if (!b || b.customer_user_id !== userId) throw new NotFoundException(`Booking '${reference}' was not found.`);
    const pays = (await this.db.query(`SELECT id, method, amount_pence, receipt_number, captured_at FROM payment_transactions WHERE booking_id = $1 AND status = 'succeeded' ORDER BY captured_at`, [b.id])).rows;
    const refs = (await this.db.query(
      `SELECT rr.amount_pence, rr.status, rr.created_at, rr.transaction_id, f.processed_at, f.method FROM refund_requests rr LEFT JOIN refunds f ON f.refund_request_id = rr.id WHERE rr.booking_id = $1 AND rr.status <> 'rejected' ORDER BY rr.created_at`, [b.id]
    )).rows;
    const human: Record<string, string> = { processed: 'Refunded', processing: 'Being processed by your bank', pending: 'Being reviewed', pending_approval: 'Being reviewed', approved: 'Being processed', awaiting_return: 'Being arranged', failed: 'Could not be completed. We will contact you.' };
    return {
      reference,
      paymentStatus: b.payment_status,
      totalPaidPence: Number(b.total_paid_pence || 0),
      totalRefundedPence: Number(b.total_refunded_pence || 0),
      netPaidPence: Number(b.total_paid_pence || 0) - Number(b.total_refunded_pence || 0),
      payments: pays.map((p: any) => ({ receiptNumber: p.receipt_number, method: p.method === 'cash' ? 'Cash' : 'Card', amountPence: p.amount_pence, date: p.captured_at })),
      refunds: refs.map((r: any) => ({ amountPence: r.amount_pence, status: human[r.status] || r.status, requestedOn: r.created_at, completedOn: r.processed_at }))
    };
  }

  private async audit(db: Db, actorId: string | null, requestId: string, action: string, metadata: Record<string, unknown>) {
    await db.query(`INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'finance','refund_request',$2,$3,$4)`, [actorId, requestId, action, JSON.stringify(metadata)]);
  }
}
