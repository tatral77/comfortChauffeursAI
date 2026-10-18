import { Controller, Get, Param } from '@nestjs/common';
import { VehiclesService } from './vehicles.service';
import { Vehicle } from '@comfort-chauffeurs/contracts';

@Controller('api/v1/vehicles')
export class VehiclesController {
  constructor(private readonly vehiclesService: VehiclesService) {}

  @Get()
  async getVehicles(): Promise<Vehicle[]> {
    return this.vehiclesService.findAll();
  }

  @Get(':slug')
  async getVehicleBySlug(@Param('slug') slug: string): Promise<Vehicle> {
    return this.vehiclesService.findBySlug(slug);
  }
}
