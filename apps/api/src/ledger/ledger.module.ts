import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { LedgerController } from './ledger.controller';
import { LedgerService } from './ledger.service';
import { SupplierAccountsService } from './supplier-accounts.service';
import { SupplierAccountsSweeperService } from './supplier-accounts-sweeper.service';

@Module({
  imports: [DatabaseModule],
  controllers: [LedgerController],
  providers: [LedgerService, SupplierAccountsService, SupplierAccountsSweeperService],
  exports: [LedgerService, SupplierAccountsService]
})
export class LedgerModule {}
