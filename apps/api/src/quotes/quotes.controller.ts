import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards
} from '@nestjs/common';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsNumber
} from 'class-validator';
import { QuotesService } from './quotes.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles, CurrentUser } from '../auth/roles.decorator';
import {
  QuoteVersionDto,
  UserProfile
} from '@comfort-chauffeurs/contracts';

class QuoteDraftInputDto {
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsArray()
  lines: any[];

  @IsOptional()
  @IsArray()
  inclusions?: string[];

  @IsOptional()
  @IsArray()
  exclusions?: string[];

  @IsOptional()
  @IsString()
  termsAndConditions?: string;

  @IsOptional()
  @IsNumber()
  expiresInHours?: number;

  @IsOptional()
  @IsNumber()
  vatPence?: number;

  @IsOptional()
  @IsNumber()
  discountPence?: number;
}

class DeclineQuoteInputDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class QuotesController {
  constructor(private readonly quotesService: QuotesService) {}

  // Admin / Operations
  @Post(['quotes/draft', 'api/v1/admin/quotes/draft', 'admin/quotes/draft'])
  @Roles('admin', 'operations')
  async createDraft(
    @Body() dto: QuoteDraftInputDto,
    @CurrentUser() user: UserProfile
  ): Promise<QuoteVersionDto> {
    return this.quotesService.createDraftQuote(dto as any, user);
  }

  /** Only a draft can be removed; an issued quotation is part of the customer's record. */
  @Delete(['quotes/:id', 'api/v1/admin/quotes/:id', 'admin/quotes/:id'])
  @Roles('admin', 'operations')
  async deleteDraft(
    @Param('id') id: string,
    @CurrentUser() user: UserProfile
  ): Promise<{ success: boolean }> {
    return this.quotesService.deleteDraftQuote(id, user);
  }

  @Post(['quotes/:id/issue', 'api/v1/admin/quotes/:id/issue', 'admin/quotes/:id/issue'])
  @Roles('admin', 'operations')
  async issueQuote(
    @Param('id') id: string,
    @CurrentUser() user: UserProfile
  ): Promise<QuoteVersionDto> {
    return this.quotesService.issueQuote(id, user);
  }

  @Post(['quotes/:id/send-email', 'api/v1/admin/quotes/:id/send-email', 'admin/quotes/:id/send-email'])
  @Roles('admin', 'operations', 'finance')
  async sendQuoteEmail(
    @Param('id') id: string,
    @CurrentUser() user: UserProfile
  ): Promise<{ success: boolean; message: string }> {
    return this.quotesService.sendQuoteEmail(id, user);
  }

  @Get(['admin/bookings/:id/quotes', 'api/v1/admin/bookings/:id/quotes'])
  @Roles('admin', 'operations', 'customer_support', 'finance')
  async getAdminQuotes(
    @Param('id') id: string,
    @CurrentUser() user: UserProfile
  ): Promise<QuoteVersionDto[]> {
    return this.quotesService.getQuotesForBooking(id, user);
  }

  /** The airport services offered at the booking's airport, for adding to a quotation (staff only). */
  @Get(['admin/bookings/:id/airport-services', 'api/v1/admin/bookings/:id/airport-services'])
  @Roles('admin', 'operations')
  async airportServices(@Param('id') id: string) {
    return this.quotesService.airportServicesForBooking(id);
  }

  // Customer & Portal
  @Get(['quotes/:id', 'customer/quotes/:id', 'api/v1/customer/quotes/:id'])
  async getQuoteById(
    @Param('id') id: string,
    @CurrentUser() user: UserProfile
  ): Promise<QuoteVersionDto> {
    return this.quotesService.getQuoteById(id, user);
  }

  @Post(['quotes/:id/accept', 'customer/quotes/:id/accept', 'api/v1/customer/quotes/:id/accept'])
  async acceptQuote(
    @Param('id') id: string,
    @CurrentUser() user: UserProfile
  ): Promise<QuoteVersionDto> {
    return this.quotesService.acceptQuote(id, user);
  }

  @Post(['quotes/:id/decline', 'customer/quotes/:id/decline', 'api/v1/customer/quotes/:id/decline'])
  async declineQuote(
    @Param('id') id: string,
    @Body() body: DeclineQuoteInputDto,
    @CurrentUser() user: UserProfile
  ): Promise<QuoteVersionDto> {
    return this.quotesService.declineQuote(id, user, body?.reason);
  }
}
