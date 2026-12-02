import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { RetentionService } from './retention.service';

@Module({ imports: [DatabaseModule], controllers: [ReportsController], providers: [ReportsService, RetentionService] })
export class ReportsModule {}
