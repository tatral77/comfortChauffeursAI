import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { SupplierAccountsService } from './supplier-accounts.service';

/**
 * Once a day: finds supplier accounts that are overdue or over the limit. Places holds only when the administrator has
 * switched automatic holds on; otherwise it just alerts finance. Disabled with SUPPLIER_ACCOUNT_SWEEPER=false.
 */
@Injectable()
export class SupplierAccountsSweeperService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SupplierAccountsSweeperService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly accounts: SupplierAccountsService) {}

  onModuleInit() {
    if (process.env.SUPPLIER_ACCOUNT_SWEEPER === 'false') return;
    const run = () => this.accounts.reviewHolds(null).catch((e) => this.logger.warn(`hold review failed: ${e.message}`));
    setTimeout(run, 120_000).unref();
    this.timer = setInterval(run, 24 * 60 * 60 * 1000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
