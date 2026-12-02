import { Body, Controller, Delete, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { PricingService } from './pricing.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

/** Admin: manage each vehicle's rates and the extra charges. */
@Controller('admin/pricing')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PricingAdminController {
  constructor(private readonly pricing: PricingService) {}

  @Get('vehicles')
  @Roles('admin', 'operations', 'finance')
  vehicles() {
    return this.pricing.listVehicleRates();
  }

  @Get('vehicles/:id/history')
  @Roles('admin', 'operations', 'finance')
  history(@Param('id') id: string) {
    return this.pricing.rateHistory(id);
  }

  @Put('vehicles/:id')
  @Roles('admin')
  setRate(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.pricing.setVehicleRate(id, body, req.user);
  }

  @Get('vat')
  @Roles('admin', 'operations', 'finance')
  vat() {
    return this.pricing.vatConfig();
  }

  @Put('vat')
  @Roles('admin')
  setVat(@Body() body: any, @Req() req: any) {
    return this.pricing.setVatConfig(body, req.user);
  }

  // ----- Airport services and their price lists, one per airport -----

  @Get('services')
  @Roles('admin', 'operations', 'finance')
  services() {
    return this.pricing.listServices();
  }

  @Post('services')
  @Roles('admin')
  createService(@Body() body: any, @Req() req: any) {
    return this.pricing.createService(body, req.user);
  }

  @Put('services/:id')
  @Roles('admin')
  updateService(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.pricing.updateService(id, body, req.user);
  }

  @Post('services/:id/rates')
  @Roles('admin')
  addServiceRate(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.pricing.addServiceRate(id, body, req.user);
  }

  @Delete('service-rates/:id')
  @Roles('admin')
  deleteServiceRate(@Param('id') id: string, @Req() req: any) {
    return this.pricing.deleteServiceRate(id, req.user);
  }

  @Get('charges')
  @Roles('admin', 'operations', 'finance')
  charges() {
    return this.pricing.listCharges();
  }

  @Post('charges')
  @Roles('admin')
  createCharge(@Body() body: any, @Req() req: any) {
    return this.pricing.createCharge(body, req.user);
  }

  @Put('charges/:id')
  @Roles('admin')
  updateCharge(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.pricing.updateCharge(id, body, req.user);
  }

  @Delete('charges/:id')
  @Roles('admin')
  deleteCharge(@Param('id') id: string, @Req() req: any) {
    return this.pricing.deleteCharge(id, req.user);
  }
}
