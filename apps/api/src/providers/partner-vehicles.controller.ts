import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PartnerVehiclesService, VehicleInput } from './partner-vehicles.service';
import { PartnerGroupsService } from './partner-groups.service';

/** A partner's own vehicles (freelance chauffeur or company coordinator). Always limited to their own provider. */
@Controller(['supplier/vehicles', 'api/v1/supplier/vehicles'])
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('external_chauffeur', 'partner_company_coordinator')
export class PartnerVehiclesController {
  constructor(
    private readonly svc: PartnerVehiclesService,
    private readonly groups: PartnerGroupsService
  ) {}

  @Get('checklist')
  checklist(@Request() req: any) { return this.svc.checklist(req.user.id); }

  @Get('meta')
  meta(@Request() req: any) { return this.svc.meta(req.user.id); }

  /** Which supplier groups the partner could be in and why not (only what a partner may see: no staff notes). */
  @Get('eligibility')
  async eligibility(@Request() req: any) {
    const providerId = await this.svc.providerIdFor(req.user.id);
    const all = await this.groups.groupsFor(providerId);
    return all.map((g) => ({
      name: g.name,
      vehicleCategory: g.vehicleCategory,
      serviceArea: g.serviceArea,
      status: g.membership ? (g.membership.status === 'approved' ? 'member' : g.membership.status === 'pending' ? 'pending' : 'none') : 'none',
      eligible: g.eligible,
      reasons: g.reasons
    }));
  }

  @Get('coverage')
  async coverage(@Request() req: any) {
    return this.groups.getCoverage(await this.svc.providerIdFor(req.user.id));
  }

  @Put('coverage')
  async setCoverage(@Body() body: { areas?: Array<{ areaName?: string; postcodes?: string[] | string }> }, @Request() req: any) {
    return this.groups.setCoverage(await this.svc.providerIdFor(req.user.id), body?.areas || []);
  }

  @Get()
  list(@Request() req: any) { return this.svc.list(req.user.id); }

  @Post()
  create(@Body() body: VehicleInput, @Request() req: any) { return this.svc.create(req.user.id, body || {}); }

  @Put(':id')
  update(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: VehicleInput, @Request() req: any) { return this.svc.update(req.user.id, id, body || {}); }

  @Delete(':id')
  retire(@Param('id', new ParseUUIDPipe()) id: string, @Request() req: any) { return this.svc.retire(req.user.id, id); }
}
