import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, Request } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseIdPipe } from '../vehicles/id.pipe';
import { OpportunitiesService } from './opportunities.service';
import {
  CreateGroupDto,
  UpdateGroupDto,
  AddMemberDto,
  UpdateMemberDto,
  PreferredChauffeurDto,
  PublishOpportunityDto,
  DecisionDto,
  SubmitQuotationDto,
  AcceptOpportunityDto,
  FavouriteDto
} from './dto/opportunities.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class OpportunitiesController {
  constructor(private readonly svc: OpportunitiesService) {}

  // ---- Dispatch groups (staff) -------------------------------------------------------------

  @Get(['admin/dispatch-groups', 'api/v1/admin/dispatch-groups'])
  @Roles('admin', 'operations')
  groups() { return this.svc.listGroups(); }

  @Post(['admin/dispatch-groups', 'api/v1/admin/dispatch-groups'])
  @Roles('admin')
  createGroup(@Body() dto: CreateGroupDto) { return this.svc.createGroup(dto); }

  @Put(['admin/dispatch-groups/:id', 'api/v1/admin/dispatch-groups/:id'])
  @Roles('admin')
  updateGroup(@Param('id', ParseIdPipe) id: string, @Body() dto: UpdateGroupDto) { return this.svc.updateGroup(id, dto); }

  /** Vehicle models from the catalogue, for the "create a group" dropdown. */
  @Get(['admin/dispatch-groups/models', 'api/v1/admin/dispatch-groups/models'])
  @Roles('admin', 'operations')
  models() { return this.svc.catalogueModels(); }

  /** Re-checks every independent chauffeur's group memberships against their approved, active vehicles. */
  @Post(['admin/dispatch-groups/reconcile', 'api/v1/admin/dispatch-groups/reconcile'])
  @Roles('admin', 'operations')
  reconcile() { return this.svc.reconcileAll(); }

  @Put(['admin/suppliers/:providerId/favourite', 'api/v1/admin/suppliers/:providerId/favourite'])
  @Roles('admin', 'operations')
  favourite(@Param('providerId', ParseIdPipe) providerId: string, @Body() dto: FavouriteDto, @Request() req: any) {
    return this.svc.setFavourite(providerId, dto.favourite, req.user.id);
  }

  @Get(['admin/dispatch-groups/:id/members', 'api/v1/admin/dispatch-groups/:id/members'])
  @Roles('admin', 'operations')
  members(@Param('id', ParseIdPipe) id: string) { return this.svc.listMembers(id); }

  @Post(['admin/dispatch-groups/:id/sync-eligibility', 'api/v1/admin/dispatch-groups/:id/sync-eligibility'])
  @Roles('admin', 'operations')
  sync(@Param('id', ParseIdPipe) id: string, @Request() req: any) { return this.svc.syncEligibility(id, req.user.id); }

  @Post(['admin/dispatch-groups/:id/members', 'api/v1/admin/dispatch-groups/:id/members'])
  @Roles('admin', 'operations')
  addMember(@Param('id', ParseIdPipe) id: string, @Body() dto: AddMemberDto, @Request() req: any) {
    return this.svc.addMember(id, dto.provider_id, req.user.id);
  }

  @Put(['admin/dispatch-groups/:id/members/:providerId', 'api/v1/admin/dispatch-groups/:id/members/:providerId'])
  @Roles('admin', 'operations')
  updateMember(
    @Param('id', ParseIdPipe) id: string,
    @Param('providerId', ParseIdPipe) providerId: string,
    @Body() dto: UpdateMemberDto,
    @Request() req: any
  ) {
    return this.svc.updateMember(id, providerId, dto, req.user.id);
  }

  @Put(['admin/dispatch-groups/:id/preferred-chauffeurs', 'api/v1/admin/dispatch-groups/:id/preferred-chauffeurs'])
  @Roles('admin', 'operations')
  setPreferredChauffeur(@Param('id', ParseIdPipe) id: string, @Body() dto: PreferredChauffeurDto, @Request() req: any) {
    return this.svc.setPreferredChauffeur(id, dto, req.user.id);
  }

  @Delete(['admin/dispatch-groups/:id/preferred-chauffeurs/:chauffeurId', 'api/v1/admin/dispatch-groups/:id/preferred-chauffeurs/:chauffeurId'])
  @Roles('admin', 'operations')
  removePreferredChauffeur(
    @Param('id', ParseIdPipe) id: string,
    @Param('chauffeurId', ParseIdPipe) chauffeurId: string,
    @Request() req: any
  ) {
    return this.svc.removePreferredChauffeur(id, chauffeurId, req.user.id);
  }

  // ---- Opportunities (staff) ---------------------------------------------------------------

  @Post(['admin/jobs/:jobId/opportunities', 'api/v1/admin/jobs/:jobId/opportunities'])
  @Roles('admin', 'operations')
  publish(@Param('jobId', ParseIdPipe) jobId: string, @Body() dto: PublishOpportunityDto, @Request() req: any) {
    return this.svc.publish(jobId, req.user.id, dto);
  }

  @Get(['admin/opportunities', 'api/v1/admin/opportunities'])
  @Roles('admin', 'operations')
  list(@Query('status') status?: string) { return this.svc.listForStaff(status); }

  @Post(['admin/opportunities/sweep', 'api/v1/admin/opportunities/sweep'])
  @Roles('admin')
  async sweep() {
    return { expired: await this.svc.expireDue(), notified: await this.svc.notifyVisibleRecipients(), nominationsOverdue: await this.svc.flagOverdueNominations() };
  }

  @Get(['admin/opportunities/:id/comparison', 'api/v1/admin/opportunities/:id/comparison'])
  @Roles('admin', 'operations')
  comparison(@Param('id', ParseIdPipe) id: string) { return this.svc.compare(id); }

  @Get(['admin/opportunities/:id', 'api/v1/admin/opportunities/:id'])
  @Roles('admin', 'operations')
  detail(@Param('id', ParseIdPipe) id: string) { return this.svc.detailForStaff(id); }

  @Post(['admin/opportunities/:id/approve', 'api/v1/admin/opportunities/:id/approve'])
  @Roles('admin', 'operations')
  approve(@Param('id', ParseIdPipe) id: string, @Body() dto: DecisionDto, @Request() req: any) {
    return this.svc.approve(id, req.user.id, dto);
  }

  @Post(['admin/opportunities/:id/reject', 'api/v1/admin/opportunities/:id/reject'])
  @Roles('admin', 'operations')
  reject(@Param('id', ParseIdPipe) id: string, @Body() dto: DecisionDto, @Request() req: any) {
    return this.svc.rejectResponse(id, dto.quotation_id || '', req.user.id, dto.reason || '');
  }

  @Post(['admin/opportunities/:id/withdraw', 'api/v1/admin/opportunities/:id/withdraw'])
  @Roles('admin', 'operations')
  withdraw(@Param('id', ParseIdPipe) id: string, @Body() dto: DecisionDto, @Request() req: any) {
    return this.svc.withdraw(id, req.user.id, dto.reason || '');
  }

  // ---- Suppliers (an active supplier account is checked in the service) ---------------------

  @Get(['supplier/opportunities', 'api/v1/supplier/opportunities'])
  mine(@Request() req: any) { return this.svc.listForSupplier(req.user.id); }

  @Get(['supplier/opportunities/:id', 'api/v1/supplier/opportunities/:id'])
  one(@Param('id', ParseIdPipe) id: string, @Request() req: any) { return this.svc.detailForSupplier(req.user.id, id); }

  @Get(['supplier/opportunities/:id/options', 'api/v1/supplier/opportunities/:id/options'])
  options(@Param('id', ParseIdPipe) id: string, @Request() req: any) { return this.svc.supplierOptions(req.user.id, id); }

  @Put(['supplier/opportunities/:id/quotation', 'api/v1/supplier/opportunities/:id/quotation'])
  quote(@Param('id', ParseIdPipe) id: string, @Body() dto: SubmitQuotationDto, @Request() req: any) { return this.svc.submitQuotation(req.user.id, id, dto); }

  @Post(['supplier/opportunities/:id/accept', 'api/v1/supplier/opportunities/:id/accept'])
  accept(@Param('id', ParseIdPipe) id: string, @Body() dto: AcceptOpportunityDto, @Request() req: any) { return this.svc.acceptAsSupplier(req.user.id, id, dto?.vehicle_id); }

  @Post(['supplier/opportunities/:id/withdraw-response', 'api/v1/supplier/opportunities/:id/withdraw-response'])
  withdrawResponse(@Param('id', ParseIdPipe) id: string, @Request() req: any) { return this.svc.withdrawResponse(req.user.id, id); }
}
