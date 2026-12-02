import { Module } from '@nestjs/common';
import { ProvidersController } from './providers.controller';
import { ProvidersService } from './providers.service';
import { DocumentsService } from './documents.service';
import { PartnersAdminController } from './partners-admin.controller';
import { PartnersAdminService } from './partners-admin.service';
import { PartnerVehiclesController } from './partner-vehicles.controller';
import { PartnerVehiclesService } from './partner-vehicles.service';
import { DatabaseModule } from '../database/database.module';
import { OpportunitiesModule } from '../opportunities/opportunities.module';
import { PartnerGroupsService } from './partner-groups.service';
import { PartnerChangesService } from './partner-changes.service';
import { PartnerChangesController, PartnerChangesAdminController } from './partner-changes.controller';

@Module({
  imports: [DatabaseModule, OpportunitiesModule],
  controllers: [ProvidersController, PartnersAdminController, PartnerVehiclesController, PartnerChangesController, PartnerChangesAdminController],
  providers: [ProvidersService, DocumentsService, PartnersAdminService, PartnerVehiclesService, PartnerGroupsService, PartnerChangesService],
  exports: [ProvidersService, DocumentsService, PartnersAdminService, PartnerVehiclesService, PartnerGroupsService]
})
export class ProvidersModule {}
