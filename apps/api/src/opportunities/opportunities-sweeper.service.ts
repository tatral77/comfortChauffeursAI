import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { OpportunitiesService } from './opportunities.service';

/**
 * Every minute: tells suppliers whose preferred-first window has just opened, and closes opportunities past their deadline.
 * Disabled with OPPORTUNITY_SWEEPER=false.
 */
@Injectable()
export class OpportunitiesSweeperService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OpportunitiesSweeperService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly svc: OpportunitiesService) {}

  onModuleInit() {
    if (process.env.OPPORTUNITY_SWEEPER === 'false') return;
    this.timer = setInterval(() => {
      this.svc.notifyVisibleRecipients().catch((e) => this.logger.warn(`notify failed: ${e.message}`));
      this.svc.reconcileAll().catch((e) => this.logger.warn(`membership sync failed: ${e.message}`));
      this.svc.expireDue().catch((e) => this.logger.warn(`expiry failed: ${e.message}`));
      this.svc.flagOverdueNominations().catch((e) => this.logger.warn(`nomination check failed: ${e.message}`));
    }, 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
