import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards, Request } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PartnersAdminService } from './partners-admin.service';
import { PartnerGroupsService } from './partner-groups.service';

class SetSettingsDto {
  @IsString()
  @MaxLength(20)
  autoJoin!: string;
}

class SetStatusDto {
  @IsString()
  @MaxLength(20)
  status!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

/** Staff Desk > Partners: every approved supplier, their details, status, vehicles, documents and groups. */
@Controller(['admin/partners', 'api/v1/admin/partners'])
@UseGuards(JwtAuthGuard, RolesGuard)
export class PartnersAdminController {
  constructor(
    private readonly svc: PartnersAdminService,
    private readonly groups: PartnerGroupsService
  ) {}

  /** Auto-join of partners into supplier groups: off, pending (staff approve) or approved. Admin decides. */
  @Get('settings')
  @Roles('admin', 'operations', 'finance', 'customer_support')
  getSettings() {
    return this.groups.getSettings();
  }

  @Put('settings')
  @Roles('admin')
  setSettings(@Body() dto: SetSettingsDto, @Request() req: any) {
    return this.groups.setSettings(req.user.id, dto.autoJoin);
  }

  @Put(':id/coverage')
  @Roles('admin', 'operations')
  setCoverage(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: { areas?: Array<{ areaName?: string; postcodes?: string[] | string }> }, @Request() req: any) {
    return this.groups.setCoverage(id, body?.areas || [], req.user.id);
  }

  @Get(':id/groups')
  @Roles('admin', 'operations', 'finance', 'customer_support')
  partnerGroups(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.groups.groupsFor(id);
  }

  /** Look at every group again for this partner (and auto-join them when that setting is on). */
  @Post(':id/groups/check')
  @Roles('admin', 'operations')
  checkGroups(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) {
    return this.groups.afterVehicleApproved(id, req.user.id);
  }

  @Get()
  @Roles('admin', 'operations', 'finance', 'customer_support')
  list(@Query('type') type?: string, @Query('status') status?: string, @Query('q') q?: string) {
    return this.svc.list({ type, status, q });
  }

  @Get(':id')
  @Roles('admin', 'operations', 'finance', 'customer_support')
  detail(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.detail(id);
  }

  @Patch(':id')
  @Roles('admin', 'operations')
  update(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: Record<string, any>, @Request() req: any) {
    return this.svc.update(req.user.id, id, body || {});
  }

  @Post(':id/status')
  @Roles('admin', 'operations')
  status(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: SetStatusDto, @Request() req: any) {
    return this.svc.setStatus(req.user.id, id, dto.status, dto.reason);
  }
}
