import { Module } from '@nestjs/common';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { PaymentAdapter } from './payment-adapter';
import { SandboxPaymentAdapter } from './sandbox-payment.adapter';
import { StripePaymentAdapter } from './stripe-payment.adapter';
import { PaymentLinksService } from './payment-links.service';
import { RefundsService } from './refunds.service';
import { PaymentsController } from './payments.controller';
import { DisabledPaymentAdapter } from './disabled-payment.adapter';
import { DatabaseModule } from '../database/database.module';
import { LedgerModule } from '../ledger/ledger.module';

@Module({
  imports: [DatabaseModule, LedgerModule],
  controllers: [FinanceController, PaymentsController],
  providers: [
    FinanceService,
    // Stripe when its keys are configured, otherwise the sandbox (never in production).
    { provide: PaymentAdapter, useFactory: (): PaymentAdapter => (process.env.STRIPE_SECRET_KEY ? StripePaymentAdapter.fromEnv() : process.env.PAYMENTS_DISABLED === 'true' ? new DisabledPaymentAdapter() : new SandboxPaymentAdapter()) },
    PaymentLinksService,
    RefundsService
  ],
  exports: [FinanceService, PaymentAdapter, PaymentLinksService, RefundsService]
})
export class FinanceModule {}
