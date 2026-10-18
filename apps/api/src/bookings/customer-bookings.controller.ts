import {
  Controller,
  Get,
  Param,
  UseGuards,
  Req
} from '@nestjs/common';
import { BookingsService } from './bookings.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';

@Controller(['customer/bookings', 'api/v1/customer/bookings'])
@UseGuards(JwtAuthGuard, RolesGuard)
export class CustomerBookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Get()
  async getMyBookings(@Req() req: any) {
    return this.bookingsService.getCustomerBookings(req.user.id);
  }

  @Get(':reference')
  async getMyBookingByReference(
    @Param('reference') reference: string,
    @Req() req: any
  ) {
    return this.bookingsService.getCustomerBookingByReference(reference, req.user.id);
  }
}
