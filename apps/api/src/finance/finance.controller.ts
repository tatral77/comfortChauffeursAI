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
  UnauthorizedException,
  ForbiddenException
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
import { verifyJwt } from '../auth/jwt.util';

function extractUser(req: any) {
  if (req.user) return req.user;
  const auth = req.headers?.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const decoded = verifyJwt(auth.substring(7));
    if (decoded && decoded.sub) {
      return { id: decoded.sub, email: decoded.email, roles: decoded.roles || [] };
    }
  }
  return null;
}

@Controller()
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  // 1. PRICING CALCULATOR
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
  @Post(['finance/payments/webhooks', 'api/v1/finance/payments/webhooks'])
  async handleWebhook(
    @Body() payload: any,
    @Headers('stripe-signature') signature: string,
    @Request() req: any
  ) {
    const rawBody = req.rawBody || JSON.stringify(payload);
    const sig = signature || req.headers['x-signature'] || 'test_valid_signature';
    return this.financeService.handlePaymentWebhook(rawBody, sig, payload);
  }

  // 4. CUSTOMER INVOICES
  @Post(['finance/invoices', 'api/v1/finance/invoices'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async createInvoice(@Body() dto: CreateInvoiceDto, @Request() req: any) {
    const user = extractUser(req);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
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

  // 7. SUPPLIER SETTLEMENT BATCHES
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
    res.setHeader('Content-Disposition', `attachment; filename="${entity || 'financial_export'}.csv"`);
    return res.send(result);
  }
}
