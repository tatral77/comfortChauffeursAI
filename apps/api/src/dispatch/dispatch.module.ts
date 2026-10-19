import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { DispatchController } from './dispatch.controller';
import { DispatchService } from './dispatch.service';
import { AcknowledgementSweeperService } from './acknowledgement-sweeper.service';

@Module({
  imports: [DatabaseModule],
  controllers: [DispatchController],
  providers: [DispatchService, AcknowledgementSweeperService],
  exports: [DispatchService]
})
export class DispatchModule {}
