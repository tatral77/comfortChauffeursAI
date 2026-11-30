import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AirportsController } from './airports.controller';
import { AirportsAdminController } from './airports-admin.controller';
import { AirportsService } from './airports.service';

@Module({
  imports: [DatabaseModule],
  controllers: [AirportsController, AirportsAdminController],
  providers: [AirportsService],
  exports: [AirportsService]
})
export class AirportsModule {}
