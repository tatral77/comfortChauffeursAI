import { Module } from '@nestjs/common';
import { ProvidersController } from './providers.controller';
import { ProvidersService } from './providers.service';
import { DocumentsService } from './documents.service';
import { PartnersAdminController } from './partners-admin.controller';
import { PartnersAdminService } from './partners-admin.service';
import { PartnerVehiclesController } from './partner-vehicles.controller';
import { PartnerVehiclesService } from './partner-vehicles.service';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [ProvidersController, PartnersAdminController, PartnerVehiclesController],
  providers: [ProvidersService, DocumentsService, PartnersAdminService, PartnerVehiclesService],
  exports: [ProvidersService, DocumentsService, PartnersAdminService, PartnerVehiclesService]
})
export class ProvidersModule {}
