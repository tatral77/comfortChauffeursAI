import { Module } from '@nestjs/common';
import { BookingsController } from './bookings.controller';
import { CustomerBookingsController } from './customer-bookings.controller';
import { BookingsService } from './bookings.service';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { IdempotencyModule } from '../common/idempotency/idempotency.module';

@Module({
  imports: [VehiclesModule, IdempotencyModule],
  controllers: [BookingsController, CustomerBookingsController],
  providers: [BookingsService],
  exports: [BookingsService]
})
export class BookingsModule {}
