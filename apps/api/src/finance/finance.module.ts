import { Module } from '@nestjs/common';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { SandboxPaymentAdapter } from './sandbox-payment.adapter';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [FinanceController],
  providers: [FinanceService, SandboxPaymentAdapter],
  exports: [FinanceService, SandboxPaymentAdapter]
})
export class FinanceModule {}
