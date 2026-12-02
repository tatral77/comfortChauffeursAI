import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  Request,
  Headers,
  Res,
  ValidationPipe,
  UsePipes,
  UseGuards,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException
} from '@nestjs/common';
import { Response } from 'express';
import { FinanceService } from './finance.service';
import {
  PricingCalculationDto,
  CreatePaymentIntentDto,
  CreateInvoiceDto,
  CreateCreditNoteDto,
  RequestRefundDto,
  CreateSettlementBatchDto,
  ExecutePayoutDto,
  FinancialExportQueryDto
} from './dto/finance.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Public } from '../auth/public.decorator';
import { CapabilitiesGuard, RequireCapability } from '../auth/capabilities.guard';

// Identity comes only from JwtAuthGuard (signature-verified token, roles loaded from the database).
function extractUser(req: any) {
  return req.user || null;
}

@Controller()
@UseGuards(JwtAuthGuard, CapabilitiesGuard)
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  // 1. PRICING CALCULATOR
  @Public()
  @Post(['finance/pricing/calculate', 'api/v1/finance/pricing/calculate'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true }))
  async calculatePricing(@Body() dto: PricingCalculationDto) {
    return this.financeService.calculatePricing(dto);
  }

  // 2. CUSTOMER PAYMENT INTENTS
  @Post(['finance/payments/intents', 'api/v1/finance/payments/intents'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async createPaymentIntent(@Body() dto: CreatePaymentIntentDto, @Request() req: any) {
    const user = extractUser(req);
    if (!user) {
      throw new UnauthorizedException('Authentication required to initiate payment.');
    }
    return this.financeService.createPaymentIntent(user, dto);
  }

  // 3. PAYMENT WEBHOOKS (Raw Signature Verification & Ingestion)
  @Public()
  @Post(['finance/payments/webhooks', 'api/v1/finance/payments/webhooks'])
  async handleWebhook(
    @Body() payload: any,
    @Headers('stripe-signature') signature: string,
    @Request() req: any
  ) {
    // The signature must be computed over the exact raw bytes; never fall back to re-serialised JSON.
    if (!req.rawBody) {
      throw new BadRequestException('Raw request body unavailable for signature verification.');
    }
    return this.financeService.handlePaymentWebhook(req.rawBody, signature, payload);
  }

  // 3b. SANDBOX CHECKOUT CONFIRMATION (disabled in production; see FinanceService.confirmSandboxPayment)
  @Post(['finance/payments/sandbox/confirm', 'api/v1/finance/payments/sandbox/confirm'])
  async confirmSandboxPayment(@Body() body: { externalReference?: string }, @Request() req: any) {
    const user = extractUser(req);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    if (!body?.externalReference || typeof body.externalReference !== 'string') {
      throw new BadRequestException('externalReference is required.');
    }
    return this.financeService.confirmSandboxPayment(user, body.externalReference);
  }

  // 4. CUSTOMER INVOICES
  @RequireCapability('finance:invoice')
  @Post(['finance/invoices', 'api/v1/finance/invoices'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async createInvoice(@Body() dto: CreateInvoiceDto, @Request() req: any) {
    const user = extractUser(req);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    if (!(user.roles || []).some((r: string) => ['admin', 'finance'].includes(r))) {
      throw new ForbiddenException('Access denied: Staff finance permission required to issue invoices.');
    }
    return this.financeService.createInvoice(user, dto);
  }

  @Get(['finance/invoices', 'api/v1/finance/invoices'])
  async getInvoices(@Query('bookingId') bookingId: string | undefined, @Request() req: any) {
    const user = extractUser(req);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    return this.financeService.getCustomerInvoices(user, bookingId);
  }

  // 5. CREDIT NOTES
  @RequireCapability('finance:credit_note')
  @Post(['finance/credit-notes', 'api/v1/finance/credit-notes'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async createCreditNote(@Body() dto: CreateCreditNoteDto, @Request() req: any) {
    const user = extractUser(req);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    const roles: string[] = user.roles || [];
    if (!roles.some((r) => ['admin', 'finance'].includes(r))) {
      throw new ForbiddenException('Access denied: Staff finance permission required.');
    }
    return this.financeService.createCreditNote(user, dto);
  }

  // 6. REFUNDS
  @Post(['finance/refunds', 'api/v1/finance/refunds'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async requestRefund(@Body() dto: RequestRefundDto, @Request() req: any) {
    const user = extractUser(req);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    return this.financeService.requestRefund(user, dto);
  }

  @RequireCapability('finance:refund')
  @Post(['finance/refunds/:id/approve', 'api/v1/finance/refunds/:id/approve'])
  async approveRefund(@Param('id') id: string, @Request() req: any) {
    const user = extractUser(req);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    if (!(user.roles || []).some((r: string) => ['admin', 'finance'].includes(r))) {
      throw new ForbiddenException('Access denied: Finance permission required to approve refunds.');
    }
    return this.financeService.approveRefund(user, id);
  }

  // 7. SUPPLIER SETTLEMENT BATCHES
  @RequireCapability('finance:settlement')
  @Post(['finance/settlements/batches', 'api/v1/finance/settlements/batches'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async createSettlementBatch(@Body() dto: CreateSettlementBatchDto, @Request() req: any) {
    const user = extractUser(req);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    const roles: string[] = user.roles || [];
    if (!roles.some((r) => ['admin', 'finance'].includes(r))) {
      throw new ForbiddenException('Access denied: Finance permission required to create settlement batch.');
    }
    return this.financeService.createSettlementBatch(user, dto);
  }

  @RequireCapability('finance:payout')
  @Post(['finance/settlements/batches/:id/payout', 'api/v1/finance/settlements/batches/:id/payout'])
  async executePayoutBatch(
    @Param('id') batchId: string,
    @Body() dto: Partial<ExecutePayoutDto>,
    @Request() req: any
  ) {
    const user = extractUser(req);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    const roles: string[] = user.roles || [];
    if (!roles.some((r) => ['admin', 'finance'].includes(r))) {
      throw new ForbiddenException('Access denied: Finance permission required to execute payout.');
    }
    return this.financeService.executePayoutBatch(user, { batchId, ...dto });
  }

  // 8. FINANCIAL REPORTS SUMMARY
  @Get(['finance/reports/summary', 'api/v1/finance/reports/summary'])
  async getReportsSummary(@Request() req: any) {
    const user = extractUser(req);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    return this.financeService.getFinancialReportsSummary(user);
  }

  // 9. SPREADSHEET FORMULA-SAFE CSV EXPORT
  @RequireCapability('finance:export')
  @Get(['finance/export', 'api/v1/finance/export'])
  async exportData(
    @Query('entity') entity: 'invoices' | 'payments' | 'settlements' | 'payables',
    @Query('format') format: 'csv' | 'json',
    @Request() req: any,
    @Res() res: Response
  ) {
    const user = extractUser(req);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    const result = await this.financeService.exportFinancialData(user, {
      entity: entity || 'invoices',
      format: format || 'csv'
    });

    if (format === 'json') {
      return res.json(result);
    }

    res.setHeader('Content-Type', 'text/csv');
    const safeName = ['invoices', 'payments', 'settlements', 'payables'].includes(entity) ? entity : 'financial_export';
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.csv"`);
    return res.send(result);
  }
}
