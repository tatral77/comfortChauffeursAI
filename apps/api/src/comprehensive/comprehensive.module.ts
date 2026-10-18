import { Module } from '@nestjs/common';
import { ComprehensiveController } from './comprehensive.controller';
import { ComprehensiveService } from './comprehensive.service';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [ComprehensiveController],
  providers: [ComprehensiveService],
  exports: [ComprehensiveService]
})
export class ComprehensiveModule {}
