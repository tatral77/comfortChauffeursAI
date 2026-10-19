import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, Request } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseIdPipe } from '../vehicles/id.pipe';
import { ReviewsService } from './reviews.service';
import { ReviewDto, ReviewReasonDto, ReviewSettingsDto } from './dto/reviews.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReviewsController {
  constructor(private readonly svc: ReviewsService) {}

  // ---- customer (ownership is checked in the service: a job that is not theirs looks like it does not exist) ----

  @Get(['customer/bookings/:reference/reviews', 'api/v1/customer/bookings/:reference/reviews'])
  forBooking(@Param('reference') reference: string, @Request() req: any) { return this.svc.forBooking(reference, req.user.id); }

  @Post(['customer/jobs/:jobId/review', 'api/v1/customer/jobs/:jobId/review'])
  submit(@Param('jobId', ParseIdPipe) jobId: string, @Body() dto: ReviewDto, @Request() req: any) { return this.svc.submit(req.user.id, jobId, dto); }

  @Put(['customer/jobs/:jobId/review', 'api/v1/customer/jobs/:jobId/review'])
  edit(@Param('jobId', ParseIdPipe) jobId: string, @Body() dto: ReviewDto, @Request() req: any) { return this.svc.edit(req.user.id, jobId, dto); }

  @Delete(['customer/jobs/:jobId/review', 'api/v1/customer/jobs/:jobId/review'])
  withdraw(@Param('jobId', ParseIdPipe) jobId: string, @Request() req: any) { return this.svc.withdraw(req.user.id, jobId); }

  // ---- chauffeurs and suppliers -------------------------------------------------------------

  @Get(['chauffeur/reviews', 'api/v1/chauffeur/reviews'])
  @Roles('company_chauffeur', 'external_chauffeur')
  mine(@Request() req: any) { return this.svc.forChauffeur(req.user.id); }

  @Post(['chauffeur/reviews/:id/report', 'api/v1/chauffeur/reviews/:id/report'])
  @Roles('company_chauffeur', 'external_chauffeur')
  reportAsChauffeur(@Param('id', ParseIdPipe) id: string, @Body() dto: ReviewReasonDto, @Request() req: any) {
    return this.svc.report(req.user.id, 'chauffeur', id, dto.reason || '');
  }

  @Get(['supplier/reviews', 'api/v1/supplier/reviews'])
  supplier(@Request() req: any) { return this.svc.forSupplier(req.user.id); }

  @Post(['supplier/reviews/:id/report', 'api/v1/supplier/reviews/:id/report'])
  reportAsSupplier(@Param('id', ParseIdPipe) id: string, @Body() dto: ReviewReasonDto, @Request() req: any) {
    return this.svc.report(req.user.id, 'supplier', id, dto.reason || '');
  }

  // ---- staff -----------------------------------------------------------------------------------

  @Get(['admin/reviews/settings', 'api/v1/admin/reviews/settings'])
  @Roles('admin', 'operations')
  settings() { return this.svc.getSettings(); }

  @Put(['admin/reviews/settings', 'api/v1/admin/reviews/settings'])
  @Roles('admin')
  saveSettings(@Body() dto: ReviewSettingsDto, @Request() req: any) { return this.svc.updateSettings(dto, req.user.id); }

  @Get(['admin/ride-reviews', 'api/v1/admin/ride-reviews'])
  @Roles('admin', 'operations', 'customer_support')
  list(@Query() q: Record<string, string>) { return this.svc.list(q); }

  @Get(['admin/ride-reviews/:id/history', 'api/v1/admin/ride-reviews/:id/history'])
  @Roles('admin', 'operations', 'customer_support')
  history(@Param('id', ParseIdPipe) id: string) { return this.svc.history(id); }

  @Post(['admin/ride-reviews/:id/hide', 'api/v1/admin/ride-reviews/:id/hide'])
  @Roles('admin', 'operations')
  hide(@Param('id', ParseIdPipe) id: string, @Body() dto: ReviewReasonDto, @Request() req: any) { return this.svc.moderate(id, 'hide', req.user.id, dto.reason || ''); }

  @Post(['admin/ride-reviews/:id/restore', 'api/v1/admin/ride-reviews/:id/restore'])
  @Roles('admin', 'operations')
  restore(@Param('id', ParseIdPipe) id: string, @Body() dto: ReviewReasonDto, @Request() req: any) { return this.svc.moderate(id, 'restore', req.user.id, dto.reason || ''); }

  @Post(['admin/ride-reviews/:id/dismiss', 'api/v1/admin/ride-reviews/:id/dismiss'])
  @Roles('admin', 'operations')
  dismiss(@Param('id', ParseIdPipe) id: string, @Body() dto: ReviewReasonDto, @Request() req: any) { return this.svc.moderate(id, 'dismiss', req.user.id, dto.reason || ''); }

  @Get(['admin/ratings/chauffeurs/:id', 'api/v1/admin/ratings/chauffeurs/:id'])
  @Roles('admin', 'operations')
  chauffeurRating(@Param('id', ParseIdPipe) id: string) { return this.svc.chauffeurRating(id); }

  @Get(['admin/ratings/providers/:id', 'api/v1/admin/ratings/providers/:id'])
  @Roles('admin', 'operations', 'finance')
  providerRating(@Param('id', ParseIdPipe) id: string) { return this.svc.providerRating(id); }
}
