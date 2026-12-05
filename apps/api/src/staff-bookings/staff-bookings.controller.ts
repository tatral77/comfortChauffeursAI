import { Controller, Get, Post, Patch, Param, Body, UseGuards, Request } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseIdPipe } from '../vehicles/id.pipe';
import { StaffBookingsService } from './staff-bookings.service';
import { StaffCreateBookingDto, EditJobDto, AddVehicleDto, CancelJobDto, SendPaymentLinkDto, NoShowDecisionDto } from './staff-bookings.dto';

@Controller(['admin', 'api/v1/admin'])
@UseGuards(JwtAuthGuard, RolesGuard)
export class StaffBookingsController {
  constructor(private readonly svc: StaffBookingsService) {}

  @Post('staff-bookings')
  @Roles('admin', 'operations', 'customer_support')
  create(@Body() dto: StaffCreateBookingDto, @Request() req: any) { return this.svc.createForCustomer(req.user, dto); }

  @Patch('jobs/:jobId')
  @Roles('admin', 'operations')
  edit(@Param('jobId', ParseIdPipe) jobId: string, @Body() dto: EditJobDto, @Request() req: any) { return this.svc.editJob(req.user, jobId, dto); }

  @Post('bookings/:bookingId/jobs')
  @Roles('admin', 'operations')
  addVehicle(@Param('bookingId', ParseIdPipe) bookingId: string, @Body() dto: AddVehicleDto, @Request() req: any) { return this.svc.addVehicle(req.user, bookingId, dto); }

  @Post('bookings/:bookingId/payment-link')
  @Roles('admin', 'operations', 'finance', 'customer_support')
  paymentLink(@Param('bookingId', ParseIdPipe) bookingId: string, @Body() dto: SendPaymentLinkDto, @Request() req: any) { return this.svc.sendPaymentLink(req.user, bookingId, dto.amount_pence); }

  @Get('jobs/:jobId/no-show')
  @Roles('admin', 'operations', 'finance')
  noShow(@Param('jobId', ParseIdPipe) jobId: string) { return this.svc.noShowDetail(jobId); }

  @Post('jobs/:jobId/no-show')
  @Roles('admin', 'operations', 'finance')
  decideNoShow(@Param('jobId', ParseIdPipe) jobId: string, @Body() dto: NoShowDecisionDto, @Request() req: any) { return this.svc.decideNoShow(req.user, jobId, dto); }

  @Post('jobs/:jobId/cancel')
  @Roles('admin', 'operations')
  cancel(@Param('jobId', ParseIdPipe) jobId: string, @Body() dto: CancelJobDto, @Request() req: any) { return this.svc.cancelJob(req.user, jobId, dto.reason); }
}

/** A customer adds another vehicle to their own booking, sees the extra fare and gets a link to pay what is owed. */
@Controller(['customer/bookings', 'api/v1/customer/bookings'])
@UseGuards(JwtAuthGuard, RolesGuard)
export class CustomerExtraVehicleController {
  constructor(private readonly svc: StaffBookingsService) {}

  @Post(':reference/vehicles')
  add(@Param('reference') reference: string, @Body() dto: AddVehicleDto, @Request() req: any) { return this.svc.addVehicleForCustomer(req.user, reference, dto); }
}
