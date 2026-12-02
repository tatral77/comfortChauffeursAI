import { Controller, Get, Post, Param, Body, Query, UseGuards, Request, NotFoundException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsInt, Min, IsOptional, IsString, MaxLength, IsISO8601, IsIn, IsArray, ValidateNested, Matches, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Public } from '../auth/public.decorator';
import { ParseIdPipe, ID_PATTERN } from '../vehicles/id.pipe';
import { PaymentLinksService } from './payment-links.service';
import { RefundsService } from './refunds.service';
import { FinanceService } from './finance.service';

const IDM = { message: 'must be an id' };

class CreateLinkDto {
  @Matches(ID_PATTERN, IDM) booking_id!: string;
  @IsOptional() @IsInt() @Min(1) amount_pence?: number;
  @IsOptional() @IsInt() @Min(1) @Max(720) expires_in_hours?: number;
  @IsOptional() @IsString() @MaxLength(100) idempotency_key?: string;
}
class ReasonDto { @IsOptional() @IsString() @MaxLength(500) reason?: string; }
class CashDto {
  @Matches(ID_PATTERN, IDM) booking_id!: string;
  @IsInt() @Min(1) amount_pence!: number;
  @IsOptional() @IsISO8601() received_on?: string;
  @IsOptional() @IsString() @MaxLength(120) receipt_reference?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsOptional() @IsString() @MaxLength(100) idempotency_key?: string;
}
class BankedDto {
  @IsString() @MaxLength(120) bank_reference!: string;
  @IsOptional() @IsISO8601() banked_on?: string;
}
class ProviderRecord {
  @IsString() @MaxLength(120) external_reference!: string;
  @IsInt() @Min(0) amount_pence!: number;
  @IsString() @MaxLength(30) status!: string;
  @IsOptional() @IsIn(['payment', 'refund']) type?: string;
}
class ReconcileDto {
  @IsOptional() @IsString() @MaxLength(30) provider?: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => ProviderRecord) records!: ProviderRecord[];
}
class RefundDto {
  @Matches(ID_PATTERN, IDM) booking_id!: string;
  @IsOptional() @Matches(ID_PATTERN, IDM) job_id?: string;
  @IsOptional() @Matches(ID_PATTERN, IDM) transaction_id?: string;
  @IsOptional() @Matches(ID_PATTERN, IDM) collection_id?: string;
  @IsInt() @Min(1) amount_pence!: number;
  @IsString() @MaxLength(500) reason!: string;
  @IsOptional() @IsIn(['supplier_return', 'company_funded']) method?: string;
  @IsOptional() @IsString() @MaxLength(300) evidence_reference?: string;
  @IsOptional() @IsIn(['undecided', 'none', 'partial', 'full']) supplier_liability?: string;
  @IsOptional() @IsInt() @Min(1) supplier_liability_pence?: number;
  @IsOptional() @IsString() @MaxLength(500) liability_reason?: string;
  @IsOptional() @IsString() @MaxLength(100) idempotency_key?: string;
}
class EvidenceDto { @IsString() @MaxLength(300) evidence_reference!: string; }
class LiabilityDto {
  @IsIn(['none', 'partial', 'full']) supplier_liability!: string;
  @IsOptional() @IsInt() @Min(1) supplier_liability_pence?: number;
  @IsOptional() @IsString() @MaxLength(500) liability_reason?: string;
}
class CreditNoteDto { @IsOptional() @Matches(ID_PATTERN, IDM) invoice_id?: string; }

