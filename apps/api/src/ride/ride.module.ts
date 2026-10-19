import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { RideController } from './ride.controller';
import { WaitingService } from './waiting.service';

@Module({
  imports: [DatabaseModule],
  controllers: [RideController],
  providers: [WaitingService],
  exports: [WaitingService]
})
export class RideModule {}
