import { Injectable, Logger, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export type Db = { query: (sql: string, params?: unknown[]) => Promise<any> };

/**
 * Supplier accounts in the append-only journal. All amounts are whole pence.
 *
 * Accounts that belong to the supplier (party_type 'supplier', party_id = the supplier):
 *   supplier_earnings_payable  credit-normal: what the company owes the supplier (earnings, waiting pay, opening credit)
 *   supplier_funds_owed        debit-normal : what the supplier owes the company (customer money the supplier collected)
 * Company-side counter accounts (party_type 'company'):
 *   supplier_cost, customer_funds_collected_by_suppliers, company_bank, adjustments_clearing, opening_balance_equity
 *
 * Net position = earnings payable - funds owed.  Positive: Company owes supplier.  Negative: Supplier owes company.
 */
export const ACC = {
  PAYABLE: 'supplier_earnings_payable',
  OWED: 'supplier_funds_owed',
  COST: 'supplier_cost',
  COLLECTED: 'customer_funds_collected_by_suppliers',
  BANK: 'company_bank',
  ADJ: 'adjustments_clearing',
  OPENING: 'opening_balance_equity'
} as const;

export interface PostingInput {
  account: string;
  party: 'customer' | 'supplier' | 'company';
  partyId?: string | null;
  direction: 'debit' | 'credit';
  amountPence: number;
}

export interface EntryInput {
  type: string;
  description: string;
  key: string;
  /** The supplier the entry belongs to. Left out for company-only entries such as a card refund. */
  providerId?: string | null;
  bookingId?: string | null;
  jobId?: string | null;
  sourceType?: string | null;
  sourceId?: string | null;
  createdBy?: string | null;
  postings: PostingInput[];
}

export const positionLabel = (net: number) =>
  net > 0 ? 'Company owes supplier' : net < 0 ? 'Supplier owes company' : 'Settled';

@Injectable()
export class LedgerService {
  private readonly logger = new Logger(LedgerService.name);

  constructor(private readonly db: DatabaseService) {}

  // ===============================================================================================
  // Posting (the only way money enters the ledger)
  // ===============================================================================================

  /**
   * Writes one balanced entry. Calling it again with the same key returns the first entry and writes nothing, even when two
   * requests arrive at the same time (the unique key makes the second wait, then see the first).
   */
  async post(client: Db, e: EntryInput): Promise<{ entryId: string; duplicate: boolean }> {
    if (!e.key) throw new BadRequestException('A journal entry needs an idempotency key.');
    for (const p of e.postings) {
      if (!Number.isSafeInteger(p.amountPence) || p.amountPence <= 0) throw new BadRequestException('Amounts must be whole pence greater than zero.');
    }
    const debit = e.postings.filter((p) => p.direction === 'debit').reduce((a, p) => a + p.amountPence, 0);
    const credit = e.postings.filter((p) => p.direction === 'credit').reduce((a, p) => a + p.amountPence, 0);
    if (e.postings.length < 2 || debit !== credit) throw new BadRequestException('A journal entry must balance.');

    const ins = await client.query(
      `INSERT INTO journal_entries (entry_type, description, booking_id, job_id, provider_id, source_type, source_id, idempotency_key, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
      [e.type, e.description, e.bookingId ?? null, e.jobId ?? null, e.providerId ?? null, e.sourceType ?? null, e.sourceId ?? null, e.key, e.createdBy ?? null]
    );
    if (ins.rows.length === 0) {
      const existing = await client.query(`SELECT id FROM journal_entries WHERE idempotency_key = $1`, [e.key]);
      return { entryId: existing.rows[0].id, duplicate: true };
    }
    const id = ins.rows[0].id as string;
    for (const p of e.postings) {
      await client.query(
        `INSERT INTO journal_postings (entry_id, account, party_type, party_id, direction, amount_pence) VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, p.account, p.party, p.partyId ?? null, p.direction, p.amountPence]
      );
    }
    return { entryId: id, duplicate: false };
  }

  private supplierPostings(providerId: string, supplierAccount: string, supplierDir: 'debit' | 'credit', counterAccount: string, amount: number, counterParty: 'company' | 'customer' = 'company'): PostingInput[] {
    return [
      { account: supplierAccount, party: 'supplier', partyId: providerId, direction: supplierDir, amountPence: amount },
      { account: counterAccount, party: counterParty, direction: supplierDir === 'debit' ? 'credit' : 'debit', amountPence: amount }
    ];
  }

  /** Earned by the supplier: company cost up, company owes the supplier more. */
  earned(providerId: string, amount: number): PostingInput[] {
    return this.supplierPostings(providerId, ACC.PAYABLE, 'credit', ACC.COST, amount);
  }
  /** The supplier collected customer money on the company's behalf: the supplier now owes it. */
  collected(providerId: string, amount: number): PostingInput[] {
    return this.supplierPostings(providerId, ACC.OWED, 'debit', ACC.COLLECTED, amount, 'customer');
  }
  /** The supplier handed money to the company. */
  remitted(providerId: string, amount: number): PostingInput[] {
    return this.supplierPostings(providerId, ACC.OWED, 'credit', ACC.BANK, amount);
  }
  /** The company paid the supplier. */
  paid(providerId: string, amount: number): PostingInput[] {
    return this.supplierPostings(providerId, ACC.PAYABLE, 'debit', ACC.BANK, amount);
  }
  /** Offset: what the company owes is used to cancel what the supplier owes. Both are supplier accounts. */
  offset(providerId: string, amount: number): PostingInput[] {
    return [
      { account: ACC.PAYABLE, party: 'supplier', partyId: providerId, direction: 'debit', amountPence: amount },
      { account: ACC.OWED, party: 'supplier', partyId: providerId, direction: 'credit', amountPence: amount }
    ];
  }

  // ===============================================================================================
  // Balances, always calculated from the postings
  // ===============================================================================================

  async balances(db: Db, providerId: string) {
    const r = await db.query(
      `SELECT p.account, p.direction, COALESCE(SUM(p.amount_pence), 0)::bigint AS total
       FROM journal_postings p JOIN journal_entries e ON e.id = p.entry_id
       WHERE p.party_type = 'supplier' AND p.party_id = $1 AND e.provider_id = $1
       GROUP BY p.account, p.direction`,
      [providerId]
    );
    const sum = (acc: string, dir: string) => Number(r.rows.find((x: any) => x.account === acc && x.direction === dir)?.total || 0);
    const companyOwesSupplier = sum(ACC.PAYABLE, 'credit') - sum(ACC.PAYABLE, 'debit');
    const supplierOwesCompany = sum(ACC.OWED, 'debit') - sum(ACC.OWED, 'credit');
    const net = companyOwesSupplier - supplierOwesCompany;
    return { companyOwesSupplier, supplierOwesCompany, net };
  }

  /** How each kind of entry has moved the supplier's net position. */
  async breakdown(db: Db, providerId: string) {
    const r = await db.query(
      `SELECT e.entry_type,
              SUM(CASE
                    WHEN p.account = '${ACC.PAYABLE}' THEN (CASE WHEN p.direction = 'credit' THEN p.amount_pence ELSE -p.amount_pence END)
                    WHEN p.account = '${ACC.OWED}' THEN (CASE WHEN p.direction = 'debit' THEN -p.amount_pence ELSE p.amount_pence END)
                    ELSE 0 END)::bigint AS effect
       FROM journal_postings p JOIN journal_entries e ON e.id = p.entry_id
       WHERE p.party_type = 'supplier' AND p.party_id = $1 AND e.provider_id = $1
       GROUP BY e.entry_type`,
      [providerId]
    );
    const by: Record<string, number> = Object.fromEntries(r.rows.map((x: any) => [x.entry_type, Number(x.effect)]));
    const get = (k: string) => by[k] || 0;
    return {
      openingBalance: get('opening_balance'),
      supplierEarnings: get('supplier_earnings'),
      waitingCompensation: get('waiting_compensation'),
      customerFundsCollected: get('customer_funds_collected'),
      supplierRemittances: get('supplier_remittance'),
      companyPayments: get('company_payment'),
      offsets: get('offset'),
      adjustments: get('adjustment'),
      reversals: get('reversal')
    };
  }

  async disputed(db: Db, providerId: string) {
    const r = await db.query(
      `SELECT COALESCE(SUM(amount_pence), 0)::bigint AS total, COUNT(*)::int AS n FROM collection_declarations WHERE provider_id = $1 AND status = 'disputed'`,
      [providerId]
    );
    const waiting = await db.query(
      `SELECT COALESCE(SUM(w.supplier_compensation_pence), 0)::bigint AS total FROM waiting_sessions w JOIN booking_jobs j ON j.id = w.job_id
       WHERE j.assigned_provider_id = $1 AND w.status = 'disputed'`,
      [providerId]
    );
    return { collectionsDisputedPence: Number(r.rows[0].total), collectionsDisputed: r.rows[0].n, waitingCompensationDisputedPence: Number(waiting.rows[0].total) };
  }

  /** Customer money collected by the supplier and not yet declared/verified, awaiting finance. Not in the balance. */
  async pendingDeclarations(db: Db, providerId: string) {
    const r = await db.query(`SELECT COALESCE(SUM(amount_pence), 0)::bigint AS total, COUNT(*)::int AS n FROM collection_declarations WHERE provider_id = $1 AND status = 'declared'`, [providerId]);
    return { pence: Number(r.rows[0].total), count: r.rows[0].n };
  }

  async accountSummary(providerId: string, db: Db = this.db) {
    const prov = await db.query(`SELECT id, business_name, type, offset_permitted FROM providers WHERE id = $1`, [providerId]);
    if (prov.rows.length === 0) throw new NotFoundException('Supplier not found.');
    const b = await this.balances(db, providerId);
    const hold = (await db.query(`SELECT id, rule, reason, placed_at FROM supplier_account_holds WHERE provider_id = $1 AND released_at IS NULL`, [providerId])).rows[0] || null;
    const overdue = await this.overdue(db, providerId);
    return {
      supplier: { id: prov.rows[0].id, name: prov.rows[0].business_name, type: prov.rows[0].type, offsetPermitted: prov.rows[0].offset_permitted },
      companyOwesSupplierPence: b.companyOwesSupplier,
      supplierOwesCompanyPence: b.supplierOwesCompany,
      netPositionPence: Math.abs(b.net),
      position: positionLabel(b.net),
      explanation:
        b.net === 0
          ? 'Nothing is owed either way.'
          : b.net > 0
            ? `Comfort Chauffeurs owes the supplier £${(b.net / 100).toFixed(2)} (earnings £${(b.companyOwesSupplier / 100).toFixed(2)} less customer money held £${(b.supplierOwesCompany / 100).toFixed(2)}).`
            : `The supplier owes Comfort Chauffeurs £${(-b.net / 100).toFixed(2)} (customer money held £${(b.supplierOwesCompany / 100).toFixed(2)} less earnings £${(b.companyOwesSupplier / 100).toFixed(2)}).`,
      lines: await this.breakdown(db, providerId),
      disputed: await this.disputed(db, providerId),
      awaitingVerification: await this.pendingDeclarations(db, providerId),
      overdue,
      hold
    };
  }

  // ===============================================================================================
  // Overdue customer money (oldest first)
  // ===============================================================================================

  async settings(db: Db = this.db) {
    const v = (await db.query(`SELECT value FROM business_settings WHERE key = 'supplier_accounts'`)).rows[0]?.value || {};
    const n = (x: unknown, d: number) => (Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : d);
    return { overdueDays: n(v.overdueDays, 14), holdLimitPence: n(v.holdLimitPence, 50000), autoHold: v.autoHold === true, remittanceDueDays: n(v.remittanceDueDays, 7) };
  }

  /** Customer money the supplier has held longer than the allowed days, taking remittances and offsets against the oldest first. */
  async overdue(db: Db, providerId: string) {
    const s = await this.settings(db);
    const rows = (await db.query(
      `SELECT p.direction, p.amount_pence::bigint AS amount, COALESCE(cd.collected_on::timestamptz, e.created_at) AS at
       FROM journal_postings p JOIN journal_entries e ON e.id = p.entry_id
       LEFT JOIN collection_declarations cd ON e.source_type = 'collection_declaration' AND cd.id = e.source_id
       WHERE p.party_type = 'supplier' AND p.party_id = $1 AND p.account = '${ACC.OWED}' AND e.provider_id = $1
       ORDER BY COALESCE(cd.collected_on::timestamptz, e.created_at), e.created_at`,
      [providerId]
    )).rows;
    const lots: Array<{ at: Date; left: number }> = [];
    let credits = 0;
    for (const r of rows) {
      if (r.direction === 'debit') lots.push({ at: new Date(r.at), left: Number(r.amount) });
      else credits += Number(r.amount);
    }
    for (const lot of lots) {
      const take = Math.min(lot.left, credits);
      lot.left -= take;
      credits -= take;
    }
    const cutoff = Date.now() - s.overdueDays * 86400000;
    const open = lots.filter((l) => l.left > 0);
    const late = open.filter((l) => l.at.getTime() < cutoff);
    return {
      overdueDays: s.overdueDays,
      overduePence: late.reduce((a, l) => a + l.left, 0),
      oldestUnremittedAt: open.length ? open[0].at : null,
      isOverdue: late.length > 0
    };
  }

  // ===============================================================================================
  // Statement with booking references
  // ===============================================================================================

  async statement(providerId: string, opts: { from?: string; to?: string } = {}, db: Db = this.db) {
    const prov = await db.query(`SELECT id, business_name FROM providers WHERE id = $1`, [providerId]);
    if (prov.rows.length === 0) throw new NotFoundException('Supplier not found.');
    const rows = (await db.query(
      `SELECT e.id, e.entry_type, e.description, e.created_at, e.reverses_entry_id, b.public_reference,
              SUM(CASE
                    WHEN p.account = '${ACC.PAYABLE}' THEN (CASE WHEN p.direction = 'credit' THEN p.amount_pence ELSE -p.amount_pence END)
                    WHEN p.account = '${ACC.OWED}' THEN (CASE WHEN p.direction = 'debit' THEN -p.amount_pence ELSE p.amount_pence END)
                    ELSE 0 END)::bigint AS effect,
              SUM(CASE WHEN p.account = '${ACC.PAYABLE}' THEN (CASE WHEN p.direction = 'credit' THEN p.amount_pence ELSE -p.amount_pence END) ELSE 0 END)::bigint AS payable_effect,
              SUM(CASE WHEN p.account = '${ACC.OWED}' THEN (CASE WHEN p.direction = 'debit' THEN p.amount_pence ELSE -p.amount_pence END) ELSE 0 END)::bigint AS owed_effect
       FROM journal_entries e JOIN journal_postings p ON p.entry_id = e.id AND p.party_type = 'supplier' AND p.party_id = $1
       LEFT JOIN bookings b ON b.id = e.booking_id
       WHERE e.provider_id = $1
       GROUP BY e.id, e.entry_type, e.description, e.created_at, e.reverses_entry_id, b.public_reference
       ORDER BY e.created_at, e.id`,
      [providerId]
    )).rows;
    const from = opts.from ? new Date(opts.from).getTime() : null;
    const to = opts.to ? new Date(opts.to).getTime() + 86400000 : null;
    let running = 0;
    const lines: any[] = [];
    let opening = 0;
    for (const r of rows) {
      const t = new Date(r.created_at).getTime();
      const effect = Number(r.effect);
      if (from != null && t < from) { opening += effect; running += effect; continue; }
      if (to != null && t >= to) break;
      running += effect;
      lines.push({
        entryId: r.id, date: r.created_at, type: r.entry_type, description: r.description, bookingReference: r.public_reference || null, reversal: !!r.reverses_entry_id,
        companyOwesSupplierChangePence: effect, earningsPayableChangePence: Number(r.payable_effect), customerMoneyHeldChangePence: Number(r.owed_effect),
        runningNetPence: Math.abs(running), runningPosition: positionLabel(running)
      });
    }
    return {
      supplier: { id: providerId, name: prov.rows[0].business_name },
      period: { from: opts.from || null, to: opts.to || null },
      openingNetPence: Math.abs(opening),
      openingPosition: positionLabel(opening),
      lines,
      closingNetPence: Math.abs(running),
      closingPosition: positionLabel(running),
      note: 'Positive changes mean Comfort Chauffeurs owes the supplier more; negative changes mean the supplier owes Comfort Chauffeurs more.'
    };
  }

  // ===============================================================================================
  // Authorised manual entries
  // ===============================================================================================

  async openingBalance(providerId: string, direction: 'supplier_owes' | 'company_owes', amountPence: number, asOf: string, reason: string, actorId: string) {
    this.needReason(reason);
    return this.db.transaction(async (client) => {
      await this.providerOrThrow(client, providerId);
      const postings: PostingInput[] = direction === 'supplier_owes'
        ? [{ account: ACC.OWED, party: 'supplier', partyId: providerId, direction: 'debit', amountPence }, { account: ACC.OPENING, party: 'company', direction: 'credit', amountPence }]
        : [{ account: ACC.OPENING, party: 'company', direction: 'debit', amountPence }, { account: ACC.PAYABLE, party: 'supplier', partyId: providerId, direction: 'credit', amountPence }];
      const r = await this.post(client, {
        type: 'opening_balance', key: `opening:${providerId}`, providerId, createdBy: actorId, postings,
        description: `Opening balance as of ${asOf}: ${direction === 'supplier_owes' ? 'supplier owes company' : 'company owes supplier'}. ${reason.trim()}`
      });
      if (r.duplicate) throw new ConflictException('An opening balance already exists for this supplier. Use an adjustment to correct it.');
      await this.audit(client, actorId, 'supplier', providerId, 'ledger.opening_balance', { direction, amountPence, asOf, reason: reason.trim(), entryId: r.entryId });
      return { entryId: r.entryId };
    });
  }

  /** effect: who owes more or less after this adjustment. Needs a reason; recorded in the audit log. */
  async adjustment(providerId: string, effect: 'supplier_owes_more' | 'supplier_owes_less' | 'company_owes_more' | 'company_owes_less', amountPence: number, reason: string, actorId: string, opts: { bookingId?: string; key?: string } = {}) {
    this.needReason(reason);
    return this.db.transaction(async (client) => {
      await this.providerOrThrow(client, providerId);
      let postings: PostingInput[];
      switch (effect) {
        case 'supplier_owes_more': postings = [{ account: ACC.OWED, party: 'supplier', partyId: providerId, direction: 'debit', amountPence }, { account: ACC.ADJ, party: 'company', direction: 'credit', amountPence }]; break;
        case 'supplier_owes_less': postings = [{ account: ACC.OWED, party: 'supplier', partyId: providerId, direction: 'credit', amountPence }, { account: ACC.ADJ, party: 'company', direction: 'debit', amountPence }]; break;
        case 'company_owes_more': postings = [{ account: ACC.PAYABLE, party: 'supplier', partyId: providerId, direction: 'credit', amountPence }, { account: ACC.ADJ, party: 'company', direction: 'debit', amountPence }]; break;
        case 'company_owes_less': postings = [{ account: ACC.PAYABLE, party: 'supplier', partyId: providerId, direction: 'debit', amountPence }, { account: ACC.ADJ, party: 'company', direction: 'credit', amountPence }]; break;
        default: throw new BadRequestException('Unknown adjustment.');
      }
      const key = opts.key ? `adjustment:${providerId}:${opts.key}` : `adjustment:${providerId}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
      const r = await this.post(client, { type: 'adjustment', key, providerId, bookingId: opts.bookingId ?? null, createdBy: actorId, postings, description: `Adjustment (${effect.replace(/_/g, ' ')}): ${reason.trim()}` });
      if (!r.duplicate) await this.audit(client, actorId, 'supplier', providerId, 'ledger.adjustment', { effect, amountPence, reason: reason.trim(), entryId: r.entryId });
      return r;
    });
  }

  /** Corrects an entry by posting its mirror image. The original stays in the history. */
  async reverse(entryId: string, reason: string, actorId: string) {
    this.needReason(reason);
    return this.db.transaction(async (client) => {
      const e = (await client.query(`SELECT * FROM journal_entries WHERE id = $1`, [entryId])).rows[0];
      if (!e) throw new NotFoundException('Journal entry not found.');
      if (e.reverses_entry_id) throw new BadRequestException('A reversal cannot itself be reversed. Post an adjustment instead.');
      const posts = (await client.query(`SELECT * FROM journal_postings WHERE entry_id = $1`, [entryId])).rows;
      const ins = await client.query(
        `INSERT INTO journal_entries (entry_type, description, booking_id, job_id, provider_id, source_type, source_id, idempotency_key, reverses_entry_id, created_by)
         VALUES ('reversal', $1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING RETURNING id`,
        [`Reversal of: ${e.description} (${reason.trim()})`, e.booking_id, e.job_id, e.provider_id, e.source_type, e.source_id, `reversal:${entryId}`, entryId, actorId]
      );
      if (ins.rows.length === 0) throw new ConflictException('This entry has already been reversed.');
      for (const p of posts) {
        await client.query(
          `INSERT INTO journal_postings (entry_id, account, party_type, party_id, direction, amount_pence) VALUES ($1,$2,$3,$4,$5,$6)`,
          [ins.rows[0].id, p.account, p.party_type, p.party_id, p.direction === 'debit' ? 'credit' : 'debit', p.amount_pence]
        );
      }
      await this.audit(client, actorId, 'journal_entry', entryId, 'ledger.reversed', { reason: reason.trim(), reversalId: ins.rows[0].id });
      return { reversalId: ins.rows[0].id, reversed: entryId };
    });
  }

  // ===============================================================================================
  // Earnings recognition: posted once, topped up or reduced with a difference entry if the figure later changes
  // ===============================================================================================

  /** Net amount already posted for one source (for example a job's earnings or one waiting session). */
  private async postedFor(db: Db, providerId: string, entryType: string, sourceType: string, sourceId: string) {
    const r = await db.query(
      `SELECT COALESCE(SUM(CASE WHEN p.direction = 'credit' THEN p.amount_pence ELSE -p.amount_pence END), 0)::bigint AS posted
       FROM journal_postings p JOIN journal_entries e ON e.id = p.entry_id
       WHERE p.party_type = 'supplier' AND p.party_id = $1 AND p.account = '${ACC.PAYABLE}' AND e.entry_type = $2 AND e.source_type = $3 AND e.source_id = $4`,
      [providerId, entryType, sourceType, sourceId]
    );
    return Number(r.rows[0].posted);
  }

  private async syncEarning(client: Db, providerId: string, job: any, entryType: 'supplier_earnings' | 'waiting_compensation', sourceType: string, sourceId: string, target: number, label: string, actorId: string | null) {
    const posted = await this.postedFor(client, providerId, entryType, sourceType, sourceId);
    const diff = target - posted;
    if (diff === 0) return { posted: 0 };
    const amount = Math.abs(diff);
    const seq = (await client.query(`SELECT COUNT(*)::int AS n FROM journal_entries WHERE entry_type = $1 AND source_type = $2 AND source_id = $3`, [entryType, sourceType, sourceId])).rows[0].n + 1;
    const postings = diff > 0 ? this.earned(providerId, amount) : this.supplierPostings(providerId, ACC.PAYABLE, 'debit', ACC.COST, amount);
    const r = await this.post(client, {
      type: entryType, providerId, bookingId: job.booking_id, jobId: job.id, sourceType, sourceId, createdBy: actorId, postings,
      key: `${entryType}:${sourceId}:${seq}`,
      description: `${label} ${job.public_reference || ''}${posted ? ` (change from £${(posted / 100).toFixed(2)} to £${(target / 100).toFixed(2)})` : ''}`.trim()
    });
    return { posted: r.duplicate ? 0 : diff };
  }

  /**
   * Earnings for a completed supplier job: the agreed price, plus approved waiting compensation. Safe to call as often as you
   * like: it posts only what is not yet in the journal. Nothing is posted before the journey is completed.
   */
  async recogniseJob(jobId: string, actorId: string | null = null) {
    return this.db.transaction(async (client) => {
      const j = (await client.query(
        `SELECT j.id, j.booking_id, j.service_status, j.is_cancelled, j.assigned_provider_id, j.agreed_supplier_price_pence, b.public_reference
         FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id WHERE j.id = $1 FOR UPDATE OF j`, [jobId]
      )).rows[0];
      if (!j) throw new NotFoundException('Job not found.');
      if (!j.assigned_provider_id) return { skipped: 'This job has no supplier.' };
      if (j.is_cancelled || j.service_status !== 'completed') return { skipped: 'The journey is not completed, so nothing is earned yet.' };
      const out: any = { earnings: 0, waiting: 0 };
      if (j.agreed_supplier_price_pence != null) {
        out.earnings = (await this.syncEarning(client, j.assigned_provider_id, j, 'supplier_earnings', 'booking_job', j.id, j.agreed_supplier_price_pence, 'Supplier earnings for', actorId)).posted;
      }
      const ws = (await client.query(
        `SELECT id, supplier_compensation_pence, status, waived FROM waiting_sessions WHERE job_id = $1 AND ended_at IS NOT NULL`, [jobId]
      )).rows;
      for (const w of ws) {
        const approved = ['approved', 'adjusted'].includes(w.status) && !w.waived;
        const target = approved ? Number(w.supplier_compensation_pence || 0) : 0;
        const posted = await this.postedFor(client, j.assigned_provider_id, 'waiting_compensation', 'waiting_session', w.id);
        if (target === 0 && posted === 0) continue;
        out.waiting += (await this.syncEarning(client, j.assigned_provider_id, j, 'waiting_compensation', 'waiting_session', w.id, target, 'Waiting compensation for', actorId)).posted;
      }
      return out;
    });
  }

  // ===============================================================================================

  needReason(reason: string) {
    if ((reason || '').trim().length < 5) throw new BadRequestException('Give a reason (at least 5 characters). It is kept in the audit trail.');
  }

  async providerOrThrow(db: Db, providerId: string) {
    const r = await db.query(`SELECT id FROM providers WHERE id = $1`, [providerId]);
    if (r.rows.length === 0) throw new NotFoundException('Supplier not found.');
  }

  async audit(db: Db, actorId: string | null, entityType: string, entityId: string, action: string, metadata: Record<string, unknown>) {
    await db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,'finance',$2,$3,$4,$5)`,
      [actorId, entityType, entityId, action, JSON.stringify(metadata)]
    );
  }

  /** Every supplier with its position, for the finance list. */
  async listSuppliers() {
    const provs = (await this.db.query(`SELECT id FROM providers WHERE status <> 'rejected' ORDER BY business_name`)).rows;
    const out = [];
    for (const p of provs) {
      const s = await this.accountSummary(p.id);
      if (s.companyOwesSupplierPence || s.supplierOwesCompanyPence || s.awaitingVerification.count || s.disputed.collectionsDisputed || s.hold) out.push(s);
    }
    return out;
  }
}
