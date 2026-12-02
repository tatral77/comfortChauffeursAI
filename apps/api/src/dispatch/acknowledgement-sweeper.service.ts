import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DispatchService } from './dispatch.service';

/**
 * Every minute, returns assignments that were not acknowledged before their deadline to dispatch
 * (status "timed_out", job "reassignment_required"). The job is never offered to anyone else automatically.
 * Disabled with ACK_SWEEPER=false.
 */
@Injectable()
export class AcknowledgementSweeperService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AcknowledgementSweeperService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly dispatch: DispatchService) {}

  onModuleInit() {
    if (process.env.ACK_SWEEPER === 'false') return;
    this.timer = setInterval(() => {
      this.dispatch
        .sweepTimedOut()
        .then((n) => n && this.logger.log(`${n} unacknowledged assignment(s) returned to dispatch`))
        .catch((e) => this.logger.warn(`sweep failed: ${e.message}`));
    }, 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
