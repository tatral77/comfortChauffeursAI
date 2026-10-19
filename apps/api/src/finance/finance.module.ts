import { Module } from '@nestjs/common';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { SandboxPaymentAdapter } from './sandbox-payment.adapter';
import { PaymentLinksService } from './payment-links.service';
import { RefundsService } from './refunds.service';
import { PaymentsController } from './payments.controller';
import { DatabaseModule } from '../database/database.module';
import { LedgerModule } from '../ledger/ledger.module';

@Module({
  imports: [DatabaseModule, LedgerModule],
  controllers: [FinanceController, PaymentsController],
  providers: [FinanceService, SandboxPaymentAdapter, PaymentLinksService, RefundsService],
  exports: [FinanceService, SandboxPaymentAdapter, PaymentLinksService, RefundsService]
})
export class FinanceModule {}
