import {
  Controller,
  Get,
  Post,
  Put,
  Headers,
  ParseUUIDPipe,
  Param,
  Body,
  Query,
  UseGuards,
  Request,
  BadRequestException
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ProvidersService } from './providers.service';
import { DocumentsService } from './documents.service';
import { Throttle } from '@nestjs/throttler';
import {
  ApplyPartnerDto,
  ReviewApplicationDto,
  InitiateDocumentUploadDto,
  ReviewDocumentDto,
  CreateOfferDto,
  DeclineOfferDto,
  AllocateResourcesDto,
  SubstituteResourcesDto,
  SubmitInvoiceDto,
  ReviewPayableDto,
  RecordSettlementDto,
  UpdateBankDetailsDto
} from './dto/provider.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProvidersController {
  constructor(
    private readonly providersService: ProvidersService,
    private readonly documentsService: DocumentsService
  ) {}

  // 1. APPLICATION JOURNEY

  @Post(['work-with-us/apply', 'api/v1/work-with-us/apply'])
  async applyPartner(@Body() dto: ApplyPartnerDto, @Request() req: any) {
    return this.providersService.applyPartner(req.user.id, dto);
  }

  @Get(['work-with-us/applications/mine', 'api/v1/work-with-us/applications/mine'])
  async getMyApplications(@Request() req: any) {
    return this.providersService.getMyApplications(req.user.id);
  }

  @Post(['work-with-us/applications/:id/submit', 'api/v1/work-with-us/applications/:id/submit'])
  async submitApplication(@Param('id') id: string, @Request() req: any) {
    return this.providersService.submitApplication(req.user.id, id);
  }

  // 2. ADMIN REVIEWS FOR APPLICATIONS

  @Get(['admin/providers/applications', 'api/v1/admin/providers/applications'])
  @Roles('admin', 'operations')
  async getApplications(@Query('status') status?: string) {
    return this.providersService.getApplications(status);
  }

  @Get(['admin/providers/applications/:id', 'api/v1/admin/providers/applications/:id'])
  @Roles('admin', 'operations')
  async getApplicationById(@Param('id') id: string) {
    return this.providersService.getApplicationById(id);
  }

  @Post(['admin/providers/applications/:id/review', 'api/v1/admin/providers/applications/:id/review'])
  @Roles('admin', 'operations')
  async reviewApplication(
    @Param('id') id: string,
    @Body() dto: ReviewApplicationDto,
    @Request() req: any
  ) {
    return this.providersService.reviewApplication(req.user.id, id, dto);
  }

  // 3. COMPLIANCE DOCUMENTS & REVIEWS

  @Post(['providers/documents/uploads', 'api/v1/providers/documents/uploads'])
  @Throttle({ default: { limit: 30, ttl: 3600000 } })
  async initiateDocumentUpload(@Body() dto: InitiateDocumentUploadDto, @Request() req: any) {
    return this.documentsService.initiateUpload(req.user.id, req.user.roles || [], dto);
  }

  /** Raw file bytes (application/pdf | image/jpeg | image/png). Validated and scanned before storage. */
  @Put(['providers/documents/:id/content', 'api/v1/providers/documents/:id/content'])
  @Throttle({ default: { limit: 30, ttl: 3600000 } })
  async uploadDocumentContent(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('content-type') contentType: string,
    @Body() body: unknown,
    @Request() req: any
  ) {
    return this.documentsService.receiveContent(req.user.id, req.user.roles || [], id, contentType, body);
  }

  @Get(['providers/documents', 'api/v1/providers/documents'])
  async getMyDocuments(@Request() req: any) {
    return this.documentsService.listMine(req.user.id);
  }

  @Get(['providers/documents/:id/download', 'api/v1/providers/documents/:id/download'])
  async getDocumentDownloadUrl(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) {
    return this.documentsService.getDownloadUrl(req.user.id, req.user.roles || [], id);
  }

  @Get(['admin/providers/documents', 'api/v1/admin/providers/documents'])
  @Roles('admin', 'operations')
  async getAllDocuments(@Query('status') status?: string) {
    return this.documentsService.listAll(status);
  }

  @Post(['admin/providers/documents/:id/review', 'api/v1/admin/providers/documents/:id/review'])
  @Roles('admin', 'operations')
  async reviewDocument(
    @Param('id') id: string,
    @Body() dto: ReviewDocumentDto,
    @Request() req: any
  ) {
    return this.documentsService.review(req.user.id, req.user.roles || [], id, dto);
  }

  @Post(['admin/providers/documents/:id/rescan', 'api/v1/admin/providers/documents/:id/rescan'])
  @Roles('admin', 'operations')
  async rescanDocument(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) {
    return this.documentsService.rescan(req.user.id, req.user.roles || [], id);
  }

  // 4. OFFERS & CONCURRENCY-SAFE ATOMIC ACCEPTANCE

  @Post(['admin/jobs/:jobId/offers', 'api/v1/admin/jobs/:jobId/offers'])
  @Roles('admin', 'operations', 'dispatcher')
  async broadcastOffers(
    @Param('jobId') jobId: string,
    @Body() dto: CreateOfferDto,
    @Request() req: any
  ) {
    return this.providersService.broadcastOffers(req.user.id, jobId, dto);
  }

  @Get([
    'external-chauffeur/offers',
    'api/v1/external-chauffeur/offers',
    'partner-company/offers',
    'api/v1/partner-company/offers'
  ])
  async getMyOffers(@Request() req: any) {
    return this.providersService.getMyOffers(req.user.id);
  }

  @Post([
    'external-chauffeur/offers/:id/accept',
    'api/v1/external-chauffeur/offers/:id/accept',
    'partner-company/offers/:id/accept',
    'api/v1/partner-company/offers/:id/accept'
  ])
  async acceptOffer(@Param('id') id: string, @Request() req: any) {
    return this.providersService.acceptOffer(req.user.id, id);
  }

  @Post([
    'external-chauffeur/offers/:id/decline',
    'api/v1/external-chauffeur/offers/:id/decline',
    'partner-company/offers/:id/decline',
    'api/v1/partner-company/offers/:id/decline'
  ])
  async declineOffer(
    @Param('id') id: string,
    @Body() dto: DeclineOfferDto,
    @Request() req: any
  ) {
    return this.providersService.declineOffer(req.user.id, id, dto);
  }

  // 5. JOBS & RESOURCE ALLOCATION

  @Get([
    'external-chauffeur/jobs',
    'api/v1/external-chauffeur/jobs',
    'partner-company/jobs',
    'api/v1/partner-company/jobs'
  ])
  async getExternalJobs(@Request() req: any) {
    return this.providersService.getExternalJobs(req.user.id);
  }

  @Post(['partner-company/jobs/:jobId/allocate', 'api/v1/partner-company/jobs/:jobId/allocate'])
  async allocateCompanyResources(
    @Param('jobId') jobId: string,
    @Body() dto: AllocateResourcesDto,
    @Request() req: any
  ) {
    return this.providersService.allocateCompanyResources(req.user.id, jobId, dto);
  }

  @Post(['partner-company/jobs/:jobId/substitute', 'api/v1/partner-company/jobs/:jobId/substitute'])
  async substituteCompanyResources(
    @Param('jobId') jobId: string,
    @Body() dto: SubstituteResourcesDto,
    @Request() req: any
  ) {
    return this.providersService.substituteCompanyResources(req.user.id, jobId, dto);
  }

  @Get(['partner-company/chauffeurs', 'api/v1/partner-company/chauffeurs'])
  async getCompanyChauffeurs(@Request() req: any) {
    return this.providersService.getCompanyChauffeurs(req.user.id);
  }

  @Post(['partner-company/chauffeurs/:chauffeurId/link', 'api/v1/partner-company/chauffeurs/:chauffeurId/link'])
  async linkCompanyChauffeur(
    @Param('chauffeurId', new ParseUUIDPipe()) chauffeurId: string,
    @Request() req: any
  ) {
    return this.providersService.linkCompanyChauffeur(req.user.id, chauffeurId);
  }

  @Get(['partner-company/vehicles', 'api/v1/partner-company/vehicles'])
  async getCompanyVehicles(@Request() req: any) {
    return this.providersService.getCompanyVehicles(req.user.id);
  }

  @Post(['partner-company/vehicles/:vehicleId/link', 'api/v1/partner-company/vehicles/:vehicleId/link'])
  async linkCompanyVehicle(
    @Param('vehicleId', new ParseUUIDPipe()) vehicleId: string,
    @Request() req: any
  ) {
    return this.providersService.linkCompanyVehicle(req.user.id, vehicleId);
  }

  @Get(['admin/providers/resource-links', 'api/v1/admin/providers/resource-links'])
  @Roles('admin', 'operations')
  async listResourceLinks(@Query('status') status?: string) {
    return this.providersService.listResourceLinks(status || 'pending_compliance');
  }

  @Post(['admin/providers/resource-links/:id/:decision', 'api/v1/admin/providers/resource-links/:id/:decision'])
  @Roles('admin', 'operations')
  async reviewResourceLink(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('decision') decision: string,
    @Body() body: { reason?: string },
    @Request() req: any
  ) {
    if (decision !== 'approve' && decision !== 'suspend' && decision !== 'reject') throw new BadRequestException('Decision must be approve, reject or suspend');
    return this.providersService.reviewResourceLink(id, decision, req.user.id, body?.reason);
  }

  // 6. INVOICES, EARNINGS & SETTLEMENTS

  @Post([
    'external-chauffeur/invoices',
    'api/v1/external-chauffeur/invoices',
    'partner-company/invoices',
    'api/v1/partner-company/invoices'
  ])
  async submitInvoice(@Body() dto: SubmitInvoiceDto, @Request() req: any) {
    return this.providersService.submitInvoice(req.user.id, dto);
  }

  @Get([
    'external-chauffeur/invoices',
    'api/v1/external-chauffeur/invoices',
    'partner-company/invoices',
    'api/v1/partner-company/invoices'
  ])
  async getMyInvoices(@Request() req: any) {
    return this.providersService.getMyInvoices(req.user.id);
  }

  @Get([
    'external-chauffeur/earnings',
    'api/v1/external-chauffeur/earnings',
    'partner-company/earnings',
    'api/v1/partner-company/earnings'
  ])
  async getMyEarnings(@Request() req: any) {
    return this.providersService.getMyEarnings(req.user.id);
  }

  @Get(['admin/finance/payables', 'api/v1/admin/finance/payables'])
  @Roles('admin', 'finance')
  async getAllPayables() {
    return this.providersService.getAllPayables();
  }

  @Post(['admin/finance/payables/:id/review', 'api/v1/admin/finance/payables/:id/review'])
  @Roles('admin', 'finance')
  async reviewPayable(
    @Param('id') id: string,
    @Body() dto: ReviewPayableDto,
    @Request() req: any
  ) {
    return this.providersService.reviewPayable(req.user.id, id, dto);
  }

  @Post(['admin/finance/settlements', 'api/v1/admin/finance/settlements'])
  @Roles('admin', 'finance')
  async recordSettlementBatch(@Body() dto: RecordSettlementDto, @Request() req: any) {
    return this.providersService.recordSettlementBatch(req.user.id, dto);
  }

  @Post(['providers/bank-details', 'api/v1/providers/bank-details'])
  async updateBankDetails(@Body() dto: UpdateBankDetailsDto, @Request() req: any) {
    return this.providersService.updateBankDetails(req.user.id, dto);
  }
}
