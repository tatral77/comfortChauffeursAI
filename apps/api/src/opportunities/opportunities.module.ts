import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { OpportunitiesController } from './opportunities.controller';
import { OpportunitiesService } from './opportunities.service';
import { OpportunitiesSweeperService } from './opportunities-sweeper.service';

@Module({
  imports: [DatabaseModule],
  controllers: [OpportunitiesController],
  providers: [OpportunitiesService, OpportunitiesSweeperService],
  exports: [OpportunitiesService]
})
export class OpportunitiesModule {}
