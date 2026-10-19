import { Controller, Get, Post, Put, Param, Body, UseGuards, Request } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseIdPipe } from '../vehicles/id.pipe';
import { WaitingService } from './waiting.service';
import { StartWaitingDto, EndWaitingDto, WaitingRuleDto, AdjustWaitingDto, ReasonDto, RideStatusCorrectionDto } from './dto/ride.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class RideController {
  constructor(private readonly waiting: WaitingService) {}

  // ---- chauffeur -------------------------------------------------------------------------------

  @Post(['chauffeur/jobs/:id/waiting/start', 'api/v1/chauffeur/jobs/:id/waiting/start'])
  @Roles('company_chauffeur', 'external_chauffeur')
  start(@Param('id', ParseIdPipe) id: string, @Body() dto: StartWaitingDto, @Request() req: any) {
    return this.waiting.start(req.user.id, id, dto);
  }

  @Post(['chauffeur/jobs/:id/waiting/end', 'api/v1/chauffeur/jobs/:id/waiting/end'])
  @Roles('company_chauffeur', 'external_chauffeur')
  end(@Param('id', ParseIdPipe) id: string, @Body() dto: EndWaitingDto, @Request() req: any) {
    return this.waiting.end(req.user.id, id, dto);
  }

  @Get(['chauffeur/jobs/:id/waiting', 'api/v1/chauffeur/jobs/:id/waiting'])
  @Roles('company_chauffeur', 'external_chauffeur')
  mine(@Param('id', ParseIdPipe) id: string, @Request() req: any) {
    return this.waiting.forChauffeur(req.user.id, id);
  }

  // ---- staff -----------------------------------------------------------------------------------

  @Get(['admin/jobs/:jobId/waiting-rule', 'api/v1/admin/jobs/:jobId/waiting-rule'])
  @Roles('admin', 'operations', 'finance')
  getRule(@Param('jobId', ParseIdPipe) jobId: string) {
    return this.waiting.getRule(jobId);
  }

  @Put(['admin/jobs/:jobId/waiting-rule', 'api/v1/admin/jobs/:jobId/waiting-rule'])
  @Roles('admin', 'operations', 'finance')
  setRule(@Param('jobId', ParseIdPipe) jobId: string, @Body() dto: WaitingRuleDto, @Request() req: any) {
    return this.waiting.setRule(jobId, dto, req.user.id);
  }

  @Get(['admin/bookings/:bookingId/waiting', 'api/v1/admin/bookings/:bookingId/waiting'])
  @Roles('admin', 'operations', 'finance', 'customer_support')
  booking(@Param('bookingId', ParseIdPipe) bookingId: string) {
    return this.waiting.forBooking(bookingId);
  }

  @Post(['admin/waiting-sessions/:id/approve', 'api/v1/admin/waiting-sessions/:id/approve'])
  @Roles('admin', 'operations', 'finance')
  approve(@Param('id', ParseIdPipe) id: string, @Request() req: any) {
    return this.waiting.approve(id, req.user.id);
  }

  @Post(['admin/waiting-sessions/:id/dispute', 'api/v1/admin/waiting-sessions/:id/dispute'])
  @Roles('admin', 'operations', 'finance')
  dispute(@Param('id', ParseIdPipe) id: string, @Body() dto: ReasonDto, @Request() req: any) {
    return this.waiting.dispute(id, req.user.id, dto.reason || '');
  }

  @Post(['admin/waiting-sessions/:id/adjust', 'api/v1/admin/waiting-sessions/:id/adjust'])
  @Roles('admin', 'operations', 'finance')
  adjust(@Param('id', ParseIdPipe) id: string, @Body() dto: AdjustWaitingDto, @Request() req: any) {
    return this.waiting.adjust(id, req.user.id, dto);
  }

  @Post(['admin/jobs/:jobId/waiting/recalculate', 'api/v1/admin/jobs/:jobId/waiting/recalculate'])
  @Roles('admin', 'finance')
  recalc(@Param('jobId', ParseIdPipe) jobId: string, @Body() dto: ReasonDto, @Request() req: any) {
    return this.waiting.recalculateJob(jobId, req.user.id, dto.reason || '');
  }

  @Post(['admin/jobs/:jobId/ride-status', 'api/v1/admin/jobs/:jobId/ride-status'])
  @Roles('admin')
  correctStatus(@Param('jobId', ParseIdPipe) jobId: string, @Body() dto: RideStatusCorrectionDto, @Request() req: any) {
    return this.waiting.correctRideStatus(jobId, req.user.id, dto.status, dto.reason);
  }

  // ---- customer --------------------------------------------------------------------------------

  @Get(['customer/bookings/:reference/waiting', 'api/v1/customer/bookings/:reference/waiting'])
  forCustomer(@Param('reference') reference: string, @Request() req: any) {
    return this.waiting.forCustomer(reference, req.user.id);
  }
}
