import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PartnerVehiclesService, VehicleInput } from './partner-vehicles.service';

/** A partner's own vehicles (freelance chauffeur or company coordinator). Always limited to their own provider. */
@Controller(['supplier/vehicles', 'api/v1/supplier/vehicles'])
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('external_chauffeur', 'partner_company_coordinator')
export class PartnerVehiclesController {
  constructor(private readonly svc: PartnerVehiclesService) {}

  @Get('meta')
  meta(@Request() req: any) { return this.svc.meta(req.user.id); }

  @Get()
  list(@Request() req: any) { return this.svc.list(req.user.id); }

  @Post()
  create(@Body() body: VehicleInput, @Request() req: any) { return this.svc.create(req.user.id, body || {}); }

  @Put(':id')
  update(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: VehicleInput, @Request() req: any) { return this.svc.update(req.user.id, id, body || {}); }

  @Delete(':id')
  retire(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) { return this.svc.retire(req.user.id, id); }
}
