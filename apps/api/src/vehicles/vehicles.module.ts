import { Module } from '@nestjs/common';
import { VehiclesController } from './vehicles.controller';
import { VehiclesService } from './vehicles.service';
import { FleetAdminController, VehicleMediaController } from './fleet-admin.controller';
import { FleetAdminService } from './fleet-admin.service';

@Module({
  controllers: [VehiclesController, FleetAdminController, VehicleMediaController],
  providers: [VehiclesService, FleetAdminService],
  exports: [VehiclesService]
})
export class VehiclesModule {}
