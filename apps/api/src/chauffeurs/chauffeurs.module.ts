import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ChauffeursController } from './chauffeurs.controller';
import { ChauffeursService } from './chauffeurs.service';
import { RideModule } from '../ride/ride.module';

@Module({
  imports: [DatabaseModule, RideModule],
  controllers: [ChauffeursController],
  providers: [ChauffeursService],
  exports: [ChauffeursService]
})
export class ChauffeursModule {}
