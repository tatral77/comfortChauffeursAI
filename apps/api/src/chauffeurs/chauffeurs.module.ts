import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ChauffeursController } from './chauffeurs.controller';
import { ChauffeursService } from './chauffeurs.service';
import { RideModule } from '../ride/ride.module';
import { LedgerModule } from '../ledger/ledger.module';

@Module({
  imports: [DatabaseModule, RideModule, LedgerModule],
  controllers: [ChauffeursController],
  providers: [ChauffeursService],
  exports: [ChauffeursService]
})
export class ChauffeursModule {}
