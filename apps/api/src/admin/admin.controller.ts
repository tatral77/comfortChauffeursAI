import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  Req
} from '@nestjs/common';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  /** Wipes every booking and every customer-only account. Admin only; typed confirmation required. */
  @Post('reset-data')
  @Roles('admin')
  async resetData(@Body() body: { confirm?: string }, @Req() req: any) {
    return this.adminService.resetBookingAndCustomerData(body?.confirm, req.user);
  }

  @Get('dashboard')
  @Roles('admin', 'operations', 'finance', 'customer_support')
  async getDashboard() {
    return this.adminService.getDashboardMetrics();
  }

  @Get('bookings')
  @Roles('admin', 'operations', 'customer_support')
  async getBookings(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ) {
    return this.adminService.getBookings({ status, search, limit: limit ? Number(limit) : undefined, offset: offset ? Number(offset) : undefined });
  }

  /** Booking counts by status (for the status tabs), optionally narrowed by the same search as the list. */
  @Get('booking-counts')
  @Roles('admin', 'operations', 'customer_support')
  async getBookingCounts(@Query('search') search?: string) {
    return this.adminService.getBookingCounts(search);
  }

  @Get('bookings/:id')
  @Roles('admin', 'operations', 'customer_support')
  async getBookingById(@Param('id') id: string) {
    return this.adminService.getBookingById(id);
  }

  @Patch('bookings/:id/notes')
  @Roles('admin', 'operations')
  async updateInternalNotes(
    @Param('id') id: string,
    @Body('internalNotes') internalNotes: string,
    @Req() req: any
  ) {
    return this.adminService.updateInternalNotes(id, internalNotes, req.user);
  }

  @Get('enquiries')
  @Roles('admin', 'operations', 'customer_support')
  async getEnquiries() {
    return this.adminService.getEnquiries();
  }

  @Post('enquiries/:id/resend')
  @Roles('admin', 'customer_support')
  async resendEnquiry(@Param('id') id: string, @Req() req: any) {
    return this.adminService.resendEnquiryOutbox(id, req.user);
  }

  @Get('quotes')
  @Roles('admin', 'operations', 'finance')
  async getQuotes(@Query('status') status?: string) {
    return this.adminService.getQuotes({ status });
  }

  @Get('customers')
  @Roles('admin', 'operations', 'customer_support')
  async getCustomers() {
    return this.adminService.getCustomers();
  }

  @Get('audit')
  @Roles('admin')
  async getAuditLogs(@Query('limit') limit?: string) {
    return this.adminService.getAuditLogs(limit ? parseInt(limit, 10) : 50);
  }

  @Get('settings')
  @Roles('admin', 'finance')
  async getSettings() {
    return this.adminService.getSettings();
  }

  /** What can be changed, with limits, defaults and current values (drives the Settings screen). */
  @Get('settings/definitions')
  @Roles('admin', 'finance')
  async getSettingDefinitions() {
    return this.adminService.settingDefinitions();
  }

  @Post('settings/:key')
  @Roles('admin')
  async updateSetting(
    @Param('key') key: string,
    @Body('value') value: any,
    @Req() req: any
  ) {
    return this.adminService.updateSetting(key, value, req.user);
  }
}