/** Hosted payment links, cash, reconciliation and the refund workflow. */
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class PaymentsController {
  constructor(
    private readonly links: PaymentLinksService,
    private readonly refunds: RefundsService,
    private readonly finance: FinanceService
  ) {}

  // ---- public hosted page: the unguessable token is the credential -----------------------------------

  @Public()
  @Get(['pay/links/:token', 'api/v1/pay/links/:token'])
  view(@Param('token') token: string) { return this.links.publicView(token); }

  @Public()
  @Post(['pay/links/:token/session', 'api/v1/pay/links/:token/session'])
  session(@Param('token') token: string) { return this.links.publicSession(token); }

  /** The customer's choice of how to pay (card, emailed link, cash, later), from the booking confirmation. Marks nothing paid. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(['pay/links/:token/choose', 'api/v1/pay/links/:token/choose'])
  choose(@Param('token') token: string, @Body() body: { choice?: string }) { return this.links.choose(token, String(body?.choice || '')); }

  /**
   * SANDBOX ONLY: stands in for the provider's server-to-server webhook so the hosted page can be completed without a real
   * provider. It builds the event from our own link row and goes through exactly the same handler as a real webhook.
   */
  @Public()
  @Post(['pay/links/:token/sandbox-complete', 'api/v1/pay/links/:token/sandbox-complete'])
  async sandboxComplete(@Param('token') token: string) {
    if (process.env.NODE_ENV === 'production' || this.links.provider !== 'sandbox') throw new NotFoundException('Not found');
    const s = await this.links.publicSession(token);
    const payload = { id: `evt_sandbox_link_${s.externalReference}`, type: 'payment_intent.succeeded', created: Math.floor(Date.now() / 1000), data: { object: { id: s.externalReference, amount: s.amountPence, currency: 'gbp', status: 'succeeded' } } };
    const link = await this.links.linkFor(s.externalReference as string);
    const result = link?.purpose === 'supplier_remittance' ? { received: true } : await this.finance.processPaymentEvent(payload);
    await this.links.afterEvent(payload);
    return { ...result, note: 'Sandbox only. A real provider confirms by a signed webhook.' };
  }

  // ---- staff: links ----------------------------------------------------------------------------------

  @Post(['admin/payments/links', 'api/v1/admin/payments/links'])
  @Roles('admin', 'finance', 'operations', 'customer_support')
  createLink(@Body() dto: CreateLinkDto, @Request() req: any) { return this.links.createCustomerLink(req.user.id, dto); }

  @Get(['admin/payments/links', 'api/v1/admin/payments/links'])
  @Roles('admin', 'finance', 'operations', 'customer_support')
  listLinks(@Query('booking_id') bookingId?: string) { return this.links.list(bookingId); }

  @Post(['admin/payments/links/:id/cancel', 'api/v1/admin/payments/links/:id/cancel'])
  @Roles('admin', 'finance')
  cancelLink(@Param('id', ParseIdPipe) id: string, @Body() dto: ReasonDto, @Request() req: any) { return this.links.cancel(req.user.id, id, dto.reason || ''); }

  @Post(['admin/finance/settlements/:id/payment-link', 'api/v1/admin/finance/settlements/:id/payment-link'])
  @Roles('admin', 'finance')
  remittanceLink(@Param('id', ParseIdPipe) id: string, @Request() req: any) { return this.links.createRemittanceLink(req.user.id, id); }

  // ---- staff: cash, reconciliation, exceptions ---------------------------------------------------

  @Post(['admin/payments/cash', 'api/v1/admin/payments/cash'])
  @Roles('admin', 'finance')
  cash(@Body() dto: CashDto, @Request() req: any) { return this.links.recordCash(req.user.id, dto); }

  @Get(['admin/payments/cash', 'api/v1/admin/payments/cash'])
  @Roles('admin', 'finance')
  cashList(@Query('status') status?: string) { return this.links.listCash(status); }

  @Post(['admin/payments/cash/:id/banked', 'api/v1/admin/payments/cash/:id/banked'])
  @Roles('admin', 'finance')
  banked(@Param('id', ParseIdPipe) id: string, @Body() dto: BankedDto, @Request() req: any) { return this.links.markBanked(req.user.id, id, dto); }

  @Post(['admin/payments/reconcile', 'api/v1/admin/payments/reconcile'])
  @Roles('admin', 'finance')
  reconcile(@Body() dto: ReconcileDto, @Request() req: any) { return this.links.reconcile(req.user.id, dto); }

  @Get(['admin/payments/reconciliations', 'api/v1/admin/payments/reconciliations'])
  @Roles('admin', 'finance')
  reconciliations() { return this.links.listReconciliations(); }

  @Get(['admin/payments/exceptions', 'api/v1/admin/payments/exceptions'])
  @Roles('admin', 'finance')
  exceptions() { return this.links.exceptions(); }

  @Get(['admin/bookings/:bookingId/payments', 'api/v1/admin/bookings/:bookingId/payments'])
  @Roles('admin', 'finance', 'operations', 'customer_support')
  async bookingPayments(@Param('bookingId', ParseIdPipe) bookingId: string) {
    return { ...(await this.refunds.sourcesForBooking(bookingId)), outstanding: await this.links.outstanding((this.links as any).db, bookingId) };
  }

  // ---- staff: refunds ----------------------------------------------------------------------------------

  @Post(['admin/refunds', 'api/v1/admin/refunds'])
  @Roles('admin', 'finance', 'operations')
  createRefund(@Body() dto: RefundDto, @Request() req: any) { return this.refunds.create(req.user, dto as any); }

  @Get(['admin/refunds', 'api/v1/admin/refunds'])
  @Roles('admin', 'finance', 'operations')
  listRefunds(@Query('status') status?: string) { return this.refunds.list(status); }

  @Get(['admin/refunds/settings', 'api/v1/admin/refunds/settings'])
  @Roles('admin', 'finance', 'operations')
  refundSettings() { return this.refunds.settings(); }

  @Post(['admin/refunds/:id/approve', 'api/v1/admin/refunds/:id/approve'])
  @Roles('admin', 'finance')
  approve(@Param('id', ParseIdPipe) id: string, @Request() req: any) { return this.refunds.approve(req.user, id); }

  @Post(['admin/refunds/:id/reject', 'api/v1/admin/refunds/:id/reject'])
  @Roles('admin', 'finance')
  reject(@Param('id', ParseIdPipe) id: string, @Body() dto: ReasonDto, @Request() req: any) { return this.refunds.reject(req.user, id, dto.reason || ''); }

  @Post(['admin/refunds/:id/confirm-return', 'api/v1/admin/refunds/:id/confirm-return'])
  @Roles('admin', 'finance')
  confirm(@Param('id', ParseIdPipe) id: string, @Body() dto: EvidenceDto, @Request() req: any) { return this.refunds.confirmReturn(req.user, id, dto.evidence_reference); }

  @Post(['admin/refunds/:id/supplier-share', 'api/v1/admin/refunds/:id/supplier-share'])
  @Roles('admin', 'finance')
  share(@Param('id', ParseIdPipe) id: string, @Body() dto: LiabilityDto, @Request() req: any) { return this.refunds.setLiability(req.user, id, dto as any); }

  @Post(['admin/refunds/:id/credit-note', 'api/v1/admin/refunds/:id/credit-note'])
  @Roles('admin', 'finance')
  creditNote(@Param('id', ParseIdPipe) id: string, @Body() dto: CreditNoteDto, @Request() req: any) { return this.refunds.issueCreditNote(req.user, id, dto.invoice_id); }

  // ---- customer ------------------------------------------------------------------------------------

  @Get(['customer/bookings/:reference/payments', 'api/v1/customer/bookings/:reference/payments'])
  customerPayments(@Param('reference') reference: string, @Request() req: any) { return this.refunds.customerPayments(reference, req.user.id); }
}
