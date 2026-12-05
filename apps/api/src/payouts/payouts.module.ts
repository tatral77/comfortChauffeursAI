import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { FinanceModule } from '../finance/finance.module';
import { LedgerModule } from '../ledger/ledger.module';
import { PayoutsController } from './payouts.controller';
import { PayoutsService } from './payouts.service';

@Module({
  imports: [DatabaseModule, FinanceModule, LedgerModule],
  controllers: [PayoutsController],
  providers: [PayoutsService]
})
export class PayoutsModule {}
