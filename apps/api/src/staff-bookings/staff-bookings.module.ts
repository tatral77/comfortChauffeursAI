import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { BookingsModule } from '../bookings/bookings.module';
import { DispatchModule } from '../dispatch/dispatch.module';
import { StaffBookingsController } from './staff-bookings.controller';
import { StaffBookingsService } from './staff-bookings.service';

@Module({
  imports: [DatabaseModule, NotificationsModule, BookingsModule, DispatchModule],
  controllers: [StaffBookingsController],
  providers: [StaffBookingsService]
})
export class StaffBookingsModule {}
