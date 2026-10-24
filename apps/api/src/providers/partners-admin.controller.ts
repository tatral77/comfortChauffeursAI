import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards, Request } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PartnersAdminService } from './partners-admin.service';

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
  constructor(private readonly svc: PartnersAdminService) {}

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
