import { Module } from '@nestjs/common';
import { ProvidersController } from './providers.controller';
import { ProvidersService } from './providers.service';
import { DocumentsService } from './documents.service';
import { PartnersAdminController } from './partners-admin.controller';
import { PartnersAdminService } from './partners-admin.service';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [ProvidersController, PartnersAdminController],
  providers: [ProvidersService, DocumentsService, PartnersAdminService],
  exports: [ProvidersService, DocumentsService, PartnersAdminService]
})
export class ProvidersModule {}
