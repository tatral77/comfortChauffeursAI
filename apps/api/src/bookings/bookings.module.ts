import { Module } from '@nestjs/common';
import { BookingsController } from './bookings.controller';
import { CustomerBookingsController } from './customer-bookings.controller';
import { BookingsService } from './bookings.service';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { IdempotencyModule } from '../common/idempotency/idempotency.module';
import { PlacesModule } from '../places/places.module';
import { FinanceModule } from '../finance/finance.module';
import { AirportsModule } from '../airports/airports.module';

@Module({
  imports: [VehiclesModule, IdempotencyModule, PlacesModule, FinanceModule, AirportsModule],
  controllers: [BookingsController, CustomerBookingsController],
  providers: [BookingsService],
  exports: [BookingsService]
})
export class BookingsModule {}
