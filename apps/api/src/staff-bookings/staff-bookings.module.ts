import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { BookingsModule } from '../bookings/bookings.module';
import { DispatchModule } from '../dispatch/dispatch.module';
import { OpportunitiesModule } from '../opportunities/opportunities.module';
import { PlacesModule } from '../places/places.module';
import { FinanceModule } from '../finance/finance.module';
import { StaffBookingsController, CustomerExtraVehicleController } from './staff-bookings.controller';
import { StaffBookingsService } from './staff-bookings.service';

@Module({
  imports: [DatabaseModule, NotificationsModule, BookingsModule, DispatchModule, OpportunitiesModule, PlacesModule, FinanceModule],
  controllers: [StaffBookingsController, CustomerExtraVehicleController],
  providers: [StaffBookingsService]
})
export class StaffBookingsModule {}
