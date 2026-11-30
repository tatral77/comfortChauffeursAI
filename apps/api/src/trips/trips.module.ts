import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { PlacesModule } from '../places/places.module';
import { FinanceModule } from '../finance/finance.module';
import { TripsController } from './trips.controller';
import { TripsService } from './trips.service';

@Module({
  imports: [DatabaseModule, PlacesModule, FinanceModule],
  controllers: [TripsController],
  providers: [TripsService],
  exports: [TripsService]
})
export class TripsModule {}
