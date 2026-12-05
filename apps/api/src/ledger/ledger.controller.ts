import { Controller, Get, Post, Put, Param, Body, Query, UseGuards, Request } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseIdPipe } from '../vehicles/id.pipe';
import { LedgerService } from './ledger.service';
import { SupplierAccountsService } from './supplier-accounts.service';
import {
  DeclareCollectionDto, NoteDto, OpeningBalanceDto, AdjustmentDto, SettlementDto, CompleteSettlementDto, OffsetTermsDto, HoldDto, SupplierAccountSettingsDto
} from './dto/ledger.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class LedgerController {
  constructor(private readonly ledger: LedgerService, private readonly accounts: SupplierAccountsService) {}

  // ---- supplier side (job access is checked in the service) ------------------------------------------

  @Get(['collections/jobs/:jobId', 'api/v1/collections/jobs/:jobId'])
  collectionInfo(@Param('jobId', ParseIdPipe) jobId: string, @Request() req: any) { return this.accounts.collectionInfo(req.user.id, jobId); }

  @Post(['collections/jobs/:jobId', 'api/v1/collections/jobs/:jobId'])
  declare(@Param('jobId', ParseIdPipe) jobId: string, @Body() dto: DeclareCollectionDto, @Request() req: any) { return this.accounts.declare(req.user.id, jobId, dto); }

  @Get(['supplier/balance', 'api/v1/supplier/balance'])
  myBalance(@Request() req: any) { return this.accounts.myChauffeurBalance(req.user.id); }

  @Get(['admin/finance/suppliers/:id/balance', 'api/v1/admin/finance/suppliers/:id/balance'])
  @Roles('admin', 'finance')
  balance(@Param('id', ParseIdPipe) id: string) { return this.accounts.chauffeurBalance(id); }

  @Get(['supplier/account', 'api/v1/supplier/account'])
  myAccount(@Request() req: any) { return this.accounts.myAccount(req.user.id); }

  // ---- finance: accounts -----------------------------------------------------------------------------

  @Get(['admin/finance/suppliers', 'api/v1/admin/finance/suppliers'])
  @Roles('admin', 'finance')
  suppliers() { return this.ledger.listSuppliers(); }

  @Get(['admin/finance/suppliers/:id/account', 'api/v1/admin/finance/suppliers/:id/account'])
  @Roles('admin', 'finance')
  account(@Param('id', ParseIdPipe) id: string) { return this.ledger.accountSummary(id); }

  @Get(['admin/finance/suppliers/:id/statement', 'api/v1/admin/finance/suppliers/:id/statement'])
  @Roles('admin', 'finance')
  statement(@Param('id', ParseIdPipe) id: string, @Query('from') from?: string, @Query('to') to?: string) { return this.ledger.statement(id, { from, to }); }

  @Post(['admin/finance/suppliers/:id/opening-balance', 'api/v1/admin/finance/suppliers/:id/opening-balance'])
  @Roles('admin')
  opening(@Param('id', ParseIdPipe) id: string, @Body() dto: OpeningBalanceDto, @Request() req: any) {
    return this.ledger.openingBalance(id, dto.direction as any, dto.amount_pence, dto.as_of, dto.reason, req.user.id);
  }

  @Post(['admin/finance/suppliers/:id/adjustments', 'api/v1/admin/finance/suppliers/:id/adjustments'])
  @Roles('admin', 'finance')
  adjust(@Param('id', ParseIdPipe) id: string, @Body() dto: AdjustmentDto, @Request() req: any) {
    return this.ledger.adjustment(id, dto.effect as any, dto.amount_pence, dto.reason, req.user.id, { bookingId: dto.booking_id, key: dto.idempotency_key });
  }

  @Post(['admin/finance/journal/:entryId/reverse', 'api/v1/admin/finance/journal/:entryId/reverse'])
  @Roles('admin', 'finance')
  reverse(@Param('entryId', ParseIdPipe) entryId: string, @Body() dto: NoteDto, @Request() req: any) { return this.ledger.reverse(entryId, dto.reason || '', req.user.id); }

  @Post(['admin/finance/jobs/:jobId/recognise-earnings', 'api/v1/admin/finance/jobs/:jobId/recognise-earnings'])
  @Roles('admin', 'finance')
  recognise(@Param('jobId', ParseIdPipe) jobId: string, @Request() req: any) { return this.ledger.recogniseJob(jobId, req.user.id); }

  // ---- finance: collections --------------------------------------------------------------------------

  @Get(['admin/finance/collections', 'api/v1/admin/finance/collections'])
  @Roles('admin', 'finance')
  collections(@Query('status') status?: string, @Query('provider_id') providerId?: string) { return this.accounts.listDeclarations(status, providerId); }

  @Post(['admin/finance/collections/:id/verify', 'api/v1/admin/finance/collections/:id/verify'])
  @Roles('admin', 'finance')
  verify(@Param('id', ParseIdPipe) id: string, @Body() dto: NoteDto, @Request() req: any) { return this.accounts.verify(id, req.user.id, dto.note); }

  @Post(['admin/finance/collections/:id/reject', 'api/v1/admin/finance/collections/:id/reject'])
  @Roles('admin', 'finance')
  reject(@Param('id', ParseIdPipe) id: string, @Body() dto: NoteDto, @Request() req: any) { return this.accounts.reject(id, req.user.id, dto.reason || ''); }

  @Post(['admin/finance/collections/:id/dispute', 'api/v1/admin/finance/collections/:id/dispute'])
  @Roles('admin', 'finance')
  dispute(@Param('id', ParseIdPipe) id: string, @Body() dto: NoteDto, @Request() req: any) { return this.accounts.dispute(id, req.user.id, dto.reason || ''); }

  @Post(['admin/finance/collections/:id/reverse', 'api/v1/admin/finance/collections/:id/reverse'])
  @Roles('admin', 'finance')
  reverseCollection(@Param('id', ParseIdPipe) id: string, @Body() dto: NoteDto, @Request() req: any) { return this.accounts.reverseVerified(id, req.user.id, dto.reason || ''); }

  // ---- finance: settlements, terms, holds ----------------------------------------------------------

  @Get(['admin/finance/suppliers/:id/settlements', 'api/v1/admin/finance/suppliers/:id/settlements'])
  @Roles('admin', 'finance')
  settlements(@Param('id', ParseIdPipe) id: string) { return this.accounts.listSettlements(id); }

  @Post(['admin/finance/suppliers/:id/settlements', 'api/v1/admin/finance/suppliers/:id/settlements'])
  @Roles('admin', 'finance')
  createSettlement(@Param('id', ParseIdPipe) id: string, @Body() dto: SettlementDto, @Request() req: any) {
    return this.accounts.createSettlement(id, req.user.id, dto as any);
  }

  @Post(['admin/finance/settlements/:id/complete', 'api/v1/admin/finance/settlements/:id/complete'])
  @Roles('admin', 'finance')
  completeSettlement(@Param('id', ParseIdPipe) id: string, @Body() dto: CompleteSettlementDto, @Request() req: any) { return this.accounts.completeSettlement(id, req.user.id, dto); }

  @Post(['admin/finance/settlements/:id/cancel', 'api/v1/admin/finance/settlements/:id/cancel'])
  @Roles('admin', 'finance')
  cancelSettlement(@Param('id', ParseIdPipe) id: string, @Body() dto: NoteDto, @Request() req: any) { return this.accounts.cancelSettlement(id, req.user.id, dto.reason || ''); }

  @Put(['admin/finance/suppliers/:id/offset-terms', 'api/v1/admin/finance/suppliers/:id/offset-terms'])
  @Roles('admin')
  offsetTerms(@Param('id', ParseIdPipe) id: string, @Body() dto: OffsetTermsDto, @Request() req: any) { return this.accounts.setOffsetPermitted(id, dto.permitted, dto.reason, req.user.id); }

  @Post(['admin/finance/suppliers/:id/hold', 'api/v1/admin/finance/suppliers/:id/hold'])
  @Roles('admin', 'finance')
  hold(@Param('id', ParseIdPipe) id: string, @Body() dto: HoldDto, @Request() req: any) { return this.accounts.placeHold(id, 'manual', dto.reason, req.user.id); }

  @Post(['admin/finance/suppliers/:id/release-hold', 'api/v1/admin/finance/suppliers/:id/release-hold'])
  @Roles('admin', 'finance')
  release(@Param('id', ParseIdPipe) id: string, @Body() dto: HoldDto, @Request() req: any) { return this.accounts.releaseHold(id, dto.reason, req.user.id); }

  @Post(['admin/finance/supplier-accounts/review-holds', 'api/v1/admin/finance/supplier-accounts/review-holds'])
  @Roles('admin', 'finance')
  reviewHolds(@Request() req: any) { return this.accounts.reviewHolds(req.user.id); }

  @Get(['admin/finance/supplier-accounts/settings', 'api/v1/admin/finance/supplier-accounts/settings'])
  @Roles('admin', 'finance')
  getSettings() { return this.ledger.settings(); }

  @Put(['admin/finance/supplier-accounts/settings', 'api/v1/admin/finance/supplier-accounts/settings'])
  @Roles('admin')
  putSettings(@Body() dto: SupplierAccountSettingsDto, @Request() req: any) { return this.accounts.updateSettings(dto, req.user.id); }
}
