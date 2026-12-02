import { Controller, Post, Patch, Param, Body, UseGuards, Request } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseIdPipe } from '../vehicles/id.pipe';
import { StaffBookingsService } from './staff-bookings.service';
import { StaffCreateBookingDto, EditJobDto, AddVehicleDto, CancelJobDto } from './staff-bookings.dto';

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

  @Post('jobs/:jobId/cancel')
  @Roles('admin', 'operations')
  cancel(@Param('jobId', ParseIdPipe) jobId: string, @Body() dto: CancelJobDto, @Request() req: any) { return this.svc.cancelJob(req.user, jobId, dto.reason); }
}
