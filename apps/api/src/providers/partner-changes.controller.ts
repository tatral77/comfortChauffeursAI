import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, Request, UseGuards } from '@nestjs/common';
import { IsArray, IsIn, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PartnerChangesService } from './partner-changes.service';

class SubmitChangeDto {
  @IsObject()
  changes!: Record<string, any>;

  @IsString()
  @MaxLength(1000)
  reason!: string;

  @IsArray()
  @IsString({ each: true })
  documentIds!: string[];
}

class DecideChangeDto {
  @IsIn(['approve', 'reject'])
  action!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

/** A partner asking to change their approved details, with proof attached. */
@Controller(['supplier/changes', 'api/v1/supplier/changes'])
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('external_chauffeur', 'partner_company_coordinator')
export class PartnerChangesController {
  constructor(private readonly svc: PartnerChangesService) {}

  @Get()
  mine(@Request() req: any) { return this.svc.mine(req.user.id); }

  @Post()
  submit(@Body() dto: SubmitChangeDto, @Request() req: any) { return this.svc.submit(req.user.id, dto); }

  @Delete(':id')
  withdraw(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) { return this.svc.withdraw(req.user.id, id); }
}

/** Staff review of those requests. */
@Controller(['admin/partner-changes', 'api/v1/admin/partner-changes'])
@UseGuards(JwtAuthGuard, RolesGuard)
export class PartnerChangesAdminController {
  constructor(private readonly svc: PartnerChangesService) {}

  @Get()
  @Roles('admin', 'operations', 'finance', 'customer_support')
  list(@Query('status') status?: string, @Query('providerId') providerId?: string) { return this.svc.list(status, providerId); }

  @Post(':id/decision')
  @Roles('admin', 'operations')
  decide(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: DecideChangeDto, @Request() req: any) {
    return this.svc.decide(req.user.id, id, dto.action, dto.note);
  }
}
