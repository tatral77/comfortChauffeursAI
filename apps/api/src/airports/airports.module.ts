import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { PlacesModule } from '../places/places.module';
import { AirportsController } from './airports.controller';
import { AirportsAdminController } from './airports-admin.controller';
import { AirportsService } from './airports.service';

@Module({
  imports: [DatabaseModule, PlacesModule],
  controllers: [AirportsController, AirportsAdminController],
  providers: [AirportsService],
  exports: [AirportsService]
})
export class AirportsModule {}
