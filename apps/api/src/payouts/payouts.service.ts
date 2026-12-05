import { BadRequestException, BadGatewayException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { PaymentAdapter } from '../finance/payment-adapter';
import { LedgerService } from '../ledger/ledger.service';
import { SupplierAccountsService } from '../ledger/supplier-accounts.service';

const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;

/**
 * Automatic payouts to chauffeurs through Stripe Connect. The chauffeur sets up a payout account on Stripe's own pages (identity and
 * bank details never reach us); finance then pays an approved "company pays supplier" settlement in one step. The money moves, and the
 * settlement is completed in the ledger, only when the provider accepts the transfer.
 */
@Injectable()
export class PayoutsService {
  private readonly logger = new Logger(PayoutsService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly adapter: PaymentAdapter,
    private readonly ledger: LedgerService,
    private readonly accounts: SupplierAccountsService
  ) {}

  private web() { return (process.env.WEB_BASE_URL || 'http://localhost:3000').replace(/\/+$/, ''); }

  private async providerForUser(userId: string) {
    const m = (await this.db.query(
      `SELECT p.id, p.contact_email, p.business_name FROM provider_memberships pm JOIN providers p ON p.id = pm.provider_id WHERE pm.user_id = $1 AND pm.status = 'active' ORDER BY pm.created_at LIMIT 1`, [userId]
    )).rows[0];
    if (!m) throw new ForbiddenException('No active supplier account for this user.');
    return m;
  }

  /** Reads the provider's view of the account and keeps our copy in step, so a chauffeur who just finished setup is ready at once. */
  async status(providerId: string) {
    const p = (await this.db.query(`SELECT id, stripe_account_id, stripe_payouts_enabled, stripe_details_submitted FROM providers WHERE id = $1`, [providerId])).rows[0];
    if (!p) throw new NotFoundException('Supplier not found.');
    const provider = this.adapter.provider;
    if (provider === 'disabled') return { available: false, connected: false, payoutsEnabled: false, detailsSubmitted: false, provider };
    if (!p.stripe_account_id) return { available: true, connected: false, payoutsEnabled: false, detailsSubmitted: false, provider };
    let payoutsEnabled = !!p.stripe_payouts_enabled;
    let detailsSubmitted = !!p.stripe_details_submitted;
    try {
      const s = await this.adapter.getConnectStatus(p.stripe_account_id);
      payoutsEnabled = s.payoutsEnabled; detailsSubmitted = s.detailsSubmitted;
      if (payoutsEnabled !== !!p.stripe_payouts_enabled || detailsSubmitted !== !!p.stripe_details_submitted) {
        await this.db.query(`UPDATE providers SET stripe_payouts_enabled = $2, stripe_details_submitted = $3, updated_at = NOW() WHERE id = $1`, [providerId, payoutsEnabled, detailsSubmitted]);
      }
    } catch (e: any) {
      this.logger.warn(`Could not read the payout account status: ${e?.message || e}`);
    }
    return { available: true, connected: true, payoutsEnabled, detailsSubmitted, provider };
  }

  async myStatus(userId: string) {
    const p = await this.providerForUser(userId);
    return this.status(p.id);
  }

  /** Starts (or resumes) the chauffeur's payout setup and returns the link to open. */
  async onboarding(userId: string) {
    const p = await this.providerForUser(userId);
    if (this.adapter.provider === 'disabled') throw new BadRequestException('Automatic payouts are not available yet.');
    let row = (await this.db.query(`SELECT stripe_account_id FROM providers WHERE id = $1`, [p.id])).rows[0];
    let accountId: string | null = row?.stripe_account_id || null;
    if (!accountId) {
      const created = await this.adapter.createConnectAccount(p.contact_email || null, { provider_id: p.id, business: p.business_name });
      // The first account saved wins if two requests race; the other is simply unused.
      const upd = (await this.db.query(`UPDATE providers SET stripe_account_id = $2, updated_at = NOW() WHERE id = $1 AND stripe_account_id IS NULL RETURNING stripe_account_id`, [p.id, created])).rows[0];
      accountId = upd?.stripe_account_id || (await this.db.query(`SELECT stripe_account_id FROM providers WHERE id = $1`, [p.id])).rows[0].stripe_account_id;
    }
    const base = this.web();
    const url = await this.adapter.createOnboardingLink(accountId!, `${base}/payouts/return`, `${base}/payouts/refresh`);
    return { url };
  }

  /** Opens the chauffeur's own payout dashboard; only once their setup has been submitted. */
  async dashboard(userId: string) {
    const p = await this.providerForUser(userId);
    const st = await this.status(p.id);
    if (!st.connected || !st.detailsSubmitted) throw new BadRequestException('Finish the payout setup first.');
    const acct = (await this.db.query(`SELECT stripe_account_id FROM providers WHERE id = $1`, [p.id])).rows[0].stripe_account_id;
    return { url: await this.adapter.createDashboardLink(acct) };
  }

  /** Pays a pending "company pays supplier" settlement to the chauffeur's payout account and completes it. */
  async payOut(settlementId: string, actorId: string) {
    const s = (await this.db.query(`SELECT * FROM supplier_settlements WHERE id = $1`, [settlementId])).rows[0];
    if (!s) throw new NotFoundException('Settlement not found.');
    if (s.direction !== 'company_pays_supplier') throw new BadRequestException('Only a payment to the supplier can be paid out.');
    if (s.status === 'completed') return { ...(await this.accounts.completeSettlement(settlementId, actorId, {})), duplicate: true };
    if (s.status !== 'pending') throw new ConflictException(`A ${s.status} settlement cannot be paid.`);

    const st = await this.status(s.provider_id);
    if (!st.connected) throw new BadRequestException('This chauffeur has not set up a payout account yet.');
    if (!st.payoutsEnabled) throw new BadRequestException('This chauffeur has not finished setting up their payout account, so Stripe cannot pay them yet.');
    const acct = (await this.db.query(`SELECT stripe_account_id FROM providers WHERE id = $1`, [s.provider_id])).rows[0].stripe_account_id;

    const b = await this.ledger.balances(this.db as any, s.provider_id);
    if (Number(s.amount_pence) > b.companyOwesSupplier) throw new BadRequestException(`The company only owes the supplier ${gbp(b.companyOwesSupplier)}; cannot pay ${gbp(Number(s.amount_pence))}.`);

    let transferId: string;
    try {
      // The key is the settlement id, so a retry after any failure can never pay twice.
      const t = await this.adapter.createTransfer(acct, Number(s.amount_pence), 'GBP', `settlement:${s.id}`, { settlement: s.reference, provider_id: s.provider_id });
      transferId = t.transferId;
    } catch (e: any) {
      const msg = String(e?.message || 'The transfer was not accepted.').slice(0, 300);
      await this.db.query(`UPDATE supplier_settlements SET payout_error = $2 WHERE id = $1`, [s.id, msg]);
      await this.ledger.audit(this.db as any, actorId, 'supplier_settlement', s.id, 'settlement.payout_failed', { error: msg });
      throw new BadGatewayException(`The payout was not made: ${msg}`);
    }
    await this.db.query(`UPDATE supplier_settlements SET stripe_transfer_id = $2, payout_error = NULL WHERE id = $1`, [s.id, transferId]);
    await this.ledger.audit(this.db as any, actorId, 'supplier_settlement', s.id, 'settlement.paid_out', { transferId, amountPence: Number(s.amount_pence) });
    return this.accounts.completeSettlement(s.id, actorId, { method: 'stripe', external_reference: transferId });
  }
}
