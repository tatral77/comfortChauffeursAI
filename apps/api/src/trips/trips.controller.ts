import { Body, Controller, Get, Param, Post, Put, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseIdPipe } from '../vehicles/id.pipe';
import { TripsService } from './trips.service';

/** Trip log (chauffeur), charges after the trip (office) and what the customer owes. */
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class TripsController {
  constructor(private readonly trips: TripsService) {}

  // ---- chauffeur -------------------------------------------------------------------------------

  @Get(['chauffeur/jobs/:id/trip', 'api/v1/chauffeur/jobs/:id/trip'])
  @Roles('company_chauffeur')
  view(@Param('id', ParseIdPipe) id: string, @Request() req: any) { return this.trips.chauffeurView(req.user.id, id); }

  @Post(['chauffeur/jobs/:id/trip/start', 'api/v1/chauffeur/jobs/:id/trip/start'])
  @Roles('company_chauffeur')
  start(@Param('id', ParseIdPipe) id: string, @Body() body: any, @Request() req: any) { return this.trips.start(req.user.id, id, body); }

  @Post(['chauffeur/jobs/:id/trip/costs', 'api/v1/chauffeur/jobs/:id/trip/costs'])
  @Roles('company_chauffeur')
  costs(@Param('id', ParseIdPipe) id: string, @Body() body: any, @Request() req: any) { return this.trips.costs(req.user.id, id, body); }

  @Post(['chauffeur/jobs/:id/trip/end', 'api/v1/chauffeur/jobs/:id/trip/end'])
  @Roles('company_chauffeur')
  end(@Param('id', ParseIdPipe) id: string, @Body() body: any, @Request() req: any) { return this.trips.end(req.user.id, id, body); }

  // ---- office ----------------------------------------------------------------------------------

  @Get(['admin/bookings/:bookingId/trip-charges', 'api/v1/admin/bookings/:bookingId/trip-charges'])
  @Roles('admin', 'operations', 'finance')
  forBooking(@Param('bookingId', ParseIdPipe) id: string) { return this.trips.forBooking(id); }

  @Post(['admin/bookings/:bookingId/trip-charges/calculate', 'api/v1/admin/bookings/:bookingId/trip-charges/calculate'])
  @Roles('admin', 'operations', 'finance')
  calculate(@Param('bookingId', ParseIdPipe) id: string) { return this.trips.calculate(id); }

  @Post(['admin/bookings/:bookingId/trip-charges', 'api/v1/admin/bookings/:bookingId/trip-charges'])
  @Roles('admin', 'operations', 'finance')
  add(@Param('bookingId', ParseIdPipe) id: string, @Body() body: any, @Request() req: any) { return this.trips.addCharge(id, body, req.user); }

  @Post(['admin/bookings/:bookingId/trip-charges/approve', 'api/v1/admin/bookings/:bookingId/trip-charges/approve'])
  @Roles('admin', 'operations', 'finance')
  approve(@Param('bookingId', ParseIdPipe) id: string, @Body() body: any, @Request() req: any) { return this.trips.approve(id, Array.isArray(body?.ids) ? body.ids : undefined, req.user); }

  @Put(['admin/trip-charges/:id', 'api/v1/admin/trip-charges/:id'])
  @Roles('admin', 'operations', 'finance')
  edit(@Param('id', ParseIdPipe) id: string, @Body() body: any) { return this.trips.editCharge(id, body); }

  @Post(['admin/trip-charges/:id/waive', 'api/v1/admin/trip-charges/:id/waive'])
  @Roles('admin', 'operations', 'finance')
  waive(@Param('id', ParseIdPipe) id: string, @Body() body: any, @Request() req: any) { return this.trips.waive(id, body?.reason, req.user); }

  @Post(['admin/jobs/:jobId/trip-log', 'api/v1/admin/jobs/:jobId/trip-log'])
  @Roles('admin', 'operations')
  correct(@Param('jobId', ParseIdPipe) id: string, @Body() body: any, @Request() req: any) { return this.trips.correctLog(id, body, req.user); }

  // ---- customer --------------------------------------------------------------------------------

  @Get(['customer/bookings/:reference/charges', 'api/v1/customer/bookings/:reference/charges'])
  customerCharges(@Param('reference') reference: string, @Request() req: any) { return this.trips.forCustomer(reference, req.user.id); }

  @Post(['customer/bookings/:reference/charges/pay', 'api/v1/customer/bookings/:reference/charges/pay'])
  customerPay(@Param('reference') reference: string, @Request() req: any) { return this.trips.customerPay(reference, req.user.id); }
}
