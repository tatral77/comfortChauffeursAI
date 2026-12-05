import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { LedgerService, ACC, Db, PostingInput } from './ledger.service';
import { supplierRoute } from '../common/routes';

const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;

/**
 * Customer money collected by suppliers (declared by the chauffeur, verified by finance), settlements between the company
 * and a supplier, and account holds. Every figure that matters ends up as a balanced journal entry; this service never
 * keeps a balance of its own.
 */
@Injectable()
export class SupplierAccountsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly ledger: LedgerService,
    private readonly notifications: NotificationsService
  ) {}

  // ===============================================================================================
  // What is left to collect
  // ===============================================================================================

  /**
   * How much of the customer's fare is still unpaid, so a chauffeur is never asked to collect the full fare again after a
   * deposit. Paid to the company (card/online) and money other chauffeurs or declarations already cover are taken off.
   */
  async dueForBooking(db: Db, bookingId: string) {
    const b = (await db.query(`SELECT id, public_reference, assigned_quote_version_id FROM bookings WHERE id = $1`, [bookingId])).rows[0];
    if (!b) throw new NotFoundException('Booking not found.');
    const inv = (await db.query(`SELECT total_gross_pence FROM customer_invoices WHERE booking_id = $1 AND status <> 'void' ORDER BY issued_at DESC NULLS LAST, created_at DESC LIMIT 1`, [bookingId])).rows[0];
    let fare = inv ? Number(inv.total_gross_pence) : null;
    if (fare == null && b.assigned_quote_version_id) {
      const q = (await db.query(`SELECT total_pence FROM quote_versions WHERE id = $1`, [b.assigned_quote_version_id])).rows[0];
      if (q) fare = Number(q.total_pence);
    }
    const paid = Number((await db.query(`SELECT COALESCE(SUM(amount_pence), 0)::bigint AS n FROM payment_transactions WHERE booking_id = $1 AND status = 'succeeded'`, [bookingId])).rows[0].n);
    const refunded = Number((await db.query(`SELECT COALESCE(total_refunded_pence, 0) AS n FROM bookings WHERE id = $1`, [bookingId])).rows[0].n);
    const held = Number((await db.query(`SELECT COALESCE(SUM(amount_pence), 0)::bigint AS n FROM collection_declarations WHERE booking_id = $1 AND status IN ('declared', 'verified', 'disputed')`, [bookingId])).rows[0].n);
    const paidToCompany = Math.max(0, paid - refunded);
    const due = fare == null ? null : Math.max(0, fare - paidToCompany - held);
    return { bookingReference: b.public_reference, farePence: fare, paidToCompanyPence: paidToCompany, collectedBySupplierPence: held, dueToCollectPence: due };
  }

  // ===============================================================================================
  // Declarations (supplier side)
  // ===============================================================================================

  /** Who may declare for a job: its assigned chauffeur, or a member of the supplier that won it. */
  private async authorise(db: Db, userId: string, jobId: string) {
    const j = (await db.query(
      `SELECT j.id, j.booking_id, j.assigned_provider_id, j.assigned_chauffeur_id, j.service_status, j.is_cancelled, b.public_reference
       FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id WHERE j.id = $1`, [jobId]
    )).rows[0];
    if (!j) throw new NotFoundException('Job not found.');
    const ch = (await db.query(`SELECT id FROM chauffeurs WHERE user_id = $1`, [userId])).rows[0];
    const mem = (await db.query(`SELECT provider_id FROM provider_memberships WHERE user_id = $1 AND status = 'active'`, [userId])).rows;
    const isChauffeur = !!ch && j.assigned_chauffeur_id === ch.id;
    const isMember = !!j.assigned_provider_id && mem.some((m: any) => m.provider_id === j.assigned_provider_id);
    if (!isChauffeur && !isMember) throw new NotFoundException('Job not found.');
    if (!j.assigned_provider_id) throw new BadRequestException('Only jobs given to a supplier have a supplier account. Collections by company chauffeurs are handled separately.');
    return { job: j, chauffeurId: ch?.id || null };
  }

  async collectionInfo(userId: string, jobId: string) {
    const { job } = await this.authorise(this.db, userId, jobId);
    const due = await this.dueForBooking(this.db, job.booking_id);
    const mine = (await this.db.query(`SELECT id, amount_pence, method, collected_on, status, review_notes, created_at FROM collection_declarations WHERE job_id = $1 ORDER BY created_at`, [jobId])).rows;
    return {
      ...due,
      message:
        due.dueToCollectPence == null
          ? 'No fare is recorded for this booking yet. Ask the office before collecting anything.'
          : due.dueToCollectPence === 0
            ? 'Nothing is left to collect: the customer has already paid in full.'
            : due.paidToCompanyPence > 0
              ? `Collect ${gbp(due.dueToCollectPence)}. The customer has already paid ${gbp(due.paidToCompanyPence)} to Comfort Chauffeurs.`
              : `Collect ${gbp(due.dueToCollectPence)} from the customer.`,
      declarations: mine.map((d: any) => ({ id: d.id, amountPence: d.amount_pence, method: d.method, collectedOn: d.collected_on, status: d.status, note: d.review_notes }))
    };
  }

  async declare(userId: string, jobId: string, dto: { amount_pence: number; method: string; collected_on?: string; client_event_id?: string; receipt_reference?: string }) {
    return this.db.transaction(async (client) => {
      const { job, chauffeurId } = await this.authorise(client, userId, jobId);
      if (job.is_cancelled) throw new BadRequestException('This job was cancelled.');
      if (dto.client_event_id) {
        const dup = (await client.query(`SELECT * FROM collection_declarations WHERE client_event_id = $1`, [dto.client_event_id])).rows[0];
        if (dup) {
          if (dup.job_id !== jobId) throw new ConflictException('That event id belongs to another job.');
          return { ...this.declView(dup), duplicate: true };
        }
      }
      const on = dto.collected_on ? new Date(dto.collected_on) : new Date();
      if (Number.isNaN(on.getTime()) || on.getTime() > Date.now() + 86400000) throw new BadRequestException('The collection date is not valid.');
      // Serialise declarations per booking so two at once cannot together collect more than the fare.
      await client.query(`SELECT id FROM bookings WHERE id = $1 FOR UPDATE`, [job.booking_id]);
      const due = await this.dueForBooking(client, job.booking_id);
      if (due.dueToCollectPence == null) throw new BadRequestException('No fare is recorded for this booking, so a collection cannot be declared. Ask the office.');
      if (dto.amount_pence > due.dueToCollectPence) {
        throw new BadRequestException(
          due.dueToCollectPence === 0
            ? 'The customer has already paid in full. Nothing is left to collect.'
            : `Only ${gbp(due.dueToCollectPence)} is left to collect${due.paidToCompanyPence ? `; ${gbp(due.paidToCompanyPence)} was already paid to Comfort Chauffeurs` : ''}.`
        );
      }
      const ins = await client.query(
        `INSERT INTO collection_declarations (job_id, booking_id, provider_id, chauffeur_id, amount_pence, method, collected_on, client_event_id, receipt_reference, declared_by, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'declared') RETURNING *`,
        [jobId, job.booking_id, job.assigned_provider_id, chauffeurId, dto.amount_pence, dto.method, on.toISOString().slice(0, 10), dto.client_event_id || null, dto.receipt_reference || null, userId]
      );
      setImmediate(() => {
        this.notifications
          .notifyRoles({ title: 'Collection to verify', body: `${job.public_reference}: ${gbp(dto.amount_pence)} collected by a supplier (${dto.method.replace('_', ' ')}).`.slice(0, 220), category: 'alert', reference: job.public_reference, route: '/(admin)/finance' }, ['admin', 'finance'])
          .catch(() => undefined);
      });
      return this.declView(ins.rows[0]);
    });
  }

  private declView(d: any) {
    return { id: d.id, jobId: d.job_id, bookingId: d.booking_id, amountPence: d.amount_pence, method: d.method, collectedOn: d.collected_on, status: d.status, receiptReference: d.receipt_reference, note: d.review_notes, journalEntryId: d.journal_entry_id };
  }

  // ===============================================================================================
  // Finance: verify, reject, dispute, reverse
  // ===============================================================================================

  async listDeclarations(status?: string, providerId?: string) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (status) { params.push(status); where.push(`d.status = $${params.length}`); }
    if (providerId) { params.push(providerId); where.push(`d.provider_id = $${params.length}`); }
    const rows = (await this.db.query(
      `SELECT d.*, b.public_reference, p.business_name, c.callsign
       FROM collection_declarations d JOIN bookings b ON b.id = d.booking_id LEFT JOIN providers p ON p.id = d.provider_id LEFT JOIN chauffeurs c ON c.id = d.chauffeur_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY d.created_at DESC LIMIT 300`, params
    )).rows;
    return rows.map((r: any) => ({ ...this.declView(r), bookingReference: r.public_reference, supplier: r.business_name, chauffeur: r.callsign, heldBySupplier: true }));
  }

  /** A chauffeur's declaration is not a bank receipt. Only finance verifying it puts money in the ledger. */
  async verify(id: string, actorId: string, note?: string) {
    return this.db.transaction(async (client) => {
      const d = (await client.query(`SELECT * FROM collection_declarations WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      if (!d) throw new NotFoundException('Declaration not found.');
      if (d.status === 'verified') return { ...this.declView(d), duplicate: true };
      if (!['declared', 'disputed'].includes(d.status)) throw new ConflictException(`A ${d.status} declaration cannot be verified.`);
      const ref = (await client.query(`SELECT public_reference FROM bookings WHERE id = $1`, [d.booking_id])).rows[0].public_reference;
      const r = await this.ledger.post(client, {
        type: 'customer_funds_collected', key: `collection:${id}`, providerId: d.provider_id, bookingId: d.booking_id, jobId: d.job_id,
        sourceType: 'collection_declaration', sourceId: id, createdBy: actorId,
        description: `Customer money collected by the supplier (${String(d.method).replace('_', ' ')}${d.method === 'card_terminal' ? ', supplier-held, not a company card payment' : ''}) for ${ref}`,
        postings: this.ledger.collected(d.provider_id, d.amount_pence)
      });
      const u = (await client.query(
        `UPDATE collection_declarations SET status = 'verified', verified_by = $2, verified_at = NOW(), review_notes = COALESCE($3, review_notes), journal_entry_id = $4, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id, actorId, note || null, r.entryId]
      )).rows[0];
      await this.ledger.audit(client, actorId, 'collection_declaration', id, 'collection.verified', { amountPence: d.amount_pence, entryId: r.entryId });
      return this.declView(u);
    });
  }

  private async decide(id: string, actorId: string, status: 'rejected' | 'disputed', reason: string) {
    this.ledger.needReason(reason);
    return this.db.transaction(async (client) => {
      const d = (await client.query(`SELECT * FROM collection_declarations WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      if (!d) throw new NotFoundException('Declaration not found.');
      if (d.status === 'verified') throw new ConflictException('This collection is already in the ledger. Reverse it instead.');
      if (d.status === status) return this.declView(d);
      const u = (await client.query(`UPDATE collection_declarations SET status = $2, review_notes = $3, verified_by = $4, verified_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *`, [id, status, reason.trim(), actorId])).rows[0];
      await this.ledger.audit(client, actorId, 'collection_declaration', id, `collection.${status}`, { reason: reason.trim(), amountPence: d.amount_pence });
      return this.declView(u);
    });
  }
  reject(id: string, actorId: string, reason: string) { return this.decide(id, actorId, 'rejected', reason); }
  dispute(id: string, actorId: string, reason: string) { return this.decide(id, actorId, 'disputed', reason); }

  /** Takes a verified collection back out (for example the customer actually paid by card). Posts a reversing entry. */
  async reverseVerified(id: string, actorId: string, reason: string) {
    this.ledger.needReason(reason);
    const d = (await this.db.query(`SELECT journal_entry_id, status FROM collection_declarations WHERE id = $1`, [id])).rows[0];
    if (!d) throw new NotFoundException('Declaration not found.');
    if (d.status !== 'verified' || !d.journal_entry_id) throw new ConflictException('Only a verified collection can be reversed.');
    const r = await this.ledger.reverse(d.journal_entry_id, reason, actorId);
    await this.db.query(`UPDATE collection_declarations SET status = 'rejected', review_notes = $2, updated_at = NOW() WHERE id = $1`, [id, `Reversed: ${reason.trim()}`]);
    return r;
  }

  // ===============================================================================================
  // Settlements
  // ===============================================================================================

  private async allocationsFor(client: Db, providerId: string, amount: number, direction: string, allocations?: Array<{ job_id: string; amount_pence: number; side?: string }>) {
    const list = allocations || [];
    for (const a of list) {
      if (!Number.isSafeInteger(a.amount_pence) || a.amount_pence <= 0) throw new BadRequestException('Allocation amounts must be whole pence greater than zero.');
      const j = (await client.query(`SELECT id, booking_id FROM booking_jobs WHERE id = $1 AND assigned_provider_id = $2`, [a.job_id, providerId])).rows[0];
      if (!j) throw new BadRequestException('An allocation refers to a job that does not belong to this supplier.');
      (a as any).booking_id = j.booking_id;
    }
    if (direction === 'offset') {
      const owed = list.filter((a) => a.side === 'owed').reduce((s, a) => s + a.amount_pence, 0);
      const earned = list.filter((a) => a.side === 'earned').reduce((s, a) => s + a.amount_pence, 0);
      if (list.some((a) => a.side !== 'owed' && a.side !== 'earned')) throw new BadRequestException('Every offset allocation needs a side: "owed" (the booking the supplier owes) or "earned" (the booking whose earnings are used).');
      if (owed !== amount || earned !== amount) throw new BadRequestException(`Offset allocations must add up to ${gbp(amount)} on each side.`);
    } else if (list.length) {
      const total = list.reduce((s, a) => s + a.amount_pence, 0);
      if (total !== amount) throw new BadRequestException(`Allocations add up to ${gbp(total)} but the payment is ${gbp(amount)}.`);
    }
    return list;
  }

  /** Creates a settlement (pending) or records one that has already happened (completed). Posts to the journal on completion. */
  async createSettlement(
    providerId: string,
    actorId: string,
    dto: { direction: 'company_pays_supplier' | 'supplier_pays_company' | 'offset'; amount_pence: number; method?: string; external_reference?: string; notes?: string; idempotency_key?: string; completed?: boolean; due_in_days?: number; allocations?: Array<{ job_id: string; amount_pence: number; side?: string }> }
  ) {
    return this.db.transaction(async (client) => {
      const prov = (await client.query(`SELECT id, offset_permitted FROM providers WHERE id = $1 FOR UPDATE`, [providerId])).rows[0];
      if (!prov) throw new NotFoundException('Supplier not found.');
      if (dto.idempotency_key) {
        const dup = (await client.query(`SELECT * FROM supplier_settlements WHERE idempotency_key = $1`, [`${providerId}:${dto.idempotency_key}`])).rows[0];
        if (dup) return { ...this.settlementView(dup), duplicate: true };
      }
      if (dto.direction === 'offset' && !prov.offset_permitted) throw new ForbiddenException('The agreement with this supplier does not allow offsetting. Record the agreement first.');
      const allocations = await this.allocationsFor(client, providerId, dto.amount_pence, dto.direction, dto.allocations);
      const due = dto.due_in_days != null ? new Date(Date.now() + dto.due_in_days * 86400000) : null;
      const reference = `${dto.direction === 'supplier_pays_company' ? 'REM' : dto.direction === 'offset' ? 'OFF' : 'PAY'}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomBytes(3).toString('hex').toUpperCase()}`;
      const ins = (await client.query(
        `INSERT INTO supplier_settlements (provider_id, reference, direction, amount_pence, method, status, external_reference, notes, idempotency_key, created_by, due_at)
         VALUES ($1,$2,$3,$4,$5,'pending',$6,$7,$8,$9,$10) RETURNING *`,
        [providerId, reference, dto.direction, dto.amount_pence, dto.method || null, dto.external_reference || null, dto.notes || null, dto.idempotency_key ? `${providerId}:${dto.idempotency_key}` : null, actorId, due ? due.toISOString() : null]
      )).rows[0];
      for (const a of allocations) {
        await client.query(`INSERT INTO settlement_allocations (settlement_id, job_id, booking_id, amount_pence, side) VALUES ($1,$2,$3,$4,$5)`, [ins.id, a.job_id, (a as any).booking_id, a.amount_pence, a.side || null]);
      }
      await this.ledger.audit(client, actorId, 'supplier_settlement', ins.id, 'settlement.created', { providerId, direction: dto.direction, amountPence: dto.amount_pence });
      if (dto.completed || dto.direction === 'offset') return this.completeInTx(client, ins.id, actorId, { method: dto.method, external_reference: dto.external_reference });

      if (dto.direction === 'supplier_pays_company') {
        const users = (await client.query(`SELECT user_id FROM provider_memberships WHERE provider_id = $1 AND status = 'active'`, [providerId])).rows;
        const route = await supplierRoute(client, providerId, '/earnings');
        setImmediate(() => {
          for (const u of users) {
            this.notifications
              .createNotification({ userId: u.user_id, title: 'Please send money to Comfort Chauffeurs', body: `${reference}: ${gbp(dto.amount_pence)} collected from customers is due${due ? ` by ${due.toLocaleDateString('en-GB')}` : ''}.`.slice(0, 220), category: 'alert', reference, route })
              .catch(() => undefined);
          }
        });
      }
      return this.settlementView(ins);
    });
  }

  async completeSettlement(id: string, actorId: string | null, dto: { method?: string; external_reference?: string }) {
    return this.db.transaction((client) => this.completeInTx(client, id, actorId, dto));
  }

  private async completeInTx(client: Db, id: string, actorId: string | null, dto: { method?: string; external_reference?: string }) {
    const s = (await client.query(`SELECT * FROM supplier_settlements WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!s) throw new NotFoundException('Settlement not found.');
    if (s.status === 'completed') return { ...this.settlementView(s), duplicate: true };
    if (s.status !== 'pending') throw new ConflictException(`A ${s.status} settlement cannot be completed.`);
    await client.query(`SELECT id FROM providers WHERE id = $1 FOR UPDATE`, [s.provider_id]);
    const b = await this.ledger.balances(client, s.provider_id);
    let postings: PostingInput[];
    let type: string;
    let text: string;
    if (s.direction === 'supplier_pays_company') {
      if (s.amount_pence > b.supplierOwesCompany) throw new BadRequestException(`The supplier only holds ${gbp(b.supplierOwesCompany)} of customer money; cannot record ${gbp(s.amount_pence)} received.`);
      postings = this.ledger.remitted(s.provider_id, s.amount_pence); type = 'supplier_remittance'; text = `Money received from the supplier (${dto.method || s.method || 'unspecified'})`;
    } else if (s.direction === 'company_pays_supplier') {
      if (s.amount_pence > b.companyOwesSupplier) throw new BadRequestException(`The company only owes the supplier ${gbp(b.companyOwesSupplier)}; cannot record a payment of ${gbp(s.amount_pence)}.`);
      postings = this.ledger.paid(s.provider_id, s.amount_pence); type = 'company_payment'; text = `Payment to the supplier (${dto.method || s.method || 'unspecified'})`;
    } else {
      const p = (await client.query(`SELECT offset_permitted FROM providers WHERE id = $1`, [s.provider_id])).rows[0];
      if (!p.offset_permitted) throw new ForbiddenException('The agreement with this supplier does not allow offsetting.');
      if (s.amount_pence > b.supplierOwesCompany || s.amount_pence > b.companyOwesSupplier) throw new BadRequestException(`An offset cannot be more than what each side owes (supplier holds ${gbp(b.supplierOwesCompany)}; company owes ${gbp(b.companyOwesSupplier)}).`);
      postings = this.ledger.offset(s.provider_id, s.amount_pence); type = 'offset'; text = 'Offset of earnings against customer money held';
    }
    const first = (await client.query(`SELECT booking_id FROM settlement_allocations WHERE settlement_id = $1 AND booking_id IS NOT NULL ORDER BY created_at LIMIT 1`, [id])).rows[0];
    const r = await this.ledger.post(client, { type, key: `settlement:${id}`, providerId: s.provider_id, bookingId: first?.booking_id || null, sourceType: 'supplier_settlement', sourceId: id, createdBy: actorId, postings, description: `${text}. Ref ${s.reference}${dto.external_reference ? ` / ${dto.external_reference}` : ''}` });
    const u = (await client.query(
      `UPDATE supplier_settlements SET status = 'completed', completed_at = NOW(), completed_by = $2, journal_entry_id = $3, method = COALESCE($4, method), external_reference = COALESCE($5, external_reference) WHERE id = $1 RETURNING *`,
      [id, actorId, r.entryId, dto.method || null, dto.external_reference || null]
    )).rows[0];
    await this.ledger.audit(client, actorId, 'supplier_settlement', id, 'settlement.completed', { entryId: r.entryId, amountPence: s.amount_pence, direction: s.direction });
    return this.settlementView(u);
  }

  async cancelSettlement(id: string, actorId: string, reason: string) {
    this.ledger.needReason(reason);
    const r = (await this.db.query(`UPDATE supplier_settlements SET status = 'cancelled', notes = COALESCE(notes || E'\\n', '') || $2 WHERE id = $1 AND status = 'pending' RETURNING *`, [id, `Cancelled: ${reason.trim()}`])).rows[0];
    if (!r) throw new ConflictException('Only a pending settlement can be cancelled.');
    await this.ledger.audit(this.db, actorId, 'supplier_settlement', id, 'settlement.cancelled', { reason: reason.trim() });
    return this.settlementView(r);
  }

  private settlementView(s: any) {
    return { id: s.id, reference: s.reference, providerId: s.provider_id, direction: s.direction, amountPence: s.amount_pence, method: s.method, status: s.status, externalReference: s.external_reference, notes: s.notes, dueAt: s.due_at, completedAt: s.completed_at, journalEntryId: s.journal_entry_id };
  }

  async listSettlements(providerId: string) {
    const rows = (await this.db.query(`SELECT * FROM supplier_settlements WHERE provider_id = $1 ORDER BY created_at DESC LIMIT 200`, [providerId])).rows;
    const out = [];
    for (const r of rows) {
      const al = (await this.db.query(`SELECT sa.amount_pence, sa.side, b.public_reference FROM settlement_allocations sa LEFT JOIN bookings b ON b.id = sa.booking_id WHERE sa.settlement_id = $1`, [r.id])).rows;
      out.push({ ...this.settlementView(r), allocations: al.map((a: any) => ({ bookingReference: a.public_reference, amountPence: a.amount_pence, side: a.side })) });
    }
    return out;
  }

  // ===============================================================================================
  // Terms and holds
  // ===============================================================================================

  async setOffsetPermitted(providerId: string, permitted: boolean, reason: string, actorId: string) {
    this.ledger.needReason(reason);
    const r = await this.db.query(`UPDATE providers SET offset_permitted = $2, updated_at = NOW() WHERE id = $1 RETURNING id, offset_permitted`, [providerId, permitted]);
    if (r.rows.length === 0) throw new NotFoundException('Supplier not found.');
    await this.ledger.audit(this.db, actorId, 'supplier', providerId, 'supplier.offset_terms_changed', { permitted, reason: reason.trim() });
    return r.rows[0];
  }

  async placeHold(providerId: string, rule: 'manual' | 'overdue' | 'limit', reason: string, actorId: string | null) {
    if (rule === 'manual') this.ledger.needReason(reason);
    return this.db.transaction(async (client) => {
      await this.ledger.providerOrThrow(client, providerId);
      const ins = await client.query(
        `INSERT INTO supplier_account_holds (provider_id, rule, reason, placed_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING *`,
        [providerId, rule, reason.trim(), actorId]
      );
      if (ins.rows.length === 0) {
        return { alreadyOnHold: true, hold: (await client.query(`SELECT * FROM supplier_account_holds WHERE provider_id = $1 AND released_at IS NULL`, [providerId])).rows[0] };
      }
      await this.ledger.audit(client, actorId, 'supplier', providerId, 'supplier.account_hold_placed', { rule, reason: reason.trim() });
      const users = (await client.query(`SELECT user_id FROM provider_memberships WHERE provider_id = $1 AND status = 'active'`, [providerId])).rows;
      const holdRoute = await supplierRoute(client, providerId, '/earnings');
      setImmediate(() => {
        for (const u of users) {
          this.notifications.createNotification({ userId: u.user_id, title: 'Account on hold', body: 'New jobs are paused until your account balance is settled. Contact Comfort Chauffeurs.', category: 'alert', route: holdRoute }).catch(() => undefined);
        }
      });
      return { alreadyOnHold: false, hold: ins.rows[0] };
    });
  }

  async releaseHold(providerId: string, reason: string, actorId: string) {
    this.ledger.needReason(reason);
    const r = await this.db.query(`UPDATE supplier_account_holds SET released_at = NOW(), released_by = $2, release_reason = $3 WHERE provider_id = $1 AND released_at IS NULL RETURNING *`, [providerId, actorId, reason.trim()]);
    if (r.rows.length === 0) throw new ConflictException('This supplier is not on hold.');
    await this.ledger.audit(this.db, actorId, 'supplier', providerId, 'supplier.account_hold_released', { reason: reason.trim() });
    return r.rows[0];
  }

  /**
   * Applies the configured rules: overdue customer money, or more than the limit held. With autoHold on it places the hold;
   * otherwise it only reports who qualifies, so staff decide.
   */
  async reviewHolds(actorId: string | null) {
    const s = await this.ledger.settings();
    const provs = (await this.db.query(`SELECT id, business_name FROM providers WHERE status = 'active'`)).rows;
    const flagged: any[] = [];
    for (const p of provs) {
      const bal = await this.ledger.balances(this.db, p.id);
      const od = await this.ledger.overdue(this.db, p.id);
      const rule = od.isOverdue ? 'overdue' : bal.supplierOwesCompany > s.holdLimitPence ? 'limit' : null;
      if (!rule) continue;
      const reason = rule === 'overdue' ? `${gbp(od.overduePence)} of customer money has been held for more than ${s.overdueDays} days.` : `The supplier holds ${gbp(bal.supplierOwesCompany)} of customer money, over the ${gbp(s.holdLimitPence)} limit.`;
      let held = false;
      if (s.autoHold) held = !(await this.placeHold(p.id, rule, reason, actorId)).alreadyOnHold;
      flagged.push({ providerId: p.id, supplier: p.business_name, rule, reason, held });
    }
    if (flagged.length && !s.autoHold) {
      this.notifications.notifyRoles({ title: 'Supplier accounts need attention', body: `${flagged.length} supplier account(s) are overdue or over the limit.`, category: 'alert', route: '/(admin)/finance' }, ['admin', 'finance']).catch(() => undefined);
    }
    return { autoHold: s.autoHold, flagged };
  }

  async updateSettings(dto: { overdueDays?: number; holdLimitPence?: number; autoHold?: boolean; remittanceDueDays?: number }, actorId: string) {
    const stored = (await this.db.query(`SELECT value FROM business_settings WHERE key = 'supplier_accounts'`)).rows[0]?.value || {};
    const next = { ...stored, ...Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) };
    await this.db.query(
      `INSERT INTO business_settings (key, value, updated_by_user_id, updated_at) VALUES ('supplier_accounts', $1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = NOW()`,
      [JSON.stringify(next), actorId]
    );
    await this.ledger.audit(this.db, actorId, 'settings', 'supplier_accounts', 'settings.supplier_accounts_changed', dto as Record<string, unknown>);
    return this.ledger.settings();
  }

  // ===============================================================================================
  // Balance with an external chauffeur, booking by booking
  // ===============================================================================================

  /**
   * What Comfort and one chauffeur owe each other, per booking and in total.
   *
   *   entitlement = agreed rate + approved expense reimbursements (expenses the rate already covers add nothing)
   *   balance     = entitlement - customer money the chauffeur collected - payments Comfort made to the chauffeur
   *                 + payments the chauffeur made to Comfort
   *
   * Positive: Comfort owes the chauffeur. Negative: the chauffeur owes Comfort. Zero: settled. Fare the customer has not paid
   * is never counted as collected; it is shown separately. Money the customer paid Comfort online does not change what the
   * chauffeur owes, because the chauffeur never held it.
   */
  async chauffeurBalance(providerId: string) {
    const prov = (await this.db.query(`SELECT id, business_name FROM providers WHERE id = $1`, [providerId])).rows[0];
    if (!prov) throw new NotFoundException('Supplier not found.');
    const jobs = (await this.db.query(
      `SELECT j.id, j.booking_id, j.pickup_at, j.service_status, j.is_cancelled, j.agreed_supplier_price_pence, j.agreed_terms, b.public_reference
       FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id
       WHERE j.assigned_provider_id = $1 AND j.agreed_supplier_price_pence IS NOT NULL AND NOT j.is_cancelled
       ORDER BY j.pickup_at DESC LIMIT 500`, [providerId]
    )).rows;
    const bookings: any[] = [];
    let total = 0;
    for (const j of jobs) {
      const ex = (await this.db.query(
        `SELECT COALESCE(SUM(amount_pence) FILTER (WHERE status IN ('approved','reimbursed') AND NOT covered_by_rate), 0)::bigint AS reimbursable,
                COALESCE(SUM(amount_pence) FILTER (WHERE status = 'reimbursed' AND NOT covered_by_rate), 0)::bigint AS already_paid,
                COALESCE(SUM(amount_pence) FILTER (WHERE covered_by_rate), 0)::bigint AS covered,
                COALESCE(SUM(amount_pence) FILTER (WHERE status = 'submitted'), 0)::bigint AS awaiting_review
         FROM approved_expenses WHERE job_id = $1`, [j.id]
      )).rows[0];
      const col = (await this.db.query(
        `SELECT COALESCE(SUM(amount_pence) FILTER (WHERE status IN ('declared','verified')), 0)::bigint AS collected,
                COALESCE(SUM(amount_pence) FILTER (WHERE status = 'declared'), 0)::bigint AS unverified
         FROM collection_declarations WHERE job_id = $1 AND provider_id = $2`, [j.id, providerId]
      )).rows[0];
      const st = (await this.db.query(
        `SELECT COALESCE(SUM(sa.amount_pence) FILTER (WHERE (s.direction = 'company_pays_supplier') OR (s.direction = 'offset' AND sa.side = 'earned')), 0)::bigint AS comfort_paid,
                COALESCE(SUM(sa.amount_pence) FILTER (WHERE (s.direction = 'supplier_pays_company') OR (s.direction = 'offset' AND sa.side = 'owed')), 0)::bigint AS chauffeur_paid
         FROM settlement_allocations sa JOIN supplier_settlements s ON s.id = sa.settlement_id
         WHERE sa.job_id = $1 AND s.provider_id = $2 AND s.status = 'completed'`, [j.id, providerId]
      )).rows[0];
      const due = await this.dueForBooking(this.db, j.booking_id).catch(() => null);
      const agreed = Number(j.agreed_supplier_price_pence);
      const entitlement = agreed + Number(ex.reimbursable);
      const comfortPaid = Number(st.comfort_paid) + Number(ex.already_paid);
      const balance = entitlement - Number(col.collected) - comfortPaid + Number(st.chauffeur_paid);
      total += balance;
      bookings.push({
        jobId: j.id, bookingId: j.booking_id, bookingReference: j.public_reference, pickupAt: j.pickup_at, jobStatus: j.service_status,
        agreedRatePence: agreed, includedCharges: j.agreed_terms?.includedCharges || null,
        approvedReimbursementsPence: Number(ex.reimbursable), expensesCoveredByRatePence: Number(ex.covered), expensesAwaitingReviewPence: Number(ex.awaiting_review),
        entitlementPence: entitlement,
        collectedByChauffeurPence: Number(col.collected), collectedNotYetVerifiedPence: Number(col.unverified),
        paidToChauffeurPence: comfortPaid, paidToCompanyPence: Number(st.chauffeur_paid),
        customerFarePence: due?.farePence ?? null, customerPaidToCompanyPence: due?.paidToCompanyPence ?? null, customerFareUnpaidPence: due?.dueToCollectPence ?? null,
        balancePence: balance, ...this.owes(balance, prov.business_name)
      });
    }
    // Payments not tied to a booking still move the running balance.
    const loose = (await this.db.query(
      `SELECT s.direction, (s.amount_pence - COALESCE((SELECT SUM(amount_pence) FROM settlement_allocations WHERE settlement_id = s.id AND (s.direction <> 'offset' OR side = 'owed')), 0))::bigint AS rest
       FROM supplier_settlements s WHERE s.provider_id = $1 AND s.status = 'completed' AND s.direction <> 'offset'`, [providerId]
    )).rows;
    let unallocated = 0;
    for (const l of loose) unallocated += (l.direction === 'supplier_pays_company' ? 1 : -1) * Number(l.rest);
    total += unallocated;
    return {
      providerId, supplier: prov.business_name, balancePence: total, unallocatedPaymentsPence: unallocated, ...this.owes(total, prov.business_name),
      formula: 'Entitlement (agreed rate + approved reimbursements) - customer money the chauffeur collected - paid to the chauffeur + paid by the chauffeur to Comfort.',
      bookings
    };
  }

  private owes(balance: number, name: string) {
    if (balance > 0) return { owes: 'comfort_owes_chauffeur', partyOwing: 'Comfort Chauffeurs', partyOwed: name, summary: `Comfort Chauffeurs owes ${name} ${gbp(balance)}` };
    if (balance < 0) return { owes: 'chauffeur_owes_comfort', partyOwing: name, partyOwed: 'Comfort Chauffeurs', summary: `${name} owes Comfort Chauffeurs ${gbp(-balance)}` };
    return { owes: 'settled', partyOwing: null, partyOwed: null, summary: 'Settled: nothing is owed either way' };
  }

  async myChauffeurBalance(userId: string) {
    const m = (await this.db.query(`SELECT provider_id FROM provider_memberships WHERE user_id = $1 AND status = 'active' LIMIT 1`, [userId])).rows[0];
    if (!m) throw new ForbiddenException('No active supplier account for this user.');
    return this.chauffeurBalance(m.provider_id);
  }

  /** The supplier's own account: same figures, labelled, with a statement. Never another supplier's. */
  async myAccount(userId: string) {
    const m = (await this.db.query(`SELECT provider_id FROM provider_memberships WHERE user_id = $1 AND status = 'active' LIMIT 1`, [userId])).rows[0];
    if (!m) throw new ForbiddenException('No active supplier account for this user.');
    const summary = await this.ledger.accountSummary(m.provider_id);
    const statement = await this.ledger.statement(m.provider_id);
    const pending = (await this.db.query(`SELECT reference, amount_pence, due_at, direction, payment_link_url FROM supplier_settlements WHERE provider_id = $1 AND status = 'pending' ORDER BY created_at`, [m.provider_id])).rows;
    return { ...summary, statement, pendingRequests: pending.map((p: any) => ({ reference: p.reference, amountPence: p.amount_pence, dueAt: p.due_at, direction: p.direction === 'supplier_pays_company' ? 'Please send to Comfort Chauffeurs' : 'Payment to you', paymentLinkUrl: p.direction === 'supplier_pays_company' ? p.payment_link_url : null })) };
  }
}
